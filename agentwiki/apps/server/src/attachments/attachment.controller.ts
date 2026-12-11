import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Optional,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Query,
} from '@nestjs/common';
import { Transform, type Readable } from 'node:stream';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { CombinedAuthGuard } from '../core/auth/combined-auth.guard';
import { HumanOnlyGuard } from '../core/auth/human-only.guard';
import type { Principal } from '../core/authorization/authorization.service';
import { UniHubQuotaService } from '../billing/unihub-quota.service';
import {
  AttachmentListQueryDto,
  AttachmentRenameConfirmDto,
  AttachmentRenamePreviewDto,
  AttachmentStateDto,
  ImportPageImagesDto,
} from './attachment.dto';
import { AttachmentService } from './attachment.service';

function createSoftThrottleStream(bytesPerSecond: number): Transform {
  let pendingTimer: NodeJS.Timeout | null = null;
  const throttle = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      this.push(chunk);
      const delayMs = Math.min(2000, Math.round((chunk.length / bytesPerSecond) * 1000));
      if (delayMs <= 1) {
        callback();
        return;
      }
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        callback();
      }, delayMs);
    },
    destroy(error, callback) {
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      callback(error);
    },
  });
  return throttle;
}

function contentDisposition(displayName: string): string {
  const normalized = displayName.normalize('NFC');
  const ascii = normalized
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_');
  return `inline; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(normalized)}`;
}

@Controller('spaces/:spaceId/attachments')
@UseGuards(CombinedAuthGuard)
export class SpaceAttachmentController {
  constructor(private readonly attachments: AttachmentService) {}

  @Get()
  list(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @Query() query: AttachmentListQueryDto,
  ) {
    return this.attachments.list(spaceId, query, req.user as Principal);
  }

  @Post()
  @UseGuards(HumanOnlyGuard)
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Attachment file is required');
    return this.attachments.upload(spaceId, file, req.user as Principal);
  }

  @Post('import-page-images')
  @UseGuards(HumanOnlyGuard)
  importPageImages(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @Body() body: ImportPageImagesDto,
  ) {
    return this.attachments.importPageImages(spaceId, body, req.user as Principal);
  }

  @Post(':attachmentId/archive')
  @UseGuards(HumanOnlyGuard)
  archive(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() body: AttachmentStateDto,
  ) {
    return this.attachments.archive(spaceId, attachmentId, body, req.user as Principal);
  }

  @Post(':attachmentId/restore')
  @UseGuards(HumanOnlyGuard)
  restore(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() body: AttachmentStateDto,
  ) {
    return this.attachments.restore(spaceId, attachmentId, body, req.user as Principal);
  }

  @Post(':attachmentId/rename/preview')
  @UseGuards(HumanOnlyGuard)
  previewRename(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() body: AttachmentRenamePreviewDto,
  ) {
    return this.attachments.previewRename(spaceId, attachmentId, body, req.user as Principal);
  }

  @Post(':attachmentId/rename')
  @UseGuards(HumanOnlyGuard)
  rename(
    @Req() req: Request,
    @Param('spaceId') spaceId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() body: AttachmentRenameConfirmDto,
  ) {
    return this.attachments.rename(spaceId, attachmentId, body, req.user as Principal);
  }
}

@Controller('attachments')
@UseGuards(CombinedAuthGuard)
export class AttachmentContentController {
  constructor(
    private readonly attachments: AttachmentService,
    @Optional() private readonly quota?: UniHubQuotaService,
  ) {}

  @Get(':attachmentId/content')
  async getContent(
    @Req() req: Request,
    @Param('attachmentId') attachmentId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const principal = req.user as Principal;
    const content = await this.attachments.content(
      attachmentId,
      principal,
    );
    const stream = content.stream as Readable;
    if (response.destroyed) {
      stream.destroy();
      return;
    }
    response.setHeader('X-Content-Type-Options', 'nosniff');
    // Browser-private storage is allowed, but every reuse must pass the live
    // permission check above. Separate every supported credential transport.
    response.setHeader('Cache-Control', 'private, no-cache');
    response.vary('Authorization');
    response.vary('X-API-Key');
    response.setHeader('ETag', `"${content.contentHash}"`);
    if (req.fresh) {
      // The authorized service opened a file stream. A 304 has no body: close
      // that stream now rather than leaking its file descriptor.
      stream.destroy();
      response.status(304);
      return;
    }
    const bandwidth = content.spaceId
      ? await this.quota?.recordAndEvaluateBandwidth(content.spaceId, content.sizeBytes, principal?.userId)
      : null;
    let outputStream: Readable = stream;
    if (bandwidth?.throttled) {
      response.setHeader('X-AgentWiki-Bandwidth-Throttled', '1');
      const throttle = createSoftThrottleStream(bandwidth.throttleBytesPerSec);
      stream.pipe(throttle);
      stream.once('error', (err) => throttle.destroy(err));
      outputStream = throttle;
    }
    // Nest pipes StreamableFile to the response. Closing the destination
    // unpipes it, so premature disconnects must also close the source.
    const closeStream = () => {
      if (outputStream !== stream) outputStream.destroy();
      stream.destroy();
    };
    response.once('close', closeStream);
    outputStream.once('close', () => response.off('close', closeStream));
    response.setHeader('Content-Type', content.mimeType);
    response.setHeader('Content-Length', content.sizeBytes.toString(10));
    response.setHeader('Content-Disposition', contentDisposition(content.displayName));
    return new StreamableFile(outputStream);
  }
}
