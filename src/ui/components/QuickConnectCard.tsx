import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { createDefaultQueues } from '../../core/api/jql.ts';
import { useI18n } from '../../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import { updateSyncConfig } from '../../core/storage/repo.ts';
import {
  normalizeSiteUrl,
  type CurrentUser,
  type SiteConfig,
} from '../../core/storage/schema.ts';
import { detectOpenJiraSites } from '../utils/detectJiraSites.ts';
import { AdsButton, AdsLozenge, AdsSectionMessage, AdsTextField } from './ads/index.ts';

export interface QuickConnectCardProps {
  onOpenSettings: () => void;
}

function deriveSiteId(normalizedBaseUrl: string): string {
  try {
    const host = new URL(normalizedBaseUrl).hostname.toLowerCase();
    return host.replace(/\.atlassian\.net$/, '') || host;
  } catch {
    return 'jira-cloud';
  }
}

function formatHost(origin: string): string {
  return origin.replace(/^https?:\/\//, '');
}

const ONBOARDING_STEP_KEYS = [
  { num: 1, key: 'quickConnect.stepConnect' },
  { num: 2, key: 'quickConnect.stepQueues' },
  { num: 3, key: 'quickConnect.stepTriage' },
] as const;

export function QuickConnectCard({ onOpenSettings }: QuickConnectCardProps) {
  const { t } = useI18n();
  const [siteInput, setSiteInput] = useState('');
  const [detectedSites, setDetectedSites] = useState<string[]>([]);
  const [connectingUrl, setConnectingUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);

  const connecting = connectingUrl !== null;

  useEffect(() => {
    let active = true;
    void detectOpenJiraSites().then((sites) => {
      if (!active || sites.length === 0) return;
      setDetectedSites(sites);
    });
    return () => {
      active = false;
    };
  }, []);

  const preview = useMemo(() => {
    const trimmed = siteInput.trim();
    if (!trimmed) return { normalized: null as string | null, error: null as string | null };
    try {
      return { normalized: normalizeSiteUrl(trimmed), error: null };
    } catch (err) {
      return {
        normalized: null,
        error: err instanceof Error ? err.message : 'Enter your *.atlassian.net site.',
      };
    }
  }, [siteInput]);

  const connectToSite = async (normalizedBaseUrl: string) => {
    if (connecting) return;

    setConnectingUrl(normalizedBaseUrl);
    setErrorMessage(null);
    setAuthUrl(null);

    const site: SiteConfig = {
      id: deriveSiteId(normalizedBaseUrl),
      baseUrl: normalizedBaseUrl,
      authMode: 'session',
    };

    try {
      const response = await sendRuntimeMessage<CurrentUser>({
        type: 'TEST_CONNECTION',
        site,
      });

      if (!response.ok) {
        if (response.error.code === 'SESSION_EXPIRED') {
          setAuthUrl(site.baseUrl);
          setErrorMessage(t('quickConnect.sessionExpiredHint'));
        } else {
          setErrorMessage(response.error.message || t('quickConnect.connectFailed'));
        }
        return;
      }

      await updateSyncConfig((prev) => {
        const existingQueues = prev.queues.filter((q) => q.siteId === site.id);
        const queues = existingQueues.length > 0 ? prev.queues : createDefaultQueues(site.id);
        return {
          ...prev,
          site,
          queues,
          ui: {
            ...prev.ui,
            defaultQueueId: prev.ui.defaultQueueId ?? queues[0]?.id ?? null,
          },
        };
      });

      void sendRuntimeMessage({ type: 'POLL_NOW' });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setConnectingUrl(null);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (connecting) return;

    if (!preview.normalized) {
      setErrorMessage(preview.error ?? t('quickConnect.enterSiteError'));
      setAuthUrl(null);
      return;
    }

    await connectToSite(preview.normalized);
  };

  const handleOpenJiraSignIn = () => {
    if (!authUrl) return;
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: authUrl });
    } else {
      window.open(authUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <main className="flex-1 px-5 py-4 flex flex-col items-center justify-center overflow-y-auto">
      <div className="w-full max-w-[360px] flex flex-col gap-3.5">
        {/* Welcome Header */}
        <div className="flex flex-col items-center text-center gap-1.5">
          <div
            className="w-9 h-9 rounded-[6px] flex items-center justify-center"
            style={{
              backgroundColor: 'var(--ds-background-information)',
              color: 'var(--ds-icon-brand)',
            }}
          >
            <Globe className="w-5 h-5 block" aria-hidden="true" />
          </div>
          <h2 className="text-[15px] font-semibold m-0" style={{ color: 'var(--ds-text)' }}>
            {t('quickConnect.welcome')}
          </h2>
          <p
            className="text-[12px] leading-snug m-0"
            style={{ color: 'var(--ds-text-subtle)' }}
          >
            {t('quickConnect.subtitle')}
          </p>
        </div>

        {/* Compact 3-Step Visual Flow */}
        <ol
          aria-label={t('quickConnect.stepsAria')}
          className="m-0 list-none flex items-center justify-between gap-1 px-2.5 py-2 rounded-[6px] border"
          style={{
            backgroundColor: 'var(--ds-surface-sunken)',
            borderColor: 'var(--ds-border)',
          }}
        >
          {ONBOARDING_STEP_KEYS.map((step, index) => (
            <li key={step.num} className="flex items-center gap-1 min-w-0">
              <span
                className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0"
                style={
                  step.num === 1
                    ? {
                        backgroundColor: 'var(--ds-background-brand-bold)',
                        color: 'var(--ds-text-inverse)',
                      }
                    : {
                        backgroundColor: 'var(--ds-background-neutral)',
                        color: 'var(--ds-text-subtle)',
                      }
                }
              >
                {step.num}
              </span>
              <span
                className="text-[11px] font-medium truncate"
                style={{
                  color: step.num === 1 ? 'var(--ds-text)' : 'var(--ds-text-subtle)',
                }}
              >
                {t(step.key)}
              </span>
              {index < ONBOARDING_STEP_KEYS.length - 1 && (
                <ArrowRight
                  className="w-3 h-3 shrink-0 ml-0.5"
                  style={{ color: 'var(--ds-icon-subtle)' }}
                  aria-hidden="true"
                />
              )}
            </li>
          ))}
        </ol>

        {/* Auto-Detected Jira Cloud Sites */}
        {detectedSites.length > 0 && (
          <div
            className="rounded-[6px] border p-2.5 flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--ds-background-information)',
              borderColor: 'var(--ds-border-information, var(--ds-border))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
                style={{ color: 'var(--ds-text-information, var(--ds-text))' }}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {detectedSites.length === 1
                  ? t('quickConnect.detectedOne')
                  : t('quickConnect.detectedMany')}
              </span>
              <AdsLozenge appearance="inprogress">{t('quickConnect.oneClick')}</AdsLozenge>
            </div>

            <div className="flex flex-col gap-1.5">
              {detectedSites.map((origin) => {
                const isThisConnecting = connectingUrl === origin;
                return (
                  <div
                    key={origin}
                    className="flex items-center justify-between gap-2 rounded-[4px] px-2.5 py-1.5 border"
                    style={{
                      backgroundColor: 'var(--ds-surface)',
                      borderColor: 'var(--ds-border)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Globe
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--ds-icon-brand)' }}
                        aria-hidden="true"
                      />
                      <span
                        className="text-[12px] font-medium truncate"
                        style={{ color: 'var(--ds-text)' }}
                        title={origin}
                      >
                        {formatHost(origin)}
                      </span>
                    </div>
                    <AdsButton
                      appearance="primary"
                      spacing="compact"
                      isLoading={isThisConnecting}
                      isDisabled={connecting && !isThisConnecting}
                      onClick={() => void connectToSite(origin)}
                    >
                      {t('common.connect')}
                    </AdsButton>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Manual Subdomain / URL Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="quick-connect-site"
              className="text-[11px] font-semibold"
              style={{ color: 'var(--ds-text-subtle)' }}
            >
              {detectedSites.length > 0
                ? t('quickConnect.siteLabelAnother')
                : t('quickConnect.siteLabelFirst')}
            </label>
            <AdsTextField
              id="quick-connect-site"
              value={siteInput}
              onChange={(e) => {
                setSiteInput(e.currentTarget.value);
                if (errorMessage) {
                  setErrorMessage(null);
                  setAuthUrl(null);
                }
              }}
              placeholder={t('quickConnect.sitePlaceholder')}
              autoFocus={detectedSites.length === 0}
              disabled={connecting}
              isInvalid={Boolean(siteInput.trim() && preview.error)}
            />

            {/* Live URL Preview */}
            {preview.normalized ? (
              <div
                className="flex items-center gap-1.5 text-[11px] min-w-0"
                style={{ color: 'var(--ds-text-success, var(--ds-text-subtle))' }}
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                <code className="font-mono truncate">{preview.normalized}</code>
              </div>
            ) : siteInput.trim() && preview.error ? (
              <span className="text-[11px]" style={{ color: 'var(--ds-text-danger)' }}>
                {preview.error}
              </span>
            ) : (
              <span className="text-[11px]" style={{ color: 'var(--ds-text-subtlest)' }}>
                {t('quickConnect.siteHintPrefix')}{' '}
                <code className="font-mono">acme</code> →{' '}
                <code className="font-mono">https://acme.atlassian.net</code>)
              </span>
            )}
          </div>

          <AdsButton
            type="submit"
            appearance={detectedSites.length > 0 ? 'default' : 'primary'}
            className="w-full"
            isLoading={Boolean(preview.normalized && connectingUrl === preview.normalized)}
            isDisabled={connecting || !siteInput.trim() || Boolean(preview.error)}
          >
            {t('quickConnect.connectWithSession')}
          </AdsButton>
        </form>

        {/* Error / Auth Feedback */}
        {errorMessage && (
          <AdsSectionMessage appearance={authUrl ? 'warning' : 'error'}>
            <div className="flex flex-col gap-2">
              <p className="m-0 text-[12px] leading-snug">{errorMessage}</p>
              {authUrl && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    onClick={handleOpenJiraSignIn}
                    iconAfter={<ExternalLink className="w-3 h-3" aria-hidden="true" />}
                  >
                    {t('quickConnect.openJiraSignIn')}
                  </AdsButton>
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    isLoading={connecting}
                    isDisabled={connecting}
                    onClick={() => void connectToSite(authUrl)}
                  >
                    {t('common.retry')}
                  </AdsButton>
                </div>
              )}
            </div>
          </AdsSectionMessage>
        )}

        {/* Compact Auth Info & API Token Link */}
        <div
          className="rounded-[6px] border px-2.5 py-2 flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--ds-surface-sunken)',
            borderColor: 'var(--ds-border)',
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldCheck
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--ds-icon-brand)' }}
              aria-hidden="true"
            />
            <span
              className="text-[11px] leading-snug truncate"
              style={{ color: 'var(--ds-text-subtle)' }}
            >
              {t('quickConnect.browserSessionDesc')}
            </span>
          </div>
          <AdsButton
            appearance="subtle"
            spacing="compact"
            onClick={onOpenSettings}
            iconBefore={<KeyRound className="w-3 h-3" aria-hidden="true" />}
          >
            {t('common.settings')}
          </AdsButton>
        </div>

        {/* Privacy Reassurance */}
        <div
          className="flex items-center justify-center gap-1.5 text-[11px]"
          style={{ color: 'var(--ds-text-subtlest)' }}
        >
          <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{t('quickConnect.privacyLine')}</span>
        </div>
      </div>
    </main>
  );
}
