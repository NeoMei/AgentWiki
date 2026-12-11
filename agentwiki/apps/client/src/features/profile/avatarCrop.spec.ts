import { describe, expect, it, vi } from 'vitest';
import {
  AVATAR_MAX_FILE_BYTES,
  clampCropOffset,
  computeCropMetrics,
  renderCroppedAvatarDataUrl,
  validateAvatarFile,
} from './avatarCrop';

describe('avatarCrop utilities', () => {
  it('validates allowed raster image types and size limits', () => {
    const png = new File([new Uint8Array([1, 2, 3])], 'avatar.png', { type: 'image/png' });
    const svg = new File(['<svg/>'], 'evil.svg', { type: 'image/svg+xml' });
    const empty = new File([], 'empty.png', { type: 'image/png' });
    const huge = { type: 'image/jpeg', size: AVATAR_MAX_FILE_BYTES + 1 } as File;

    expect(validateAvatarFile(png, true)).toBeNull();
    expect(validateAvatarFile(svg, true)).toContain('PNG');
    expect(validateAvatarFile(empty, false)).toContain('empty');
    expect(validateAvatarFile(huge, true)).toContain('10 MB');
  });

  it('computes cover crop metrics and clamps pan offsets within bounds', () => {
    const metrics = computeCropMetrics(800, 400, 1.5, 224);
    expect(metrics.displayHeight).toBeCloseTo(336);
    expect(metrics.displayWidth).toBeCloseTo(672);
    expect(metrics.maxOffsetX).toBeCloseTo(224);
    expect(metrics.maxOffsetY).toBeCloseTo(56);

    const clamped = clampCropOffset({ x: 500, y: -200 }, metrics);
    expect(clamped.x).toBeCloseTo(224);
    expect(clamped.y).toBeCloseTo(-56);
    expect(clampCropOffset({ x: 10, y: -20 }, metrics)).toEqual({ x: 10, y: -20 });
  });

  it('encodes cropped canvas output as a safe WebP or JPEG data URL', () => {
    const drawImage = vi.fn();
    const clearRect = vi.fn();
    const fillRect = vi.fn();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({
        clearRect,
        fillRect,
        drawImage,
        fillStyle: '',
        imageSmoothingEnabled: false,
        imageSmoothingQuality: 'low',
      })),
      toDataURL: vi.fn((type: string) =>
        type === 'image/webp'
          ? 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4'
          : 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      ),
    } as unknown as HTMLCanvasElement;

    const createElementSpy = vi.spyOn(document, 'createElement').mockReturnValueOnce(fakeCanvas);
    try {
      const fakeImage = { naturalWidth: 600, naturalHeight: 400 } as HTMLImageElement;
      const output = renderCroppedAvatarDataUrl(fakeImage, 1.5, { x: 20, y: -10 });
      expect(output).toBe('data:image/webp;base64,UklGRhIAAABXRUJQVlA4');
      expect(fakeCanvas.width).toBe(256);
      expect(fakeCanvas.height).toBe(256);
      expect(drawImage).toHaveBeenCalledTimes(1);
    } finally {
      createElementSpy.mockRestore();
    }
  });
});
