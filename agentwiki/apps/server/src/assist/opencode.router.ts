import { AgentRuntimePort, BUILTIN_RUNTIME_CAPABILITIES } from './agent-runtime.port';
import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModelHealthStore } from './model-health.store';
import { buildCandidates, OpencodeModelCatalog } from './opencode.catalog';
import { readRoutingConfig, RoutingConfig } from './opencode.config';
import { OpencodeCliRunner } from './opencode.runner';
import { AUTO_JSON_FORMAT_REMINDER, autoActions, parseAutoDecision, parseAutoResponse, withAutoFormatRetry } from './assist-auto-response';
import { composeAssistOutputScope } from './assist-target';
import { AgentExecutionProgress } from './assist-progress';
import type { UniHubAssistProviderResolver } from '../billing/unihub-managed-key.service';
import {
  AssistAttemptSummary,
  AgentAutoAction,
  AssistInput,
  AssistRunResult,
  EMPTY_USAGE,
  FailureCode,
  ModelCandidate,
  ModelUsage,
  OpencodeExecutionError,
  OpencodeRoutingError,
  OpencodeRunner,
  UniHubOpencodeProvider,
} from './opencode.types';

const LEASE_SAFETY_MS = 5_000;
const NO_MODEL_ID = 'opencode/none';

@Injectable()
export class OpencodeModelRouter implements OpencodeRunner, AgentRuntimePort, OnModuleInit {
  readonly capabilities = BUILTIN_RUNTIME_CAPABILITIES;
  private config!: RoutingConfig;

  constructor(
    private readonly catalog: OpencodeModelCatalog,
    private readonly runner: OpencodeCliRunner,
    @Inject('MODEL_HEALTH_STORE') private readonly health: ModelHealthStore,
    private readonly configService: ConfigService,
    @Optional() @Inject('OPENCODE_NOW') private readonly now: () => number = Date.now,
    @Optional() @Inject('UNIHUB_ASSIST_PROVIDER_RESOLVER') private readonly unihubResolver?: UniHubAssistProviderResolver,
  ) {}

  onModuleInit(): void {
    this.config = readRoutingConfig(this.configService);
  }

