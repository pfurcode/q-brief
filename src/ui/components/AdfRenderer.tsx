import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, CheckSquare, Copy, ExternalLink, Image as ImageIcon, Loader2, Paperclip, Square, X } from 'lucide-react';
import { sanitizeHexColor, sanitizeImageUrl, sanitizeUrl } from '../../core/adf/sanitize.ts';
import { isAdfDoc, type AdfDoc, type AdfMark, type AdfNode } from '../../core/adf/types.ts';
import type { IssueAttachment } from '../../core/api/jira.ts';
import {
  isPreviewableImage,
  resolveImageMimeType,
  useAuthenticatedImage,
} from './AttachmentGallery.tsx';
import { Timestamp } from './Timestamp.tsx';

function AdfCodeBlock({ language, codeText }: { language?: string; codeText: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = () => {
    void navigator.clipboard.writeText(codeText).then(() => {
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div
      className="rounded-[4px] border overflow-hidden my-1.5"
      style={{
        backgroundColor: 'var(--ds-surface-sunken, #f7f8f9)',
        borderColor: 'var(--ds-border)',
      }}
    >
      <div
        className="px-3 py-1 flex items-center justify-between gap-2 border-b"
        style={{
          backgroundColor: 'var(--ds-background-neutral)',
          borderColor: 'var(--ds-border)',
          color: 'var(--ds-text-subtlest)',
        }}
      >
        <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.04em]">
          {language ?? 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Copied code' : 'Copy code'}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[11px] font-medium border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 transition-colors"
          style={{ color: copied ? 'var(--ds-text-success)' : 'var(--ds-text-subtle)' }}
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre
        className="p-3 overflow-x-auto text-[12px] font-mono leading-[1.55] m-0"
        style={{ color: 'var(--ds-text)' }}
      >
        <code>{codeText}</code>
      </pre>
    </div>
  );
}

function getPositiveSpan(attrs: Record<string, unknown> | undefined, key: string): number | undefined {
  const raw = attrs?.[key];
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 1) return undefined;
  return Math.min(raw, 20);
}

const MAX_ADF_DEPTH = 32;
const MAX_ADF_NODES = 2000;

interface RenderBudget {
  count: number;
  attachments?: readonly IssueAttachment[];
  contextCreatedMs?: number;
  usedAttachmentIds?: Set<string>;
}

export interface AdfRendererProps {
  value: AdfDoc | string | null | undefined;
  emptyText?: string;
  className?: string;
  attachments?: readonly IssueAttachment[];
  contextCreated?: string;
}

function matchMediaAttachment(
  attrs: Record<string, unknown> | undefined,
  budget: RenderBudget,
): IssueAttachment | null {
  const attachments = budget.attachments;
  if (!attachments || attachments.length === 0) return null;
  const used = budget.usedAttachmentIds ?? new Set<string>();
  const mediaId = getStringAttr(attrs, 'id');
  const alt = getStringAttr(attrs, 'alt');

  const claim = (att: IssueAttachment): IssueAttachment => {
    used.add(att.id);
    return att;
  };

  // 1. Direct ID or URL match
  if (mediaId) {
    const byId = attachments.find(
      (a) =>
        a.id === mediaId ||
        a.contentUrl?.includes(mediaId) ||
        a.thumbnailUrl?.includes(mediaId),
    );
    if (byId) return claim(byId);
  }

  // 2. Exact filename match via alt attribute (Jira Cloud ADF commonly sets alt = filename)
  if (alt) {
    const lowerAlt = alt.toLowerCase();
    const byAlt =
      attachments.find((a) => !used.has(a.id) && a.filename.toLowerCase() === lowerAlt) ??
      attachments.find((a) => a.filename.toLowerCase() === lowerAlt);
    if (byAlt) return claim(byAlt);
  }

  // 3. Timestamp proximity match (pasted images in comments/descriptions are uploaded within seconds)
  const unusedImages = attachments.filter((a) => !used.has(a.id) && isPreviewableImage(a));
  if (typeof budget.contextCreatedMs === 'number' && !Number.isNaN(budget.contextCreatedMs)) {
    let best: IssueAttachment | null = null;
    let bestDiff = 120_000; // within 2 minutes
    for (const att of unusedImages) {
      if (!att.created) continue;
      const attMs = Date.parse(att.created);
      if (Number.isNaN(attMs)) continue;
      const diff = Math.abs(attMs - budget.contextCreatedMs);
      if (diff <= bestDiff) {
        bestDiff = diff;
        best = att;
      }
    }
    if (best) return claim(best);
  }

  // 4. Single remaining image attachment fallback
  if (unusedImages.length === 1) {
    return claim(unusedImages[0]);
  }

  return null;
}

function AdfInlineImage({
  attachment,
  externalUrl,
  alt,
}: {
  attachment?: IssueAttachment;
  externalUrl?: string;
  alt?: string;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const primaryUrl = attachment ? (attachment.contentUrl ?? attachment.thumbnailUrl) : undefined;
  const fallbackUrl = attachment?.contentUrl ? attachment.thumbnailUrl : undefined;
  const { dataUrl, loading, failed, handleImgError } = useAuthenticatedImage(
    primaryUrl,
    fallbackUrl,
    attachment ? resolveImageMimeType(attachment) : undefined,
  );
  const [extFailed, setExtFailed] = useState(false);

  useEffect(() => {
    if (!lightboxOpen) return;
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setLightboxOpen(false);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        closeBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previouslyFocusedRef.current?.focus();
    };
  }, [lightboxOpen]);

  const label = attachment?.filename ?? alt ?? 'Image attachment';
  const imgSrc = externalUrl ? (extFailed ? null : externalUrl) : dataUrl;
  const isLoading = !externalUrl && loading;
  const isFailed = externalUrl ? extFailed : failed;

  if (isFailed || (!isLoading && !imgSrc)) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[11px] border my-0.5"
        style={{
          backgroundColor: 'var(--ds-background-neutral)',
          borderColor: 'var(--ds-border)',
          color: 'var(--ds-text-subtlest)',
        }}
      >
        <ImageIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{alt ? `[Attachment: ${alt} (view in Jira)]` : '[Attachment (view in Jira)]'}</span>
      </span>
    );
  }

  return (
    <>
      <div className="my-1.5 flex flex-col items-start gap-1 max-w-full">
        {isLoading ? (
          <div
            className="w-[180px] h-[96px] rounded-[4px] border flex items-center justify-center"
            style={{
              backgroundColor: 'var(--ds-surface-sunken)',
              borderColor: 'var(--ds-border)',
            }}
          >
            <Loader2
              className="w-4 h-4 animate-spin"
              style={{ color: 'var(--ds-icon-subtle)' }}
              aria-hidden="true"
            />
          </div>
        ) : imgSrc ? (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            title={`Click to enlarge: ${label}`}
            className="p-0 border border-[var(--ds-border)] rounded-[4px] overflow-hidden bg-transparent cursor-pointer max-w-full transition-colors hover:border-[var(--ds-border-brand,#0c66e4)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
          >
            <img
              src={imgSrc}
              alt={label}
              referrerPolicy="no-referrer"
              onError={externalUrl ? () => setExtFailed(true) : handleImgError}
              className="block max-w-full max-h-[240px] object-contain"
              style={{ backgroundColor: 'var(--ds-surface-sunken)' }}
            />
          </button>
        ) : null}
      </div>

      {lightboxOpen && imgSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex flex-col p-3"
          style={{ backgroundColor: 'rgba(9, 30, 66, 0.82)' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-t-[6px] shrink-0"
            style={{
              backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
              color: 'var(--ds-text)',
              borderBottom: '1px solid var(--ds-border)',
            }}
          >
            <span className="text-[12px] font-semibold truncate">{label}</span>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close preview"
              className="inline-flex items-center justify-center w-7 h-7 rounded-[3px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
              style={{ color: 'var(--ds-icon)' }}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 flex items-center justify-center overflow-hidden rounded-b-[6px] p-3"
            style={{ backgroundColor: 'var(--ds-surface-sunken, #091e42)' }}
          >
            <img
              src={imgSrc}
              alt={label}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain rounded-[3px]"
            />
          </div>
        </div>
      )}
    </>
  );
}

function getStringAttr(attrs: Record<string, unknown> | undefined, key: string): string | undefined {
  const val = attrs?.[key];
  return typeof val === 'string' && val.trim().length > 0 ? val : undefined;
}

function formatCardLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const combined = `${parsed.hostname}${path}`;
    return combined.length > 48 ? `${combined.slice(0, 45)}…` : combined;
  } catch {
    return url.length > 48 ? `${url.slice(0, 45)}…` : url;
  }
}

