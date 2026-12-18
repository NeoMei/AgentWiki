const MAX_AUTO_TITLE_LENGTH = 60;
const MAX_PAGE_TITLE_LENGTH = 200;

const GENERIC_AI_LEAD_IN_PATTERNS: readonly RegExp[] = [
  /^(?:好的|好呀|没问题|当然|收到|明白)[，,。！!：:\s]*(?:我来|我帮你|帮你|为您|为你|下面|以下|这是).*$/u,
  /^(?:以下是|这是|下面(?:是|为你|为您)|为您整理|为你整理|根据(?:这个|该|上述)?视频(?:内容)?).{0,24}(?:总结|摘要|核心|内容|要点|分析|文案|如下)[：:\s]*$/u,
  /^(?:视频(?:核心)?(?:内容)?(?:总结|摘要|分析|要点)|核心(?:观点|内容|要点)?(?:总结|摘要)?|内容(?:总结|摘要|概览)|主要内容|一句话总结)[：:\s]*$/u,
  /^(?:here(?:'s| is)|sure[,!]?|below is).{0,40}(?:summary|analysis|notes|key points)[:\s]*$/iu,
];

const LABEL_PREFIX_PATTERN =
  /^(?:【[^】]{1,12}】|\[[^\]]{1,12}\])\s*(?=\S)|^(?:(?:视频)?(?:标题|主题|核心主题|核心观点|核心总结|一句话总结|摘要|总结|重点)|title|topic|summary)\s*[：:]\s*(?=\S)/iu;

const DECORATIVE_PREFIX_PATTERN =
  /^(?:(?:\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic})*\ufe0f?|[\u2600-\u27bf•·▪▫▸▹►▻◆◇■□●○★☆➤➣➔→⇒]\ufe0f?)\s*)+/u;

const TRAILING_PUNCTUATION_PATTERN = /[：:。，,；;—\-·\s]+$/u;

function truncateCodePoints(input: string, maxLength: number): string {
  const chars = Array.from(input);
  if (chars.length <= maxLength) return input;
  return chars.slice(0, maxLength).join('').trimEnd();
}

function sanitizeSingleLine(input: string): string {
  return input
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function parseFrontmatter(normalizedContent: string): {
  frontmatter: string | null;
  body: string;
} {
  if (!normalizedContent.startsWith('---\n') && normalizedContent !== '---') {
    return { frontmatter: null, body: normalizedContent };
  }
  const match = normalizedContent.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/u);
  if (!match) {
    return { frontmatter: null, body: normalizedContent };
  }
  return { frontmatter: match[1], body: match[2] };
}

function extractTitleFromFrontmatter(frontmatter: string): string | null {
  for (const line of frontmatter.split('\n')) {
    const match = line.match(/^\s*title\s*:\s*(.+?)\s*$/iu);
    if (!match) continue;
    let raw = match[1].trim();
    if (
      (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2)
      || (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
    ) {
      raw = raw.slice(1, -1);
    }
    const cleaned = sanitizeSingleLine(raw);
    if (cleaned) return truncateCodePoints(cleaned, MAX_PAGE_TITLE_LENGTH);
  }
  return null;
}

function stripMarkdownSyntax(line: string): string {
  let result = line.trim();
  // Strip heading, blockquote, and list markers repeatedly (e.g. "> - **foo**")
  for (let i = 0; i < 4; i++) {
    const next = result
      .replace(/^#{1,6}\s+/u, '')
      .replace(/^>+\s*/u, '')
      .replace(/^[-*+]\s+(?:\[[ xX]\]\s+)?/u, '')
      .replace(/^\d+[.)、]\s+/u, '')
      .trim();
    if (next === result) break;
    result = next;
  }
  // Convert markdown links [label](url) to label
  result = result.replace(/!?\[([^\]]+)\]\([^)]*\)/gu, '$1');
  // Remove inline code / bold / italic / strikethrough wrappers
  result = result
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/\*\*([^*]+)\*\*/gu, '$1')
    .replace(/__([^_]+)__/gu, '$1')
    .replace(/~~([^~]+)~~/gu, '$1')
    .replace(/\*([^*]+)\*/gu, '$1');
  return sanitizeSingleLine(result);
}

function isPureUrlLine(line: string): boolean {
  return /^https?:\/\/\S+$/iu.test(line.trim());
}

