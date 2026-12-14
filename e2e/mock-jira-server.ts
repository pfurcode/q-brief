import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockRequestLog {
  method: string;
  pathname: string;
  search: string;
  body: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface MockUser {
  accountId: string;
  displayName: string;
  emailAddress: string;
  active: boolean;
  accountType: 'atlassian';
  avatarUrls?: Record<string, string>;
}

interface MockStatus {
  id: string;
  name: string;
  statusCategory: { key: 'new' | 'indeterminate' | 'done' };
}

interface MockPriority {
  id: string;
  name: string;
}

interface MockComment {
  id: string;
  author: MockUser;
  body: unknown;
  created: string;
  updated: string;
  jsdPublic?: boolean;
  properties?: Array<{ key: string; value: { internal?: boolean } }>;
}

interface MockSla {
  id: string;
  name: string;
  ongoingCycle?: {
    breached: boolean;
    paused: boolean;
    remainingTime: { millis: number; friendly: string };
  };
  completedCycles?: Array<{
    breached: boolean;
    paused: boolean;
    remainingTime: { millis: number; friendly: string };
  }>;
}

interface MockApproval {
  id: string;
  name: string;
  finalDecision: 'pending' | 'approved' | 'declined';
  canAnswerApproval: boolean;
  createdDate: { iso8601: string };
  completedDate?: { iso8601: string };
  approvers: Array<{
    approver: MockUser;
    approverDecision: 'pending' | 'approved' | 'declined';
  }>;
}

interface MockHistoryEntry {
  id: string;
  author: MockUser;
  created: string;
  items: Array<{ field: string; fromString?: string; toString?: string }>;
}

interface MockWorklogEntry {
  id: string;
  author: MockUser;
  timeSpent: string;
  timeSpentSeconds: number;
  started: string;
  created: string;
  comment: string;
}

interface MockAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  created: string;
  content: string;
  author: MockUser;
}

interface MockIssue {
  id: string;
  key: string;
  fields: {
    summary: string;
    description: unknown;
    issuetype: { name: string };
    status: MockStatus;
    priority: MockPriority;
    assignee: MockUser | null;
    reporter: MockUser;
    project: { key: string; name: string; projectTypeKey: 'service_desk' | 'software' };
    labels: string[];
    updated: string;
    created: string;
    comments: MockComment[];
    attachment: MockAttachment[];
    [key: string]: unknown;
  };
  watchers: { watchCount: number; isWatching: boolean };
  participants: MockUser[];
  slas: MockSla[];
  approvals: MockApproval[];
  history: MockHistoryEntry[];
  worklogs: MockWorklogEntry[];
}

const USERS: Record<'alex' | 'sam' | 'taylor', MockUser> = {
  alex: {
    accountId: 'acc-alex',
    displayName: 'Alex Rivera',
    emailAddress: 'alex@demo.atlassian.net',
    active: true,
    accountType: 'atlassian',
  },
  sam: {
    accountId: 'acc-sam',
    displayName: 'Sam Chen',
    emailAddress: 'sam@demo.atlassian.net',
    active: true,
    accountType: 'atlassian',
  },
  taylor: {
    accountId: 'acc-taylor',
    displayName: 'Taylor Brooks',
    emailAddress: 'taylor@demo.atlassian.net',
    active: true,
    accountType: 'atlassian',
  },
};

const ALL_USERS: MockUser[] = [USERS.alex, USERS.sam, USERS.taylor];

const STATUSES: Record<'open' | 'todo' | 'inProgress' | 'done', MockStatus> = {
  open: { id: '1', name: 'Open', statusCategory: { key: 'new' } },
  todo: { id: '10000', name: 'To Do', statusCategory: { key: 'new' } },
  inProgress: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
  done: { id: '10001', name: 'Done', statusCategory: { key: 'done' } },
};

const PRIORITIES: MockPriority[] = [
  { id: '1', name: 'Highest' },
  { id: '2', name: 'High' },
  { id: '3', name: 'Medium' },
  { id: '4', name: 'Low' },
];

const PROJECTS = [
  { id: '10001', key: 'SUP', name: 'IT Support', projectTypeKey: 'service_desk' as const },
  { id: '10002', key: 'ENG', name: 'Engineering', projectTypeKey: 'software' as const },
];

function makeAdfDoc(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
  };
}