function getPanelStyle(panelType?: string): CSSProperties {
  switch (panelType) {
    case 'warning':
      return {
        backgroundColor: 'var(--ds-background-warning)',
        borderColor: 'color-mix(in srgb, var(--ds-border-warning) 35%, transparent)',
        borderLeftColor: 'var(--ds-border-warning)',
        color: 'var(--ds-text)',
      };
    case 'error':
      return {
        backgroundColor: 'var(--ds-background-danger)',
        borderColor: 'color-mix(in srgb, var(--ds-border-danger) 35%, transparent)',
        borderLeftColor: 'var(--ds-border-danger)',
        color: 'var(--ds-text)',
      };
    case 'success':
      return {
        backgroundColor: 'var(--ds-background-success)',
        borderColor: 'color-mix(in srgb, var(--ds-border-success) 35%, transparent)',
        borderLeftColor: 'var(--ds-border-success)',
        color: 'var(--ds-text)',
      };
    case 'note':
      return {
        backgroundColor: 'var(--ds-background-discovery)',
        borderColor: 'color-mix(in srgb, var(--ds-border-discovery) 35%, transparent)',
        borderLeftColor: 'var(--ds-border-discovery)',
        color: 'var(--ds-text)',
      };
    case 'info':
    default:
      return {
        backgroundColor: 'var(--ds-background-information)',
        borderColor: 'color-mix(in srgb, var(--ds-border-information) 35%, transparent)',
        borderLeftColor: 'var(--ds-border-information)',
        color: 'var(--ds-text)',
      };
  }
}

