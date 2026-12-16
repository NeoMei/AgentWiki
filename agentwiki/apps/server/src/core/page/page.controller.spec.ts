import { PageController } from './page.controller';
import { AuthorizationService } from '../authorization/authorization.service';
import { ContentTreeError } from '../../content-tree/content-tree.types';

describe('PageController.create', () => {
  it('passes the complete human principal to the locked PageService create path', async () => {
    const pageService = { create: jest.fn().mockResolvedValue({ id: 'page-1' }) } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'owner' }) } as any;
    const review = { propose: jest.fn() } as any;
    const controller = new PageController(pageService, authorization, review);
    const principal = {
      userId: 'admin-1', platformRole: 'super_admin' as const, mustChangePassword: false,
    };

    await controller.create(
      { title: 'Human page', spaceId: 'space-1', expectedTreeRevision: '0' },
      { user: principal } as any,
    );

    expect(pageService.create).toHaveBeenCalledWith(
      { title: 'Human page', spaceId: 'space-1', expectedTreeRevision: '0' }, principal,
    );
    expect(authorization.assertSpaceAccess).toHaveBeenCalledWith(
      principal, 'space-1', ['owner', 'editor'], 'pages:write', { requireSpaceMembership: true },
    );
    expect(review.propose).not.toHaveBeenCalled();
  });

  it('carries Folder placement and tree revision into the established Agent review proposal', async () => {
    const pageService = { create: jest.fn() } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'editor' }) } as any;
    const review = { propose: jest.fn().mockResolvedValue({ id: 'change-set-1' }) } as any;
    const controller = new PageController(pageService, authorization, review);
    const principal = { agentId: 'agent-1', platformRole: 'user' as const };

    await controller.create({
      title: 'Agent page', spaceId: 'space-1', folderId: 'folder-1', expectedTreeRevision: '9',
    }, { user: principal } as any);

    expect(review.propose).toHaveBeenCalledWith(
      principal,
      'space-1',
      'Proposed page: Agent page',
      expect.objectContaining({ payload: expect.objectContaining({
        folderId: 'folder-1', expectedTreeRevision: '9',
      }) }),
    );
    expect(review.propose.mock.calls[0][3].payload).not.toHaveProperty('parentId');
  });

  it('does not let the Agent review path bypass the legacy parent migration flag', async () => {
    const pageService = { create: jest.fn() } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'editor' }) } as any;
    const review = { propose: jest.fn() } as any;
    const controller = new PageController(pageService, authorization, review);
    const previous = process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE;
    delete process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE;
    try {
      await expect(controller.create({
        title: 'Legacy', spaceId: 'space-1', parentId: 'page-parent', expectedTreeRevision: '0',
      }, { user: { agentId: 'agent-1', platformRole: 'user' } } as any))
        .rejects.toMatchObject({ businessCode: 'PAGE_PARENT_DEPRECATED' });
      expect(review.propose).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE;
      else process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE = previous;
    }
  });

  it('keeps the migration-only Agent parent proposal unambiguous when the flag is enabled', async () => {
    const pageService = { create: jest.fn() } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'editor' }) } as any;
    const review = { propose: jest.fn().mockResolvedValue({ id: 'change-set-1' }) } as any;
    const controller = new PageController(pageService, authorization, review);
    const previous = process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE;
    process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE = 'true';
    try {
      await controller.create({
        title: 'Legacy', spaceId: 'space-1', parentId: 'page-parent', expectedTreeRevision: '3',
      }, { user: { agentId: 'agent-1', platformRole: 'user' } } as any);
      expect(review.propose).toHaveBeenCalledWith(
        expect.anything(), 'space-1', expect.any(String),
        expect.objectContaining({ payload: expect.objectContaining({
          parentId: 'page-parent', expectedTreeRevision: '3',
        }) }),
      );
      expect(review.propose.mock.calls[0][3].payload).not.toHaveProperty('folderId');
    } finally {
      if (previous === undefined) delete process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE;
      else process.env.ALLOW_LEGACY_PAGE_PARENT_WRITE = previous;
    }
  });
});

describe('PageController.restoreVersion', () => {
  it('passes the required caller tree revision to the structural restore path', async () => {
    const pageService = { restoreVersion: jest.fn().mockResolvedValue({ id: 'page-1' }) } as any;
    const authorization = {
      assertPageAccess: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }),
    } as any;
    const controller = new PageController(pageService, authorization, { propose: jest.fn() } as any);
    const request = { user: { userId: 'user-1', platformRole: 'user' } } as any;

    await controller.restoreVersion('page-1', 'version-1', { expectedTreeRevision: '15' }, request);

    expect(pageService.restoreVersion).toHaveBeenNthCalledWith(1, 'page-1', 'version-1', '15', request.user);
  });
});

