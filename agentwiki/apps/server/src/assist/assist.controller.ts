import { BadRequestException, Body, Controller, Get, Optional, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { Transform } from 'class-transformer';
import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CombinedAuthGuard } from '../core/auth/combined-auth.guard';
import { HumanOnlyGuard } from '../core/auth/human-only.guard';
import { AuthorizationService } from '../core/authorization/authorization.service';
import { AssistService } from './assist.service';
import { AssistQueue } from './assist.queue';
import { UniHubManagedKeyService } from '../billing/unihub-managed-key.service';

const PreserveRawInput = () => Transform(({ obj, key }) => obj[key], { toClassOnly: true });

export class CreateAssistTaskDto {
  @PreserveRawInput()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  spaceId: string;

  @IsOptional()
  @PreserveRawInput()
  @IsString()
  @MaxLength(128)
  pageId?: string;

  @PreserveRawInput()
  @IsString()
  @MinLength(1)
  @MaxLength(10_000)
  intent: string;

  @IsOptional()
  @IsObject()
  snapshot?: Record<string, unknown>;
}

@Controller('assist')
@UseGuards(CombinedAuthGuard, HumanOnlyGuard)
export class AssistController {
  constructor(
    private readonly assist: AssistService,
    private readonly queue: AssistQueue,
    private readonly authorization: AuthorizationService,
    @Optional() private readonly managedKeys?: UniHubManagedKeyService,
  ) {}

  @Post('tasks')
  async createTask(
    @Body() body: CreateAssistTaskDto,
    @Req() req: Request,
  ) {
    const userId = this.requesterId(req);
    await this.authorization.assertSpaceAccess(req.user as any, body.spaceId, ['owner', 'editor'], 'pages:write');
    const task = await this.assist.createTask({
      spaceId: body.spaceId,
      pageId: body.pageId,
      intent: body.intent,
      snapshot: body.snapshot,
      userId,
    });
    await this.managedKeys
      ?.bindTaskBillingSession(task.id, userId, (req.user as { unihubSid?: string })?.unihubSid)
      ?.catch(() => undefined);
    this.queue.enqueue();
    return task;
  }

  @Get('tasks')
  async listTasks(@Query('pageId') pageId: string, @Req() req: Request) {
    if (!pageId) throw new BadRequestException('pageId is required');
    const userId = this.requesterId(req);
    const page = await this.authorization.assertPageAccess(req.user as any, pageId, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
    return this.assist.listForPage(pageId, userId, page.spaceId);
  }

  @Get('tasks/:id')
  async getTask(@Param('id') id: string, @Req() req: Request) {
    const task = await this.assist.get(id, this.requesterId(req));
    if (task) {
      await this.authorization.assertSpaceAccess(req.user as any, task.spaceId, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
      if (task.pageId) {
        const page = await this.authorization.assertPageAccess(req.user as any, task.pageId, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
        if (page.spaceId !== task.spaceId) throw new BadRequestException('Assist page must belong to the selected Space');
      }
    }
    return task;
  }

  private requesterId(req: Request): string {
    const userId = (req.user as any)?.userId;
    if (typeof userId !== 'string' || !userId) throw new BadRequestException('Assist requester is required');
    return userId;
  }
}
