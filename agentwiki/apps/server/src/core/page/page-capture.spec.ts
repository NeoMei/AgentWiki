import { NotFoundException } from '@nestjs/common';
import { PageService } from './page.service';
import {
  decodeCaptureCoverImage,
  disambiguateCaptureTitle,
  extractCaptureTitle,
  formatCapturedMarkdown,
} from './page-capture';

describe('extractCaptureTitle', () => {
  const fixedNow = new Date('2026-12-16T13:50:00.000Z');

  it('uses explicit title when provided and trims control/extra whitespace', () => {
    expect(
      extractCaptureTitle('任意正文', {
        explicitTitle: '  我的\t自定义标题  ',
        now: fixedNow,
      }),
    ).toBe('我的 自定义标题');
  });

  it('ignores blank explicit title and falls back to content extraction', () => {
    expect(
      extractCaptureTitle('# 为什么普通人很难靠副业赚到钱\n\n正文内容', {
        explicitTitle: '   \n\t ',
        now: fixedNow,
      }),
    ).toBe('为什么普通人很难靠副业赚到钱');
  });

  it('extracts title from existing YAML frontmatter when present', () => {
    const md = '---\ntitle: "视频号复盘笔记"\ntags:\n  - AI\n---\n\n正文第一行';
    expect(extractCaptureTitle(md, { now: fixedNow })).toBe('视频号复盘笔记');
  });

  it('skips generic Yuanbao / AI lead-in lines and picks the real subject line', () => {
    const yuanbaoReply = [
      '好的，我帮你总结了这个视频的核心内容：',
      '',
      '### 核心观点总结',
      '📌 主题：**ESP32 低功耗实战的 3 个关键坑**',
      '- 第一点：深度睡眠前要关闭外设电源',
    ].join('\n');

    expect(
      extractCaptureTitle(yuanbaoReply, {
        source: 'wechat-channels-yuanbao',
        now: fixedNow,
      }),
    ).toBe('ESP32 低功耗实战的 3 个关键坑');
  });

  it('strips bracketed/labeled prefixes and markdown link formatting', () => {
    expect(
      extractCaptureTitle('【视频总结】[Obsidian 同步最佳实践](https://example.com)', {
        now: fixedNow,
      }),
    ).toBe('Obsidian 同步最佳实践');
  });

  it('truncates long first paragraph at first sentence boundary without splitting emojis', () => {
    const longParagraph =
      '这段视频非常详细地拆解了个人知识库从采集到复盘的完整闭环，核心秘诀在于降低移动端输入摩擦力。第二句补充了具体的工具对比和踩坑细节。';
    expect(extractCaptureTitle(longParagraph, { now: fixedNow })).toBe(
      '这段视频非常详细地拆解了个人知识库从采集到复盘的完整闭环，核心秘诀在于降低移动端输入摩擦力',
    );
  });

  it('falls back to timestamped title for URL-only or divider-only content', () => {
    expect(
      extractCaptureTitle('https://channels.weixin.qq.com/test\n---', {
        source: 'wechat-channels-yuanbao',
        now: fixedNow,
      }),
    ).toBe('视频号笔记 2026-12-16 13-50');

    expect(
      extractCaptureTitle('https://example.com/only-link', {
        now: fixedNow,
      }),
    ).toBe('快速笔记 2026-12-16 13-50');
  });
});

describe('disambiguateCaptureTitle', () => {
  it('returns base title when no sibling collides', () => {
    expect(disambiguateCaptureTitle('ESP32 笔记', ['其他笔记'])).toBe('ESP32 笔记');
  });

  it('appends incrementing numeric suffix on case-insensitive collision', () => {
    expect(
      disambiguateCaptureTitle('ESP32 笔记', ['esp32 笔记', 'ESP32 笔记 (2)']),
    ).toBe('ESP32 笔记 (3)');
  });

  it('clamps length within 200 characters even when appending a suffix', () => {
    const longTitle = 'A'.repeat(200);
    const resolved = disambiguateCaptureTitle(longTitle, [longTitle]);
    expect(Array.from(resolved).length).toBeLessThanOrEqual(200);
    expect(resolved.endsWith(' (2)')).toBe(true);
  });
});