  async run(task: AssistInput): Promise<AssistRunResult> {
    if (task.signal?.aborted) throw this.routingError('cancelled', [], { ...EMPTY_USAGE }, 0);
    task.onProgress?.({ phase: 'preparing' });
    if (!this.config) this.onModuleInit();

    let prompt: string;
    try {
      prompt = task.mode === 'auto' ? this.runner.buildDecisionPrompt(task) : this.runner.buildPrompt(task);
    } catch {
      throw this.routingError('configuration_error', [], { ...EMPTY_USAGE }, 0);
    }

    const leaseDeadline = task.leaseExpiresAtMs === undefined
      ? Number.POSITIVE_INFINITY
      : task.leaseExpiresAtMs - LEASE_SAFETY_MS;
    const deadline = Math.min(this.now() + this.config.totalTimeoutMs, leaseDeadline);

    let unihubProvider: UniHubOpencodeProvider | null = null;
    if (this.unihubResolver?.enabled && task.requestedByUserId) {
      try {
        unihubProvider = await this.withinDeadline(
          () => this.unihubResolver!.resolveForUser(task.requestedByUserId!, task.taskId),
          deadline,
        );
      } catch (error: any) {
        const mapped: FailureCode = error?.errorCode === 'INSUFFICIENT_CREDITS'
          ? 'insufficient_credits'
          : error?.errorCode === 'AUTH_REQUIRED'
            ? 'auth_failed'
            : this.errorCode(error);
        throw this.routingError(mapped, [], { ...EMPTY_USAGE }, 0);
      }
    }

    let candidates: ModelCandidate[];
    if (unihubProvider) {
      const zeroPrice = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      candidates = unihubProvider.models.map((modelId) => ({
        id: `unihub/${modelId}`,
        tier: 'paid',
        price: zeroPrice,
        estimatedCost: 0,
      }));
    } else {
      try {
        candidates = this.limitCandidates(buildCandidates(
          await this.withinDeadline(() => this.catalog.getModels(), deadline),
          this.config,
          prompt,
        ));
      } catch (error) {
        throw this.routingError(this.errorCode(error), [], { ...EMPTY_USAGE }, 0);
      }
    }

    if (candidates.length === 0) {
      throw this.routingError('no_models', [], { ...EMPTY_USAGE }, 0);
    }

    let selected: ModelCandidate[];
    try {
      selected = await this.selectHealthyCandidates(candidates, deadline);
    } catch (error) {
      throw this.routingError(this.errorCode(error), [], { ...EMPTY_USAGE }, 0, candidates[0]);
    }
    if (selected.length === 0) {
      throw this.routingError('no_models', [], { ...EMPTY_USAGE }, 0, candidates[0]);
    }

    const attempts: AssistAttemptSummary[] = [];
    const totalUsage = { ...EMPTY_USAGE };
    let totalCost = 0;
    let action: AgentAutoAction | undefined;
    const actions = autoActions(task);

    let keyRotated = false;
    for (let candidateIndex = 0; candidateIndex < selected.length; candidateIndex += 1) {
      const candidate = selected[candidateIndex];
      if (task.signal?.aborted) throw this.routingError('cancelled', attempts, totalUsage, totalCost, candidate);
      if (task.isActive) {
        let active: boolean;
        try {
          active = await this.withinDeadline(task.isActive, deadline);
        } catch (error) {
          throw this.routingError(this.errorCode(error), attempts, totalUsage, totalCost, candidate);
        }
        if (!active) {
          throw this.routingError('cancelled', attempts, totalUsage, totalCost, candidate);
        }
      }
      const startedAt = this.now();
      const remaining = deadline - startedAt;
      if (remaining <= 0) {
        throw this.routingError(
          'budget_exhausted',
          attempts,
          totalUsage,
          totalCost,
          candidate,
        );
      }

      const attemptUsage = { ...EMPTY_USAGE };
      let attemptCost = 0;
      const attemptDeadline = Math.min(deadline, startedAt + this.config.attemptTimeoutMs);
      try {
        const attempt = attempts.length + 1;
        task.onProgress?.({ phase: 'preparing', attempt });
        if (task.mode === 'auto' && !action) {
          const decision = await this.runner.runModel(prompt, candidate.id, attemptDeadline - this.now(), undefined,
            { signal: task.signal, mode: 'auto', stage: 'decision', actions,
              ...(unihubProvider ? { unihubProvider } : {}),
              ...(task.onProgress ? { onProgress: (progress: AgentExecutionProgress) => {
                if (!task.signal?.aborted) task.onProgress?.({ phase: progress.phase, attempt });
              } } : {}),
            });
          this.addUsage(attemptUsage, decision.usage);
          attemptCost += decision.cost;
          action = parseAutoDecision(JSON.stringify({ action: decision.action }), actions);
          prompt = this.runner.buildPrompt(task, action);
        }
        const result = await withAutoFormatRetry(task.mode === 'auto', async retry => {
          if (task.signal?.aborted || task.mode === 'auto' && task.isActive && !await this.withinDeadline(task.isActive, deadline)) {
            throw new OpencodeExecutionError('cancelled', 'cancelled', 'global', EMPTY_USAGE);
          }
          const generationRemaining = attemptDeadline - this.now();
          if (generationRemaining <= 0) {
            if (deadline <= this.now()) throw this.budgetError();
            throw new OpencodeExecutionError('timeout', 'timeout', 'model', EMPTY_USAGE);
          }
          return this.runner.runModel(
            prompt + (retry ? AUTO_JSON_FORMAT_REMINDER : ''),
            candidate.id,
            generationRemaining,
            task.onStreamChunk,
            ...(task.signal || task.mode || task.onAnswerText || task.onProgress || task.context?.directory || unihubProvider ? [{ signal: task.signal, mode: task.mode, onAnswerText: task.onAnswerText,
              ...(task.mode === 'auto' ? { action, actions } : {}),
              ...(task.context?.directory ? { directory: task.context.directory } : {}),
              ...(unihubProvider ? { unihubProvider } : {}),
              ...(task.onProgress ? { onProgress: (progress: AgentExecutionProgress) => {
                if (!task.signal?.aborted) task.onProgress?.({ phase: progress.phase, attempt });
              } } : {}),
            }] : []),
          );
        });
        this.addUsage(attemptUsage, result.usage);
        attemptCost += result.cost;
        if (task.signal?.aborted) throw new OpencodeExecutionError('cancelled', 'cancelled', 'global', EMPTY_USAGE);
        if (task.mode === 'auto') parseAutoResponse(JSON.stringify({ action: result.action, summary: result.summary,
          ...(result.changes !== undefined ? { changes: result.changes } : {}), ...(result.title !== undefined ? { title: result.title } : {}),
        }), action, actions);
        if (task.mode === 'auto' ? result.action === 'update' : task.mode !== 'question') {
          // The production path routes through runModel(), so apply the same
          // bounded-anchor repair as the direct runner before the queue's
          // strict scope assertion. Provider formatting drift outside the
          // selected chapter must never turn an otherwise valid candidate into
          // a generic session failure.
          result.changes = composeAssistOutputScope(task.pageSnapshot, result.changes) as string;
        }
        const completedAt = this.now();
        this.addUsage(totalUsage, attemptUsage);
        totalCost += attemptCost;
        attempts.push({
          model: candidate.id,
          tier: candidate.tier,
          durationMs: this.duration(startedAt, completedAt),
          status: 'succeeded',
          usage: { ...attemptUsage },
          cost: attemptCost,
        });
        this.resetHealth(candidate.id, completedAt);
        return {
          summary: result.summary,
          ...(result.changes !== undefined ? { changes: result.changes } : {}),
          ...(result.action ? { action: result.action } : {}),
          ...(result.title ? { title: result.title } : {}),
          model: candidate.id,
          modelTier: candidate.tier,
          attemptCount: attempts.length,
          usage: totalUsage,
          cost: totalCost,
          attempts,
        };
      } catch (error) {
        const completedAt = this.now();
        const code = task.signal?.aborted ? 'cancelled' : this.errorCode(error);
        const failureUsage = { ...attemptUsage };
        if (error instanceof OpencodeExecutionError) this.addUsage(failureUsage, error.usage);
        const failureCost = attemptCost + (error instanceof OpencodeExecutionError ? error.cost : 0);
        this.addUsage(totalUsage, failureUsage);
        totalCost += failureCost;
        attempts.push({
          model: candidate.id,
          tier: candidate.tier,
          durationMs: this.duration(startedAt, completedAt),
          status: 'failed',
          errorCode: code,
          usage: { ...failureUsage },
          cost: failureCost,
        });

        if (unihubProvider && code === 'auth_failed' && !keyRotated && task.requestedByUserId && this.unihubResolver) {
          keyRotated = true;
          await this.unihubResolver.invalidateKeyForUser(task.requestedByUserId, task.taskId).catch(() => undefined);
          try {
            const refreshed = await this.withinDeadline(
              () => this.unihubResolver!.resolveForUser(task.requestedByUserId!, task.taskId),
              deadline,
            );
            if (!refreshed) {
              throw this.routingError('auth_failed', attempts, totalUsage, totalCost, candidate);
            }
            unihubProvider = refreshed;
          } catch {
            throw this.routingError('auth_failed', attempts, totalUsage, totalCost, candidate);
          }
          candidateIndex -= 1;
          continue;
        }

        if (task.signal?.aborted || code === 'cancelled' || !(error instanceof OpencodeExecutionError) || error.scope !== 'model') {
          throw this.routingError(code, attempts, totalUsage, totalCost, candidate);
        }
        // Per-user auth failures must never trip the shared model circuit breaker for other users.
        if (unihubProvider && error.code === 'auth_failed') {
          continue;
        }
        try {
          await this.withinDeadline(
            () => this.health.recordFailure(candidate.id, error.code, completedAt),
            deadline,
          );
        } catch (healthError) {
          throw this.routingError(
            this.errorCode(healthError),
            attempts,
            totalUsage,
            totalCost,
            candidate,
          );
        }
      }
    }

    const last = selected[selected.length - 1];
    const finalCode = attempts[attempts.length - 1]?.errorCode || 'no_models';
    throw this.routingError(finalCode, attempts, totalUsage, totalCost, last);
  }

