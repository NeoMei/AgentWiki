import { BadRequestException, Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Logger, Req, ForbiddenException, Optional } from '@nestjs/common';
import { Request } from 'express';
import { exceedsPageContentLimit } from '@agentwiki/shared';
import { PageService } from './page.service';
import {
  ArchivePageDto,
  CapturePageDto,
  CreatePageDto,
  ReorderPagesDto,
  RestorePageVersionDto,
  UpdatePageDto,
} from '../dto/page.dto';
import { CombinedAuthGuard } from '../auth/combined-auth.guard';
import { AuthorizationService, SPACE_ATTACHMENT_UPLOAD_ROLES } from '../authorization/authorization.service';
import { ReviewService } from '../../review/review.service';
import { AttachmentService } from '../../attachments/attachment.service';
import { parseLimit, parseOffset } from '../utils/pagination';
import { BusinessException } from '../filters/business-error';
import { decodeCaptureCoverImage, extractCaptureTitle, formatCapturedMarkdown } from './page-capture';

const MAX_CAPTURE_RETRY_ATTEMPTS = 3;

function isRetryableCaptureConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { businessCode?: unknown; code?: unknown }).businessCode
    ?? (error as { code?: unknown }).code;
  return code === 'CONTENT_TREE_CONFLICT' || code === 'PAGE_TITLE_CONFLICT';
}

@Controller('pages')
@UseGuards(CombinedAuthGuard)
export class PageController {
  private readonly logger = new Logger(PageController.name);

  constructor(
    private readonly pageService: PageService,
    private readonly authorization: AuthorizationService,
    private readonly review: ReviewService,
    @Optional() private readonly attachments?: AttachmentService,
  ) {}

  @Post()
  async create(@Body() dto: CreatePageDto, @Req() req: Request) {
    const user = req.user as any;
    await this.authorization.assertSpaceAccess(
      user, dto.spaceId, ['owner', 'editor'], 'pages:write', { requireSpaceMembership: true },
    );
    if (
      dto.parentId !== undefined
      && process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE !== 'true'
    ) {
      throw new BusinessException('PAGE_PARENT_DEPRECATED');
    }
    if (user.agentId && (
      dto.templateId !== undefined
      || dto.templateVersion !== undefined
      || dto.templateLocale !== undefined
    )) {
      throw new BusinessException('PAGE_TEMPLATE_AGENT_UNSUPPORTED');
    }
    if (user.agentId) {
      return this.review.propose(user, dto.spaceId, `Proposed page: ${dto.title}`, {
        type: 'create_page', payload: {
          title: dto.title,
          content: dto.content || '',
          slug: dto.slug,
          ...(dto.parentId === undefined
            ? { folderId: dto.folderId ?? null }
            : { parentId: dto.parentId }),
          expectedTreeRevision: dto.expectedTreeRevision,
          format: dto.format,
        },
      });
    }
    this.logger.log('Creating page: ' + dto.title + ' by user ' + user.userId);
    return this.pageService.create(dto, user);
  }

  @Post('capture')
  async capture(@Body() dto: CapturePageDto, @Req() req: Request) {
    const user = req.user as any;
    await this.authorization.assertSpaceAccess(
      user, dto.spaceId, ['owner', 'editor'], 'pages:write', { requireSpaceMembership: true },
    );
    const folderId = dto.folderId ?? null;
    const baseTitle = extractCaptureTitle(dto.content, {
      explicitTitle: dto.title,
      source: dto.source,
    });

    let coverCanonicalPath: string | undefined;
    if (dto.coverImageBase64) {
      if (!this.attachments) {
        throw new BadRequestException('Cover image upload service is unavailable');
      }
      let decoded;
      try {
        decoded = decodeCaptureCoverImage(dto.coverImageBase64, {
          mimeType: dto.coverImageMimeType,
          filename: dto.coverImageFilename,
          title: baseTitle,
        });
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error ? error.message : 'Invalid coverImageBase64 payload',
        );
      }
      const uploaded = await this.attachments.uploadCapturedImage(dto.spaceId, decoded, user);
      if (uploaded.canonicalPath) {
        coverCanonicalPath = uploaded.canonicalPath;
      }
    }