describe('PageController.remove', () => {
  const dto = {
    expectedUpdatedAt: '2026-08-28T00:00:00.000Z', expectedTreeRevision: '21',
  };

  it('delegates the caller Page/tree CAS values for a human archive', async () => {
    const pageService = { remove: jest.fn().mockResolvedValue({ id: 'page-1' }) } as any;
    const authorization = {
      assertPageAccess: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }),
    } as any;
    const controller = new PageController(pageService, authorization, { propose: jest.fn() } as any);

    await (controller.remove as any)('page-1', dto, {
      user: { userId: 'user-1', platformRole: 'user' },
    });

    expect(pageService.remove).toHaveBeenCalledWith(
      'page-1', dto.expectedUpdatedAt, dto.expectedTreeRevision, expect.objectContaining({ userId: 'user-1' }),
    );
  });

  it('stores the caller Page/tree CAS values in an Agent archive proposal without reading current state', async () => {
    const pageService = { findOne: jest.fn() } as any;
    const authorization = {
      assertPageAccess: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }),
    } as any;
    const review = { propose: jest.fn().mockResolvedValue({ id: 'change-set-1' }) } as any;
    const controller = new PageController(pageService, authorization, review);
    const principal = { agentId: 'agent-1', userId: 'user-1', platformRole: 'user' as const };

    await (controller.remove as any)('page-1', dto, { user: principal });

    expect(review.propose).toHaveBeenCalledWith(
      principal, 'space-1', 'Proposed delete: page-1', {
        type: 'archive_page',
        payload: { pageId: 'page-1', ...dto },
      },
    );
    expect(pageService.findOne).not.toHaveBeenCalled();
  });
});

describe('PageController.findOne', () => {
  it.each([
    ['owner', false, 'user', true, true, true],
    ['editor', false, 'user', true, true, true],
    ['admin', false, 'user', true, false, true],
    ['viewer', false, 'user', false, false, false],
    ['owner', true, 'user', false, false, false],
    ['owner', true, 'super_admin', false, false, false],
    ['viewer', false, 'super_admin', false, false, false],
  ] as const)(
    'maps role %s, agent=%s, platformRole=%s to canEdit=%s and canManageAttachments=%s and canUploadAttachments=%s',
    async (role, agent, platformRole, canEdit, canManageAttachments, canUploadAttachments) => {
      const pageService = {
        findOne: jest.fn().mockResolvedValue({
          id: 'page-1',
          spaceId: 'space-1',
          title: 'Page 1',
        }),
      } as any;
      const authorization = {
        assertPageAccess: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }),
        assertSpaceAccess: jest.fn().mockResolvedValue({ role }),
      } as any;
      const controller = new PageController(pageService, authorization, { propose: jest.fn() } as any);
      const principal = {
        userId: 'user-1',
        platformRole,
        ...(agent ? { agentId: 'agent-1' } : {}),
      };

      const result = await controller.findOne('page-1', { user: principal } as any);

      expect(result.capabilities).toEqual({ canEdit, canManageAttachments, canUploadAttachments });
      expect(authorization.assertPageAccess).toHaveBeenCalledWith(
        principal,
        'page-1',
        ['owner', 'admin', 'editor', 'viewer'],
        'pages:read',
      );
      expect(authorization.assertSpaceAccess).toHaveBeenCalledWith(
        principal,
        'space-1',
        ['owner', 'admin', 'editor', 'viewer'],
        'pages:read',
      );
    },
  );
});

describe('PageController.update', () => {
  it('uses the established content-write authorization gate for direct PATCH', async () => {
    const pageService = { update: jest.fn().mockResolvedValue({ id: 'page-1' }) } as any;
    const authorization = {
      assertPageAccess: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }),
    } as any;
    const controller = new PageController(pageService, authorization, { propose: jest.fn() } as any);
    const principal = { userId: 'user-1', platformRole: 'user' as const };
    const dto = { title: 'Updated', expectedUpdatedAt: '2026-08-26T00:00:00.000Z' };

    await controller.update('page-1', dto, { user: principal } as any);

    expect(authorization.assertPageAccess).toHaveBeenCalledWith(
      principal,
      'page-1',
      ['owner', 'editor'],
      'pages:write',
    );
  });

  it('allows human admin PATCH and reports a matching direct-edit capability through live authorization', async () => {
    const prisma = {
      page: { findUnique: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }) },
      space: { findUnique: jest.fn().mockResolvedValue({ id: 'space-1', deletedAt: null }) },
      spaceMember: {
        findUnique: jest.fn().mockResolvedValue({
          role: 'admin',
          space: { deletedAt: null },
        }),
      },
    };
    const authorization = new AuthorizationService(prisma as any);
    const pageService = {
      update: jest.fn().mockResolvedValue({ id: 'page-1', title: 'Updated' }),
      findOne: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1', title: 'Updated' }),
    } as any;
    const controller = new PageController(pageService, authorization, { propose: jest.fn() } as any);
    const principal = { userId: 'admin-1', platformRole: 'user' as const };
    const dto = { title: 'Updated', expectedUpdatedAt: '2026-08-26T00:00:00.000Z' };

    await expect(controller.update('page-1', dto, { user: principal } as any))
      .resolves.toEqual({ id: 'page-1', title: 'Updated' });
    await expect(controller.findOne('page-1', { user: principal } as any))
      .resolves.toMatchObject({ capabilities: { canEdit: true } });
  });
});