  private limitCandidates(candidates: ModelCandidate[]): ModelCandidate[] {
    let free = 0;
    let paid = 0;
    return candidates.filter((candidate) => {
      if (candidate.tier === 'free') {
        free += 1;
        return free <= this.config.maxFreeAttempts;
      }
      paid += 1;
      return this.config.allowPaidFallback && paid <= this.config.maxPaidAttempts;
    });
  }

  private async selectHealthyCandidates(
    candidates: ModelCandidate[],
    deadline: number,
  ): Promise<ModelCandidate[]> {
    const now = this.now();
    const states = await Promise.all(candidates.map(async (candidate) => ({
      candidate,
      health: await this.withinDeadline(() => this.health.get(candidate.id), deadline),
    })));
    const available = states
      .filter(({ health }) => health?.openUntil === null || health === null || health.openUntil <= now)
      .map(({ candidate }) => candidate);
    if (available.length > 0) return available;

    const freeProbe = states
      .filter(({ candidate, health }) => candidate.tier === 'free' && health?.openUntil !== null)
      .sort((left, right) => (
        (left.health?.openUntil || Number.POSITIVE_INFINITY)
        - (right.health?.openUntil || Number.POSITIVE_INFINITY)
      ))[0]?.candidate;
    if (
      !freeProbe
      || !(await this.withinDeadline(
        () => this.health.tryAcquireProbe(freeProbe.id),
        deadline,
      ))
    ) return [];
    return [freeProbe];
  }