    for (let attempt = 1; attempt <= MAX_CAPTURE_RETRY_ATTEMPTS; attempt++) {
      const { expectedTreeRevision, title, folderDepth } = await this.pageService.prepareCaptureContext(
        dto.spaceId,
        folderId,
        baseTitle,
      );
      const formattedContent = formatCapturedMarkdown(dto.content, {
        source: dto.source,
        author: dto.author,
        sourceUrl: dto.sourceUrl,
        coverCanonicalPath,
        folderDepth,
        tags: dto.tags,
      });
      if (exceedsPageContentLimit(formattedContent)) {
        throw new BadRequestException('content must not exceed 10 MiB in UTF-8');
      }
      try {
        if (user.agentId) {
          const result = await this.review.propose(user, dto.spaceId, `Captured page: ${title}`, {
            type: 'create_page',
            payload: {
              title,
              content: formattedContent,
              folderId,
              expectedTreeRevision,
              format: 'markdown',
            },
          });
          return {
            ...result,
            capturedTitle: title,
            ...(coverCanonicalPath ? { coverPath: coverCanonicalPath } : {}),
          };
        }
        this.logger.log('Capturing page: ' + title + ' by user ' + user.userId);
        const result = await this.pageService.create(
          {
            spaceId: dto.spaceId,
            title,
            content: formattedContent,
            folderId,
            expectedTreeRevision,
            format: 'markdown',
          },
          user,
        );
        return {
          ...result,
          capturedTitle: title,
          ...(coverCanonicalPath ? { coverPath: coverCanonicalPath } : {}),
        };
      } catch (error) {
        if (attempt < MAX_CAPTURE_RETRY_ATTEMPTS && isRetryableCaptureConflict(error)) {
          continue;
        }
        throw error;
      }
    }
  }

  @Get()
  async findAll(
    @Req() req: Request,
    @Query('spaceId') spaceId?: string,
    @Query('skip') skip?: string,
    @Query('take') take?: string,
  ) {
    this.logger.log('Listing pages');
    const principal = req.user as any;
    if (spaceId) {
      await this.authorization.assertSpaceAccess(principal, spaceId, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
    }
    const accessibleSpaceIds = await this.authorization.getAccessibleSpaceIds(principal, 'pages:read');
    return this.pageService.findAll(
      accessibleSpaceIds,
      principal,
      spaceId,
      parseOffset(skip),
      parseLimit(take),
    );
  }

  @Get('hierarchy/:spaceId')
  async findHierarchy(@Param('spaceId') spaceId: string, @Req() req: Request) {
    await this.authorization.assertSpaceAccess(req.user as any, spaceId, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
    this.logger.log('Finding page hierarchy for space: ' + spaceId);
    return this.pageService.findHierarchy(spaceId, req.user as any);
  }

  @Patch('reorder/:spaceId')
  async reorderPages(
    @Param('spaceId') spaceId: string,
    @Body() body: ReorderPagesDto,
    @Req() req: Request,
  ) {
    if ((req.user as any).agentId) throw new ForbiddenException('Agents must propose content changes through review');
    await this.authorization.assertSpaceAccess(req.user as any, spaceId, ['owner', 'editor'], 'pages:write');
    return this.pageService.reorder(spaceId, body.items || []);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: Request) {
    const principal = req.user as any;
    const page = await this.authorization.assertPageAccess(principal, id, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
    const access = await this.authorization.assertSpaceAccess(
      principal,
      page.spaceId,
      ['owner', 'admin', 'editor', 'viewer'],
      'pages:read',
    );
    const canEdit = !principal.agentId
      && (['owner', 'admin', 'editor'].includes(String(access.role)));
    const canManageAttachments = !principal.agentId
      && (['owner', 'editor'].includes(String(access.role)));
    const canUploadAttachments = !principal.agentId && SPACE_ATTACHMENT_UPLOAD_ROLES.some(role => role === access.role);
    this.logger.log('Finding page: ' + id);
    return {
      ...await this.pageService.findOne(id, req.user as any),
      capabilities: { canEdit, canManageAttachments, canUploadAttachments },
    };
  }

  @Get(':id/versions')
  async getVersionHistory(@Param('id') id: string, @Req() req: Request) {
    await this.authorization.assertPageAccess(req.user as any, id, ['owner', 'admin', 'editor', 'viewer'], 'pages:read');
    this.logger.log('Getting version history for page: ' + id);
    return this.pageService.getVersionHistory(id);
  }

  @Post(':id/versions/:versionId/restore')
  async restoreVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: RestorePageVersionDto,
    @Req() req: Request,
  ) {
    await this.authorization.assertPageAccess(req.user as any, id, ['owner', 'editor'], 'pages:write');
    if ((req.user as any).agentId) throw new ForbiddenException('Agents must propose content changes through review');
    this.logger.log('Restoring version ' + versionId + ' for page: ' + id);
    return this.pageService.restoreVersion(id, versionId, dto.expectedTreeRevision, req.user as any);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdatePageDto, @Req() req: Request) {
    this.logger.log('Updating page: ' + id);
    const user = req.user as any;
    const page = await this.authorization.assertPageAccess(user, id, ['owner', 'editor'], 'pages:write');
    if (user.agentId) {
      const { expectedUpdatedAt, expectedTreeRevision, ...changes } = dto;
      return this.review.propose(user, page.spaceId, `Proposed update: ${id}`, {
        type: 'update_page', payload: {
          pageId: id,
          expectedUpdatedAt,
          ...(expectedTreeRevision === undefined ? {} : { expectedTreeRevision }),
          changes,
        },
      });
    }
    return this.pageService.update(id, dto, user);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Body() dto: ArchivePageDto, @Req() req: Request) {
    const user = req.user as any;
    const page = await this.authorization.assertPageAccess(user, id, ['owner', 'editor'], 'pages:write');
    if (user.agentId) {
      return this.review.propose(user, page.spaceId, `Proposed delete: ${id}`, {
        type: 'archive_page',
        payload: { pageId: id, ...dto },
      });
    }
    this.logger.log('Removing page: ' + id);
    return this.pageService.remove(id, dto.expectedUpdatedAt, dto.expectedTreeRevision, user);
  }
}
