import { BadRequestException, Body, Controller, Get, Optional, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, MinLength, Validate, ValidationArguments, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { CombinedAuthGuard } from '../core/auth/combined-auth.guard';
import { HumanOnlyGuard } from '../core/auth/human-only.guard';
import { AssistSessionService } from './assist-session.service';
import { AssistQueue } from './assist.queue';
import { AgentTurnMode, AgentTurnRequest } from './assist-session.types';
import { validDirectoryRequest } from './assist-directory.context';
import { UniHubManagedKeyService } from '../billing/unihub-managed-key.service';

const PreserveRawInput = () => Transform(({ obj, key }) => obj[key], { toClassOnly: true });

@ValidatorConstraint({ name: 'directoryScope', async: false })
class DirectoryScopeValidator implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    const request = args.object as AgentTurnRequest;
    if (value !== undefined && !validDirectoryRequest(value)) return false;
    return request.pageId != null || (request.mode !== 'proposal' && value !== undefined);
  }
  defaultMessage() { return 'directory must contain a valid folderId (or null for Space root) and optional boolean recursive'; }
}

export class CreateAgentSessionDto {
  @PreserveRawInput() @IsString() @MinLength(1) @MaxLength(128) spaceId!: string;
  @PreserveRawInput() @IsOptional() @IsString() @MinLength(1) @MaxLength(120) title?: string;
}
export class AgentTurnDto implements AgentTurnRequest {
  @PreserveRawInput() @IsString() @MinLength(1) @MaxLength(128) clientRequestId!: string;
  @PreserveRawInput() @IsString() @MinLength(1) @MaxLength(10_000) intent!: string;
  @IsOptional() @IsIn(['auto', 'question', 'proposal']) mode?: AgentTurnMode;
  @PreserveRawInput() @IsOptional() @IsString() @MinLength(1) @MaxLength(128) @Matches(/\S/) pageId?: string | null;
  @Validate(DirectoryScopeValidator) directory?: AgentTurnRequest['directory'];
  @IsOptional() @IsObject() snapshot?: AgentTurnRequest['snapshot'];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ArrayUnique() @IsString({ each: true }) @MaxLength(128, { each: true }) referencePageIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) @MaxLength(128, { each: true }) noteIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) annotations?: AgentTurnRequest['annotations'];
}

@Controller('assist')
@UseGuards(CombinedAuthGuard, HumanOnlyGuard)
export class AssistSessionController {
  constructor(
    private readonly sessions: AssistSessionService,
    private readonly queue: AssistQueue,
    @Optional() private readonly managedKeys?: UniHubManagedKeyService,
  ) {}
  @Post('sessions')
  create(@Body() body: CreateAgentSessionDto, @Req() req: Request) { return this.sessions.create(body.spaceId, this.requester(req), body.title); }
  @Get('sessions')
  list(@Query('spaceId') spaceId: string, @Req() req: Request) { return this.sessions.list(spaceId, this.requester(req)); }
  @Get('sessions/:id')
  get(@Param('id') id: string, @Req() req: Request) { return this.sessions.get(id, this.requester(req)); }
  @Post('sessions/:id/turns')
  async send(@Param('id') id: string, @Body() body: AgentTurnDto, @Req() req: Request) {
    const userId = this.requester(req);
    const turn = await this.sessions.send(id, userId, body);
    if (turn.status === 'queued') {
      await this.managedKeys
        ?.bindTaskBillingSession(turn.id, userId, (req.user as { unihubSid?: string })?.unihubSid)
        ?.catch(() => undefined);
    }
    this.queue.enqueue();
    return turn;
  }
  @Post('tasks/:id/cancel')
  cancel(@Param('id') id: string, @Req() req: Request) { return this.sessions.cancel(id, this.requester(req)); }
  private requester(req: Request): string {
    const id = (req.user as { userId?: unknown })?.userId;
    if (typeof id !== 'string' || !id) throw new BadRequestException('Assist requester is required');
    return id;
  }
}
