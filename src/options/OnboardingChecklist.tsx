import { useState } from 'react';
import { ArrowRight, CheckCircle2, HelpCircle, Sparkles, X } from 'lucide-react';
import { useI18n } from '../core/i18n/index.tsx';
import type { SyncStorageSchema } from '../core/storage/schema';
import { AdsButton, AdsIconButton, AdsLozenge } from '../ui/components/ads';
import type { SettingsSpokeId } from './spokes';

const DISMISS_STORAGE_KEY = 'qbrief_onboarding_dismissed';

export interface OnboardingChecklistProps {
  syncConfig: SyncStorageSchema;
  onOpenHelp?: () => void;
  onNavigateSpoke?: (spoke: SettingsSpokeId) => void;
}

interface ChecklistStep {
  id: string;
  title: string;
  done: boolean;
  optional?: boolean;
  hint: string;
  targetSpoke?: SettingsSpokeId;
  actionLabel?: string;
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
  } catch {
    // ignore storage access errors
  }
}

export function OnboardingChecklist({
  syncConfig,
  onOpenHelp,
  onNavigateSpoke,
}: OnboardingChecklistProps) {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed());

  if (dismissed) {
    return null;
  }

  const hasSite = Boolean(syncConfig.site);
  const hasEnabledQueue = syncConfig.queues.some((q) => q.enabled);
  const hasTailoredDisplayOrSpaces =
    (syncConfig.spaces?.length ?? 0) > 0 ||
    Object.values(syncConfig.ui.display).some((v) => !v);

  const steps: ChecklistStep[] = [
    {
      id: 'connect',
      title: t('onboarding.step1Title'),
      done: hasSite,
      hint: t('onboarding.step1Hint'),
      targetSpoke: 'connection',
      actionLabel: t('onboarding.step1Action'),
    },
    {
      id: 'queue',
      title: t('onboarding.step2Title'),
      done: hasEnabledQueue,
      hint: t('onboarding.step2Hint'),
    },
    {
      id: 'tailor',
      title: t('onboarding.step3Title'),
      done: hasTailoredDisplayOrSpaces,
      optional: true,
      hint: t('onboarding.step3Hint'),
      targetSpoke: 'spaces',
      actionLabel: t('onboarding.step3Action'),
    },
  ];

  const completedCount = steps.filter((step) => step.done).length;
  const allComplete = completedCount === steps.length;
  const currentStepIndex = steps.findIndex((step) => !step.done);
  const currentStep = currentStepIndex >= 0 ? steps[currentStepIndex] : null;
  const progressPercent = Math.round((completedCount / steps.length) * 100);

  const handleDismiss = () => {
    writeDismissed();
    setDismissed(true);
  };

  return (
    <section
      aria-label={t('onboarding.ariaLabel')}
      className="rounded-[8px] border border-[var(--ds-border,#091e4224)] bg-[var(--ds-surface,#ffffff)] shadow-[0_1px_2px_rgba(9,30,66,0.06)] px-[var(--options-card-inset)] py-4 sm:py-5 flex flex-col gap-3"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center flex-wrap gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-[4px] inline-flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--ds-background-information, #e9f2ff)',
              color: 'var(--ds-icon-brand, #0c66e4)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <h2 className="text-[14px] font-semibold text-[var(--ds-text,#172b4d)] m-0">
            {t('onboarding.title')}
          </h2>
          <AdsLozenge appearance={allComplete ? 'success' : 'inprogress'}>
            {allComplete
              ? t('onboarding.allCompleteBadge')
              : t('onboarding.stepProgressBadge', {
                  step: currentStepIndex + 1,
                  total: steps.length,
                  done: completedCount,
                })}
          </AdsLozenge>
        </div>

        <div className="flex items-center gap-1 shrink-0 gridline-subtle-lead sm:ml-0">
          {onOpenHelp && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              onClick={onOpenHelp}
              iconBefore={<HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            >
              {t('onboarding.needHelp')}
            </AdsButton>
          )}
          <AdsIconButton
            appearance="subtle"
            spacing="compact"
            className="gridline-icon-trail"
            label={t('onboarding.dismissAria')}
            onClick={handleDismiss}
            icon={<X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
          />
        </div>
      </div>

      {/* Slim Progress Bar */}
      <div
        className="h-1.5 w-full rounded-full overflow-hidden"
        style={{ backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.08))' }}
        role="progressbar"
        aria-valuenow={completedCount}
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-label={t('onboarding.progressAria')}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${progressPercent}%`,
            backgroundColor: allComplete
              ? 'var(--ds-background-success-bold, #1f845a)'
              : 'var(--ds-background-brand-bold, #0c66e4)',
          }}
        />
      </div>

      {/* 3-Step Checklist Grid */}
      <ol className="m-0 p-0 list-none grid grid-cols-1 md:grid-cols-3 gap-2">
        {steps.map((step, idx) => {
          const isCurrent = idx === currentStepIndex;
          return (
            <li
              key={step.id}
              className="rounded-[5px] border px-3 py-2 flex items-center gap-2 min-w-0"
              style={{
                backgroundColor: isCurrent
                  ? 'var(--ds-background-information, #e9f2ff)'
                  : 'var(--ds-surface-sunken, #f7f8f9)',
                borderColor: isCurrent
                  ? 'var(--ds-border-information, var(--ds-border, #091e4224))'
                  : 'var(--ds-border, #091e4224)',
              }}
            >
              {step.done ? (
                <CheckCircle2
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--ds-icon-success, #22a06b)' }}
                  aria-hidden="true"
                />
              ) : (
                <span
                  className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0"
                  style={
                    isCurrent
                      ? {
                          backgroundColor: 'var(--ds-background-brand-bold, #0c66e4)',
                          color: 'var(--ds-text-inverse, #ffffff)',
                        }
                      : {
                          backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.08))',
                          color: 'var(--ds-text-subtle, #44546f)',
                        }
                  }
                >
                  {idx + 1}
                </span>
              )}

              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span
                  className={`text-xs font-medium truncate ${step.done ? 'line-through opacity-75' : ''}`}
                  style={{
                    color: isCurrent
                      ? 'var(--ds-text-information, var(--ds-text, #172b4d))'
                      : 'var(--ds-text, #172b4d)',
                  }}
                  title={step.title}
                >
                  {step.title}
                </span>
                {step.optional && !step.done && (
                  <span
                    className="text-[10px] font-medium px-1.5 py-0.5 rounded-[3px] shrink-0"
                    style={{
                      backgroundColor: 'var(--ds-background-neutral, rgba(9, 30, 66, 0.06))',
                      color: 'var(--ds-text-subtle, #44546f)',
                    }}
                  >
                    {t('common.optional')}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Current Step One-Line Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ds-text-subtle,#44546f)]">
        <p className="m-0 leading-snug">
          {currentStep ? currentStep.hint : t('onboarding.allDoneHint')}
        </p>
        {currentStep?.targetSpoke && currentStep.actionLabel && onNavigateSpoke && (
          <AdsButton
            appearance={currentStep.id === 'connect' ? 'primary' : 'default'}
            spacing="compact"
            iconAfter={<ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            onClick={() => onNavigateSpoke(currentStep.targetSpoke!)}
          >
            {currentStep.actionLabel}
          </AdsButton>
        )}
        {allComplete && (
          <AdsButton
            appearance="subtle"
            spacing="compact"
            className="gridline-subtle-lead sm:ml-0 sm:mr-[-9px]"
            onClick={handleDismiss}
          >
            {t('common.dismiss')}
          </AdsButton>
        )}
      </div>
    </section>
  );
}
