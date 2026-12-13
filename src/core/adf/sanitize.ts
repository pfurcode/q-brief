const ALLOWED_URL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:']);
const ALLOWED_IMAGE_HOST_SUFFIXES = [
  '.atlassian.net',
  '.atl-paas.net',
  '.atlassian.com',
  '.gravatar.com',
  '.wp.com',
];
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and normalizes an external URL against an allowlist of safe protocols
 * (`https:`, `http:`, `mailto:`). Returns `null` for disallowed schemes (such as
 * `javascript:`, `data:`, `vbscript:`) or malformed strings.
 */
export function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (!ALLOWED_URL_PROTOCOLS.has(parsed.protocol)) {
    return null;
  }

  return parsed.href;
}

/**
 * Validates a CSS hex color string (`#RGB` or `#RRGGBB`).
 * Returns `null` for any other value.
 */
export function sanitizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) {
    return null;
  }

  return trimmed;
}

/**
 * Validates an avatar or Jira icon image URL.
 * Strictly requires HTTPS and restricts hosts to known Atlassian/avatar CDNs.
 */
export function sanitizeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const allowed = ALLOWED_IMAGE_HOST_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length,
  );
  if (!allowed) {
    return null;
  }

  return parsed.href;
}

/**
 * Formats a Markdown link `[label](url)` with escaped brackets and parentheses.
 */
export function formatMarkdownIssueLink(issueKey: string, issueUrl: string | null): string {
  if (!issueUrl) {
    return issueKey;
  }
  const safeLabel = issueKey.replace(/([[\]\\])/g, '\\$1');
  const safeUrl = issueUrl.replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `[${safeLabel}](${safeUrl})`;
}
