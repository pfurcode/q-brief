import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { AtSign, Bold, Code, Globe, Italic, List, Lock, SquareCode } from 'lucide-react';
import type { AdfMentionRef } from '../../core/adf/builder.ts';
import type { IssueComment, MentionUser } from '../../core/api/jira.ts';
import { useI18n } from '../../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import { setCommentDraft } from '../../core/storage/repo.ts';
import { AdsButton, AdsSectionMessage } from './ads/index.ts';
import { Avatar } from './Avatar.tsx';
import { useSlidingPill } from '../hooks/useSlidingPill.ts';

export interface CommentComposerProps {
  issueKey: string;
  isJsm: boolean;
  disabled?: boolean;
  initialDraft?: string;
  onCommentAdded: (comment: IssueComment) => void;
}

type FormatAction = 'bold' | 'italic' | 'code' | 'codeBlock' | 'bulletList';

interface ActiveMentionQuery {
  start: number;
  end: number;
  query: string;
}

function findActiveMention(value: string, cursor: number): ActiveMentionQuery | null {
  if (cursor <= 0 || cursor > value.length) {
    return null;
  }
  const before = value.slice(0, cursor);
  const atIndex = before.lastIndexOf('@');
  if (atIndex === -1) {
    return null;
  }
  // Must be at start of text or preceded by whitespace
  if (atIndex > 0 && !/\s/.test(before[atIndex - 1])) {
    return null;
  }
  const query = before.slice(atIndex + 1);
  if (query.length > 32 || /[\r\n]/.test(query)) {
    return null;
  }
  // Allow at most one space (e.g. "@Alice Sm") so normal sentences don't stay stuck open
  if ((query.match(/ /g) ?? []).length > 1) {
    return null;
  }
  return { start: atIndex, end: cursor, query };
}

const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '');

function applyInlineWrap(
  value: string,
  start: number,
  end: number,
  marker: string,
): { nextValue: string; nextStart: number; nextEnd: number } {
  const selected = value.slice(start, end);
  const len = marker.length;

  // Unwrap if already wrapped inside selection
  if (selected.length >= len * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(len, selected.length - len);
    return {
      nextValue: value.slice(0, start) + inner + value.slice(end),
      nextStart: start,
      nextEnd: start + inner.length,
    };
  }

  // Unwrap if markers sit immediately outside selection
  if (
    start >= len &&
    value.slice(start - len, start) === marker &&
    value.slice(end, end + len) === marker
  ) {
    return {
      nextValue: value.slice(0, start - len) + selected + value.slice(end + len),
      nextStart: start - len,
      nextEnd: end - len,
    };
  }

  const wrapped = `${marker}${selected}${marker}`;
  return {
    nextValue: value.slice(0, start) + wrapped + value.slice(end),
    nextStart: start + len,
    nextEnd: end + len,
  };
}

function applyCodeBlock(
  value: string,
  start: number,
  end: number,
): { nextValue: string; nextStart: number; nextEnd: number } {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  const leadingNewline = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
  const trailingNewline = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
  const prefix = `${leadingNewline}\`\`\`\n`;
  const suffix = `\n\`\`\`${trailingNewline}`;
  const nextValue = `${before}${prefix}${selected}${suffix}${after}`;
  const nextStart = before.length + prefix.length;
  return {
    nextValue,
    nextStart,
    nextEnd: nextStart + selected.length,
  };
}

function applyBulletList(
  value: string,
  start: number,
  end: number,
): { nextValue: string; nextStart: number; nextEnd: number } {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIndex = value.indexOf('\n', end);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const allBulleted = lines.every((line) => /^[-*]\s+/.test(line) || line.trim().length === 0);

  const transformed = lines
    .map((line) => {
      if (allBulleted) {
        return line.replace(/^[-*]\s+/, '');
      }
      if (line.trim().length === 0 && lines.length > 1) {
        return line;
      }
      return line.startsWith('- ') ? line : `- ${line}`;
    })
    .join('\n');

  const nextValue = value.slice(0, lineStart) + transformed + value.slice(lineEnd);
  return {
    nextValue,
    nextStart: lineStart,
    nextEnd: lineStart + transformed.length,
  };
}