function getStatusStyle(color?: string): CSSProperties {
  switch (color) {
    case 'blue':
      return {
        backgroundColor: 'var(--ds-background-information)',
        color: 'var(--ds-text-information)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'green':
      return {
        backgroundColor: 'var(--ds-background-success)',
        color: 'var(--ds-text-success)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'red':
      return {
        backgroundColor: 'var(--ds-background-danger)',
        color: 'var(--ds-text-danger)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 20%, transparent)',
      };
    case 'yellow':
      return {
        backgroundColor: 'var(--ds-background-warning)',
        color: 'var(--ds-text-warning)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 20%, transparent)',
      };
    case 'purple':
      return {
        backgroundColor: 'var(--ds-background-discovery)',
        color: 'var(--ds-text-discovery)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      };
    case 'neutral':
    default:
      return {
        backgroundColor: 'var(--ds-background-neutral)',
        color: 'var(--ds-text-subtle)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border) 65%, transparent)',
      };
  }
}

function renderFallbackPill(label: string, key: string): ReactNode {
  return (
    <span
      key={key}
      className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] text-[11px] font-medium border my-0.5"
      style={{
        backgroundColor: 'var(--ds-background-neutral)',
        borderColor: 'var(--ds-border)',
        color: 'var(--ds-text-subtle)',
      }}
    >
      {label}
    </span>
  );
}

function applyMarks(text: string, marks: AdfMark[] | undefined, keyPrefix: string): ReactNode {
  if (!marks || marks.length === 0) {
    return text;
  }

  let element: ReactNode = text;

  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    if (!mark || typeof mark !== 'object' || typeof mark.type !== 'string') {
      continue;
    }
    const markKey = `${keyPrefix}-m${i}`;

    switch (mark.type) {
      case 'strong':
        element = (
          <strong key={markKey} className="font-semibold">
            {element}
          </strong>
        );
        break;
      case 'em':
        element = <em key={markKey}>{element}</em>;
        break;
      case 'code':
        element = (
          <code
            key={markKey}
            className="font-mono text-[12px] px-1.5 py-[1px] rounded-[3px]"
            style={{
              backgroundColor: 'var(--ds-background-neutral)',
              color: 'var(--ds-text)',
              boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border) 75%, transparent)',
            }}
          >
            {element}
          </code>
        );
        break;
      case 'strike':
        element = <s key={markKey}>{element}</s>;
        break;
      case 'underline':
        element = <u key={markKey}>{element}</u>;
        break;
      case 'link': {
        const safeHref = sanitizeUrl(mark.attrs?.href);
        if (safeHref) {
          const title = typeof mark.attrs?.title === 'string' ? mark.attrs.title : undefined;
          element = (
            <a
              key={markKey}
              href={safeHref}
              title={title}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-1 underline-offset-2 hover:opacity-80 break-all rounded-[2px] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
              style={{ color: 'var(--ds-link)' }}
            >
              {element}
            </a>
          );
        }
        break;
      }
      case 'textColor': {
        const safeColor = sanitizeHexColor(mark.attrs?.color);
        if (safeColor) {
          element = (
            <span key={markKey} style={{ color: safeColor }}>
              {element}
            </span>
          );
        }
        break;
      }
      default:
        break;
    }
  }

  return element;
}

