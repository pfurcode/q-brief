import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Bold, Code, Italic, List, SquareCode } from 'lucide-react';
import type { AdfMentionRef } from '../../core/adf/builder.ts';
import type { IssueComment } from '../../core/api/jira.ts';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import { AdsButton, AdsSectionMessage } from './ads/index.ts';

export interface CommentEditorProps {
  issueKey: string;
  commentId: string;
  initialText: string;
  initialMentions?: readonly AdfMentionRef[];
  onSaved: (updated: IssueComment) => void;
  onCancel: () => void;
  labels?: {
    save?: string;
    saving?: string;
    cancel?: string;
    placeholder?: string;
    bold?: string;
    italic?: string;
    inlineCode?: string;
    codeBlock?: string;
    bulletList?: string;
    shortcutHint?: string;
  };
}

const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '');

type FormatAction = 'bold' | 'italic' | 'code' | 'codeBlock' | 'bulletList';

function applyWrap(
  value: string,
  start: number,
  end: number,
  marker: string,
): { nextValue: string; nextStart: number; nextEnd: number } {
  const selected = value.slice(start, end);
  const wrapped = `${marker}${selected}${marker}`;
  return {
    nextValue: value.slice(0, start) + wrapped + value.slice(end),
    nextStart: start + marker.length,
    nextEnd: end + marker.length,
  };
}

export function CommentEditor({
  issueKey,
  commentId,
  initialText,
  initialMentions = [],
  onSaved,
  onCancel,
  labels,
}: CommentEditorProps) {
  const [text, setText] = useState(initialText);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mountedRef = useRef(true);
  const activeIssueKeyRef = useRef(issueKey);
  activeIssueKeyRef.current = issueKey;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const l = {
    save: labels?.save ?? 'Save',
    saving: labels?.saving ?? 'Saving…',
    cancel: labels?.cancel ?? 'Cancel',
    placeholder: labels?.placeholder ?? 'Edit comment…',
    bold: labels?.bold ?? 'Bold',
    italic: labels?.italic ?? 'Italic',
    inlineCode: labels?.inlineCode ?? 'Inline code',
    codeBlock: labels?.codeBlock ?? 'Code block',
    bulletList: labels?.bulletList ?? 'Bullet list',
    shortcutHint: labels?.shortcutHint ?? `${IS_MAC ? '⌘' : 'Ctrl+'}Enter to save · Esc to cancel`,
  };

  const handleFormat = (action: FormatAction) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    let nextValue = text;
    let nextStart = start;
    let nextEnd = end;

    if (action === 'bold') {
      ({ nextValue, nextStart, nextEnd } = applyWrap(text, start, end, '**'));
    } else if (action === 'italic') {
      ({ nextValue, nextStart, nextEnd } = applyWrap(text, start, end, '*'));
    } else if (action === 'code') {
      ({ nextValue, nextStart, nextEnd } = applyWrap(text, start, end, '`'));
    } else if (action === 'codeBlock') {
      const selected = text.slice(start, end);
      const prefix = start > 0 && !text.slice(0, start).endsWith('\n') ? '\n```\n' : '```\n';
      const suffix = '\n```';
      nextValue = text.slice(0, start) + prefix + selected + suffix + text.slice(end);
      nextStart = start + prefix.length;
      nextEnd = nextStart + selected.length;
    } else if (action === 'bulletList') {
      const selected = text.slice(start, end) || '';
      const lines = selected.split('\n').map((line) => (line.startsWith('- ') ? line : `- ${line}`));
      const replaced = lines.join('\n');
      nextValue = text.slice(0, start) + replaced + text.slice(end);
      nextStart = start + replaced.length;
      nextEnd = nextStart;
    }

    setText(nextValue);
    window.requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(nextStart, nextEnd);
    });
  };

  const handleSave = async () => {
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    const targetKey = issueKey;
    setSaving(true);
    setError(null);

    const activeMentions = initialMentions.filter((m) => trimmed.includes(`@${m.displayName}`));

    const res = await sendRuntimeMessage<IssueComment>({
      type: 'UPDATE_COMMENT',
      issueKey: targetKey,
      commentId,
      bodyText: trimmed,
      ...(activeMentions.length > 0 ? { mentions: activeMentions } : {}),
    });

    if (!mountedRef.current || activeIssueKeyRef.current !== targetKey) {
      return;
    }
    setSaving(false);
    if (res.ok && res.data) {
      onSaved(res.data);
    } else {
      setError(res.ok ? 'Failed to update comment.' : res.error.message || 'Failed to update comment.');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!saving) onCancel();
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void handleSave();
    }
  };

  const toolbarButtons: { action: FormatAction; title: string; icon: typeof Bold }[] = [
    { action: 'bold', title: l.bold, icon: Bold },
    { action: 'italic', title: l.italic, icon: Italic },
    { action: 'code', title: l.inlineCode, icon: Code },
    { action: 'codeBlock', title: l.codeBlock, icon: SquareCode },
    { action: 'bulletList', title: l.bulletList, icon: List },
  ];

  return (
    <div className="flex flex-col gap-2">
      <div
        className="rounded-[3px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--ds-surface)',
          borderColor: 'var(--ds-border-focused, #388bff)',
        }}
      >
        <div
          role="toolbar"
          aria-label="Formatting"
          className="flex items-center gap-0.5 px-1.5 py-1 border-b"
          style={{
            backgroundColor: 'var(--ds-surface-sunken)',
            borderColor: 'var(--ds-border)',
          }}
        >
          {toolbarButtons.map(({ action, title, icon: Icon }) => (
            <button
              key={action}
              type="button"
              disabled={saving}
              onClick={() => handleFormat(action)}
              aria-label={title}
              title={title}
              className="inline-flex items-center justify-center w-6 h-6 rounded-[3px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-1px] disabled:opacity-45 disabled:cursor-not-allowed"
              style={{ color: 'var(--ds-icon-subtle)' }}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ))}
        </div>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={saving}
          placeholder={l.placeholder}
          aria-label={l.placeholder}
          rows={3}
          autoFocus
          className="w-full px-2.5 py-2 text-[12px] leading-[18px] resize-y border-0 outline-none bg-transparent"
          style={{ color: 'var(--ds-text)' }}
        />
      </div>

      {error && (
        <AdsSectionMessage appearance="error">
          <p className="m-0 text-[11px]">{error}</p>
        </AdsSectionMessage>
      )}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[10px]" style={{ color: 'var(--ds-text-subtlest)' }}>
          {l.shortcutHint}
        </span>
        <div className="flex items-center gap-1.5">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            isDisabled={saving}
            onClick={onCancel}
          >
            {l.cancel}
          </AdsButton>
          <AdsButton
            appearance="primary"
            spacing="compact"
            isDisabled={saving || !text.trim()}
            isLoading={saving}
            onClick={() => void handleSave()}
          >
            {saving ? l.saving : l.save}
          </AdsButton>
        </div>
      </div>
    </div>
  );
}
