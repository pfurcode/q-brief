import type { QueueConfig } from '../storage/schema.ts';

export interface JqlPreset {
  id: string;
  name: string;
  description: string;
  jql: string;
}

export const JQL_PRESETS: readonly JqlPreset[] = [
  {
    id: 'my-open-issues',
    name: 'My Open Issues',
    description: 'Unresolved issues assigned to you, ordered by most recently updated.',
    jql: 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC',
  },
  {
    id: 'recently-updated',
    name: 'Recently Updated',
    description: 'Open issues updated within the last 7 days.',
    jql: 'updated >= -7d AND statusCategory != Done ORDER BY updated DESC',
  },
  {
    id: 'high-priority-bugs',
    name: 'High Priority Bugs',
    description: 'High and Highest priority bugs updated in the last 30 days.',
    jql: 'issuetype = Bug AND priority in (Highest, High) AND updated >= -30d AND statusCategory != Done ORDER BY priority DESC, updated DESC',
  },
  {
    id: 'reported-by-me',
    name: 'Reported by Me',
    description: 'Open issues you reported, ordered by most recently updated.',
    jql: 'reporter = currentUser() AND statusCategory != Done ORDER BY updated DESC',
  },
  {
    id: 'waiting-for-my-approval',
    name: 'Waiting for My Approval',
    description: 'JSM requests currently awaiting your approval decision.',
    jql: 'approval = myPending() ORDER BY updated DESC',
  },
] as const;

export const BOUNDING_FIELDS = [
  'project',
  'assignee',
  'reporter',
  'created',
  'updated',
  'key',
  'issuekey',
  'sprint',
  'filter',
  'parent',
  'id',
  'watcher',
  'creator',
  'approval',
] as const;

const BOUNDING_CLAUSE_RE = new RegExp(
  `(?:^|[\\s(])(?:${BOUNDING_FIELDS.join('|')})\\s*(?:!=|>=|<=|=|~|!~|>|<|\\b(?:in|not\\s+in|is|is\\s+not|was|was\\s+in|was\\s+not|was\\s+not\\s+in|changed)\\b)`,
  'i',
);

function stripQuotedStrings(input: string): string {
  let out = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
        out += ' ';
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ' ';
    } else {
      out += ch;
    }
  }

  return out;
}

function stripOrderByClause(input: string): string {
  const match = /\border\s+by\b/i.exec(input);
  if (!match) {
    return input;
  }
  return input.slice(0, match.index);
}

/**
 * Checks whether a JQL query contains at least one bounding field clause
 * required by Jira Cloud's enhanced `/rest/api/3/search/jql` endpoint.
 */
export function hasBoundingClause(jql: string): boolean {
  const withoutStrings = stripQuotedStrings(jql);
  const filterPart = stripOrderByClause(withoutStrings).trim();
  if (!filterPart) {
    return false;
  }
  return BOUNDING_CLAUSE_RE.test(filterPart);
}

export interface JqlValidationResult {
  valid: boolean;
  warning?: string;
  error?: string;
}

export function validateJql(jql: string): JqlValidationResult {
  const trimmed = jql.trim();
  if (!trimmed) {
    return { valid: false, error: 'JQL query cannot be empty.' };
  }

  let quote: '"' | "'" | null = null;
  let escaped = false;
  let parenDepth = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth < 0) {
        return { valid: false, error: 'JQL query has unbalanced parentheses.' };
      }
    }
  }

  if (quote !== null) {
    return { valid: false, error: 'JQL query has an unclosed quote.' };
  }

  if (parenDepth !== 0) {
    return { valid: false, error: 'JQL query has unbalanced parentheses.' };
  }

  if (!hasBoundingClause(trimmed)) {
    return {
      valid: true,
      warning:
        'This query appears unbounded and may be rejected by Jira Cloud. Consider adding a bound such as "updated >= -30d".',
    };
  }

  return { valid: true };
}

export function createDefaultQueues(siteId: string): QueueConfig[] {
  const myOpen = JQL_PRESETS[0];
  const reportedByMe = JQL_PRESETS[3];

  return [
    {
      id: `${siteId}-my-open-issues`,
      siteId,
      kind: 'jql',
      name: myOpen.name,
      enabled: true,
      includeInBadge: true,
      notify: true,
      jql: myOpen.jql,
    },
    {
      id: `${siteId}-reported-by-me`,
      siteId,
      kind: 'jql',
      name: reportedByMe.name,
      enabled: false,
      includeInBadge: false,
      notify: false,
      jql: reportedByMe.jql,
    },
  ];
}