function renderChildren(
  nodes: AdfNode[] | undefined,
  depth: number,
  keyPrefix: string,
  budget: RenderBudget,
): ReactNode {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return null;
  }
  return nodes.map((child, idx) => renderNode(child, depth + 1, `${keyPrefix}-${idx}`, budget));
}

function renderHeading(level: number, children: ReactNode, key: string): ReactNode {
  const clamped = Math.min(6, Math.max(1, Math.round(level)));
  const headingStyle: CSSProperties = { color: 'var(--ds-text)' };

  switch (clamped) {
    case 1:
      return (
        <h1 key={key} className="text-[16px] font-semibold leading-snug mt-2 mb-1" style={headingStyle}>
          {children}
        </h1>
      );
    case 2:
      return (
        <h2 key={key} className="text-[15px] font-semibold leading-snug mt-2 mb-1" style={headingStyle}>
          {children}
        </h2>
      );
    case 3:
      return (
        <h3 key={key} className="text-[14px] font-semibold leading-snug mt-1.5 mb-1" style={headingStyle}>
          {children}
        </h3>
      );
    case 4:
      return (
        <h4 key={key} className="text-[13px] font-semibold leading-snug mt-1.5 mb-0.5" style={headingStyle}>
          {children}
        </h4>
      );
    case 5:
      return (
        <h5 key={key} className="text-[12px] font-semibold uppercase tracking-wide mt-1.5 mb-0.5" style={headingStyle}>
          {children}
        </h5>
      );
    case 6:
    default:
      return (
        <h6 key={key} className="text-[12px] font-medium mt-1 mb-0.5" style={{ color: 'var(--ds-text-subtle)' }}>
          {children}
        </h6>
      );
  }
}