  private withinDeadline<T>(operation: () => Promise<T>, deadline: number): Promise<T> {
    const remaining = deadline - this.now();
    if (remaining <= 0) return Promise.reject(this.budgetError());

    let pending: Promise<T>;
    try {
      pending = operation();
    } catch (error) {
      return Promise.reject(error);
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(this.budgetError());
      }, remaining);
      timer.unref();

      void pending.then(
        (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  private budgetError(): OpencodeExecutionError {
    return new OpencodeExecutionError(
      'budget_exhausted',
      'budget_exhausted',
      'global',
      { ...EMPTY_USAGE },
    );
  }

  private resetHealth(model: string, transitionAtMs: number): void {
    try {
      void this.health.recordSuccess(model, transitionAtMs).catch(() => undefined);
    } catch { /* Health cleanup is best-effort after a successful model result. */ }
  }

  private errorCode(error: unknown): FailureCode {
    return error instanceof OpencodeExecutionError ? error.code : 'process_error';
  }

  private duration(startedAt: number, completedAt: number): number {
    return Math.max(0, completedAt - startedAt);
  }

  private addUsage(total: ModelUsage, addition: ModelUsage): void {
    total.input += addition.input;
    total.output += addition.output;
    total.reasoning += addition.reasoning;
    total.cacheRead += addition.cacheRead;
    total.cacheWrite += addition.cacheWrite;
    total.total += addition.total;
  }

  private routingError(
    code: FailureCode,
    attempts: AssistAttemptSummary[],
    usage: ModelUsage,
    cost: number,
    candidate?: ModelCandidate,
  ): OpencodeRoutingError {
    const finalCandidate = candidate || (attempts.length > 0
      ? {
          id: attempts[attempts.length - 1].model,
          tier: attempts[attempts.length - 1].tier,
        }
      : undefined);
    return new OpencodeRoutingError(`OpenCode routing failed: ${code}`, {
      summary: 'Editing assistant failed',
      model: finalCandidate?.id || NO_MODEL_ID,
      modelTier: finalCandidate?.tier || 'free',
      attemptCount: attempts.length,
      usage: { ...usage },
      cost,
      attempts: attempts.map((attempt) => ({
        ...attempt,
        usage: { ...attempt.usage },
      })),
    });
  }
}