function createInitialIssues(): Map<string, MockIssue> {
  const issues: MockIssue[] = [
    {
      id: '20101',
      key: 'SUP-101',
      fields: {
        summary: 'VPN authentication failing on macOS',
        description: makeAdfDoc(
          'User reports SSO loop when connecting to corporate VPN from macOS Sequoia.',
        ),
        issuetype: { name: 'Incident' },
        status: STATUSES.open,
        priority: PRIORITIES[1],
        assignee: USERS.alex,
        reporter: USERS.taylor,
        project: { key: 'SUP', name: 'IT Support', projectTypeKey: 'service_desk' },
        labels: ['vpn', 'macos'],
        created: '2026-12-13T18:00:00.000Z',
        updated: '2026-12-13T21:00:00.000Z',
        customfield_10050: { id: 'opt-prod', value: 'Production' },
        customfield_10051: 'Single remote employee blocked',
        comments: [
          {
            id: 'c-101',
            author: USERS.taylor,
            body: makeAdfDoc('Attached diagnostic bundle from client machine.'),
            created: '2026-12-13T18:15:00.000Z',
            updated: '2026-12-13T18:15:00.000Z',
            jsdPublic: false,
            properties: [{ key: 'sd.public.comment', value: { internal: true } }],
          },
        ],
        attachment: [],
      },
      watchers: { watchCount: 1, isWatching: false },
      participants: [],
      slas: [
        {
          id: 'sla-1',
          name: 'Time to first response',
          ongoingCycle: {
            breached: false,
            paused: false,
            remainingTime: { millis: 8_100_000, friendly: '2h 15m' },
          },
        },
        {
          id: 'sla-2',
          name: 'Time to resolution',
          ongoingCycle: {
            breached: false,
            paused: false,
            remainingTime: { millis: 21_600_000, friendly: '6h 0m' },
          },
        },
      ],
      approvals: [
        {
          id: 'appr-1',
          name: 'Security Exception Approval',
          finalDecision: 'pending',
          canAnswerApproval: true,
          createdDate: { iso8601: '2026-12-13T18:30:00.000Z' },
          approvers: [{ approver: USERS.alex, approverDecision: 'pending' }],
        },
      ],
      history: [
        {
          id: 'hist-1',
          author: USERS.taylor,
          created: '2026-12-13T18:05:00.000Z',
          items: [{ field: 'priority', fromString: 'Medium', toString: 'High' }],
        },
      ],
      worklogs: [
        {
          id: 'wl-1',
          author: USERS.alex,
          timeSpent: '30m',
          timeSpentSeconds: 1800,
          started: '2026-12-13T19:00:00.000Z',
          created: '2026-12-13T19:30:00.000Z',
          comment: 'Reviewed Okta SAML trace logs.',
        },
      ],
    },
    {
      id: '20102',
      key: 'SUP-102',
      fields: {
        summary: 'Provision laptop for new hire',
        description: makeAdfDoc('Standard engineering MacBook Pro setup needed before Monday.'),
        issuetype: { name: 'Service Request' },
        status: STATUSES.open,
        priority: PRIORITIES[2],
        assignee: null,
        reporter: USERS.sam,
        project: { key: 'SUP', name: 'IT Support', projectTypeKey: 'service_desk' },
        labels: ['onboarding'],
        created: '2026-12-13T17:00:00.000Z',
        updated: '2026-12-13T20:30:00.000Z',
        comments: [],
        attachment: [],
      },
      watchers: { watchCount: 1, isWatching: false },
      participants: [],
      slas: [
        {
          id: 'sla-3',
          name: 'Time to first response',
          ongoingCycle: {
            breached: false,
            paused: false,
            remainingTime: { millis: 6_300_000, friendly: '1h 45m' },
          },
        },
      ],
      approvals: [],
      history: [],
      worklogs: [],
    },
    {
      id: '20201',
      key: 'ENG-201',
      fields: {
        summary: 'Checkout webhook retries twice on 502',
        description: makeAdfDoc('Idempotency key should prevent duplicate retry scheduling.'),
        issuetype: { name: 'Bug' },
        status: STATUSES.inProgress,
        priority: PRIORITIES[0],
        assignee: USERS.sam,
        reporter: USERS.alex,
        project: { key: 'ENG', name: 'Engineering', projectTypeKey: 'software' },
        labels: ['payments', 'backend'],
        created: '2026-12-13T15:00:00.000Z',
        updated: '2026-12-13T22:00:00.000Z',
        comments: [],
        attachment: [],
      },
      watchers: { watchCount: 1, isWatching: false },
      participants: [],
      slas: [],
      approvals: [],
      history: [],
      worklogs: [],
    },
    {
      id: '20202',
      key: 'ENG-202',
      fields: {
        summary: 'Upgrade extension CSP headers',
        description: makeAdfDoc('Audit MV3 manifest permissions and CSP directives.'),
        issuetype: { name: 'Task' },
        status: STATUSES.todo,
        priority: PRIORITIES[3],
        assignee: USERS.alex,
        reporter: USERS.alex,
        project: { key: 'ENG', name: 'Engineering', projectTypeKey: 'software' },
        labels: ['security'],
        created: '2026-12-13T14:00:00.000Z',
        updated: '2026-12-13T19:00:00.000Z',
        comments: [],
        attachment: [],
      },
      watchers: { watchCount: 1, isWatching: false },
      participants: [],
      slas: [],
      approvals: [],
      history: [],
      worklogs: [],
    },
  ];

  return new Map(issues.map((issue) => [issue.key, issue]));
}