function renderNode(
  node: AdfNode,
  depth: number,
  key: string,
  budget: RenderBudget,
): ReactNode {
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') {
    return null;
  }
  if (depth > MAX_ADF_DEPTH || budget.count >= MAX_ADF_NODES) {
    return null;
  }
  budget.count += 1;

  switch (node.type) {
    case 'doc':
      return (
        <div key={key} className="flex flex-col gap-1.5">
          {renderChildren(node.content, depth, key, budget)}
        </div>
      );

    case 'paragraph': {
      const children = renderChildren(node.content, depth, key, budget);
      if (!children) {
        return <p key={key} className="min-h-[1em]" />;
      }
      return (
        <p key={key} className="leading-[1.45] break-words">
          {children}
        </p>
      );
    }

    case 'heading': {
      const rawLevel = node.attrs?.level;
      const level = typeof rawLevel === 'number' ? rawLevel : 3;
      return renderHeading(level, renderChildren(node.content, depth, key, budget), key);
    }

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="pl-3 pr-2.5 py-1.5 my-1.5 border-l-[3px] rounded-r-[3px] flex flex-col gap-1"
          style={{
            backgroundColor: 'var(--ds-surface-sunken, #f7f8f9)',
            borderColor: 'var(--ds-border-bold)',
            color: 'var(--ds-text-subtle)',
          }}
        >
          {renderChildren(node.content, depth, key, budget)}
        </blockquote>
      );

    case 'codeBlock': {
      const language = getStringAttr(node.attrs, 'language');
      const codeText = (Array.isArray(node.content) ? node.content : [])
        .map((child) => (child && typeof child.text === 'string' ? child.text : ''))
        .join('');
      return <AdfCodeBlock key={key} language={language} codeText={codeText} />;
    }

    case 'rule':
      return (
        <hr
          key={key}
          className="my-2 border-0 border-t"
          style={{ borderColor: 'var(--ds-border)' }}
        />
      );

    case 'hardBreak':
      return <br key={key} />;

    case 'bulletList':
      return (
        <ul key={key} className="list-disc pl-5 my-0.5 flex flex-col gap-0.5">
          {renderChildren(node.content, depth, key, budget)}
        </ul>
      );

    case 'orderedList':
      return (
        <ol key={key} className="list-decimal pl-5 my-0.5 flex flex-col gap-0.5">
          {renderChildren(node.content, depth, key, budget)}
        </ol>
      );

    case 'listItem':
      return (
        <li key={key} className="leading-[1.45] break-words">
          {renderChildren(node.content, depth, key, budget)}
        </li>
      );

    case 'text': {
      const text = typeof node.text === 'string' ? node.text : '';
      return <span key={key}>{applyMarks(text, node.marks, key)}</span>;
    }

    case 'mention': {
      const rawText =
        getStringAttr(node.attrs, 'text') ??
        getStringAttr(node.attrs, 'displayName') ??
        '@user';
      const display = rawText.startsWith('@') ? rawText : `@${rawText}`;
      return (
        <span
          key={key}
          className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[12px] font-medium mx-0.5"
          style={{
            backgroundColor: 'var(--ds-background-neutral)',
            color: 'var(--ds-text)',
            boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border) 70%, transparent)',
          }}
        >
          {display}
        </span>
      );
    }

    case 'inlineCard': {
      const safeUrl = sanitizeUrl(node.attrs?.url);
      if (!safeUrl) {
        return renderFallbackPill('[Link (view in Jira)]', key);
      }
      return (
        <a
          key={key}
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={safeUrl}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border border-[var(--ds-border)] bg-[var(--ds-surface-raised)] text-[12px] font-medium no-underline hover:underline hover:bg-[var(--ds-surface-raised-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 transition-colors mx-0.5 align-baseline"
          style={{
            color: 'var(--ds-link)',
          }}
        >
          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="truncate max-w-[240px]">{formatCardLabel(safeUrl)}</span>
        </a>
      );
    }

    case 'emoji': {
      const emojiText =
        getStringAttr(node.attrs, 'text') ??
        getStringAttr(node.attrs, 'shortName') ??
        '';
      return <span key={key}>{emojiText}</span>;
    }

    case 'status': {
      const text = getStringAttr(node.attrs, 'text') ?? 'STATUS';
      const color = getStringAttr(node.attrs, 'color');
      return (
        <span
          key={key}
          className="inline-flex items-center px-1.5 h-[18px] rounded-[3px] text-[11px] font-bold uppercase tracking-[0.02em] leading-none mx-0.5 align-middle"
          style={getStatusStyle(color)}
        >
          {text}
        </span>
      );
    }

    case 'date': {
      const rawTs = node.attrs?.timestamp;
      const numericTs =
        typeof rawTs === 'number'
          ? rawTs
          : typeof rawTs === 'string'
            ? Number(rawTs)
            : Number.NaN;
      const formatted = Number.isFinite(numericTs)
        ? new Date(numericTs).toLocaleDateString()
        : String(rawTs ?? '');
      return (
        <span
          key={key}
          className="inline-flex items-center px-1.5 py-[1px] rounded-[3px] text-[12px] tabular-nums mx-0.5"
          style={{
            backgroundColor: 'var(--ds-background-neutral)',
            color: 'var(--ds-text-subtle)',
            boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ds-border) 65%, transparent)',
          }}
        >
          {Number.isFinite(numericTs) ? (
            <Timestamp value={numericTs} dateOnly defaultDisplay={formatted} />
          ) : (
            formatted
          )}
        </span>
      );
    }

    case 'panel': {
      const panelType = getStringAttr(node.attrs, 'panelType');
      return (
        <div
          key={key}
          className="p-2.5 rounded-[4px] border border-l-[3px] my-1.5 flex flex-col gap-1"
          style={getPanelStyle(panelType)}
        >
          {renderChildren(node.content, depth, key, budget)}
        </div>
      );
    }

    case 'expand':
    case 'nestedExpand': {
      const title = getStringAttr(node.attrs, 'title') ?? 'Details';
      return (
        <details
          key={key}
          className="adf-expand rounded-[4px] border my-1.5 px-3 py-2"
          style={{
            backgroundColor: 'var(--ds-surface-sunken)',
            borderColor: 'var(--ds-border)',
          }}
        >
          <summary
            className="text-[12px] font-semibold cursor-pointer select-none"
            style={{ color: 'var(--ds-text)' }}
          >
            {title}
          </summary>
          <div className="mt-2 flex flex-col gap-1">
            {renderChildren(node.content, depth, key, budget)}
          </div>
        </details>
      );
    }

    case 'taskList':
      return (
        <ul key={key} className="list-none pl-0 my-1 flex flex-col gap-1">
          {renderChildren(node.content, depth, key, budget)}
        </ul>
      );

    case 'taskItem': {
      const isDone = getStringAttr(node.attrs, 'state') === 'DONE';
      return (
        <li
          key={key}
          className="flex items-start gap-1.5 leading-[1.45] break-words"
          style={{ color: isDone ? 'var(--ds-text-subtlest)' : 'var(--ds-text)' }}
        >
          {isDone ? (
            <CheckSquare
              className="w-3.5 h-3.5 mt-0.5 shrink-0"
              style={{ color: 'var(--ds-icon-brand)' }}
              aria-label="Completed task"
            />
          ) : (
            <Square
              className="w-3.5 h-3.5 mt-0.5 shrink-0"
              style={{ color: 'var(--ds-icon-subtle)' }}
              aria-label="Open task"
            />
          )}
          <span className={isDone ? 'line-through min-w-0 flex-1' : 'min-w-0 flex-1'}>
            {renderChildren(node.content, depth, key, budget)}
          </span>
        </li>
      );
    }

    case 'table':
      return (
        <div key={key} className="adf-table-wrap">
          <table className="adf-table">
            <tbody>{renderChildren(node.content, depth, key, budget)}</tbody>
          </table>
        </div>
      );

    case 'tableRow':
      return <tr key={key}>{renderChildren(node.content, depth, key, budget)}</tr>;

    case 'tableHeader': {
      const colSpan = getPositiveSpan(node.attrs, 'colspan');
      const rowSpan = getPositiveSpan(node.attrs, 'rowspan');
      const bg = sanitizeHexColor(node.attrs?.background);
      return (
        <th
          key={key}
          colSpan={colSpan}
          rowSpan={rowSpan}
          data-custom-bg={bg ? 'true' : undefined}
          style={bg ? { backgroundColor: bg } : undefined}
        >
          <div className="flex flex-col gap-1">
            {renderChildren(node.content, depth, key, budget)}
          </div>
        </th>
      );
    }

    case 'tableCell': {
      const colSpan = getPositiveSpan(node.attrs, 'colspan');
      const rowSpan = getPositiveSpan(node.attrs, 'rowspan');
      const bg = sanitizeHexColor(node.attrs?.background);
      return (
        <td
          key={key}
          colSpan={colSpan}
          rowSpan={rowSpan}
          data-custom-bg={bg ? 'true' : undefined}
          style={bg ? { backgroundColor: bg } : undefined}
        >
          <div className="flex flex-col gap-1">
            {renderChildren(node.content, depth, key, budget)}
          </div>
        </td>
      );
    }

    case 'mediaSingle': {
      if (node.content && node.content.length > 0) {
        return (
          <div key={key} className="my-1.5">
            {renderChildren(node.content, depth, key, budget)}
          </div>
        );
      }
      return renderFallbackPill('[Attachment (view in Jira)]', key);
    }

    case 'mediaGroup': {
      if (node.content && node.content.length > 0) {
        return (
          <div key={key} className="flex flex-wrap items-start gap-2 my-1.5">
            {renderChildren(node.content, depth, key, budget)}
          </div>
        );
      }
      return renderFallbackPill('[Attachment (view in Jira)]', key);
    }

    case 'media':
    case 'mediaInline': {
      const mediaType = getStringAttr(node.attrs, 'type');
      const alt = getStringAttr(node.attrs, 'alt');
      if (mediaType === 'external') {
        const safeImgUrl = sanitizeImageUrl(node.attrs?.url);
        if (safeImgUrl) {
          return <AdfInlineImage key={key} externalUrl={safeImgUrl} alt={alt} />;
        }
        const safeLinkUrl = sanitizeUrl(node.attrs?.url);
        if (safeLinkUrl) {
          return (
            <a
              key={key}
              href={safeLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border border-[var(--ds-border)] bg-[var(--ds-background-neutral)] text-[11px] font-medium no-underline hover:underline my-0.5"
              style={{ color: 'var(--ds-link)' }}
            >
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[240px]">{alt || formatCardLabel(safeLinkUrl)}</span>
            </a>
          );
        }
      }
      const matched = matchMediaAttachment(node.attrs, budget);
      if (matched) {
        if (isPreviewableImage(matched)) {
          return <AdfInlineImage key={key} attachment={matched} alt={alt} />;
        }
        if (matched.contentUrl) {
          return (
            <a
              key={key}
              href={matched.contentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border text-[11px] font-medium no-underline hover:underline my-0.5"
              style={{
                backgroundColor: 'var(--ds-background-neutral)',
                borderColor: 'var(--ds-border)',
                color: 'var(--ds-link)',
              }}
            >
              <Paperclip className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[240px]">{matched.filename}</span>
            </a>
          );
        }
      }
      return renderFallbackPill(
        alt ? `[Attachment: ${alt} (view in Jira)]` : '[Attachment (view in Jira)]',
        key,
      );
    }

    case 'blockCard':
    case 'embedCard': {
      const safeUrl = sanitizeUrl(node.attrs?.url);
      if (safeUrl) {
        return (
          <a
            key={key}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[var(--ds-border)] bg-[var(--ds-surface-raised)] text-[12px] font-medium no-underline hover:underline hover:bg-[var(--ds-surface-raised-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1 transition-colors my-1 max-w-full"
            style={{
              color: 'var(--ds-link)',
            }}
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{formatCardLabel(safeUrl)}</span>
          </a>
        );
      }
      return renderFallbackPill('[Embedded link (view in Jira)]', key);
    }

    default:
      if (node.content && node.content.length > 0) {
        return <div key={key}>{renderChildren(node.content, depth, key, budget)}</div>;
      }
      return renderFallbackPill(`[${node.type} (view in Jira)]`, key);
  }
}

export function AdfRenderer({
  value,
  emptyText = 'No content',
  className = '',
  attachments,
  contextCreated,
}: AdfRendererProps) {
  if (value === null || value === undefined) {
    return (
      <p className={`text-[13px] italic ${className}`.trim()} style={{ color: 'var(--ds-text-subtlest)' }}>
        {emptyText}
      </p>
    );
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return (
        <p className={`text-[13px] italic ${className}`.trim()} style={{ color: 'var(--ds-text-subtlest)' }}>
          {emptyText}
        </p>
      );
    }
    return (
      <div
        className={`text-[13px] leading-[1.45] whitespace-pre-wrap break-words ${className}`.trim()}
        style={{ color: 'var(--ds-text)' }}
      >
        {trimmed}
      </div>
    );
  }

  if (!isAdfDoc(value) || value.content.length === 0) {
    return (
      <p className={`text-[13px] italic ${className}`.trim()} style={{ color: 'var(--ds-text-subtlest)' }}>
        {emptyText}
      </p>
    );
  }

  const parsedContextMs = contextCreated ? Date.parse(contextCreated) : Number.NaN;
  const budget: RenderBudget = {
    count: 0,
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
    ...(!Number.isNaN(parsedContextMs) ? { contextCreatedMs: parsedContextMs } : {}),
    usedAttachmentIds: new Set<string>(),
  };

  return (
    <div
      className={`text-[13px] leading-[1.45] ${className}`.trim()}
      style={{ color: 'var(--ds-text)' }}
    >
      {renderNode(value, 0, 'adf-root', budget)}
    </div>
  );
}
