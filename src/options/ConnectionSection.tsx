import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { createDefaultQueues } from '../core/api/jql';
import { useI18n } from '../core/i18n/index.tsx';
import { sendRuntimeMessage } from '../core/messaging/bus';
import {
  getSiteCredentials,
  setSiteCredentials,
  updateLocalState,
  updateSyncConfig,
} from '../core/storage/repo';
import {
  DEFAULT_LOCAL_STORAGE,
  normalizeSiteUrl,
  type AuthMode,
  type CurrentUser,
  type LocalStorageSchema,
  type SiteConfig,
  type SyncStorageSchema,
} from '../core/storage/schema';
import {
  AdsButton,
  AdsIconButton,
  AdsLozenge,
  AdsSectionMessage,
  AdsTextField,
} from '../ui/components/ads';
import { detectOpenJiraSites } from '../ui/utils/detectJiraSites';

interface ConnectionSectionProps {
  syncConfig: SyncStorageSchema;
  localState: LocalStorageSchema;
  onSyncConfigChange: (next: SyncStorageSchema) => void;
}

function deriveSiteId(normalizedBaseUrl: string, existingSite: SiteConfig | null): string {
  if (existingSite && existingSite.baseUrl === normalizedBaseUrl) {
    return existingSite.id;
  }
  try {
    const host = new URL(normalizedBaseUrl).hostname.toLowerCase();
    return host.replace(/\.atlassian\.net$/, '') || host;
  } catch {
    return 'jira-cloud';
  }
}

function formatHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return baseUrl;
  }
}

function formatConnectionError(
  code: string | undefined,
  message: string,
  authMode: AuthMode,
): string {
  if (code === 'SESSION_EXPIRED') {
    if (authMode === 'session') {
      return 'Not signed into Jira. Open your Jira site in Chrome first, or use an API token.';
    }
    return 'Authentication failed. Check your Atlassian email and API token.';
  }
  if (code === 'FORBIDDEN') {
    return `Access denied by Jira Cloud. ${message}`;
  }
  if (code === 'NETWORK_ERROR') {
    return `Could not reach your Jira Cloud site. ${message}`;
  }
  return message || 'Connection test failed. Verify your site URL and credentials.';
}