function serializeSearchIssue(issue: MockIssue) {
  return {
    id: issue.id,
    key: issue.key,
    fields: {
      summary: issue.fields.summary,
      issuetype: issue.fields.issuetype,
      status: issue.fields.status,
      priority: issue.fields.priority,
      assignee: issue.fields.assignee,
      project: issue.fields.project,
      updated: issue.fields.updated,
      created: issue.fields.created,
      ...(issue.fields.customfield_10050 !== undefined
        ? { customfield_10050: issue.fields.customfield_10050 }
        : {}),
      ...(issue.fields.customfield_10051 !== undefined
        ? { customfield_10051: issue.fields.customfield_10051 }
        : {}),
    },
  };
}

function parseDurationToSeconds(raw: string): number {
  let total = 0;
  for (const match of raw.matchAll(/(\d+(?:\.\d+)?)\s*([wdhm])/gi)) {
    const n = Number.parseFloat(match[1]);
    const unit = match[2].toLowerCase();
    if (unit === 'w') total += n * 5 * 8 * 3600;
    else if (unit === 'd') total += n * 8 * 3600;
    else if (unit === 'h') total += n * 3600;
    else if (unit === 'm') total += n * 60;
  }
  return Math.round(total);
}

function formatSecondsCompact(sec: number): string {
  const mins = Math.max(0, Math.round(sec / 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function serializeDetailIssue(issue: MockIssue) {
  const totalSpentSeconds = issue.worklogs.reduce((acc, w) => acc + (w.timeSpentSeconds || 0), 0);
  return {
    id: issue.id,
    key: issue.key,
    fields: {
      ...issue.fields,
      watches: {
        watchCount: issue.watchers.watchCount,
        isWatching: issue.watchers.isWatching,
      },
      ...(totalSpentSeconds > 0
        ? {
            timetracking: {
              timeSpent: formatSecondsCompact(totalSpentSeconds),
              timeSpentSeconds: totalSpentSeconds,
            },
          }
        : {}),
      comment: {
        comments: issue.fields.comments,
        total: issue.fields.comments.length,
      },
    },
  };
}

function matchesJql(issue: MockIssue, jql: string): boolean {
  const normalized = jql.trim();
  if (!normalized) return true;

  const keyInMatch = /\bkey\s+in\s*\(([^)]+)\)/i.exec(normalized);
  if (keyInMatch) {
    const keys = keyInMatch[1]
      .split(',')
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean);
    if (!keys.includes(issue.key.toUpperCase())) return false;
  }

  const parentMatch = /\bparent\s*=\s*([A-Z][A-Z0-9_]*-\d+)/i.exec(normalized);
  if (parentMatch) {
    return false;
  }

  if (/\bassignee\s*=\s*currentUser\(\)/i.test(normalized)) {
    if (issue.fields.assignee?.accountId !== USERS.alex.accountId) return false;
  }

  if (/\bassignee\s+is\s+EMPTY\b/i.test(normalized)) {
    if (issue.fields.assignee !== null) return false;
  }

  if (/\breporter\s*=\s*currentUser\(\)/i.test(normalized)) {
    if (issue.fields.reporter.accountId !== USERS.alex.accountId) return false;
  }

  const projectEqMatch = /\bproject\s*=\s*["']?([A-Z0-9_]+)["']?/i.exec(normalized);
  if (projectEqMatch) {
    if (issue.fields.project.key.toUpperCase() !== projectEqMatch[1].toUpperCase()) return false;
  }

  if (/\bstatusCategory\s*!=\s*Done\b/i.test(normalized)) {
    if (issue.fields.status.statusCategory.key === 'done') return false;
  }

  if (/\bissuetype\s*=\s*Bug\b/i.test(normalized)) {
    if (issue.fields.issuetype.name.toLowerCase() !== 'bug') return false;
  }

  if (/\bpriority\s+in\s*\(([^)]+)\)/i.test(normalized)) {
    const m = /\bpriority\s+in\s*\(([^)]+)\)/i.exec(normalized);
    if (m) {
      const allowed = m[1].split(',').map((p) => p.trim().toLowerCase());
      if (!allowed.includes(issue.fields.priority.name.toLowerCase())) return false;
    }
  }

  return true;
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function parseJsonBuffer(buf: Buffer): Record<string, unknown> {
  const raw = buf.toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return {};
  }
}

function parseMultipartFile(buf: Buffer): { filename: string; mimeType: string; size: number } {
  const text = buf.toString('latin1');
  const nameMatch = /filename="([^"]+)"/i.exec(text);
  const typeMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(text);
  const headerEnd = text.indexOf('\r\n\r\n');
  let size = buf.length;
  if (headerEnd >= 0) {
    const bodyPart = text.slice(headerEnd + 4);
    const boundaryIdx = bodyPart.indexOf('\r\n--');
    size = boundaryIdx >= 0 ? boundaryIdx : bodyPart.length;
  }
  return {
    filename: nameMatch?.[1] || 'upload.bin',
    mimeType: typeMatch?.[1]?.trim() || 'application/octet-stream',
    size: Math.max(1, size),
  };
}

export class MockJiraServer {
  private server: http.Server | null = null;
  private issues = createInitialIssues();
  private commentSeq = 200;
  private attachmentSeq = 100;
  private authError = false;
  readonly requests: MockRequestLog[] = [];
  origin = '';