describe('formatCapturedMarkdown', () => {
  const fixedNow = new Date('2026-12-16T13:50:00.000Z');

  it('prepends Obsidian-compatible YAML frontmatter with normalized deduplicated tags', () => {
    const output = formatCapturedMarkdown('核心结论：一定要降低摩擦。', {
      source: 'wechat-channels-yuanbao',
      author: '每日AI',
      sourceUrl: 'https://weixin.qq.com/sph/AxM1RmdcUm',
      coverCanonicalPath: 'assets/cover-vidu-s3.jpg',
      folderDepth: 1,
      tags: ['#视频号', '元宝', '视频号', '  #AI笔记  '],
      capturedAt: fixedNow,
    });

    expect(output).toBe([
      '---',
      'captured_at: "2026-12-16T13:50:00.000Z"',
      'source: "wechat-channels-yuanbao"',
      'author: "每日AI"',
      'source_url: "https://weixin.qq.com/sph/AxM1RmdcUm"',
      'cover: "assets/cover-vidu-s3.jpg"',
      'tags:',
      '  - "视频号"',
      '  - "元宝"',
      '  - "AI笔记"',
      '---',
      '',
      '![视频封面](../assets/cover-vidu-s3.jpg)',
      '',
      '> **视频号作者**：每日AI',
      '> **原视频链接**：[打开原视频](https://weixin.qq.com/sph/AxM1RmdcUm)',
      '',
      '核心结论：一定要降低摩擦。',
    ].join('\n'));
  });

  it('preserves existing YAML frontmatter without double-wrapping', () => {
    const existing = '---\ntitle: Existing\n---\n\nHello world';
    expect(
      formatCapturedMarkdown(existing, {
        source: 'wechat-channels-yuanbao',
        capturedAt: fixedNow,
      }),
    ).toBe(existing);
  });
});

describe('PageService.prepareCaptureContext', () => {
  const createService = (prisma: any) =>
    new PageService(
      {} as any,
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

  it('resolves latest contentTreeRevision and disambiguates sibling titles', async () => {
    const prisma = {
      space: { findFirst: jest.fn().mockResolvedValue({ id: 'space-1', contentTreeRevision: 42n }) },
      folder: { findFirst: jest.fn().mockResolvedValue({ id: 'folder-1', path: 'pages/视频号' }) },
      page: { findMany: jest.fn().mockResolvedValue([{ title: '视频号分析' }]) },
    };
    const service = createService(prisma);

    await expect(
      service.prepareCaptureContext('space-1', 'folder-1', '视频号分析'),
    ).resolves.toEqual({
      expectedTreeRevision: '42',
      title: '视频号分析 (2)',
      folderDepth: 2,
    });
  });

  it('throws NotFoundException when Space does not exist', async () => {
    const prisma = {
      space: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = createService(prisma);

    await expect(service.prepareCaptureContext('missing', null, '标题')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('throws FOLDER_NOT_FOUND when target folderId is missing or deleted', async () => {
    const prisma = {
      space: { findFirst: jest.fn().mockResolvedValue({ id: 'space-1', contentTreeRevision: 1n }) },
      folder: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = createService(prisma);

    await expect(
      service.prepareCaptureContext('space-1', 'missing-folder', '标题'),
    ).rejects.toMatchObject({ businessCode: 'FOLDER_NOT_FOUND' });
  });
});

describe('decodeCaptureCoverImage', () => {
  it('decodes raw JPEG base64 and infers mimeType and safe filename', () => {
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const decoded = decodeCaptureCoverImage(jpegBytes.toString('base64'), {
      title: 'Vidu S3：测试',
    });
    expect(decoded.mimeType).toBe('image/jpeg');
    expect(decoded.buffer.equals(jpegBytes)).toBe(true);
    expect(decoded.filename).toMatch(/^cover-.*\.jpg$/);
  });

  it('accepts data URI prefix and rejects invalid base64', () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const decoded = decodeCaptureCoverImage(`data:image/png;base64,${pngBytes.toString('base64')}`);
    expect(decoded.mimeType).toBe('image/png');
    expect(() => decodeCaptureCoverImage('not valid base64!!!')).toThrow();
  });
});