function isDecorativeDivider(line: string): boolean {
  return /^(?:[-*_~=#─━═·•]{3,}|```.*)$/u.test(line.trim());
}

function extractFirstSentence(line: string): string {
  const chars = Array.from(line);
  if (chars.length <= MAX_AUTO_TITLE_LENGTH) {
    return line.replace(TRAILING_PUNCTUATION_PATTERN, '').trim();
  }
  // Prefer natural sentence boundary after at least 10 chars
  const boundaryMatch = line.match(/^(.{10,60}?)(?:[。！？；]|(?:\.|!|\?)(?:\s|$))/u);
  if (boundaryMatch && boundaryMatch[1]) {
    return boundaryMatch[1].replace(TRAILING_PUNCTUATION_PATTERN, '').trim();
  }
  return truncateCodePoints(line, MAX_AUTO_TITLE_LENGTH)
    .replace(TRAILING_PUNCTUATION_PATTERN, '')
    .trim();
}

function formatFallbackTimestamp(now: Date): string {
  const iso = now.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ
  return `${iso.slice(0, 10)} ${iso.slice(11, 16).replace(':', '-')}`;
}

export function extractCaptureTitle(
  content: string,
  options?: { explicitTitle?: string; source?: string; now?: Date },
): string {
  const explicit = options?.explicitTitle ? sanitizeSingleLine(options.explicitTitle) : '';
  if (explicit) {
    return truncateCodePoints(explicit, MAX_PAGE_TITLE_LENGTH);
  }

  const normalized = content.replace(/\r\n?/g, '\n');
  const { frontmatter, body } = parseFrontmatter(normalized);
  if (frontmatter) {
    const fmTitle = extractTitleFromFrontmatter(frontmatter);
    if (fmTitle) return fmTitle;
  }

  let insideCodeBlock = false;
  for (const rawLine of body.split('\n')) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      insideCodeBlock = !insideCodeBlock;
      continue;
    }
    if (insideCodeBlock || !trimmed || isDecorativeDivider(trimmed) || isPureUrlLine(trimmed)) {
      continue;
    }

    const stripped = stripMarkdownSyntax(trimmed);
    if (!stripped || isPureUrlLine(stripped)) continue;

    const withoutEmoji = stripped.replace(DECORATIVE_PREFIX_PATTERN, '').trim();
    const candidateBase = withoutEmoji || stripped;

    if (GENERIC_AI_LEAD_IN_PATTERNS.some((pattern) => pattern.test(candidateBase))) {
      continue;
    }

    const withoutLabel = candidateBase.replace(LABEL_PREFIX_PATTERN, '').trim();
    const candidate = withoutLabel || candidateBase;
    const finalTitle = extractFirstSentence(candidate);
    if (finalTitle) {
      return truncateCodePoints(finalTitle, MAX_AUTO_TITLE_LENGTH);
    }
  }

  const now = options?.now ?? new Date();
  const sourceLower = (options?.source ?? '').toLowerCase();
  const prefix = /(?:wechat|video|channel|yuanbao|视频号|元宝)/u.test(sourceLower)
    ? '视频号笔记'
    : '快速笔记';
  return `${prefix} ${formatFallbackTimestamp(now)}`;
}

function normalizeTitleKey(title: string): string {
  return title.normalize('NFC').toLocaleLowerCase();
}

export function disambiguateCaptureTitle(
  baseTitle: string,
  existingTitles: Iterable<string>,
  now: Date = new Date(),
): string {
  const normalizedBase = truncateCodePoints(sanitizeSingleLine(baseTitle), MAX_PAGE_TITLE_LENGTH);
  const existingKeys = new Set<string>();
  for (const title of existingTitles) {
    existingKeys.add(normalizeTitleKey(title));
  }
  if (!existingKeys.has(normalizeTitleKey(normalizedBase))) {
    return normalizedBase;
  }

  for (let index = 2; index <= 99; index++) {
    const suffix = ` (${index})`;
    const candidate = `${truncateCodePoints(normalizedBase, MAX_PAGE_TITLE_LENGTH - suffix.length)}${suffix}`;
    if (!existingKeys.has(normalizeTitleKey(candidate))) {
      return candidate;
    }
  }

  const fallbackSuffix = ` (${formatFallbackTimestamp(now)})`;
  return `${truncateCodePoints(normalizedBase, MAX_PAGE_TITLE_LENGTH - fallbackSuffix.length)}${fallbackSuffix}`;
}

function yamlQuotedString(value: string): string {
  return JSON.stringify(sanitizeSingleLine(value));
}

function normalizeTags(tags?: string[]): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const cleaned = sanitizeSingleLine(raw).replace(/^#+/u, '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export interface DecodedCoverImage {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  filename: string;
}