  reset(): void {
    this.issues = createInitialIssues();
    this.commentSeq = 200;
    this.attachmentSeq = 100;
    this.authError = false;
    this.requests.length = 0;
  }

  setAuthError(enabled: boolean): void {
    this.authError = enabled;
  }

  seedExtraIssues(count: number): void {
    const baseMs = Date.parse('2026-12-13T12:00:00.000Z');
    for (let i = 1; i <= count; i += 1) {
      const key = `SUP-${300 + i}`;
      const ts = new Date(baseMs - i * 60_000).toISOString();
      this.issues.set(key, {
        id: String(20300 + i),
        key,
        fields: {
          summary: `Paginated support ticket #${i}`,
          description: makeAdfDoc(`Generated test ticket ${i} for pagination verification.`),
          issuetype: { name: 'Service Request' },
          status: STATUSES.open,
          priority: PRIORITIES[2],
          assignee: USERS.sam,
          reporter: USERS.taylor,
          project: { key: 'SUP', name: 'IT Support', projectTypeKey: 'service_desk' },
          labels: ['pagination'],
          created: ts,
          updated: ts,
          comments: [],
          attachment: [],
        },
        watchers: { watchCount: 1, isWatching: false },
        participants: [],
        slas: [],
        approvals: [],
        history: [],
        worklogs: [],
      });
    }
  }

