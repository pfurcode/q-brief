import { ArrowRight, Check, Copy, ExternalLink, KeyRound, Lock } from 'lucide-react';
import { AdsButton, AdsLozenge, AdsSectionMessage } from '../ads/index.ts';
import { API_TOKENS_URL, JQL_EXAMPLES } from './data.ts';
import { Kbd, SectionHeading } from './primitives.tsx';

export function QuickStartPanel() {
  const steps = [
    {
      num: '1',
      title: 'Connect Jira Cloud',
      body: 'Enter your https://your-site.atlassian.net URL in Settings or Quick Connect. Q Brief uses your active Chrome Jira session by default.',
    },
    {
      num: '2',
      title: 'Select or create queues',
      body: 'Open Queues in the popup. Import JSM queues, starred Jira filters, or add custom JQL queries.',
    },
    {
      num: '3',
      title: 'Set Spaces, Schedule, and Display',
      body: 'Filter Jira projects in Spaces. Set poll intervals and work hours in Preferences. Select visible fields in Display.',
    },
  ];

  return (
    <div className="flex flex-col gap-3.5">
      <p
        className="text-[13px] leading-[19px] m-0"
        style={{ color: 'var(--ds-text-subtle, #44546f)' }}
      >
        <strong style={{ color: 'var(--ds-text, #172b4d)' }}>Q Brief</strong> polls your Jira Cloud
        and JSM queues in the background so you can triage tickets from the Chrome toolbar.
      </p>

      <div className="flex flex-col gap-2">
        <SectionHeading>3-Step Setup</SectionHeading>
        <ol className="list-none p-0 m-0 flex flex-col gap-2">
          {steps.map((step) => (
            <li
              key={step.num}
              className="flex items-start gap-3 p-3 rounded-[6px]"
              style={{
                backgroundColor: 'var(--ds-surface-raised, #ffffff)',
                border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
              }}
            >
              <span
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[12px] font-bold shrink-0 mt-[1px]"
                style={{
                  backgroundColor: 'var(--ds-background-brand-bold, #0c66e4)',
                  color: 'var(--ds-text-inverse, #ffffff)',
                }}
              >
                {step.num}
              </span>
              <div className="min-w-0">
                <div
                  className="text-[13px] font-semibold leading-[18px]"
                  style={{ color: 'var(--ds-text, #172b4d)' }}
                >
                  {step.title}
                </div>
                <p
                  className="text-[12px] leading-[17px] mt-0.5 mb-0"
                  style={{ color: 'var(--ds-text-subtle, #44546f)' }}
                >
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <AdsSectionMessage appearance="information" title="Address Bar & Right-Click Shortcuts">
        Type <code className="text-[11px]">q </code> in the Chrome address bar to search cached
        tickets or open an issue key. Right-click any Jira key on a webpage to open it in Jira.
      </AdsSectionMessage>
    </div>
  );
}

export function AuthPermissionsPanel() {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2">
        <SectionHeading>Authentication Modes</SectionHeading>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Browser Session */}
          <div
            className="p-3 rounded-[6px] flex flex-col gap-1.5"
            style={{
              backgroundColor: 'var(--ds-surface-raised, #ffffff)',
              border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
                <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-success, #1f845a)' }} />
                Browser Session
              </span>
              <AdsLozenge appearance="success">Default</AdsLozenge>
            </div>
            <p
              className="text-[12px] leading-[17px] m-0"
              style={{ color: 'var(--ds-text-subtle, #44546f)' }}
            >
              Uses your active Chrome Jira login. Works with Okta, Google, and Entra ID SSO. No
              passwords or tokens are stored.
            </p>
          </div>

          {/* API Token */}
          <div
            className="p-3 rounded-[6px] flex flex-col gap-1.5"
            style={{
              backgroundColor: 'var(--ds-surface-raised, #ffffff)',
              border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
                <KeyRound className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ds-icon-information, #0c66e4)' }} />
                API Token
              </span>
              <AdsLozenge appearance="inprogress">Optional</AdsLozenge>
            </div>
            <p
              className="text-[12px] leading-[17px] m-0"
              style={{ color: 'var(--ds-text-subtle, #44546f)' }}
            >
              Use an API token for background polling without an active browser login, or if cookie
              policies block session requests. Stored locally on this device.
            </p>
            <a
              href={API_TOKENS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-medium no-underline hover:underline mt-0.5 w-fit"
              style={{ color: 'var(--ds-link, #0c66e4)' }}
            >
              Manage Atlassian API tokens
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <SectionHeading>Permissions &amp; Privacy</SectionHeading>
        <AdsSectionMessage appearance="success" title="Direct to Jira Cloud, no external servers">
          <ul className="m-0 pl-4 flex flex-col gap-1 text-[12px] leading-[17px]">
            <li>
              <strong>Scoped access:</strong> Only{' '}
              <code className="text-[11px]">https://*.atlassian.net/*</code>. Never{' '}
              <code className="text-[11px]">&lt;all_urls&gt;</code> or browsing history.
            </li>
            <li>
              <strong>No telemetry:</strong> No external servers, analytics, or tracking. Requests
              go directly from your browser to Jira Cloud.
            </li>
            <li>
              <strong>Optional alerts:</strong> Notification permission is requested only if you
              enable Desktop alerts in Settings.
            </li>
          </ul>
        </AdsSectionMessage>
      </div>
    </div>
  );
}

export function QueuesJqlPanel({
  copiedId,
  onCopy,
}: {
  copiedId: string | null;
  onCopy: (id: string, query: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2">
        <SectionHeading>Ready-to-Copy JQL Examples</SectionHeading>
        <div className="flex flex-col gap-2">
          {JQL_EXAMPLES.map((example) => {
            const isCopied = copiedId === example.id;
            return (
              <div
                key={example.id}
                className="p-2.5 rounded-[6px] flex flex-col gap-1.5"
                style={{
                  backgroundColor: 'var(--ds-surface-raised, #ffffff)',
                  border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-[13px] font-semibold truncate"
                      style={{ color: 'var(--ds-text, #172b4d)' }}
                    >
                      {example.title}
                    </span>
                    {example.badge && <AdsLozenge appearance="new">{example.badge}</AdsLozenge>}
                  </div>
                  <AdsButton
                    appearance={isCopied ? 'subtle' : 'default'}
                    spacing="compact"
                    iconBefore={
                      isCopied ? (
                        <Check
                          className="w-3.5 h-3.5 qbrief-check-pop"
                          style={{ color: 'var(--ds-icon-success, #1f845a)' }}
                        />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )
                    }
                    onClick={() => onCopy(example.id, example.query)}
                  >
                    {isCopied ? 'Copied' : 'Copy'}
                  </AdsButton>
                </div>

                <p
                  className="text-[12px] leading-[16px] m-0"
                  style={{ color: 'var(--ds-text-subtlest, #626f86)' }}
                >
                  {example.description}
                </p>

                <code
                  className="block text-[11px] leading-[16px] px-2 py-1.5 rounded-[4px] break-all select-all"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    backgroundColor: 'var(--ds-surface-sunken, #f7f8f9)',
                    color: 'var(--ds-text, #172b4d)',
                    border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.1))',
                  }}
                >
                  {example.query}
                </code>
              </div>
            );
          })}
        </div>
      </div>

      <AdsSectionMessage appearance="information" title="Jira Service Management (JSM) Queues">
        Open <strong>Queues</strong> in the popup and click <strong>JSM</strong> to import service
        desk queues directly with native filters and SLA badges.
      </AdsSectionMessage>
    </div>
  );
}

export function ShortcutsTipsPanel() {
  const shortcuts = [
    { keys: ['↑', '↓'], desc: 'Move selection up or down in the issue list' },
    { keys: ['Enter'], desc: 'Open the selected issue in the detail view' },
    { keys: ['Esc'], desc: 'Close context menus, popovers, or modals' },
  ];

  const tips = [
    {
      title: 'Right-click context menu',
      body: 'Right-click an issue row to mark read, assign or unassign, copy key/URL/Markdown, or open in Jira.',
    },
    {
      title: 'Hover quick actions',
      body: 'Hover an issue row to copy its key or link, or open it in Jira.',
    },
  ];

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2">
        <SectionHeading>Keyboard Navigation</SectionHeading>
        <div
          className="rounded-[6px] overflow-hidden"
          style={{
            backgroundColor: 'var(--ds-surface-raised, #ffffff)',
            border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
          }}
        >
          {shortcuts.map((item, idx) => (
            <div
              key={item.desc}
              className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]"
              style={{
                borderTop:
                  idx > 0 ? '1px solid var(--ds-border, rgba(9, 30, 66, 0.1))' : undefined,
              }}
            >
              <span style={{ color: 'var(--ds-text, #172b4d)' }}>{item.desc}</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {item.keys.map((key, keyIdx) => (
                  <span key={key} className="inline-flex items-center gap-1">
                    {keyIdx > 0 && (
                      <span
                        className="text-[11px]"
                        style={{ color: 'var(--ds-text-subtlest, #626f86)' }}
                      >
                        /
                      </span>
                    )}
                    <Kbd>{key}</Kbd>
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <SectionHeading>Fast Triage Tips</SectionHeading>
        <div className="flex flex-col gap-2">
          {tips.map((tip) => (
            <div
              key={tip.title}
              className="p-2.5 rounded-[6px]"
              style={{
                backgroundColor: 'var(--ds-surface-raised, #ffffff)',
                border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
              }}
            >
              <div
                className="text-[13px] font-semibold leading-[18px]"
                style={{ color: 'var(--ds-text, #172b4d)' }}
              >
                {tip.title}
              </div>
              <p
                className="text-[12px] leading-[17px] mt-0.5 mb-0"
                style={{ color: 'var(--ds-text-subtle, #44546f)' }}
              >
                {tip.body}
              </p>
            </div>
          ))}
        </div>
      </div>

      <AdsSectionMessage appearance="warning" title="JSM Internal Note Default">
        JSM comments default to <strong>Internal note</strong> so you do not email customers by
        accident. Switch the toggle to <strong>Reply to customer</strong> to send a public reply.
      </AdsSectionMessage>
    </div>
  );
}

export function FieldsAssetsPanel() {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2">
        <SectionHeading>Discover vs. Inspect Sample Issue</SectionHeading>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div
            className="p-3 rounded-[6px] flex flex-col gap-1"
            style={{
              backgroundColor: 'var(--ds-surface-raised, #ffffff)',
              border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">Discover Fields</span>
              <AdsLozenge appearance="default">Site-wide</AdsLozenge>
            </div>
            <p
              className="text-[12px] leading-[17px] m-0"
              style={{ color: 'var(--ds-text-subtle, #44546f)' }}
            >
              Browse your Jira site&apos;s custom fields by name and enable the fields you need.
            </p>
          </div>

          <div
            className="p-3 rounded-[6px] flex flex-col gap-1"
            style={{
              backgroundColor: 'var(--ds-surface-raised, #ffffff)',
              border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">Inspect Sample Issue</span>
              <AdsLozenge appearance="inprogress">Exact IDs</AdsLozenge>
            </div>
            <p
              className="text-[12px] leading-[17px] m-0"
              style={{ color: 'var(--ds-text-subtle, #44546f)' }}
            >
              Enter an issue key (e.g. <code className="text-[11px]">SUP-123</code>) to see exact{' '}
              <code className="text-[11px]">customfield_*</code> IDs and live values. Useful when
              multiple fields share a name.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <SectionHeading>Sharing Assets Metadata (Non-Admin 403 Workflow)</SectionHeading>
        <div
          className="p-3 rounded-[6px] flex flex-col gap-2.5"
          style={{
            backgroundColor: 'var(--ds-surface-raised, #ffffff)',
            border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
          }}
        >
          <p
            className="text-[12px] leading-[17px] m-0"
            style={{ color: 'var(--ds-text-subtle, #44546f)' }}
          >
            If your site restricts the Assets API to admins (<code className="text-[11px]">403</code>
            ), share readable Asset names via Export and Import:
          </p>

          <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium">
            <span
              className="px-2 py-1 rounded-[4px]"
              style={{
                backgroundColor: 'var(--ds-background-information, #e9f2ff)',
                color: 'var(--ds-text-information, #0055cc)',
              }}
            >
              1. Admin clicks Sync Assets
            </span>
            <ArrowRight
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--ds-icon-subtle, #626f86)' }}
              aria-hidden="true"
            />
            <span
              className="px-2 py-1 rounded-[4px]"
              style={{
                backgroundColor: 'var(--ds-background-information, #e9f2ff)',
                color: 'var(--ds-text-information, #0055cc)',
              }}
            >
              2. Export JSON file
            </span>
            <ArrowRight
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--ds-icon-subtle, #626f86)' }}
              aria-hidden="true"
            />
            <span
              className="px-2 py-1 rounded-[4px]"
              style={{
                backgroundColor: 'var(--ds-background-success, #dcfff1)',
                color: 'var(--ds-text-success, #216e4e)',
              }}
            >
              3. Teammates Import in Settings
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TroubleshootingPanel() {
  const items = [
    {
      symptom: '“Auth required” or session expired',
      badge: 'Auth',
      appearance: 'removed' as const,
      fix: 'Open your *.atlassian.net site in Chrome, sign in again, then click Refresh. For uninterrupted polling, switch to an API token in Settings.',
    },
    {
      symptom: 'JSM queues are missing or empty',
      badge: 'JSM',
      appearance: 'moved' as const,
      fix: 'Confirm you have JSM Agent access, check that the project is enabled in Spaces, and run JSM discovery in the popup Queues panel.',
    },
    {
      symptom: 'Rate limits (HTTP 429 Too Many Requests)',
      badge: '429',
      appearance: 'moved' as const,
      fix: 'Q Brief backs off automatically using Jira’s Retry-After header. If this happens often, increase the poll interval or disable unused queues.',
    },
    {
      symptom: 'Display layout or fields look wrong',
      badge: 'Display',
      appearance: 'default' as const,
      fix: 'Open Settings -> Display and click Reset to restore default fields without removing your site or queues.',
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <SectionHeading>Common Issues &amp; Quick Fixes</SectionHeading>
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.symptom}
            className="p-3 rounded-[6px] flex flex-col gap-1"
            style={{
              backgroundColor: 'var(--ds-surface-raised, #ffffff)',
              border: '1px solid var(--ds-border, rgba(9, 30, 66, 0.14))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[13px] font-semibold leading-[18px]"
                style={{ color: 'var(--ds-text, #172b4d)' }}
              >
                {item.symptom}
              </span>
              <AdsLozenge appearance={item.appearance}>{item.badge}</AdsLozenge>
            </div>
            <p
              className="text-[12px] leading-[17px] m-0"
              style={{ color: 'var(--ds-text-subtle, #44546f)' }}
            >
              {item.fix}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