export function ConnectionSection({
  syncConfig,
  localState,
  onSyncConfigChange,
}: ConnectionSectionProps) {
  const { t } = useI18n();
  const [siteInput, setSiteInput] = useState(syncConfig.site?.baseUrl ?? '');
  const [detectedSites, setDetectedSites] = useState<string[]>([]);
  const [authMode, setAuthMode] = useState<AuthMode>(syncConfig.site?.authMode ?? 'session');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [editing, setEditing] = useState(!syncConfig.site);

  const [testing, setTesting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [connectedUser, setConnectedUser] = useState<CurrentUser | null>(localState.currentUser);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void detectOpenJiraSites().then((sites) => {
      if (!active || sites.length === 0) return;
      setDetectedSites(sites);
      if (!syncConfig.site) {
        setSiteInput((current) => (current.trim() ? current : sites[0]));
      }
    });
    return () => {
      active = false;
    };
  }, [syncConfig.site]);

  useEffect(() => {
    if (syncConfig.site) {
      setSiteInput(syncConfig.site.baseUrl);
      setAuthMode(syncConfig.site.authMode);
    } else {
      setEditing(true);
    }
  }, [syncConfig.site]);

  useEffect(() => {
    setConnectedUser(localState.currentUser);
  }, [localState.currentUser]);

  useEffect(() => {
    let active = true;
    const siteId = syncConfig.site?.id;
    if (!siteId) {
      setEmail('');
      setToken('');
      return;
    }
    void getSiteCredentials(siteId).then((creds) => {
      if (!active) return;
      if (creds) {
        setEmail(creds.email);
        setToken(creds.token);
      }
    });
    return () => {
      active = false;
    };
  }, [syncConfig.site?.id]);

  const urlPreview = useMemo(() => {
    const trimmed = siteInput.trim();
    if (!trimmed) {
      return { normalized: null as string | null, error: null as string | null };
    }
    try {
      return { normalized: normalizeSiteUrl(trimmed), error: null };
    } catch (err) {
      return {
        normalized: null,
        error: err instanceof Error ? err.message : 'Invalid Jira Cloud site URL.',
      };
    }
  }, [siteInput]);

  const handleTestAndSave = async () => {
    setErrorMessage(null);
    setErrorCode(null);
    setSuccessMessage(null);

    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeSiteUrl(siteInput);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Invalid Jira Cloud site URL.');
      return;
    }

    const trimmedEmail = email.trim();
    const trimmedToken = token.trim();

    if (authMode === 'api_token') {
      if (!trimmedEmail) {
        setErrorMessage('Enter your Atlassian account email address.');
        return;
      }
      if (!trimmedToken) {
        setErrorMessage('Enter your Atlassian Personal API Token.');
        return;
      }
    }

    setTesting(true);
    try {
      const previousSiteId = syncConfig.site?.id;
      const siteId = deriveSiteId(normalizedUrl, syncConfig.site);
      const nextSite: SiteConfig = {
        id: siteId,
        baseUrl: normalizedUrl,
        authMode,
      };

      const creds =
        authMode === 'api_token' ? { email: trimmedEmail, token: trimmedToken } : undefined;

      const response = await sendRuntimeMessage<CurrentUser>({
        type: 'TEST_CONNECTION',
        site: nextSite,
        ...(creds ? { credentials: creds } : {}),
      });

      if (!response.ok) {
        setErrorCode(response.error.code);
        setErrorMessage(
          formatConnectionError(response.error.code, response.error.message, authMode),
        );
        return;
      }

      const updatedSync = await updateSyncConfig((prev) => ({
        ...prev,
        site: nextSite,
      }));
      onSyncConfigChange(updatedSync);

      if (previousSiteId && previousSiteId !== siteId) {
        await setSiteCredentials(previousSiteId, null);
      }
      if (authMode === 'api_token' && creds) {
        await setSiteCredentials(siteId, creds);
      } else {
        await setSiteCredentials(siteId, null);
      }

      const user = response.data;
      setConnectedUser(user);

      let seededQueues = false;
      if (updatedSync.queues.length === 0) {
        const defaults = createDefaultQueues(siteId);
        const withQueues = await updateSyncConfig((prev) =>
          prev.queues.length === 0 ? { ...prev, queues: defaults } : prev,
        );
        onSyncConfigChange(withQueues);
        seededQueues = true;
      }

      const userLabel = user.emailAddress
        ? `${user.displayName} (${user.emailAddress})`
        : user.displayName;
      setSuccessMessage(
        seededQueues
          ? `Connected as ${userLabel}. Starter queues created.`
          : `Connected as ${userLabel}.`,
      );
      setEditing(false);

      await Promise.all([
        sendRuntimeMessage({ type: 'SYNC_ALARM' }),
        sendRuntimeMessage({ type: 'POLL_NOW' }),
      ]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unexpected error while testing connection.',
      );
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = async () => {
    const existingSiteId = syncConfig.site?.id;
    setDisconnecting(true);
    setErrorMessage(null);
    setErrorCode(null);
    setSuccessMessage(null);

    try {
      const nextSync = await updateSyncConfig((prev) => ({
        ...prev,
        site: null,
      }));
      onSyncConfigChange(nextSync);

      if (existingSiteId) {
        await setSiteCredentials(existingSiteId, null);
      }

      await updateLocalState((prev) => ({
        ...prev,
        credentials: {},
        currentUser: null,
        snapshots: {},
        unreadKeys: [],
        syncState: { ...DEFAULT_LOCAL_STORAGE.syncState },
      }));

      setConnectedUser(null);
      setConfirmDisconnect(false);
      setSiteInput('');
      setEmail('');
      setToken('');
      setEditing(true);
      await sendRuntimeMessage({ type: 'SYNC_ALARM' });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to disconnect site.');
    } finally {
      setDisconnecting(false);
    }
  };

  const isConnected = Boolean(syncConfig.site);

  // Compact connected summary strip
  if (isConnected && !editing && syncConfig.site) {
    const host = formatHost(syncConfig.site.baseUrl);
    return (
      <section className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] px-[var(--options-card-inset)] py-4.5 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-2.5 min-w-0">
            <Globe className="w-4 h-4 shrink-0 text-[var(--ds-icon-brand,#0c66e4)]" />
            <span className="text-[14px] font-semibold text-[var(--ds-text,#172b4d)] truncate">
              {host}
            </span>
            <AdsLozenge appearance="success">{t('common.connected')}</AdsLozenge>
            <AdsLozenge appearance="default">
              {syncConfig.site.authMode === 'api_token'
                ? t('connection.apiToken')
                : t('connection.browserSession')}
            </AdsLozenge>
            {connectedUser && (
              <span className="text-xs text-[var(--ds-text-subtle,#44546f)] truncate">
                {connectedUser.displayName}
                {connectedUser.emailAddress ? ` (${connectedUser.emailAddress})` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <AdsButton
              appearance="default"
              iconBefore={<Pencil className="w-3.5 h-3.5 shrink-0" />}
              onClick={() => {
                setSuccessMessage(null);
                setErrorMessage(null);
                setEditing(true);
              }}
            >
              {t('common.change')}
            </AdsButton>
            <AdsButton
              appearance="subtle"
              className="gridline-subtle-trail-md"
              isDisabled={disconnecting}
              iconBefore={<LogOut className="w-3.5 h-3.5 shrink-0 text-[var(--ds-icon-danger,#c9372c)]" />}
              onClick={() => setConfirmDisconnect((cur) => !cur)}
            >
              {t('common.disconnect')}
            </AdsButton>
          </div>
        </div>

        {confirmDisconnect && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[5px] border text-xs"
            style={{
              backgroundColor: 'var(--ds-background-danger)',
              borderColor: 'var(--ds-border-danger)',
              color: 'var(--ds-text-danger)',
            }}
          >
            <span className="font-medium">
              Disconnect {host}? Cached queues and local credentials will be cleared.
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <AdsButton
                appearance="subtle"
                spacing="compact"
                isDisabled={disconnecting}
                onClick={() => setConfirmDisconnect(false)}
              >
                {t('common.cancel')}
              </AdsButton>
              <AdsButton
                appearance="danger"
                spacing="compact"
                isDisabled={disconnecting}
                isLoading={disconnecting}
                onClick={() => void handleDisconnect()}
              >
                {t('common.disconnect')}
              </AdsButton>
            </div>
          </div>
        )}

        {successMessage && (
          <div className="flex items-center gap-1.5 text-xs text-[var(--ds-text-success,#216e4e)]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] px-[var(--options-card-inset)] py-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            className="w-7 h-7 rounded-[5px] inline-flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'var(--ds-background-information, #e9f2ff)',
              color: 'var(--ds-icon-brand, #0c66e4)',
            }}
          >
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <h2 className="text-[15px] font-semibold text-[var(--ds-text,#172b4d)] m-0">
                {isConnected ? t('connection.connectedHeading') : t('connection.connectHeading')}
              </h2>
              {!isConnected && <AdsLozenge appearance="inprogress">{t('connection.stepOne')}</AdsLozenge>}
            </div>
            <p className="m-0 text-xs text-[var(--ds-text-subtle,#44546f)]">
              {isConnected ? (
                <>
                  Update your <code className="font-mono text-[11px]">*.atlassian.net</code> site
                  or authentication method.
                </>
              ) : (
                <>
                  Enter your <code className="font-mono text-[11px]">*.atlassian.net</code>{' '}
                  subdomain.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isConnected && (
            <>
              <AdsButton
                appearance="subtle"
                onClick={() => {
                  if (syncConfig.site) {
                    setSiteInput(syncConfig.site.baseUrl);
                    setAuthMode(syncConfig.site.authMode);
                  }
                  setErrorMessage(null);
                  setEditing(false);
                }}
              >
                Cancel
              </AdsButton>
              <AdsButton
                appearance="danger"
                isDisabled={disconnecting || testing}
                iconBefore={<LogOut className="w-3.5 h-3.5 shrink-0" />}
                onClick={() => setConfirmDisconnect((cur) => !cur)}
              >
                Disconnect
              </AdsButton>
            </>
          )}
        </div>
      </div>

      {isConnected && confirmDisconnect && syncConfig.site && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[5px] border text-xs"
          style={{
            backgroundColor: 'var(--ds-background-danger)',
            borderColor: 'var(--ds-border-danger)',
            color: 'var(--ds-text-danger)',
          }}
        >
          <span className="font-medium">
            Disconnect {formatHost(syncConfig.site.baseUrl)}? Cached queues and local credentials
            will be cleared.
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <AdsButton
              appearance="subtle"
              spacing="compact"
              isDisabled={disconnecting}
              onClick={() => setConfirmDisconnect(false)}
            >
              {t('common.cancel')}
            </AdsButton>
            <AdsButton
              appearance="danger"
              spacing="compact"
              isDisabled={disconnecting}
              isLoading={disconnecting}
              onClick={() => void handleDisconnect()}
            >
              {t('common.disconnect')}
            </AdsButton>
          </div>
        </div>
      )}

      {/* Auto-detected Jira tabs banner for first-time setup */}
      {!isConnected && detectedSites.length > 0 && (
        <div
          className="rounded-[5px] border px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--ds-background-information, #e9f2ff)',
            borderColor: 'var(--ds-border-information, var(--ds-border, #091e4224))',
          }}
        >
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium"
            style={{ color: 'var(--ds-text-information, #0055cc)' }}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Detected from open Jira {detectedSites.length === 1 ? 'tab' : 'tabs'}:
          </span>
          <div className="flex items-center flex-wrap gap-1.5">
            {detectedSites.map((origin) => {
              const host = origin.replace(/^https:\/\//, '');
              const selected = urlPreview.normalized === origin;
              return (
                <button
                  key={origin}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setSiteInput(origin);
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className="inline-flex items-center h-6 px-2 rounded-[4px] text-[11px] font-medium leading-none border cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                  style={{
                    backgroundColor: selected
                      ? 'var(--ds-background-selected, #e9f2ff)'
                      : 'var(--ds-surface, #ffffff)',
                    borderColor: selected
                      ? 'var(--ds-border-selected, #0c66e4)'
                      : 'var(--ds-border, #091e4224)',
                    color: selected
                      ? 'var(--ds-text-selected, #0c66e4)'
                      : 'var(--ds-text, #172b4d)',
                  }}
                >
                  {host}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Site URL + Auth Mode + Action Row */}
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_auto] gap-3 items-start">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="qbrief-site-input"
              className="text-xs font-semibold text-[var(--ds-text,#172b4d)]"
            >
              Jira Cloud site
            </label>
            <span className="text-[11px] text-[var(--ds-text-subtlest,#626f86)]">
              e.g. <code className="font-mono">acme</code> →{' '}
              <code className="font-mono">https://acme.atlassian.net</code>
            </span>
          </div>
          <AdsTextField
            id="qbrief-site-input"
            name="siteUrl"
            type="text"
            value={siteInput}
            onChange={(e) => {
              setSiteInput(e.currentTarget.value);
              if (errorMessage) setErrorMessage(null);
              if (successMessage) setSuccessMessage(null);
            }}
            placeholder="acme or https://acme.atlassian.net"
            autoComplete="off"
            spellCheck={false}
            isInvalid={Boolean(urlPreview.error)}
          />
          {urlPreview.error ? (
            <p className="m-0 text-[11px] text-[var(--ds-text-danger,#ae2e24)]">
              {urlPreview.error}
            </p>
          ) : (
            <div className="flex items-center flex-wrap gap-1.5 min-h-[18px]">
              {urlPreview.normalized && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ds-text-success,#216e4e)]">
                  <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <code className="font-mono">{urlPreview.normalized}</code>
                </span>
              )}
              {isConnected && detectedSites.length > 0 && (
                <>
                  <span className="text-[11px] text-[var(--ds-text-subtlest,#626f86)]">
                    · Open tabs:
                  </span>
                  {detectedSites.map((origin) => {
                    const host = origin.replace(/^https:\/\//, '');
                    const selected = urlPreview.normalized === origin;
                    return (
                      <button
                        key={origin}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setSiteInput(origin);
                          setErrorMessage(null);
                          setSuccessMessage(null);
                        }}
                        className="inline-flex items-center h-5 px-1.5 rounded-[3px] text-[11px] font-medium leading-none border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] focus-visible:outline-offset-1"
                        style={{
                          backgroundColor: selected
                            ? 'var(--ds-background-selected)'
                            : 'var(--ds-background-neutral)',
                          color: selected ? 'var(--ds-text-selected)' : 'var(--ds-text-subtle)',
                        }}
                      >
                        {host}
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        {/* Segmented Auth Mode */}
        <div className="flex flex-col gap-1.5 shrink-0">
          <span className="text-xs font-semibold text-[var(--ds-text,#172b4d)]">
            Authentication
          </span>
          <div
            className="inline-flex items-center p-0.5 rounded-[6px] bg-[var(--ds-surface-sunken,#f7f8f9)] border border-[var(--ds-border,#091e4224)] shrink-0"
            role="radiogroup"
            aria-label={t('connection.authModeAria')}
          >
            <button
              type="button"
              role="radio"
              aria-checked={authMode === 'session'}
              onClick={() => {
                setAuthMode('session');
                setErrorMessage(null);
              }}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[4px] text-xs font-medium border-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                authMode === 'session'
                  ? 'bg-[var(--ds-surface,#ffffff)] text-[var(--ds-text-selected,#0c66e4)] shadow-xs'
                  : 'bg-transparent text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('connection.browserSession')}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={authMode === 'api_token'}
              onClick={() => {
                setAuthMode('api_token');
                setErrorMessage(null);
              }}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[4px] text-xs font-medium border-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ds-border-focused,#388bff)] ${
                authMode === 'api_token'
                  ? 'bg-[var(--ds-surface,#ffffff)] text-[var(--ds-text-selected,#0c66e4)] shadow-xs'
                  : 'bg-transparent text-[var(--ds-text-subtle,#44546f)] hover:text-[var(--ds-text,#172b4d)]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('connection.apiToken')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 shrink-0">
          <span className="hidden md:block text-xs font-semibold invisible" aria-hidden="true">
            Action
          </span>
          <AdsButton
            appearance="primary"
            isLoading={testing}
            isDisabled={testing || disconnecting || !siteInput.trim() || Boolean(urlPreview.error)}
            onClick={() => void handleTestAndSave()}
          >
            {isConnected ? t('common.save') : t('connection.connectSite')}
          </AdsButton>
        </div>
      </div>

      {/* Browser Session Explanation (shown when session mode selected) */}
      {authMode === 'session' && (
        <div className="rounded-[5px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ds-text-subtle,#44546f)]">
          <div className="flex items-center flex-wrap gap-2 min-w-0">
            <AdsLozenge appearance="success">{t('common.recommended')}</AdsLozenge>
            <span>{t('connection.sessionDesc')}</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ds-text-subtlest,#626f86)] shrink-0">
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
            {t('connection.directPrivacy')}
          </span>
        </div>
      )}

      {/* API Token Credentials (shown only when API token selected) */}
      {authMode === 'api_token' && (
        <div className="rounded-[5px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface-sunken,#f7f8f9)] p-4 flex flex-col gap-3">
          <p className="m-0 text-xs text-[var(--ds-text-subtle,#44546f)]">
            {t('connection.apiTokenDesc')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="qbrief-email-input"
                className="text-xs font-semibold text-[var(--ds-text,#172b4d)]"
              >
                {t('connection.emailLabel')}
              </label>
              <AdsTextField
                id="qbrief-email-input"
                name="atlassianEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
                placeholder={t('connection.emailPlaceholder')}
                autoComplete="email"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="qbrief-token-input"
                className="text-xs font-semibold text-[var(--ds-text,#172b4d)]"
              >
                {t('connection.apiToken')}
              </label>
              <AdsTextField
                id="qbrief-token-input"
                name="apiToken"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.currentTarget.value)}
                placeholder={t('connection.apiTokenPlaceholder')}
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                elemAfterInput={
                  <div className="pr-1">
                    <AdsIconButton
                      appearance="subtle"
                      spacing="compact"
                      label={showToken ? t('connection.hideToken') : t('connection.showToken')}
                      icon={
                        showToken ? (
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                        )
                      }
                      onClick={() => setShowToken((prev) => !prev)}
                    />
                  </div>
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ds-text-subtle,#44546f)]">
            <span>
              Stored locally on this device. Never synced or shared.
            </span>
            <a
              href="https://id.atlassian.com/manage-profile/security/api-tokens"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[var(--ds-link,#0c66e4)] hover:underline"
            >
              <span>{t('connection.createApiToken')}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>
      )}

      {errorMessage && (
        <AdsSectionMessage
          appearance="error"
          title={t('connection.connectionFailed')}
          actions={
            errorCode === 'SESSION_EXPIRED' && authMode === 'session' && urlPreview.normalized
              ? [
                  {
                    key: 'open-jira-signin',
                    label: t('connection.openUrlToSignIn', { url: urlPreview.normalized }),
                    href: urlPreview.normalized,
                    target: '_blank',
                  },
                ]
              : undefined
          }
        >
          <p className="m-0 text-xs leading-relaxed">{errorMessage}</p>
        </AdsSectionMessage>
      )}
    </section>
  );
}