  async start(): Promise<string> {
    if (this.server) return this.origin;

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(0, '127.0.0.1', () => resolve());
    });

    const address = this.server.address() as AddressInfo;
    this.origin = `http://127.0.0.1:${address.port}`;
    return this.origin;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve, reject) => {
      this.server!.close((err) => (err ? reject(err) : resolve()));
    });
    this.server = null;
    this.origin = '';
  }

  private setCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
    const reqOrigin = req.headers.origin;
    res.setHeader('Access-Control-Allow-Origin', reqOrigin || '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    const reqHeaders = req.headers['access-control-request-headers'];
    res.setHeader(
      'Access-Control-Allow-Headers',
      typeof reqHeaders === 'string'
        ? reqHeaders
        : 'Content-Type, Authorization, Accept, X-Atlassian-Token',
    );
  }

  private sendJson(req: IncomingMessage, res: ServerResponse, status: number, data: unknown): void {
    this.setCorsHeaders(req, res);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  }

  private sendNoContent(req: IncomingMessage, res: ServerResponse): void {
    this.setCorsHeaders(req, res);
    res.statusCode = 204;
    res.end();
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') {
      this.sendNoContent(req, res);
      return;
    }

    const url = new URL(req.url ?? '/', this.origin || 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = req.method ?? 'GET';
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    const rawBody =
      method === 'POST' || method === 'PUT' || method === 'DELETE'
        ? await readRawBody(req)
        : undefined;
    const body =
      rawBody && !contentType.includes('multipart/form-data')
        ? parseJsonBuffer(rawBody)
        : undefined;

    this.requests.push({
      method,
      pathname,
      search: url.search,
      body,
      headers: req.headers,
    });

    if (this.authError) {
      this.sendJson(req, res, 401, { message: 'Unauthorized (mock auth error)' });
      return;
    }

    // GET /rest/api/3/myself
    if (method === 'GET' && pathname === '/rest/api/3/myself') {
      this.sendJson(req, res, 200, USERS.alex);
      return;
    }

    // POST /rest/api/3/search/jql
    if (method === 'POST' && pathname === '/rest/api/3/search/jql') {
      const jql = typeof body?.jql === 'string' ? body.jql : '';
      const matched = Array.from(this.issues.values())
        .filter((issue) => matchesJql(issue, jql))
        .sort((a, b) => Date.parse(b.fields.updated) - Date.parse(a.fields.updated));
      this.sendJson(req, res, 200, {
        issues: matched.map(serializeSearchIssue),
        isLast: true,
      });
      return;
    }

    // POST /rest/api/3/search/approximate-count
    if (method === 'POST' && pathname === '/rest/api/3/search/approximate-count') {
      const jql = typeof body?.jql === 'string' ? body.jql : '';
      const count = Array.from(this.issues.values()).filter((issue) =>
        matchesJql(issue, jql),
      ).length;
      this.sendJson(req, res, 200, { count });
      return;
    }

    // GET /rest/api/3/priority
    if (method === 'GET' && pathname === '/rest/api/3/priority') {
      this.sendJson(req, res, 200, PRIORITIES);
      return;
    }

    // GET /rest/api/3/filter/favourite
    if (method === 'GET' && pathname === '/rest/api/3/filter/favourite') {
      this.sendJson(req, res, 200, [
        {
          id: '501',
          name: 'All Active Tickets',
          jql: 'updated >= -30d AND statusCategory != Done ORDER BY updated DESC',
          description: 'All open issues across spaces',
        },
        {
          id: '502',
          name: 'Support Escalations',
          jql: 'project = SUP AND updated >= -30d ORDER BY updated DESC',
          description: 'IT Support tickets',
        },
      ]);
      return;
    }

    // GET /rest/api/3/project/search
    if (method === 'GET' && pathname === '/rest/api/3/project/search') {
      this.sendJson(req, res, 200, {
        startAt: 0,
        maxResults: 100,
        total: PROJECTS.length,
        isLast: true,
        values: PROJECTS,
      });
      return;
    }

    // GET /rest/api/3/field
    if (method === 'GET' && pathname === '/rest/api/3/field') {
      this.sendJson(req, res, 200, [
        { id: 'summary', name: 'Summary' },
        {
          id: 'customfield_10050',
          name: 'Environment',
          schema: {
            type: 'option',
            custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select',
          },
        },
        {
          id: 'customfield_10051',
          name: 'Customer Impact',
          schema: {
            type: 'string',
            custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield',
          },
        },
      ]);
      return;
    }

    // GET /rest/api/3/mypermissions
    if (method === 'GET' && pathname === '/rest/api/3/mypermissions') {
      this.sendJson(req, res, 200, {
        permissions: {
          ADD_COMMENTS: { havePermission: true },
          ASSIGN_ISSUES: { havePermission: true },
          TRANSITION_ISSUES: { havePermission: true },
          EDIT_ISSUES: { havePermission: true },
          CREATE_ATTACHMENTS: { havePermission: true },
          EDIT_OWN_COMMENTS: { havePermission: true },
          EDIT_ALL_COMMENTS: { havePermission: true },
          DELETE_OWN_COMMENTS: { havePermission: true },
          DELETE_ALL_COMMENTS: { havePermission: true },
          WORK_ON_ISSUES: { havePermission: true },
          EDIT_OWN_WORKLOGS: { havePermission: true },
          EDIT_ALL_WORKLOGS: { havePermission: true },
          DELETE_OWN_WORKLOGS: { havePermission: true },
          DELETE_ALL_WORKLOGS: { havePermission: true },
        },
      });
      return;
    }

    // GET /rest/api/3/user/search & /rest/api/3/user/assignable/search
    if (
      method === 'GET' &&
      (pathname === '/rest/api/3/user/search' || pathname === '/rest/api/3/user/assignable/search')
    ) {
      const q = (url.searchParams.get('query') ?? '').trim().toLowerCase();
      const filtered = q
        ? ALL_USERS.filter((u) => u.displayName.toLowerCase().includes(q))
        : ALL_USERS;
      this.sendJson(req, res, 200, filtered);
      return;
    }

    // JSM Service Desk routes
    if (method === 'GET' && pathname === '/rest/servicedeskapi/servicedesk') {
      this.sendJson(req, res, 200, {
        size: 1,
        isLastPage: true,
        values: [
          {
            id: '1',
            projectId: '10001',
            projectName: 'IT Support',
            projectKey: 'SUP',
          },
        ],
      });
      return;
    }

    const deskQueueMatch = /^\/rest\/servicedeskapi\/servicedesk\/([^/]+)\/queue$/.exec(pathname);
    if (method === 'GET' && deskQueueMatch) {
      const supIssues = Array.from(this.issues.values()).filter(
        (i) => i.fields.project.key === 'SUP' && i.fields.status.statusCategory.key !== 'done',
      );
      const unassignedSup = supIssues.filter((i) => i.fields.assignee === null);
      this.sendJson(req, res, 200, {
        size: 2,
        isLastPage: true,
        values: [
          {
            id: '10',
            name: 'All Open Support',
            jql: 'project = SUP AND statusCategory != Done',
            issueCount: supIssues.length,
          },
          {
            id: '11',
            name: 'Unassigned Support',
            jql: 'project = SUP AND assignee is EMPTY',
            issueCount: unassignedSup.length,
          },
        ],
      });
      return;
    }

    const deskQueueIssuesMatch =
      /^\/rest\/servicedeskapi\/servicedesk\/([^/]+)\/queue\/([^/]+)\/issue$/.exec(pathname);
    if (method === 'GET' && deskQueueIssuesMatch) {
      const queueId = deskQueueIssuesMatch[2];
      const supIssues = Array.from(this.issues.values()).filter((i) => {
        if (i.fields.project.key !== 'SUP') return false;
        if (i.fields.status.statusCategory.key === 'done') return false;
        if (queueId === '11') return i.fields.assignee === null;
        return true;
      });
      this.sendJson(req, res, 200, {
        size: supIssues.length,
        total: supIssues.length,
        isLastPage: true,
        values: supIssues.map(serializeSearchIssue),
      });
      return;
    }

    // JSM SLA: GET /rest/servicedeskapi/request/:key/sla
    const slaMatch = /^\/rest\/servicedeskapi\/request\/([^/]+)\/sla$/.exec(pathname);
    if (method === 'GET' && slaMatch) {
      const key = decodeURIComponent(slaMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue || issue.fields.project.projectTypeKey !== 'service_desk') {
        this.sendJson(req, res, 404, { errorMessage: 'Not a JSM request' });
        return;
      }
      this.sendJson(req, res, 200, { values: issue.slas });
      return;
    }

    // JSM Approvals: GET /rest/servicedeskapi/request/:key/approval
    const approvalListMatch = /^\/rest\/servicedeskapi\/request\/([^/]+)\/approval$/.exec(pathname);
    if (method === 'GET' && approvalListMatch) {
      const key = decodeURIComponent(approvalListMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessage: 'Issue not found' });
        return;
      }
      this.sendJson(req, res, 200, { values: issue.approvals });
      return;
    }

    // JSM Approval answer: POST /rest/servicedeskapi/request/:key/approval/:id
    const approvalAnswerMatch =
      /^\/rest\/servicedeskapi\/request\/([^/]+)\/approval\/([^/]+)$/.exec(pathname);
    if (method === 'POST' && approvalAnswerMatch) {
      const key = decodeURIComponent(approvalAnswerMatch[1]).toUpperCase();
      const approvalId = decodeURIComponent(approvalAnswerMatch[2]);
      const issue = this.issues.get(key);
      const approval = issue?.approvals.find((a) => a.id === approvalId);
      if (!approval) {
        this.sendJson(req, res, 404, { errorMessage: 'Approval not found' });
        return;
      }
      const decision = body?.decision === 'decline' ? 'declined' : 'approved';
      approval.finalDecision = decision;
      approval.canAnswerApproval = false;
      approval.completedDate = { iso8601: new Date().toISOString() };
      approval.approvers = approval.approvers.map((ap) => ({
        ...ap,
        approverDecision: decision,
      }));
      if (issue) {
        issue.fields.status = decision === 'approved' ? STATUSES.inProgress : STATUSES.done;
        issue.fields.updated = new Date().toISOString();
      }
      this.sendJson(req, res, 200, approval);
      return;
    }

    // JSM Participants: GET/POST/DELETE /rest/servicedeskapi/request/:key/participant
    const participantMatch = /^\/rest\/servicedeskapi\/request\/([^/]+)\/participant$/.exec(
      pathname,
    );
    if (participantMatch) {
      const key = decodeURIComponent(participantMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue || issue.fields.project.projectTypeKey !== 'service_desk') {
        this.sendJson(req, res, 404, { errorMessage: 'Not a JSM request' });
        return;
      }
      if (method === 'GET') {
        this.sendJson(req, res, 200, {
          size: issue.participants.length,
          isLastPage: true,
          values: issue.participants,
        });
        return;
      }
      if (method === 'POST') {
        const ids = Array.isArray(body?.accountIds)
          ? (body.accountIds as unknown[]).filter((v): v is string => typeof v === 'string')
          : [];
        for (const accountId of ids) {
          if (issue.participants.some((p) => p.accountId === accountId)) continue;
          const matched = ALL_USERS.find((u) => u.accountId === accountId) ?? {
            accountId,
            displayName: accountId,
            emailAddress: `${accountId}@demo.atlassian.net`,
            active: true,
            accountType: 'atlassian' as const,
          };
          issue.participants.push(matched);
        }
        issue.fields.updated = new Date().toISOString();
        this.sendJson(req, res, 200, {
          size: issue.participants.length,
          isLastPage: true,
          values: issue.participants,
        });
        return;
      }
      if (method === 'DELETE') {
        const ids = new Set<string>(
          Array.isArray(body?.accountIds)
            ? (body.accountIds as unknown[]).filter((v): v is string => typeof v === 'string')
            : [],
        );
        const queryAccountId = url.searchParams.get('accountId');
        if (queryAccountId) ids.add(queryAccountId);
        issue.participants = issue.participants.filter((p) => !ids.has(p.accountId));
        issue.fields.updated = new Date().toISOString();
        this.sendJson(req, res, 200, {
          size: issue.participants.length,
          isLastPage: true,
          values: issue.participants,
        });
        return;
      }
    }

    // Issue watchers: GET/POST/DELETE /rest/api/3/issue/:key/watchers
    const issueWatchersMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/watchers$/.exec(pathname);
    if (issueWatchersMatch) {
      const key = decodeURIComponent(issueWatchersMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      if (method === 'GET') {
        this.sendJson(req, res, 200, {
          self: `${this.origin}/rest/api/3/issue/${key}/watchers`,
          isWatching: issue.watchers.isWatching,
          watchCount: issue.watchers.watchCount,
        });
        return;
      }
      if (method === 'POST') {
        if (!issue.watchers.isWatching) {
          issue.watchers = {
            watchCount: issue.watchers.watchCount + 1,
            isWatching: true,
          };
        }
        this.sendNoContent(req, res);
        return;
      }
      if (method === 'DELETE') {
        if (issue.watchers.isWatching) {
          issue.watchers = {
            watchCount: Math.max(0, issue.watchers.watchCount - 1),
            isWatching: false,
          };
        }
        this.sendNoContent(req, res);
        return;
      }
    }

    // Issue attachments: POST /rest/api/3/issue/:key/attachments
    const issueAttachmentsMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/attachments$/.exec(pathname);
    if (method === 'POST' && issueAttachmentsMatch) {
      const key = decodeURIComponent(issueAttachmentsMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      const parsed = rawBody
        ? parseMultipartFile(rawBody)
        : { filename: 'upload.bin', mimeType: 'application/octet-stream', size: 1 };
      const id = `att-${++this.attachmentSeq}`;
      const now = new Date().toISOString();
      const attachment: MockAttachment = {
        id,
        filename: parsed.filename,
        mimeType: parsed.mimeType,
        size: parsed.size,
        created: now,
        content: `${this.origin}/rest/api/3/attachment/content/${id}`,
        author: USERS.alex,
      };
      issue.fields.attachment.push(attachment);
      issue.fields.updated = now;
      this.sendJson(req, res, 200, [attachment]);
      return;
    }

    // Issue-scoped routes under /rest/api/3/issue/:key...
    const issueCommentItemMatch =
      /^\/rest\/api\/3\/issue\/([^/]+)\/comment\/([^/]+)$/.exec(pathname);
    if (issueCommentItemMatch) {
      const key = decodeURIComponent(issueCommentItemMatch[1]).toUpperCase();
      const commentId = decodeURIComponent(issueCommentItemMatch[2]);
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      const idx = issue.fields.comments.findIndex((c) => c.id === commentId);
      if (idx === -1) {
        this.sendJson(req, res, 404, { errorMessages: ['Comment does not exist.'] });
        return;
      }
      if (method === 'PUT') {
        const comment = issue.fields.comments[idx];
        comment.body = body?.body ?? comment.body;
        comment.updated = new Date().toISOString();
        this.sendJson(req, res, 200, comment);
        return;
      }
      if (method === 'DELETE') {
        issue.fields.comments.splice(idx, 1);
        this.sendNoContent(req, res);
        return;
      }
    }

    const issueCommentMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/comment$/.exec(pathname);
    if (method === 'POST' && issueCommentMatch) {
      const key = decodeURIComponent(issueCommentMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      const now = new Date().toISOString();
      const props = Array.isArray(body?.properties)
        ? (body.properties as Array<{ key?: string; value?: { internal?: boolean } }>)
        : [];
      const sdProp = props.find((p) => p.key === 'sd.public.comment');
      const isInternal = Boolean(sdProp?.value?.internal);
      const comment: MockComment = {
        id: `c-${++this.commentSeq}`,
        author: USERS.alex,
        body: body?.body ?? makeAdfDoc(''),
        created: now,
        updated: now,
        jsdPublic: !isInternal,
        ...(props.length > 0
          ? {
              properties: [{ key: 'sd.public.comment', value: { internal: isInternal } }],
            }
          : {}),
      };
      issue.fields.comments.push(comment);
      issue.fields.updated = now;
      this.sendJson(req, res, 201, comment);
      return;
    }

    const issueTransitionsMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/transitions$/.exec(pathname);
    if (issueTransitionsMatch) {
      const key = decodeURIComponent(issueTransitionsMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      const available = [
        { id: '11', name: 'Open', to: STATUSES.open },
        { id: '21', name: 'In Progress', to: STATUSES.inProgress },
        { id: '31', name: 'Done', to: STATUSES.done },
      ].filter((t) => t.to.id !== issue.fields.status.id);

      if (method === 'GET') {
        this.sendJson(req, res, 200, { transitions: available });
        return;
      }
      if (method === 'POST') {
        const transitionId =
          typeof (body?.transition as { id?: unknown } | undefined)?.id === 'string'
            ? (body!.transition as { id: string }).id
            : '';
        const chosen = available.find((t) => t.id === transitionId);
        if (!chosen) {
          this.sendJson(req, res, 400, { errorMessages: ['Invalid transition ID'] });
          return;
        }
        const prevName = issue.fields.status.name;
        issue.fields.status = chosen.to;
        const now = new Date().toISOString();
        issue.fields.updated = now;
        issue.history.push({
          id: `hist-${issue.history.length + 1}`,
          author: USERS.alex,
          created: now,
          items: [{ field: 'status', fromString: prevName, toString: chosen.to.name }],
        });
        this.sendNoContent(req, res);
        return;
      }
    }

    const issueEditMetaMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/editmeta$/.exec(pathname);
    if (method === 'GET' && issueEditMetaMatch) {
      this.sendJson(req, res, 200, {
        fields: {
          customfield_10050: {
            name: 'Environment',
            schema: { type: 'option' },
            allowedValues: [
              { id: 'opt-prod', value: 'Production' },
              { id: 'opt-stage', value: 'Staging' },
            ],
          },
        },
      });
      return;
    }

    const issueAssigneeMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/assignee$/.exec(pathname);
    if (method === 'PUT' && issueAssigneeMatch) {
      const key = decodeURIComponent(issueAssigneeMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      const accountId = body?.accountId;
      if (accountId === null) {
        issue.fields.assignee = null;
      } else if (typeof accountId === 'string') {
        const matchedUser = ALL_USERS.find((u) => u.accountId === accountId);
        issue.fields.assignee = matchedUser ?? {
          accountId,
          displayName: accountId,
          emailAddress: `${accountId}@demo.atlassian.net`,
          active: true,
          accountType: 'atlassian',
        };
      }
      issue.fields.updated = new Date().toISOString();
      this.sendNoContent(req, res);
      return;
    }

    const issueChangelogMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/changelog$/.exec(pathname);
    if (method === 'GET' && issueChangelogMatch) {
      const key = decodeURIComponent(issueChangelogMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      this.sendJson(req, res, 200, { values: issue.history });
      return;
    }

    const issueWorklogItemMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/worklog\/([^/]+)$/.exec(
      pathname,
    );
    if (issueWorklogItemMatch) {
      const key = decodeURIComponent(issueWorklogItemMatch[1]).toUpperCase();
      const wlId = decodeURIComponent(issueWorklogItemMatch[2]);
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      const idx = issue.worklogs.findIndex((w) => w.id === wlId);
      if (idx === -1) {
        this.sendJson(req, res, 404, { errorMessages: ['Worklog not found.'] });
        return;
      }
      if (method === 'PUT') {
        const timeSpent =
          typeof body?.timeSpent === 'string' && body.timeSpent.trim()
            ? body.timeSpent.trim()
            : issue.worklogs[idx].timeSpent;
        const started =
          typeof body?.started === 'string' && body.started.trim()
            ? body.started.trim()
            : issue.worklogs[idx].started;
        const updatedWl: MockWorklogEntry = {
          ...issue.worklogs[idx],
          timeSpent,
          timeSpentSeconds: parseDurationToSeconds(timeSpent) || issue.worklogs[idx].timeSpentSeconds,
          started,
          ...(body?.comment !== undefined ? { comment: body.comment } : {}),
        };
        issue.worklogs[idx] = updatedWl;
        issue.fields.updated = new Date().toISOString();
        this.sendJson(req, res, 200, updatedWl);
        return;
      }
      if (method === 'DELETE') {
        issue.worklogs.splice(idx, 1);
        issue.fields.updated = new Date().toISOString();
        this.sendNoContent(req, res);
        return;
      }
    }

    const issueWorklogMatch = /^\/rest\/api\/3\/issue\/([^/]+)\/worklog$/.exec(pathname);
    if (issueWorklogMatch) {
      const key = decodeURIComponent(issueWorklogMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      if (method === 'GET') {
        this.sendJson(req, res, 200, { worklogs: issue.worklogs });
        return;
      }
      if (method === 'POST') {
        const now = new Date().toISOString();
        const timeSpent =
          typeof body?.timeSpent === 'string' && body.timeSpent.trim()
            ? body.timeSpent.trim()
            : '15m';
        const entry: MockWorklogEntry = {
          id: `wl-${issue.worklogs.length + 10}`,
          author: USERS.alex,
          timeSpent,
          timeSpentSeconds: parseDurationToSeconds(timeSpent) || 900,
          started:
            typeof body?.started === 'string' && body.started.trim() ? body.started.trim() : now,
          created: now,
          ...(body?.comment !== undefined ? { comment: body.comment } : {}),
        };
        issue.worklogs.push(entry);
        issue.fields.updated = now;
        this.sendJson(req, res, 201, entry);
        return;
      }
    }

    const issueMatch = /^\/rest\/api\/3\/issue\/([^/]+)$/.exec(pathname);
    if (issueMatch) {
      const key = decodeURIComponent(issueMatch[1]).toUpperCase();
      const issue = this.issues.get(key);
      if (!issue) {
        this.sendJson(req, res, 404, { errorMessages: ['Issue does not exist.'] });
        return;
      }
      if (method === 'GET') {
        if (url.searchParams.get('expand') === 'names') {
          this.sendJson(req, res, 200, {
            ...serializeDetailIssue(issue),
            names: {
              customfield_10050: 'Environment',
              customfield_10051: 'Customer Impact',
            },
          });
        } else {
          this.sendJson(req, res, 200, serializeDetailIssue(issue));
        }
        return;
      }
      if (method === 'PUT') {
        const fields = (body?.fields ?? {}) as Record<string, unknown>;
        if (fields.priority && typeof fields.priority === 'object') {
          const pid = String((fields.priority as { id?: unknown }).id ?? '');
          const matchedPriority = PRIORITIES.find((p) => p.id === pid);
          if (matchedPriority) {
            issue.fields.priority = matchedPriority;
          }
        }
        if (Array.isArray(fields.labels)) {
          issue.fields.labels = fields.labels.filter((l): l is string => typeof l === 'string');
        }
        for (const [fieldKey, val] of Object.entries(fields)) {
          if (fieldKey.startsWith('customfield_')) {
            issue.fields[fieldKey] = val;
          }
        }
        issue.fields.updated = new Date().toISOString();
        this.sendNoContent(req, res);
        return;
      }
    }

    this.sendJson(req, res, 404, { errorMessages: [`Mock route not found: ${method} ${pathname}`] });
  }
}