export function CommentComposer({
  issueKey,
  isJsm,
  disabled = false,
  initialDraft = '',
  onCommentAdded,
}: CommentComposerProps) {
  const { t } = useI18n();
  const [bodyText, setBodyText] = useState(initialDraft);
  // JSM Safety Invariant: always start on Internal note (isPublic = false)
  const [isPublic, setIsPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeMention, setActiveMention] = useState<ActiveMentionQuery | null>(null);
  const [mentionResults, setMentionResults] = useState<MentionUser[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [mentionIndex, setMentionIndex] = useState(0);

  const textareaId = useId();
  const listboxId = useId();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const mentionsRef = useRef<Map<string, AdfMentionRef>>(new Map());
  const mentionSeqRef = useRef(0);
  const mentionTimerRef = useRef<number | null>(null);
  const draftTimerRef = useRef<number | null>(null);
  const initialDraftRef = useRef(initialDraft);
  initialDraftRef.current = initialDraft;
  const activeIssueKeyRef = useRef(issueKey);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // JSM Safety Invariant: reset to Internal note whenever issueKey or isJsm changes
  useEffect(() => {
    activeIssueKeyRef.current = issueKey;
    mentionsRef.current.clear();
    mentionSeqRef.current += 1;
    if (mentionTimerRef.current !== null) {
      window.clearTimeout(mentionTimerRef.current);
      mentionTimerRef.current = null;
    }
    setIsPublic(false);
    setBodyText(initialDraftRef.current);
    setSubmitting(false);
    setError(null);
    setActiveMention(null);
    setMentionResults([]);
    setMentionLoading(false);
    setMentionIndex(0);
  }, [issueKey]);

  useEffect(() => {
    return () => {
      if (mentionTimerRef.current !== null) {
        window.clearTimeout(mentionTimerRef.current);
      }
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
      }
    };
  }, []);

  // Debounced auto-save of comment drafts per issue key
  useEffect(() => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    const targetKey = issueKey;
    draftTimerRef.current = window.setTimeout(() => {
      void setCommentDraft(targetKey, bodyText).catch(() => undefined);
    }, 350);
  }, [bodyText, issueKey]);

  // Debounced user search while an @mention query is active
  useEffect(() => {
    if (mentionTimerRef.current !== null) {
      window.clearTimeout(mentionTimerRef.current);
      mentionTimerRef.current = null;
    }

    if (!activeMention || disabled || submitting) {
      setMentionLoading(false);
      if (!activeMention) {
        setMentionResults([]);
      }
      return;
    }

    const targetIssueKey = issueKey;
    const query = activeMention.query;
    const seq = ++mentionSeqRef.current;
    setMentionLoading(true);

    mentionTimerRef.current = window.setTimeout(() => {
      void (async () => {
        const response = await sendRuntimeMessage<MentionUser[]>({
          type: 'SEARCH_USERS',
          issueKey: targetIssueKey,
          query,
        });
        if (
          !mountedRef.current ||
          seq !== mentionSeqRef.current ||
          activeIssueKeyRef.current !== targetIssueKey
        ) {
          return;
        }
        setMentionLoading(false);
        if (response.ok && Array.isArray(response.data)) {
          setMentionResults(response.data);
          setMentionIndex(0);
        } else {
          setMentionResults([]);
        }
      })();
    }, 180);
  }, [activeMention, disabled, issueKey, submitting]);

  useEffect(() => {
    setIsPublic(false);
  }, [isJsm]);

  // Roving tabindex fallback for role="toolbar" when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) {
      return;
    }

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button')).filter(
        (btn) => !btn.disabled && btn.getAttribute('aria-disabled') !== 'true',
      );

    const items = getItems();
    items.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      const currentItems = getItems();
      if (target instanceof HTMLButtonElement && currentItems.includes(target)) {
        currentItems.forEach((btn) => {
          btn.tabIndex = btn === target ? 0 : -1;
        });
      }
    };

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const currentItems = getItems();
      if (currentItems.length === 0) return;
      const idx = currentItems.indexOf(document.activeElement as HTMLButtonElement);
      if (idx === -1) return;

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;

      if (event.key === 'ArrowRight') {
        nextIdx = (idx + (rtl ? -1 : 1) + currentItems.length) % currentItems.length;
      } else if (event.key === 'ArrowLeft') {
        nextIdx = (idx + (rtl ? 1 : -1) + currentItems.length) % currentItems.length;
      } else if (event.key === 'Home') {
        nextIdx = 0;
      } else if (event.key === 'End') {
        nextIdx = currentItems.length - 1;
      }

      if (nextIdx !== null) {
        event.preventDefault();
        currentItems[nextIdx].focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [isJsm, disabled, submitting]);

  const effectiveIsPublic = isJsm ? isPublic : false;
  const isLocked = submitting || disabled;
  const trimmed = bodyText.trim();
  const canSubmit = trimmed.length > 0 && !isLocked;
  const jsmMode = effectiveIsPublic ? 'public' : 'internal';
  const {
    containerRef: jsmToggleRef,
    registerItem: registerJsmMode,
    metrics: jsmPill,
  } = useSlidingPill<'internal' | 'public'>(jsmMode, isJsm ? 'jsm' : 'std');

  const applyFormat = (action: FormatAction) => {
    if (isLocked) return;
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? bodyText.length;
    const end = textarea?.selectionEnd ?? bodyText.length;

    let result: { nextValue: string; nextStart: number; nextEnd: number };
    switch (action) {
      case 'bold':
        result = applyInlineWrap(bodyText, start, end, '**');
        break;
      case 'italic':
        result = applyInlineWrap(bodyText, start, end, '*');
        break;
      case 'code':
        result = applyInlineWrap(bodyText, start, end, '`');
        break;
      case 'codeBlock':
        result = applyCodeBlock(bodyText, start, end);
        break;
      case 'bulletList':
        result = applyBulletList(bodyText, start, end);
        break;
    }

    setBodyText(result.nextValue);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.nextStart, result.nextEnd);
    });
  };

  const updateMentionFromCursor = (value: string, start: number, end: number) => {
    if (start !== end) {
      setActiveMention(null);
      return;
    }
    const found = findActiveMention(value, start);
    setActiveMention((prev) => {
      if (!found) return null;
      if (prev && prev.start === found.start && prev.end === found.end && prev.query === found.query) {
        return prev;
      }
      return found;
    });
  };

  const insertMention = (user: MentionUser) => {
    if (!activeMention) return;
    const inserted = `@${user.displayName} `;
    const nextValue =
      bodyText.slice(0, activeMention.start) + inserted + bodyText.slice(activeMention.end);
    const nextCaret = activeMention.start + inserted.length;

    mentionsRef.current.set(user.accountId, {
      accountId: user.accountId,
      displayName: user.displayName,
    });

    setBodyText(nextValue);
    setActiveMention(null);
    setMentionResults([]);
    setMentionIndex(0);

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  };

  const triggerMentionFromToolbar = () => {
    if (isLocked) return;
    const el = textareaRef.current;
    const start = el?.selectionStart ?? bodyText.length;
    const end = el?.selectionEnd ?? bodyText.length;
    const needsSpace = start > 0 && !/\s/.test(bodyText[start - 1]);
    const prefix = needsSpace ? ' @' : '@';
    const nextValue = bodyText.slice(0, start) + prefix + bodyText.slice(end);
    const nextCaret = start + prefix.length;

    setBodyText(nextValue);
    setActiveMention({ start: nextCaret - 1, end: nextCaret, query: '' });

    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(nextCaret, nextCaret);
    });
  };

  const preventToolbarMouseDown = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    const targetIssueKey = issueKey;
    const activeMentions = Array.from(mentionsRef.current.values()).filter((m) =>
      trimmed.includes(`@${m.displayName}`),
    );
    setSubmitting(true);
    setError(null);
    setActiveMention(null);

    const response = await sendRuntimeMessage<IssueComment>({
      type: 'POST_COMMENT',
      issueKey: targetIssueKey,
      bodyText: trimmed,
      isJsm,
      isPublic: effectiveIsPublic,
      ...(activeMentions.length > 0 ? { mentions: activeMentions } : {}),
    });

    if (!mountedRef.current || activeIssueKeyRef.current !== targetIssueKey) {
      return;
    }

    setSubmitting(false);

    if (response.ok && response.data) {
      mentionsRef.current.clear();
      setBodyText('');
      void setCommentDraft(targetIssueKey, '').catch(() => undefined);
      // JSM Safety Invariant: immediately reset to Internal note after submitting
      setIsPublic(false);
      setError(null);
      onCommentAdded(response.data);
    } else {
      setError(
        response.ok
          ? 'Unable to post comment.'
          : response.error.message || 'Unable to post comment.',
      );
    }
  };

  const mentionOpen = Boolean(activeMention && (mentionLoading || mentionResults.length > 0));

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    if (activeMention) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setActiveMention(null);
        return;
      }
      if (mentionResults.length > 0) {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setMentionIndex((idx) => (idx + 1) % mentionResults.length);
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setMentionIndex((idx) => (idx - 1 + mentionResults.length) % mentionResults.length);
          return;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault();
          const chosen = mentionResults[mentionIndex] ?? mentionResults[0];
          if (chosen) {
            insertMention(chosen);
          }
          return;
        }
      }
    }

    const mod = event.metaKey || event.ctrlKey;
    if (!mod) return;

    if (event.key === 'Enter') {
      // Require an explicit button click for public JSM customer replies
      if (isJsm && effectiveIsPublic) {
        return;
      }
      event.preventDefault();
      void handleSubmit();
      return;
    }

    if (!event.shiftKey && !event.altKey) {
      const lower = event.key.toLowerCase();
      if (lower === 'b') {
        event.preventDefault();
        applyFormat('bold');
      } else if (lower === 'i') {
        event.preventDefault();
        applyFormat('italic');
      } else if (lower === 'e') {
        event.preventDefault();
        applyFormat('code');
      }
    }
  };

  const wrapperStyle = isJsm
    ? effectiveIsPublic
      ? {
          backgroundColor: 'var(--ds-surface)',
          border: '1px solid var(--ds-border-focused)',
        }
      : {
          backgroundColor: 'var(--ds-background-warning)',
          border: '1px solid var(--ds-border-warning)',
        }
    : {
        backgroundColor: 'var(--ds-surface)',
        border: '1px solid var(--ds-border)',
      };

  const placeholder = disabled
    ? t('composer.loadingPlaceholder')
    : isJsm
      ? effectiveIsPublic
        ? t('composer.publicPlaceholder')
        : t('composer.internalPlaceholder')
      : t('composer.defaultPlaceholder');

  const submitLabel = isJsm
    ? effectiveIsPublic
      ? t('composer.sendCustomerReply')
      : t('composer.postInternalNote')
    : t('composer.submitComment');

  const modKey = IS_MAC ? '⌘' : 'Ctrl+';

  const toolbarBtnClass =
    'min-w-[24px] min-h-[24px] p-1 rounded-[3px] border-0 bg-transparent text-[var(--ds-icon-subtle)] hover:text-[var(--ds-text)] inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--ds-background-neutral-subtle-hovered,rgba(9,30,66,0.06))] disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-1px]';

  return (
    <div className="qbrief-composer-shell rounded-[4px] p-3 flex flex-col gap-2.5" style={wrapperStyle}>
      {isJsm && (
        <div
          ref={jsmToggleRef}
          role="group"
          aria-label={t('composer.visibilityAria')}
          className="relative inline-flex items-center max-w-full self-start rounded-[4px] p-0.5 border"
          style={{
            backgroundColor: 'var(--ds-surface)',
            borderColor: 'var(--ds-border)',
          }}
        >
          {jsmPill.ready && (
            <span
              aria-hidden="true"
              className="qbrief-segmented-pill"
              style={{
                width: jsmPill.width,
                transform: `translateX(${jsmPill.left}px)`,
                backgroundColor: effectiveIsPublic
                  ? 'var(--ds-background-brand-bold, #0C66E4)'
                  : 'var(--ds-background-warning-bold, #F5CD47)',
                boxShadow: '0 1px 2px rgba(9, 30, 66, 0.14)',
              }}
            />
          )}
          <button
            ref={registerJsmMode('internal')}
            type="button"
            aria-pressed={!effectiveIsPublic}
            disabled={isLocked}
            onClick={() => setIsPublic(false)}
            className="relative z-[1] h-6 px-2.5 rounded-[3px] border-0 inline-flex items-center gap-1.5 text-[12px] font-semibold leading-none cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
            style={
              !effectiveIsPublic
                ? {
                    backgroundColor: jsmPill.ready
                      ? 'transparent'
                      : 'var(--ds-background-warning-bold, #F5CD47)',
                    color: 'var(--ds-text-warning-inverse, #172B4D)',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--ds-text-subtle)',
                  }
            }
          >
            <Lock className="w-3.5 h-3.5 block shrink-0" aria-hidden="true" />
            <span>{t('comments.internalNote')}</span>
          </button>

          <button
            ref={registerJsmMode('public')}
            type="button"
            aria-pressed={effectiveIsPublic}
            disabled={isLocked}
            onClick={() => setIsPublic(true)}
            className="relative z-[1] h-6 px-2.5 rounded-[3px] border-0 inline-flex items-center gap-1.5 text-[12px] font-semibold leading-none cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
            style={
              effectiveIsPublic
                ? {
                    backgroundColor: jsmPill.ready
                      ? 'transparent'
                      : 'var(--ds-background-brand-bold, #0C66E4)',
                    color: 'var(--ds-text-inverse, #FFFFFF)',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--ds-text-subtle)',
                  }
            }
          >
            <Globe className="w-3.5 h-3.5 block shrink-0" aria-hidden="true" />
            <span>{t('composer.replyToCustomer')}</span>
          </button>
        </div>
      )}

      {/* Unified ADS Editor Shell */}
      <div className="relative">
        <div className="ads-input w-full flex flex-col overflow-hidden p-0">
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label={t('composer.formattingAria')}
            aria-controls={textareaId}
            {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
            className="flex items-center gap-0.5 px-1.5 py-0.5 m-[1px] mb-0 rounded-t-[2px] border-b"
            style={{
              borderColor: 'var(--ds-border)',
              backgroundColor: 'var(--ds-surface-sunken)',
            }}
          >
            <div
              role="group"
              aria-label={t('composer.textStyleAria')}
              className="inline-flex items-center gap-0.5"
            >
              <button
                type="button"
                aria-label={`${t('composer.bold')} (${modKey}B)`}
                title={`${t('composer.bold')} (${modKey}B)`}
                disabled={isLocked}
                onMouseDown={preventToolbarMouseDown}
                onClick={() => applyFormat('bold')}
                className={toolbarBtnClass}
              >
                <Bold className="w-3.5 h-3.5 block" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`${t('composer.italic')} (${modKey}I)`}
                title={`${t('composer.italic')} (${modKey}I)`}
                disabled={isLocked}
                onMouseDown={preventToolbarMouseDown}
                onClick={() => applyFormat('italic')}
                className={toolbarBtnClass}
              >
                <Italic className="w-3.5 h-3.5 block" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`${t('composer.inlineCode')} (${modKey}E)`}
                title={`${t('composer.inlineCode')} (${modKey}E)`}
                disabled={isLocked}
                onMouseDown={preventToolbarMouseDown}
                onClick={() => applyFormat('code')}
                className={toolbarBtnClass}
              >
                <Code className="w-3.5 h-3.5 block" aria-hidden="true" />
              </button>
            </div>

            <span
              role="separator"
              aria-orientation="vertical"
              className="h-3.5 mx-0.5 border-l"
              style={{ borderColor: 'var(--ds-border)' }}
            />

            <div
              role="group"
              aria-label={t('composer.blocksAria')}
              className="inline-flex items-center gap-0.5"
            >
              <button
                type="button"
                aria-label={t('composer.codeBlock')}
                title={t('composer.codeBlock')}
                disabled={isLocked}
                onMouseDown={preventToolbarMouseDown}
                onClick={() => applyFormat('codeBlock')}
                className={toolbarBtnClass}
              >
                <SquareCode className="w-3.5 h-3.5 block" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('composer.bulletList')}
                title={t('composer.bulletList')}
                disabled={isLocked}
                onMouseDown={preventToolbarMouseDown}
                onClick={() => applyFormat('bulletList')}
                className={toolbarBtnClass}
              >
                <List className="w-3.5 h-3.5 block" aria-hidden="true" />
              </button>
            </div>

            <span
              role="separator"
              aria-orientation="vertical"
              className="h-3.5 mx-0.5 border-l"
              style={{ borderColor: 'var(--ds-border)' }}
            />

            <div
              role="group"
              aria-label={t('composer.insertAria')}
              className="inline-flex items-center gap-0.5"
            >
              <button
                type="button"
                aria-label={t('composer.mentionUser')}
                title={t('composer.mentionUser')}
                disabled={isLocked}
                onMouseDown={preventToolbarMouseDown}
                onClick={triggerMentionFromToolbar}
                className={toolbarBtnClass}
              >
                <AtSign className="w-3.5 h-3.5 block" aria-hidden="true" />
              </button>
            </div>
          </div>

          <textarea
            id={textareaId}
            ref={textareaRef}
            rows={3}
            value={bodyText}
            onChange={(e) => {
              const nextVal = e.currentTarget.value;
              const start = e.currentTarget.selectionStart ?? nextVal.length;
              const end = e.currentTarget.selectionEnd ?? nextVal.length;
              setBodyText(nextVal);
              updateMentionFromCursor(nextVal, start, end);
            }}
            onClick={(e) => {
              const start = e.currentTarget.selectionStart ?? 0;
              const end = e.currentTarget.selectionEnd ?? 0;
              updateMentionFromCursor(e.currentTarget.value, start, end);
            }}
            onKeyUp={(e) => {
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                const start = e.currentTarget.selectionStart ?? 0;
                const end = e.currentTarget.selectionEnd ?? 0;
                updateMentionFromCursor(e.currentTarget.value, start, end);
              }
            }}
            onBlur={() => {
              setActiveMention(null);
            }}
            onKeyDown={handleKeyDown}
            disabled={isLocked}
            placeholder={placeholder}
            role="combobox"
            aria-label={placeholder}
            aria-expanded={mentionOpen}
            aria-controls={mentionOpen ? listboxId : undefined}
            aria-autocomplete={mentionOpen ? 'list' : undefined}
            aria-activedescendant={
              mentionOpen && mentionResults[mentionIndex]
                ? `${listboxId}-opt-${mentionIndex}`
                : undefined
            }
            className="w-full px-2.5 py-2 resize-y min-h-[72px] box-border border-0 bg-transparent outline-none text-[13px] leading-[18px]"
            style={{ color: 'var(--ds-text)' }}
          />
        </div>

        {mentionOpen && (
          <div
            id={listboxId}
            role="listbox"
            aria-label={t('composer.mentionSuggestions')}
            className="qbrief-popover absolute left-0 right-0 top-full mt-1 rounded-[6px] border py-1 z-30 max-h-[200px] overflow-y-auto"
            style={{
              backgroundColor: 'var(--ds-surface-overlay, var(--ds-surface, #ffffff))',
              borderColor: 'var(--ds-border)',
              boxShadow:
                'var(--ds-shadow-overlay, 0 4px 8px -2px rgba(9, 30, 66, 0.25), 0 0 1px rgba(9, 30, 66, 0.31))',
            }}
          >
            {mentionLoading && mentionResults.length === 0 ? (
              <div
                className="px-2.5 py-1.5 text-[12px]"
                style={{ color: 'var(--ds-text-subtlest)' }}
              >
                Searching users…
              </div>
            ) : (
              mentionResults.map((user, idx) => {
                const isActive = idx === mentionIndex;
                return (
                  <button
                    key={user.accountId}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMention(user);
                    }}
                    onMouseEnter={() => setMentionIndex(idx)}
                    className="w-full px-2.5 py-1.5 border-0 text-left flex items-center gap-2 text-[12px] cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isActive
                        ? 'var(--ds-background-selected)'
                        : 'transparent',
                      color: isActive ? 'var(--ds-text-selected)' : 'var(--ds-text)',
                    }}
                  >
                    <Avatar
                      displayName={user.displayName}
                      avatarUrl={user.avatarUrl}
                      size="xsmall"
                    />
                    <span className="truncate font-medium">{user.displayName}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {error && (
        <AdsSectionMessage appearance="error">
          <p className="m-0 text-[12px]">{error}</p>
        </AdsSectionMessage>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className="text-[11px] leading-tight"
          style={{
            color:
              isJsm && effectiveIsPublic
                ? 'var(--ds-text-warning, #974f0c)'
                : 'var(--ds-text-subtlest)',
          }}
        >
          {disabled
            ? ''
            : isJsm && effectiveIsPublic
              ? 'Notifies customer · click button to send'
              : `${modKey}↵ to send`}
        </span>

        <AdsButton
          appearance="primary"
          spacing="compact"
          isDisabled={!canSubmit}
          isLoading={submitting}
          onClick={() => void handleSubmit()}
        >
          {submitLabel}
        </AdsButton>
      </div>
    </div>
  );
}
