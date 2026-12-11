import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ImagePlus,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import {
  AVATAR_PRESETS,
  UserAvatar,
  getAvatarPreset,
  isSafeAvatarImageUrl,
  userInitials,
} from '../../components/UserAvatar';
import {
  AVATAR_VIEWPORT_SIZE,
  clampCropOffset,
  computeCropMetrics,
  renderCroppedAvatarDataUrl,
  validateAvatarFile,
} from './avatarCrop';

export interface AvatarEditorModalProps {
  name?: string | null;
  email?: string | null;
  currentAvatarUrl?: string | null;
  zh: boolean;
  onSave: (avatarUrl: string | null) => Promise<void>;
  onClose: () => void;
}

type EditorTab = 'upload' | 'preset';

export const AvatarEditorModal: React.FC<AvatarEditorModalProps> = ({
  name,
  email,
  currentAvatarUrl,
  zh,
  onSave,
  onClose,
}) => {
  const initialTab: EditorTab = getAvatarPreset(currentAvatarUrl) ? 'preset' : 'upload';
  const [activeTab, setActiveTab] = useState<EditorTab>(initialTab);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(
    getAvatarPreset(currentAvatarUrl)?.value ?? null,
  );
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const dragOriginRef = useRef<{ pointerX: number; pointerY: number; startX: number; startY: number } | null>(null);

  const metrics = naturalSize
    ? computeCropMetrics(naturalSize.width, naturalSize.height, zoom, AVATAR_VIEWPORT_SIZE)
    : null;

  useEffect(() => {
    if (!metrics) return;
    setOffset((prev) => {
      const clamped = clampCropOffset(prev, metrics);
      return clamped.x === prev.x && clamped.y === prev.y ? prev : clamped;
    });
  }, [metrics?.maxOffsetX, metrics?.maxOffsetY]);

  const loadFile = (file: File) => {
    const validationError = validateAvatarFile(file, zh);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        setError(zh ? '读取图片失败，请重试' : 'Failed to read the selected image');
        return;
      }
      setSourceDataUrl(result);
      setNaturalSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setActiveTab('upload');
    };
    reader.onerror = () => {
      setError(zh ? '读取图片失败，请重试' : 'Failed to read the selected image');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) loadFile(file);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDropActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!metrics) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
    dragOriginRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      startX: offset.x,
      startY: offset.y,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOriginRef.current || !metrics) return;
    const dx = event.clientX - dragOriginRef.current.pointerX;
    const dy = event.clientY - dragOriginRef.current.pointerY;
    setOffset(
      clampCropOffset(
        {
          x: dragOriginRef.current.startX + dx,
          y: dragOriginRef.current.startY + dy,
        },
        metrics,
      ),
    );
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setDragging(false);
    dragOriginRef.current = null;
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      if (activeTab === 'upload') {
        if (!sourceDataUrl || !imageRef.current || !naturalSize) {
          setError(zh ? '请先选择要上传的图片' : 'Please select an image to upload');
          setSaving(false);
          return;
        }
        const encoded = renderCroppedAvatarDataUrl(imageRef.current, zoom, offset);
        await onSave(encoded);
      } else {
        await onSave(selectedPreset);
      }
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message
          || err?.message
          || (zh ? '保存头像失败，请重试' : 'Failed to save avatar'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(null);
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message
          || err?.message
          || (zh ? '恢复默认头像失败' : 'Failed to reset avatar'),
      );
    } finally {
      setSaving(false);
    }
  };

  const canSave = activeTab === 'upload'
    ? Boolean(sourceDataUrl && naturalSize)
    : selectedPreset !== (currentAvatarUrl ?? null);

  return (
    <ModalDialog
      labelledBy="avatar-editor-title"
      closeDisabled={saving}
      onRequestClose={onClose}
      className="w-full max-w-lg overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
        <div>
          <h2 id="avatar-editor-title" className="text-base font-semibold text-gray-900">
            {zh ? '修改头像' : 'Edit avatar'}
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {zh ? '上传本地图片裁剪，或选择一组预设风格' : 'Upload and crop a photo, or choose a preset color theme'}
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={onClose}
          aria-label={zh ? '关闭' : 'Close'}
          className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
        >
          <X size={18} />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="flex border-b border-gray-100 bg-gray-50/60 px-6 pt-2.5 gap-2">
        <button
          type="button"
          onClick={() => { setActiveTab('upload'); setError(null); }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
            activeTab === 'upload'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <ImagePlus size={14} />
          <span>{zh ? '上传图片' : 'Upload photo'}</span>
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('preset'); setError(null); }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
            activeTab === 'preset'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Palette size={14} />
          <span>{zh ? '预设风格' : 'Preset styles'}</span>
        </button>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5">
        {error ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <AlertTriangle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileChange}
          data-testid="avatar-file-input"
          className="hidden"
        />

        {activeTab === 'upload' ? (
          sourceDataUrl ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center">
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ width: AVATAR_VIEWPORT_SIZE, height: AVATAR_VIEWPORT_SIZE }}
                  className={`relative overflow-hidden rounded-2xl border border-gray-200 bg-slate-900/5 select-none touch-none ${
                    dragging ? 'cursor-grabbing' : 'cursor-grab'
                  }`}
                >
                  <img
                    ref={imageRef}
                    src={sourceDataUrl}
                    alt={zh ? '待裁剪头像预览' : 'Avatar crop preview'}
                    draggable={false}
                    onLoad={(event) => {
                      const target = event.currentTarget;
                      setNaturalSize({
                        width: target.naturalWidth || 256,
                        height: target.naturalHeight || 256,
                      });
                    }}
                    onError={() => {
                      setSourceDataUrl(null);
                      setNaturalSize(null);
                      setError(zh ? '无法解析该图片文件，请更换其他图片' : 'Could not decode this image file');
                    }}
                    style={
                      metrics
                        ? {
                            width: metrics.displayWidth,
                            height: metrics.displayHeight,
                            maxWidth: 'none',
                            left: '50%',
                            top: '50%',
                            transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                          }
                        : { width: '100%', height: '100%', objectFit: 'cover' }
                    }
                    className="pointer-events-none absolute"
                  />
                  {/* Circular Crop Guide */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/90"
                    style={{ boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.45)' }}
                  />
                </div>
                <p className="mt-2.5 text-xs text-gray-500">
                  {zh ? '拖动图片调整位置，使用下方滑块缩放，保存时将自动压缩为 256×256 头像' : 'Drag to reposition and zoom below. Saved as a 256×256 square avatar.'}
                </p>
              </div>

              {/* Zoom Slider + Quick Actions */}
              <div className="flex items-center gap-3 rounded-xl border border-gray-200/80 bg-gray-50/70 px-4 py-2.5">
                <ZoomOut size={15} className="shrink-0 text-gray-500" />
                <input
                  type="range"
                  aria-label={zh ? '缩放比例' : 'Zoom'}
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(event) => setZoom(Number(event.target.value))}
                  className="flex-1 accent-blue-600"
                />
                <ZoomIn size={15} className="shrink-0 text-gray-500" />
                <span className="w-11 text-right text-xs font-medium text-gray-600 tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
                >
                  <RotateCcw size={13} />
                  {zh ? '重置裁剪' : 'Reset crop'}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-600 hover:border-blue-300 hover:bg-blue-50/40"
                >
                  <Upload size={13} />
                  {zh ? '重新选择图片' : 'Choose another'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-gray-200/80 bg-gray-50/60 p-4">
                <UserAvatar name={name} email={email} avatarUrl={currentAvatarUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900">
                    {zh ? '当前头像预览' : 'Current avatar'}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {isSafeAvatarImageUrl(currentAvatarUrl)
                      ? (zh ? '已设置自定义图片头像，可重新上传替换或恢复默认' : 'Custom image active. Upload a new one or reset to default.')
                      : (zh ? '当前使用首字母头像，上传照片后将同步显示在顶部导航栏与个人主页' : 'Showing initials avatar. Uploads sync to your navbar and profile.')}
                  </p>
                </div>
              </div>

              <div
                onDragOver={(event) => { event.preventDefault(); setDropActive(true); }}
                onDragLeave={() => setDropActive(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition ${
                  dropActive
                    ? 'border-blue-500 bg-blue-50/60'
                    : 'border-gray-200 bg-gray-50/40 hover:border-blue-300 hover:bg-blue-50/20'
                }`}
              >
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Upload size={22} />
                </div>
                <p className="text-sm font-medium text-gray-900">
                  {zh ? '拖拽图片到此处，或点击下方按钮选择' : 'Drop an image here, or browse from your device'}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {zh ? '支持 PNG、JPG、WebP、GIF，单张不超过 10 MB' : 'PNG, JPG, WebP, or GIF up to 10 MB'}
                </p>
                <button
                  type="button"
                  data-modal-autofocus
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-700 transition"
                >
                  <ImagePlus size={14} />
                  {zh ? '选择本地图片' : 'Choose image'}
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-5">
            <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200/80 bg-gray-50/60 py-5">
              <UserAvatar name={name} email={email} avatarUrl={selectedPreset} size="xl" />
              <p className="mt-3 text-xs text-gray-500">
                {selectedPreset
                  ? (zh
                      ? `已选风格：${AVATAR_PRESETS.find((p) => p.value === selectedPreset)?.labelZh ?? ''}`
                      : `Selected: ${AVATAR_PRESETS.find((p) => p.value === selectedPreset)?.labelEn ?? ''}`)
                  : (zh ? '默认浅蓝首字母头像' : 'Default light blue initials')}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setSelectedPreset(null)}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  selectedPreset === null
                    ? 'border-blue-500 bg-blue-50/50 ring-1 ring-blue-500/20'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                  {selectedPreset === null ? <Check size={14} /> : userInitials(name, email)}
                </span>
                <span className="truncate text-xs font-medium text-gray-700">
                  {zh ? '默认浅蓝' : 'Default'}
                </span>
              </button>

              {AVATAR_PRESETS.map((preset) => {
                const active = selectedPreset === preset.value;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedPreset(preset.value)}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-blue-500 bg-blue-50/50 ring-1 ring-blue-500/20'
                        : 'border-gray-200 bg-white hover:border-gray-300'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${preset.className}`}
                    >
                      {active ? <Check size={14} /> : userInitials(name, email)}
                    </span>
                    <span className="truncate text-xs font-medium text-gray-700">
                      {zh ? preset.labelZh : preset.labelEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/70 px-6 py-3.5">
        <div>
          {currentAvatarUrl ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 transition"
            >
              <Trash2 size={13} />
              {zh ? '恢复默认首字母' : 'Reset to initials'}
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {zh ? '取消' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={saving || !canSave}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 transition"
          >
            <Check size={14} />
            {saving ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存头像' : 'Save avatar')}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
