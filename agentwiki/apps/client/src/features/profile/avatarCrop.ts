import { isSafeAvatarImageUrl } from '../../components/UserAvatar';

export const AVATAR_VIEWPORT_SIZE = 224;
export const AVATAR_OUTPUT_SIZE = 256;
export const AVATAR_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const AVATAR_MAX_DATA_URL_CHARS = 195_000;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export interface AvatarCropMetrics {
  displayWidth: number;
  displayHeight: number;
  maxOffsetX: number;
  maxOffsetY: number;
}

export function validateAvatarFile(file: File, zh: boolean): string | null {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return zh
      ? '仅支持 PNG、JPG、WebP 或 GIF 格式的图片'
      : 'Please choose a PNG, JPG, WebP, or GIF image';
  }
  if (file.size <= 0) {
    return zh ? '所选图片为空，请重新选择' : 'Selected image file is empty';
  }
  if (file.size > AVATAR_MAX_FILE_BYTES) {
    return zh ? '图片大小不能超过 10 MB' : 'Image size must be 10 MB or smaller';
  }
  return null;
}

export function computeCropMetrics(
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
  viewportSize = AVATAR_VIEWPORT_SIZE,
): AvatarCropMetrics {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const clampedZoom = Math.min(3, Math.max(1, zoom));
  const baseScale = viewportSize / Math.min(safeW, safeH);
  const displayWidth = safeW * baseScale * clampedZoom;
  const displayHeight = safeH * baseScale * clampedZoom;
  return {
    displayWidth,
    displayHeight,
    maxOffsetX: Math.max(0, (displayWidth - viewportSize) / 2),
    maxOffsetY: Math.max(0, (displayHeight - viewportSize) / 2),
  };
}

export function clampCropOffset(
  offset: { x: number; y: number },
  metrics: AvatarCropMetrics,
): { x: number; y: number } {
  return {
    x: Math.max(-metrics.maxOffsetX, Math.min(metrics.maxOffsetX, offset.x)),
    y: Math.max(-metrics.maxOffsetY, Math.min(metrics.maxOffsetY, offset.y)),
  };
}

export function renderCroppedAvatarDataUrl(
  image: HTMLImageElement,
  zoom: number,
  offset: { x: number; y: number },
  viewportSize = AVATAR_VIEWPORT_SIZE,
  outputSize = AVATAR_OUTPUT_SIZE,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable');
  }

  const metrics = computeCropMetrics(image.naturalWidth, image.naturalHeight, zoom, viewportSize);
  const clamped = clampCropOffset(offset, metrics);
  const ratio = outputSize / viewportSize;
  const drawWidth = metrics.displayWidth * ratio;
  const drawHeight = metrics.displayHeight * ratio;
  const drawX = (outputSize - drawWidth) / 2 + clamped.x * ratio;
  const drawY = (outputSize - drawHeight) / 2 + clamped.y * ratio;

  const drawImageOnCanvas = (fillBackground: boolean) => {
    ctx.clearRect(0, 0, outputSize, outputSize);
    if (fillBackground) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputSize, outputSize);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
  };

  // Prefer compact WebP (keeps alpha channel); fall back to JPEG when unsupported or too large.
  drawImageOnCanvas(false);
  for (const quality of [0.86, 0.72]) {
    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp;base64,') && webp.length <= AVATAR_MAX_DATA_URL_CHARS) {
      return webp;
    }
  }

  drawImageOnCanvas(true);
  for (const quality of [0.86, 0.72, 0.56]) {
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    if (isSafeAvatarImageUrl(jpeg) && jpeg.length <= AVATAR_MAX_DATA_URL_CHARS) {
      return jpeg;
    }
  }

  const fallbackPng = canvas.toDataURL('image/png');
  if (isSafeAvatarImageUrl(fallbackPng) && fallbackPng.length <= AVATAR_MAX_DATA_URL_CHARS) {
    return fallbackPng;
  }

  throw new Error('Could not encode avatar within the 200KB limit');
}
