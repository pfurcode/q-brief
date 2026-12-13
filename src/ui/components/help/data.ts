import { Code2, Database, Keyboard, Rocket, ShieldCheck, Wrench } from 'lucide-react';
import type { MessageKey } from '../../../core/i18n/loader.ts';

export type HelpCategoryId =
  | 'quick-start'
  | 'auth'
  | 'queues-jql'
  | 'shortcuts'
  | 'fields-assets'
  | 'troubleshooting';

export interface HelpCategory {
  id: HelpCategoryId;
  labelKey: MessageKey;
  Icon: typeof Rocket;
}

export const CATEGORIES: readonly HelpCategory[] = [
  { id: 'quick-start', labelKey: 'help.cat.quickStart', Icon: Rocket },
  { id: 'auth', labelKey: 'help.cat.auth', Icon: ShieldCheck },
  { id: 'queues-jql', labelKey: 'help.cat.queuesJql', Icon: Code2 },
  { id: 'shortcuts', labelKey: 'help.cat.shortcuts', Icon: Keyboard },
  { id: 'fields-assets', labelKey: 'help.cat.fieldsAssets', Icon: Database },
  { id: 'troubleshooting', labelKey: 'help.cat.troubleshooting', Icon: Wrench },
];

export interface JqlExample {
  id: string;
  title: string;
  description: string;
  badge?: string;
  query: string;
}

export const JQL_EXAMPLES: readonly JqlExample[] = [
  {
    id: 'my-open',
    title: 'My open issues',
    description: 'Unresolved issues assigned to you.',
    query: 'assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC',
  },
  {
    id: 'unassigned-project',
    title: 'Unassigned in a project',
    description: 'Unassigned open tickets in one project (replace SUP).',
    query: 'project = "SUP" AND assignee is EMPTY AND resolution = Unresolved ORDER BY created DESC',
  },
  {
    id: 'high-priority',
    title: 'High priority open',
    description: 'Urgent open issues across enabled spaces.',
    query: 'priority in (Highest, High) AND resolution = Unresolved ORDER BY priority DESC, updated DESC',
  },
  {
    id: 'recently-updated',
    title: 'Recently updated (24h)',
    description: 'Issues updated in the last 24 hours.',
    query: 'updated >= -24h ORDER BY updated DESC',
  },
  {
    id: 'waiting-support',
    title: 'Waiting on support',
    description: 'Oldest JSM tickets waiting for an agent.',
    badge: 'JSM',
    query: 'status = "Waiting for support" AND resolution = Unresolved ORDER BY created ASC',
  },
];

export const API_TOKENS_URL = 'https://id.atlassian.com/manage-profile/security/api-tokens';
