import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { sanitizeImageUrl } from '../../core/adf/sanitize.ts';
import type { IssueAttachment } from '../../core/api/jira.ts';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import { AdsBadge, AdsButton } from './ads/index.ts';

export interface AttachmentGalleryProps {
  attachments: readonly IssueAttachment[];
  issueUrl?: string | null;
  canUpload?: boolean;
  uploading?: boolean;
  onUploadFiles?: (files: FileList) => void;
  labels?: {
    attachments?: string;
    previewImage?: string;
    openInJira?: string;
    closePreview?: string;
    previousImage?: string;
    nextImage?: string;
    previewUnavailable?: string;
    uploadAttachment?: string;
    uploadingAttachment?: string;
  };
}

const IMAGE_MIME_RE = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;

export function resolveImageMimeType(att: IssueAttachment): string | undefined {
  const raw = att.mimeType?.split(';')[0].trim().toLowerCase();
  if (raw && IMAGE_MIME_RE.test(raw)) return raw;
  const extMatch = IMAGE_EXT_RE.exec(att.filename);
  if (!extMatch) return att.mimeType;
  const ext = extMatch[1].toLowerCase();
  return ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
}

const MAX_CACHE_ENTRIES = 40;
const MAX_CACHE_BYTES = 20 * 1024 * 1024;
const MAX_CONCURRENT_IMAGE_FETCHES = 4;

const previewCache = new Map<string, string>();
let previewCacheBytes = 0;

interface FetchResult {
  dataUrl: string | null;
  errorCode?: string;
}

const inFlightImageFetches = new Map<string, Promise<FetchResult>>();
let activeImageFetches = 0;
const imageFetchQueue: Array<() => void> = [];

function runWithImageConcurrency<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeImageFetches += 1;
      task().then(resolve, reject).finally(() => {
        activeImageFetches -= 1;
        const next = imageFetchQueue.shift();
        if (next) next();
      });
    };
    if (activeImageFetches < MAX_CONCURRENT_IMAGE_FETCHES) {
      start();
    } else {
      imageFetchQueue.push(start);
    }
  });
}

function fetchPreviewDeduplicated(url: string, mimeType: string | undefined): Promise<FetchResult> {
  const existing = inFlightImageFetches.get(url);
  if (existing) return existing;

  const promise = runWithImageConcurrency(async () => {
    const res = await sendRuntimeMessage<{ dataUrl: string }>({
      type: 'FETCH_ATTACHMENT_PREVIEW',
      url,
      mimeType,
    });
    if (res.ok && res.data?.dataUrl) {
      setCachedPreview(url, res.data.dataUrl);
      return { dataUrl: res.data.dataUrl };
    }
    return { dataUrl: null, errorCode: res.ok ? undefined : res.error.code };
  }).finally(() => {
    inFlightImageFetches.delete(url);
  });

  inFlightImageFetches.set(url, promise);
  return promise;
}

function setCachedPreview(url: string, dataUrl: string): void {
  const existing = previewCache.get(url);
  if (existing) {
    previewCacheBytes -= existing.length;
    previewCache.delete(url);
  }
  if (dataUrl.length > MAX_CACHE_BYTES) {
    return;
  }
  previewCache.set(url, dataUrl);
  previewCacheBytes += dataUrl.length;
  while (previewCache.size > MAX_CACHE_ENTRIES || previewCacheBytes > MAX_CACHE_BYTES) {
    const oldest = previewCache.keys().next().value;
    if (!oldest) break;
    const oldVal = previewCache.get(oldest);
    if (oldVal) previewCacheBytes -= oldVal.length;
    previewCache.delete(oldest);
  }
}