describe('PageController platform admin write isolation', () => {
  it.each(['update', 'remove', 'reorderPages'] as const)('rejects nonmember platform admin %s before mutation', async (method) => {
    const prisma = {
      space: { findUnique: jest.fn().mockResolvedValue({ id: 'space-1', deletedAt: null }) },
      spaceMember: { findUnique: jest.fn().mockResolvedValue(null) },
      page: { findUnique: jest.fn().mockResolvedValue({ id: 'page-1', spaceId: 'space-1' }) },
    } as any;
    const pages = { update: jest.fn(), remove: jest.fn(), reorder: jest.fn() } as any;
    const controller = new PageController(pages, new AuthorizationService(prisma), {} as any);
    const request = { user: { userId: 'admin-1', platformRole: 'super_admin' } } as any;
    const action = method === 'reorderPages' ? controller.reorderPages('space-1', { items: [] }, request) : (controller[method] as any)('page-1', {}, request);
    await expect(action).rejects.toMatchObject({ businessCode: 'SPACE_ACCESS_DENIED' });
    expect(pages.update).not.toHaveBeenCalled();
    expect(pages.remove).not.toHaveBeenCalled();
    expect(pages.reorder).not.toHaveBeenCalled();
  });
});

describe('PageController.capture', () => {
  it('auto-extracts title, resolves tree revision, and routes Agent capture through review.propose', async () => {
    const pageService = {
      prepareCaptureContext: jest.fn().mockResolvedValue({
        expectedTreeRevision: '14',
        title: 'ESP32 低功耗实战',
      }),
      create: jest.fn(),
    } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'editor' }) } as any;
    const review = {
      propose: jest.fn().mockResolvedValue({
        id: 'cs-1',
        status: 'published',
        autoPublished: true,
      }),
    } as any;
    const controller = new PageController(pageService, authorization, review);
    const principal = { agentId: 'agent-1', userId: 'user-1', platformRole: 'user' as const };

    const result = await controller.capture({
      spaceId: 'space-video',
      content: '好的，我帮你总结了这个视频的内容：\n\n### ESP32 低功耗实战\n\n细节如下...',
      source: 'wechat-channels-yuanbao',
      tags: ['#视频号', '元宝'],
    }, { user: principal } as any);

    expect(authorization.assertSpaceAccess).toHaveBeenCalledWith(
      principal, 'space-video', ['owner', 'editor'], 'pages:write', { requireSpaceMembership: true },
    );
    expect(pageService.prepareCaptureContext).toHaveBeenCalledWith(
      'space-video', null, 'ESP32 低功耗实战',
    );
    expect(review.propose).toHaveBeenCalledWith(
      principal,
      'space-video',
      'Captured page: ESP32 低功耗实战',
      expect.objectContaining({
        type: 'create_page',
        payload: expect.objectContaining({
          title: 'ESP32 低功耗实战',
          folderId: null,
          expectedTreeRevision: '14',
          format: 'markdown',
        }),
      }),
    );
    expect(review.propose.mock.calls[0][3].payload.content).toContain('source: "wechat-channels-yuanbao"');
    expect(review.propose.mock.calls[0][3].payload.content).toContain('  - "视频号"');
    expect(result).toMatchObject({
      id: 'cs-1',
      status: 'published',
      autoPublished: true,
      capturedTitle: 'ESP32 低功耗实战',
    });
    expect(pageService.create).not.toHaveBeenCalled();
  });

  it('creates directly via PageService for human principals', async () => {
    const pageService = {
      prepareCaptureContext: jest.fn().mockResolvedValue({
        expectedTreeRevision: '3',
        title: '人工快捕',
      }),
      create: jest.fn().mockResolvedValue({ id: 'page-9', title: '人工快捕' }),
    } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'owner' }) } as any;
    const review = { propose: jest.fn() } as any;
    const controller = new PageController(pageService, authorization, review);
    const principal = { userId: 'user-1', platformRole: 'user' as const };

    const result = await controller.capture({
      spaceId: 'space-1',
      folderId: 'folder-inbox',
      title: '人工快捕',
      content: '正文内容',
    }, { user: principal } as any);

    expect(pageService.prepareCaptureContext).toHaveBeenCalledWith(
      'space-1', 'folder-inbox', '人工快捕',
    );
    expect(pageService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        spaceId: 'space-1',
        folderId: 'folder-inbox',
        title: '人工快捕',
        expectedTreeRevision: '3',
        format: 'markdown',
      }),
      principal,
    );
    expect(result).toMatchObject({ id: 'page-9', capturedTitle: '人工快捕' });
    expect(review.propose).not.toHaveBeenCalled();
  });

  it('retries automatically when concurrent tree revision or title conflict occurs', async () => {
    const pageService = {
      prepareCaptureContext: jest.fn()
        .mockResolvedValueOnce({ expectedTreeRevision: '5', title: '重复标题' })
        .mockResolvedValueOnce({ expectedTreeRevision: '6', title: '重复标题 (2)' }),
      create: jest.fn(),
    } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'editor' }) } as any;
    const review = {
      propose: jest.fn()
        .mockRejectedValueOnce(new ContentTreeError('CONTENT_TREE_CONFLICT', 'Tree changed'))
        .mockResolvedValueOnce({ id: 'cs-2', status: 'published', autoPublished: true }),
    } as any;
    const controller = new PageController(pageService, authorization, review);
    const principal = { agentId: 'agent-1', userId: 'user-1', platformRole: 'user' as const };

    const result = await controller.capture({
      spaceId: 'space-1',
      title: '重复标题',
      content: '正文内容',
    }, { user: principal } as any);

    expect(pageService.prepareCaptureContext).toHaveBeenCalledTimes(2);
    expect(review.propose).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ id: 'cs-2', capturedTitle: '重复标题 (2)' });
  });

  it('rejects unauthorized callers before reading capture context', async () => {
    const prisma = {
      space: { findUnique: jest.fn().mockResolvedValue({ id: 'space-1', deletedAt: null }) },
      spaceMember: { findUnique: jest.fn().mockResolvedValue(null) },
    } as any;
    const pageService = { prepareCaptureContext: jest.fn(), create: jest.fn() } as any;
    const review = { propose: jest.fn() } as any;
    const controller = new PageController(pageService, new AuthorizationService(prisma), review);

    await expect(controller.capture({
      spaceId: 'space-1',
      content: '未授权尝试',
    }, { user: { userId: 'admin-1', platformRole: 'super_admin' } } as any))
      .rejects.toMatchObject({ businessCode: 'SPACE_ACCESS_DENIED' });

    expect(pageService.prepareCaptureContext).not.toHaveBeenCalled();
    expect(review.propose).not.toHaveBeenCalled();
    expect(pageService.create).not.toHaveBeenCalled();
  });

  it('uploads optional coverImageBase64 as a Space attachment and embeds its canonical path', async () => {
    const jpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
    const pageService = {
      prepareCaptureContext: jest.fn().mockResolvedValue({
        expectedTreeRevision: '10',
        title: 'Vidu S3',
        folderDepth: 1,
      }),
      create: jest.fn(),
    } as any;
    const authorization = { assertSpaceAccess: jest.fn().mockResolvedValue({ role: 'editor' }) } as any;
    const review = {
      propose: jest.fn().mockResolvedValue({ id: 'cs-cover', status: 'published', autoPublished: true }),
    } as any;
    const attachments = {
      uploadCapturedImage: jest.fn().mockResolvedValue({
        id: 'att-1',
        canonicalPath: 'assets/cover-vidu-s3.jpg',
      }),
    } as any;
    const controller = new PageController(pageService, authorization, review, attachments);
    const principal = { agentId: 'agent-1', userId: 'user-1', platformRole: 'user' as const };

    const result = await controller.capture({
      spaceId: 'space-video',
      title: 'Vidu S3',
      author: '每日AI',
      source: 'wechat-channels-yuanbao',
      sourceUrl: 'https://weixin.qq.com/sph/AxM1RmdcUm',
      coverImageBase64: jpegBase64,
      coverImageFilename: 'cover-vidu-s3.jpg',
      content: '视频核心内容总结。',
    }, { user: principal } as any);

    expect(attachments.uploadCapturedImage).toHaveBeenCalledWith(
      'space-video',
      expect.objectContaining({ mimeType: 'image/jpeg', filename: 'cover-vidu-s3.jpg' }),
      principal,
    );
    expect(review.propose.mock.calls[0][3].payload.content).toContain('![视频封面](../assets/cover-vidu-s3.jpg)');
    expect(review.propose.mock.calls[0][3].payload.content).toContain('https://weixin.qq.com/sph/AxM1RmdcUm');
    expect(result).toMatchObject({
      id: 'cs-cover',
      capturedTitle: 'Vidu S3',
      coverPath: 'assets/cover-vidu-s3.jpg',
    });
  });
});
