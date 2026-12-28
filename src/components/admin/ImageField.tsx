import { useRef, useState } from 'react';
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { safePublicImage } from '../SiteOverlays';

const MAX_IMAGE_BYTES = 600 * 1024; // 600KB binary (~800KB base64, under server 950KB cap)
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);

interface ImageFieldProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  helperText?: string;
  onError?: (msg: string) => void;
}

export function ImageField({
  label,
  value,
  onChange,
  placeholder = 'https://... or upload PNG/JPG/WebP',
  helperText = 'Paste an https:// URL, site path (/assets/...), or upload an image (max 600 KB).',
  onError,
}: ImageFieldProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState('');

  const previewSrc = safePublicImage(value);

  const handleFile = (file: File | undefined) => {
    setLocalError('');
    if (!file) return;
    if (!ALLOWED_MIME.has(file.type.toLowerCase())) {
      const msg = 'Only PNG, JPEG, WebP, or GIF images are supported.';
      setLocalError(msg);
      onError?.(msg);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      const msg = `Image is ${(file.size / 1024).toFixed(0)} KB. Please keep uploads under 600 KB.`;
      setLocalError(msg);
      onError?.(msg);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (safePublicImage(result)) {
        onChange(result);
      } else {
        const msg = 'Unable to read image data safely.';
        setLocalError(msg);
        onError?.(msg);
      }
    };
    reader.onerror = () => {
      const msg = 'Failed to read selected file.';
      setLocalError(msg);
      onError?.(msg);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="font-medium" style={{ color: 'var(--cc-muted)' }}>
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="cc-btn-secondary inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg text-[11px] font-medium cursor-pointer"
          >
            <Upload className="w-3 h-3" /> Upload
          </button>
          {value && (
            <button
              type="button"
              onClick={() => {
                setLocalError('');
                onChange('');
              }}
              className="cc-btn-danger inline-flex items-center gap-1 px-2 h-7 rounded-lg text-[11px] font-medium cursor-pointer"
              title="Remove image"
            >
              <Trash2 className="w-3 h-3" /> Clear
            </button>
          )}
        </div>
      </div>

      <input
        value={value.startsWith('data:image/') ? '' : value}
        onChange={(e) => {
          setLocalError('');
          onChange(e.target.value);
        }}
        placeholder={value.startsWith('data:image/') ? 'Uploaded local image attached (paste URL to replace)' : placeholder}
        className="cc-input w-full h-9 px-3 rounded-xl font-mono text-xs"
      />

      {localError && <div className="text-[11px] text-red-400">{localError}</div>}
      {!localError && helperText && (
        <div className="text-[10px]" style={{ color: 'var(--cc-muted)' }}>
          {helperText}
        </div>
      )}

      {previewSrc ? (
        <div className="relative rounded-xl overflow-hidden border h-28 bg-black/20" style={{ borderColor: 'var(--cc-border)' }}>
          <img src={previewSrc} alt="Preview" className="w-full h-full object-cover" />
          <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-[10px] font-mono text-white/90 inline-flex items-center gap-1">
            <ImageIcon className="w-3 h-3" />
            {value.startsWith('data:image/') ? 'Uploaded image' : 'URL image'}
          </div>
        </div>
      ) : null}
    </div>
  );
}