export function isPreviewableImage(att: IssueAttachment): boolean {
  if (!att.contentUrl && !att.thumbnailUrl) return false;
  if (att.mimeType && IMAGE_MIME_RE.test(att.mimeType.split(';')[0].trim())) {
    return true;
  }
  return IMAGE_EXT_RE.test(att.filename);
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function useAuthenticatedImage(
  primaryUrl: string | undefined,
  fallbackUrl: string | undefined,
  mimeType: string | undefined,
) {
  const effectiveFallback = fallbackUrl && fallbackUrl !== primaryUrl ? fallbackUrl : undefined;
  const cached =
    (primaryUrl ? previewCache.get(primaryUrl) : undefined) ??
    (effectiveFallback ? previewCache.get(effectiveFallback) : undefined);
  const [src, setSrc] = useState<string | null>(cached ?? null);
  const [loading, setLoading] = useState<boolean>(Boolean((primaryUrl || effectiveFallback) && !cached));
  const [failed, setFailed] = useState<boolean>(false);
  const [directFallbackUsed, setDirectFallbackUsed] = useState<boolean>(false);

  useEffect(() => {
    const urls = [primaryUrl, effectiveFallback].filter((u): u is string => Boolean(u));
    if (urls.length === 0) {
      setSrc(null);
      setLoading(false);
      setFailed(true);
      setDirectFallbackUsed(false);
      return;
    }

    for (const candidate of urls) {
      const hit = previewCache.get(candidate);
      if (hit) {
        setSrc(hit);
        setLoading(false);
        setFailed(false);
        setDirectFallbackUsed(false);
        return;
      }
    }

    let cancelled = false;
    setSrc(null);
    setLoading(true);
    setFailed(false);
    setDirectFallbackUsed(false);

    void (async () => {
      let lastErrorCode: string | undefined;
      for (const candidate of urls) {
        const res = await fetchPreviewDeduplicated(candidate, mimeType);
        if (cancelled) return;
        if (res.dataUrl) {
          setSrc(res.dataUrl);
          setFailed(false);
          setLoading(false);
          return;
        }
        lastErrorCode = res.errorCode;
      }

      // Only fall back to direct <img> URL if allowed by sanitizeImageUrl and not a security/auth rejection
      const safeDirectPrimary =
        lastErrorCode !== 'VALIDATION_ERROR' && lastErrorCode !== 'SESSION_EXPIRED'
          ? sanitizeImageUrl(urls[0])
          : null;
      if (!cancelled) {
        if (safeDirectPrimary) {
          setDirectFallbackUsed(true);
          setSrc(safeDirectPrimary);
          setFailed(false);
        } else {
          setSrc(null);
          setFailed(true);
        }
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [primaryUrl, effectiveFallback, mimeType]);

  const handleImgError = () => {
    const safeFallback = effectiveFallback ? sanitizeImageUrl(effectiveFallback) : null;
    if (directFallbackUsed && safeFallback && src !== safeFallback) {
      setSrc(safeFallback);
      return;
    }
    setSrc(null);
    setFailed(true);
  };

  return { dataUrl: src, loading, failed, handleImgError };
}

function ImageThumbnailCard({
  attachment,
  onOpen,
  previewLabel,
}: {
  attachment: IssueAttachment;
  onOpen: () => void;
  previewLabel: string;
}) {
  const thumbUrl = attachment.thumbnailUrl ?? attachment.contentUrl;
  const fallbackUrl = attachment.thumbnailUrl ? attachment.contentUrl : undefined;
  const { dataUrl, loading, failed, handleImgError } = useAuthenticatedImage(
    thumbUrl,
    fallbackUrl,
    resolveImageMimeType(attachment),
  );

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${previewLabel}: ${attachment.filename}`}
      title={`${attachment.filename} (${formatFileSize(attachment.size)})`}
      className="group relative flex flex-col rounded-[4px] border border-[var(--ds-border)] bg-[var(--ds-surface)] overflow-hidden text-left p-0 cursor-pointer transition-colors hover:border-[var(--ds-border-brand,#0c66e4)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
    >
      <div
        className="relative w-full h-[84px] flex items-center justify-center overflow-hidden"
        style={{ backgroundColor: 'var(--ds-surface-sunken)' }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={attachment.filename}
            referrerPolicy="no-referrer"
            onError={handleImgError}
            className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
          />
        ) : loading ? (
          <Loader2
            className="w-4 h-4 animate-spin"
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
        ) : (
          <ImageIcon
            className="w-5 h-5"
            style={{ color: 'var(--ds-icon-subtlest)' }}
            aria-hidden="true"
          />
        )}

        {!loading && !failed && (
          <span
            aria-hidden="true"
            className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 flex items-center justify-center"
            style={{ backgroundColor: 'rgba(9, 30, 66, 0.35)' }}
          >
            <ZoomIn className="w-4 h-4 text-white" />
          </span>
        )}
      </div>

      <div className="px-2 py-1 flex items-center justify-between gap-1.5 min-w-0">
        <span
          className="text-[11px] font-medium truncate"
          style={{ color: 'var(--ds-text)' }}
        >
          {attachment.filename}
        </span>
        <span
          className="text-[10px] shrink-0 tabular-nums"
          style={{ color: 'var(--ds-text-subtlest)' }}
        >
          {formatFileSize(attachment.size)}
        </span>
      </div>
    </button>
  );
}

function ImageLightbox({
  images,
  activeIndex,
  issueUrl,
  onSelectIndex,
  onClose,
  labels,
}: {
  images: readonly IssueAttachment[];
  activeIndex: number;
  issueUrl?: string | null;
  onSelectIndex: (nextIndex: number) => void;
  onClose: () => void;
  labels: Required<NonNullable<AttachmentGalleryProps['labels']>>;
}) {
  const current = images[activeIndex];
  const fullUrl = current?.contentUrl ?? current?.thumbnailUrl;
  const fallbackUrl = current?.contentUrl ? current?.thumbnailUrl : undefined;
  const { dataUrl, loading, failed, handleImgError } = useAuthenticatedImage(
    fullUrl,
    fallbackUrl,
    current ? resolveImageMimeType(current) : undefined,
  );
  const canNavigate = images.length > 1;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    return () => {
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft' && canNavigate) {
        event.preventDefault();
        onSelectIndex((activeIndex - 1 + images.length) % images.length);
      } else if (event.key === 'ArrowRight' && canNavigate) {
        event.preventDefault();
        onSelectIndex((activeIndex + 1) % images.length);
      } else if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, canNavigate, images.length, onClose, onSelectIndex]);

  if (!current) return null;

  const externalHref = current.contentUrl ?? issueUrl ?? undefined;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={current.filename}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col p-3"
      style={{ backgroundColor: 'rgba(9, 30, 66, 0.82)' }}
    >
      {/* Top bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2 px-3 py-2 rounded-t-[6px] shrink-0"
        style={{
          backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
          color: 'var(--ds-text)',
          borderBottom: '1px solid var(--ds-border)',
        }}
      >
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-[12px] font-semibold truncate">{current.filename}</span>
          <span
            className="text-[11px] shrink-0 tabular-nums"
            style={{ color: 'var(--ds-text-subtlest)' }}
          >
            {formatFileSize(current.size)}
          </span>
          {canNavigate && (
            <span
              className="text-[11px] shrink-0 tabular-nums"
              style={{ color: 'var(--ds-text-subtle)' }}
            >
              ({activeIndex + 1}/{images.length})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {externalHref && (
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-[3px] text-[11px] font-medium no-underline hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
              style={{ color: 'var(--ds-link)' }}
            >
              <span>{labels.openInJira}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={labels.closePreview}
            className="inline-flex items-center justify-center w-7 h-7 rounded-[3px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
            style={{ color: 'var(--ds-icon)' }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Image viewport */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden rounded-b-[6px] p-3"
        style={{ backgroundColor: 'var(--ds-surface-sunken, #091e42)' }}
      >
        {canNavigate && (
          <button
            type="button"
            onClick={() => onSelectIndex((activeIndex - 1 + images.length) % images.length)}
            aria-label={labels.previousImage}
            className="absolute left-2 z-10 inline-flex items-center justify-center w-8 h-8 rounded-full border cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
            style={{
              backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
              borderColor: 'var(--ds-border)',
              color: 'var(--ds-icon)',
            }}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        {dataUrl ? (
          <img
            src={dataUrl}
            alt={current.filename}
            referrerPolicy="no-referrer"
            onError={handleImgError}
            className="max-w-full max-h-full object-contain rounded-[3px]"
          />
        ) : loading ? (
          <Loader2
            className="w-6 h-6 animate-spin"
            style={{ color: 'var(--ds-icon-brand)' }}
            aria-hidden="true"
          />
        ) : failed ? (
          <div
            className="flex flex-col items-center gap-2 text-center text-[12px]"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            <ImageIcon className="w-7 h-7" style={{ color: 'var(--ds-icon-subtlest)' }} />
            <span>{labels.previewUnavailable}</span>
          </div>
        ) : null}

        {canNavigate && (
          <button
            type="button"
            onClick={() => onSelectIndex((activeIndex + 1) % images.length)}
            aria-label={labels.nextImage}
            className="absolute right-2 z-10 inline-flex items-center justify-center w-8 h-8 rounded-full border cursor-pointer shadow-sm focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
            style={{
              backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
              borderColor: 'var(--ds-border)',
              color: 'var(--ds-icon)',
            }}
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function AttachmentGallery({
  attachments,
  issueUrl,
  canUpload = false,
  uploading = false,
  onUploadFiles,
  labels,
}: AttachmentGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resolvedLabels: Required<NonNullable<AttachmentGalleryProps['labels']>> = {
    attachments: labels?.attachments ?? 'Attachments',
    previewImage: labels?.previewImage ?? 'Preview image',
    openInJira: labels?.openInJira ?? 'Open in Jira',
    closePreview: labels?.closePreview ?? 'Close preview',
    previousImage: labels?.previousImage ?? 'Previous image',
    nextImage: labels?.nextImage ?? 'Next image',
    previewUnavailable: labels?.previewUnavailable ?? 'Preview unavailable. Open in Jira to view.',
    uploadAttachment: labels?.uploadAttachment ?? 'Upload',
    uploadingAttachment: labels?.uploadingAttachment ?? 'Uploading…',
  };

  const { imageAttachments, otherAttachments } = useMemo(() => {
    const imgs: IssueAttachment[] = [];
    const others: IssueAttachment[] = [];
    for (const att of attachments) {
      if (isPreviewableImage(att)) {
        imgs.push(att);
      } else {
        others.push(att);
      }
    }
    return { imageAttachments: imgs, otherAttachments: others };
  }, [attachments]);

  if (attachments.length === 0 && !canUpload) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="text-[13px] font-semibold inline-flex items-center gap-1.5 m-0"
          style={{ color: 'var(--ds-text)' }}
        >
          <Paperclip
            className="w-3.5 h-3.5"
            style={{ color: 'var(--ds-icon-subtle)' }}
            aria-hidden="true"
          />
          <span>{resolvedLabels.attachments}</span>
          <AdsBadge appearance="default" max={99}>
            {attachments.length}
          </AdsBadge>
        </h2>

        {canUpload && onUploadFiles && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              aria-label={resolvedLabels.uploadAttachment}
              className="hidden"
              onChange={(e) => {
                const files = e.currentTarget.files;
                if (files && files.length > 0) {
                  onUploadFiles(files);
                }
                e.currentTarget.value = '';
              }}
            />
            <AdsButton
              appearance="subtle"
              spacing="compact"
              isLoading={uploading}
              onClick={() => fileInputRef.current?.click()}
              aria-label={
                uploading ? resolvedLabels.uploadingAttachment : resolvedLabels.uploadAttachment
              }
              iconBefore={
                <Upload className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
              }
            >
              {uploading ? resolvedLabels.uploadingAttachment : resolvedLabels.uploadAttachment}
            </AdsButton>
          </>
        )}
      </div>

      {imageAttachments.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {imageAttachments.map((att, index) => (
            <ImageThumbnailCard
              key={att.id}
              attachment={att}
              previewLabel={resolvedLabels.previewImage}
              onOpen={() => setLightboxIndex(index)}
            />
          ))}
        </div>
      )}

      {otherAttachments.length > 0 && (
        <div
          className="rounded-[3px] border divide-y divide-[var(--ds-border,#091e4224)] overflow-hidden"
          style={{
            borderColor: 'var(--ds-border)',
            backgroundColor: 'var(--ds-surface)',
          }}
        >
          {otherAttachments.map((att) => {
            const href = att.contentUrl ?? issueUrl ?? undefined;
            return (
              <a
                key={att.id}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] no-underline hover:bg-[var(--ds-surface-hovered)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ds-border-focused,#388bff)]"
                style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-link)' }}
              >
                <span className="truncate font-medium">{att.filename}</span>
                <span
                  className="text-[11px] shrink-0 tabular-nums"
                  style={{ color: 'var(--ds-text-subtlest)' }}
                >
                  {formatFileSize(att.size)}
                </span>
              </a>
            );
          })}
        </div>
      )}

      {lightboxIndex !== null && (
        <ImageLightbox
          images={imageAttachments}
          activeIndex={lightboxIndex}
          issueUrl={issueUrl}
          onSelectIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          labels={resolvedLabels}
        />
      )}
    </section>
  );
}