function inferImageMimeFromBytes(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8
    && buffer[0] === 0x89
    && buffer[1] === 0x50
    && buffer[2] === 0x4e
    && buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12
    && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function safeCoverFilename(title: string, mimeType: string, explicitFilename?: string): string {
  const ext = MIME_TO_EXTENSION[mimeType] ?? '.jpg';
  const raw = explicitFilename ? sanitizeSingleLine(explicitFilename) : '';
  if (raw) {
    const cleaned = raw.replace(/[<>:"/\\|?*]+/gu, '-').replace(/^\.+|[ .]+$/gu, '');
    if (cleaned) {
      return /\.(?:jpe?g|png|webp)$/iu.test(cleaned) ? cleaned : `${cleaned}${ext}`;
    }
  }
  const stem = sanitizeSingleLine(title)
    .replace(/[<>:"/\\|?*\s]+/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 48);
  return `cover-${stem || 'video'}${ext}`;
}

export function decodeCaptureCoverImage(
  rawBase64: string,
  options?: {
    mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
    filename?: string;
    title?: string;
  },
): DecodedCoverImage {
  let payload = rawBase64.trim();
  let declaredMime = options?.mimeType;
  const dataUriMatch = payload.match(/^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/iu);
  if (dataUriMatch) {
    declaredMime = declaredMime ?? (dataUriMatch[1].toLowerCase() as 'image/jpeg' | 'image/png' | 'image/webp');
    payload = dataUriMatch[2];
  }
  const compact = payload.replace(/\s+/gu, '');
  if (!compact || !/^[A-Za-z0-9+/]*={0,2}$/u.test(compact)) {
    throw new Error('coverImageBase64 must be valid base64');
  }
  const buffer = Buffer.from(compact, 'base64');
  if (buffer.length === 0) {
    throw new Error('coverImageBase64 decoded to empty buffer');
  }
  const detectedMime = inferImageMimeFromBytes(buffer);
  const mimeType = declaredMime ?? detectedMime;
  if (!mimeType) {
    throw new Error('Unsupported cover image format; use JPEG, PNG, or WebP');
  }
  return {
    buffer,
    mimeType,
    filename: safeCoverFilename(options?.title ?? 'capture', mimeType, options?.filename),
  };
}

export function formatCapturedMarkdown(
  content: string,
  options?: {
    source?: string;
    author?: string;
    sourceUrl?: string;
    coverCanonicalPath?: string;
    folderDepth?: number;
    tags?: string[];
    capturedAt?: Date;
  },
): string {
  const normalized = content.replace(/\r\n?/g, '\n');
  const { frontmatter } = parseFrontmatter(normalized);
  if (frontmatter !== null) {
    return normalized;
  }

  const capturedAt = (options?.capturedAt ?? new Date()).toISOString();
  const source = options?.source ? sanitizeSingleLine(options.source) : '';
  const author = options?.author ? sanitizeSingleLine(options.author) : '';
  const sourceUrl = options?.sourceUrl ? sanitizeSingleLine(options.sourceUrl) : '';
  const coverCanonicalPath = options?.coverCanonicalPath ? sanitizeSingleLine(options.coverCanonicalPath) : '';
  const tags = normalizeTags(options?.tags);

  const lines: string[] = ['---', `captured_at: ${yamlQuotedString(capturedAt)}`];
  if (source) {
    lines.push(`source: ${yamlQuotedString(source)}`);
  }
  if (author) {
    lines.push(`author: ${yamlQuotedString(author)}`);
  }
  if (sourceUrl) {
    lines.push(`source_url: ${yamlQuotedString(sourceUrl)}`);
  }
  if (coverCanonicalPath) {
    lines.push(`cover: ${yamlQuotedString(coverCanonicalPath)}`);
  }
  if (tags.length > 0) {
    lines.push('tags:');
    for (const tag of tags) {
      lines.push(`  - ${yamlQuotedString(tag)}`);
    }
  }
  lines.push('---', '');

  const bodyBlocks: string[] = [];
  if (coverCanonicalPath) {
    const depth = Math.max(1, options?.folderDepth ?? 1);
    const prefix = '../'.repeat(depth);
    const encodedTarget = coverCanonicalPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    bodyBlocks.push(`![视频封面](${prefix}${encodedTarget})`);
  }

  const metaLines: string[] = [];
  if (author) {
    metaLines.push(`> **视频号作者**：${author}`);
  }
  if (sourceUrl) {
    metaLines.push(`> **原视频链接**：[打开原视频](${sourceUrl})`);
  }
  if (metaLines.length > 0) {
    bodyBlocks.push(metaLines.join('\n'));
  }

  bodyBlocks.push(normalized.trimStart());
  return `${lines.join('\n')}\n${bodyBlocks.join('\n\n')}`;
}
