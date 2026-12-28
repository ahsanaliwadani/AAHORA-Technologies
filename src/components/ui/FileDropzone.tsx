import { AlertCircle, File as FileIcon, Upload, X } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';

export interface FileDropzoneProps {
  accept?: string;
  multiple?: boolean;
  files: File[];
  onFilesSelected: (files: File[]) => void;
  onRemoveFile?: (index: number) => void;
  onClearAll?: () => void;
  title?: string;
  description?: string;
  maxSizeMb?: number;
  className?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileDropzone({
  accept,
  multiple = false,
  files,
  onFilesSelected,
  onRemoveFile,
  onClearAll,
  title = 'Drop files here, or browse',
  description = 'Processed privately in your browser',
  maxSizeMb,
  className = '',
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  const handleIncoming = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setError('');
    const list = Array.from(incoming);
    if (maxSizeMb) {
      const tooLarge = list.find((f) => f.size > maxSizeMb * 1024 * 1024);
      if (tooLarge) {
        setError(`${tooLarge.name} exceeds the ${maxSizeMb} MB limit.`);
        return;
      }
    }
    onFilesSelected(multiple ? list : [list[0]]);
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragging) setDragging(true);
  };

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragging(false);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handleIncoming(e.dataTransfer.files);
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div
        role="button"
        tabIndex={0}
        data-drag={dragging ? 'true' : 'false'}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className="aa-dropzone rounded-xl px-6 py-8 text-center cursor-pointer flex flex-col items-center justify-center gap-2.5"
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => {
            handleIncoming(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center border transition-colors ${
            dragging
              ? 'bg-[var(--aa-primary)]/15 border-[var(--aa-primary)]/40 text-[var(--aa-primary)]'
              : 'bg-[var(--aa-bg-secondary)] border-[var(--aa-border)] text-[var(--aa-muted)]'
          }`}
        >
          <Upload className="w-4.5 h-4.5" />
        </div>
        <div className="space-y-0.5">
          <div className="text-sm font-medium text-[var(--aa-text)]">
            {dragging ? 'Release to add files' : title}
          </div>
          <div className="text-xs text-[var(--aa-muted)]">
            {description}
            {accept ? ` · ${accept}` : ''}
            {maxSizeMb ? ` · Max ${maxSizeMb} MB` : ''}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-300">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {files.length > 0 && (
        <div className="rounded-xl border border-[var(--aa-border)] bg-[var(--aa-surface)] divide-y divide-[var(--aa-border)]">
          <div className="flex items-center justify-between px-3.5 py-2 text-xs text-[var(--aa-muted)]">
            <span className="tabular-nums font-medium">
              {files.length} {files.length === 1 ? 'file' : 'files'} selected ·{' '}
              {formatBytes(files.reduce((sum, f) => sum + f.size, 0))}
            </span>
            {onClearAll && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs text-[var(--aa-subtle)] hover:text-[var(--aa-text)] transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-[var(--aa-border)]">
            {files.map((file, idx) => (
              <div
                key={`${file.name}-${file.size}-${idx}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileIcon className="w-3.5 h-3.5 text-[var(--aa-primary)] shrink-0" />
                  <span className="font-medium text-[var(--aa-text)] truncate">{file.name}</span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-[11px] text-[var(--aa-subtle)] tabular-nums">
                    {formatBytes(file.size)}
                  </span>
                  {onRemoveFile && (
                    <button
                      type="button"
                      onClick={() => onRemoveFile(idx)}
                      aria-label={`Remove ${file.name}`}
                      className="p-1 rounded text-[var(--aa-subtle)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
