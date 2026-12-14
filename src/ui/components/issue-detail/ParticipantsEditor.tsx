import { useEffect, useRef, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import type { MentionUser } from '../../../core/api/jira.ts';
import { useI18n } from '../../../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../../../core/messaging/bus.ts';
import { Avatar } from '../Avatar.tsx';

export interface ParticipantsEditorProps {
  issueKey: string;
  participants: readonly MentionUser[];
  loading: boolean;
  updating: boolean;
  hasRowsBelow?: boolean;
  onAddParticipant: (accountId: string) => void;
  onRemoveParticipant: (accountId: string) => void;
}

export function ParticipantsEditor({
  issueKey,
  participants,
  loading,
  updating,
  hasRowsBelow = false,
  onAddParticipant,
  onRemoveParticipant,
}: ParticipantsEditorProps) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MentionUser[]>([]);
  const [searching, setSearching] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAdding(false);
    setQuery('');
    setResults([]);
    setSearching(false);
  }, [issueKey]);

  useEffect(() => {
    if (!adding) return;
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void sendRuntimeMessage<MentionUser[]>({
        type: 'SEARCH_USERS',
        issueKey,
        query,
      }).then((res) => {
        if (!active) return;
        setSearching(false);
        setResults(res.ok && Array.isArray(res.data) ? res.data : []);
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [adding, issueKey, query]);

  useEffect(() => {
    if (!adding) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setAdding(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [adding]);

  const existingIds = new Set(participants.map((p) => p.accountId));
  const filteredResults = results.filter((user) => !existingIds.has(user.accountId));

  return (
    <div
      className={`col-span-2 pt-1 ${hasRowsBelow ? 'pb-2 border-b ' : ''}flex items-start gap-3 min-w-0`}
      style={{ borderColor: 'var(--ds-border)' }}
    >
      <dt
        className="text-[12px] font-medium leading-[16px] shrink-0 pt-0.5"
        style={{ color: 'var(--ds-text-subtle)' }}
      >
        {t('detail.participants')}
      </dt>
      <dd className="flex-1 flex items-center flex-wrap gap-1 min-w-0 m-0">
        {participants.length > 0 ? (
          participants.map((user) => (
            <span
              key={user.accountId}
              className="inline-flex items-center gap-1 h-[22px] pl-1 pr-0.5 rounded-[3px] text-[11px] font-medium max-w-full"
              style={{
                backgroundColor: 'var(--ds-background-neutral)',
                color: 'var(--ds-text)',
              }}
            >
              <Avatar
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                size="xsmall"
              />
              <span className="truncate max-w-[130px]">{user.displayName}</span>
              <button
                type="button"
                disabled={updating}
                aria-label={`${t('detail.removeParticipant')}: ${user.displayName}`}
                title={t('detail.removeParticipant')}
                onClick={() => onRemoveParticipant(user.accountId)}
                className="w-4 h-4 inline-flex items-center justify-center rounded-[2px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                style={{ color: 'var(--ds-icon-subtle)' }}
              >
                <X className="w-2.5 h-2.5" aria-hidden="true" />
              </button>
            </span>
          ))
        ) : !adding ? (
          <span className="text-[12px]" style={{ color: 'var(--ds-text-subtlest)' }}>
            {loading ? t('common.loading') : t('common.none')}
          </span>
        ) : null}

        {adding ? (
          <div
            ref={containerRef}
            className="relative inline-flex items-center"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setQuery('');
                setAdding(false);
              }
            }}
          >
            <input
              type="text"
              role="combobox"
              aria-expanded={adding}
              aria-autocomplete="list"
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              placeholder={t('detail.participantPlaceholder')}
              aria-label={t('detail.participantPlaceholder')}
              autoFocus
              disabled={updating}
              className="ads-input h-[22px] w-[160px] px-1.5 text-[11px]"
            />

            <div
              role="listbox"
              aria-label={t('detail.addParticipant')}
              className="absolute left-0 top-full mt-1 z-30 w-[210px] max-h-[160px] overflow-y-auto rounded-[4px] border shadow-md py-1"
              style={{
                backgroundColor: 'var(--ds-surface-overlay, #ffffff)',
                borderColor: 'var(--ds-border)',
              }}
            >
              {searching ? (
                <div
                  className="px-2.5 py-1.5 text-[11px] flex items-center gap-1.5"
                  style={{ color: 'var(--ds-text-subtle)' }}
                >
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>{t('common.searching')}</span>
                </div>
              ) : filteredResults.length === 0 ? (
                <div
                  className="px-2.5 py-1.5 text-[11px]"
                  style={{ color: 'var(--ds-text-subtlest)' }}
                >
                  {t('common.none')}
                </div>
              ) : (
                filteredResults.map((user) => (
                  <button
                    key={user.accountId}
                    type="button"
                    role="option"
                    aria-selected={false}
                    disabled={updating}
                    onClick={() => {
                      onAddParticipant(user.accountId);
                      setQuery('');
                      setAdding(false);
                    }}
                    className="w-full px-2.5 py-1.5 flex items-center gap-1.5 text-left text-[12px] border-0 bg-transparent cursor-pointer hover:bg-[var(--ds-surface-hovered)] focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-[-2px]"
                    style={{ color: 'var(--ds-text)' }}
                  >
                    <Avatar
                      displayName={user.displayName}
                      avatarUrl={user.avatarUrl}
                      size="xsmall"
                    />
                    <span className="truncate">{user.displayName}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={updating}
            aria-label={t('detail.addParticipant')}
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-0.5 px-1.5 h-[20px] rounded-[3px] text-[11px] border-0 bg-[var(--ds-background-neutral)] cursor-pointer hover:bg-[var(--ds-background-neutral-hovered)] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>{t('common.add')}</span>
          </button>
        )}
      </dd>
    </div>
  );
}
