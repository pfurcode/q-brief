import { normalizeSiteUrl, type ApiTokenCredentials, type SiteConfig } from '../storage/schema.ts';

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/i;
const SAFE_PATH_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

export function assertValidIssueKey(issueKey: unknown): string {
  if (typeof issueKey !== 'string' || !ISSUE_KEY_RE.test(issueKey.trim())) {
    throw new ApiError('VALIDATION_ERROR', 'Invalid Jira issue key.');
  }
  return issueKey.trim();
}

export function assertValidPathSegment(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SAFE_PATH_SEGMENT_RE.test(value.trim())) {
    throw new ApiError('VALIDATION_ERROR', `Invalid ${label}.`);
  }
  return value.trim();
}

export type ApiErrorCode =
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'INVALID_JQL'
  | 'VALIDATION_ERROR'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export interface ApiErrorInfo {
  code: ApiErrorCode;
  message: string;
  status?: number;
  retryAfterMs?: number;
}

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;
  readonly retryAfterMs?: number;

  constructor(
    code: ApiErrorCode,
    message: string,
    options?: { status?: number; retryAfterMs?: number },
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = options?.status;
    this.retryAfterMs = options?.retryAfterMs;
  }

  toInfo(): ApiErrorInfo {
    return {
      code: this.code,
      message: this.message,
      ...(this.status !== undefined ? { status: this.status } : {}),
      ...(this.retryAfterMs !== undefined ? { retryAfterMs: this.retryAfterMs } : {}),
    };
  }
}

export function parseRetryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (!header) {
    return undefined;
  }
  const trimmed = header.trim();
  if (!trimmed) {
    return undefined;
  }

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Math.max(0, seconds * 1000);
  }

  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, timestamp - now);
  }

  return undefined;
}

function encodeBasicAuth(email: string, token: string): string {
  const raw = `${email}:${token}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

interface JiraErrorPayload {
  errorMessages?: unknown;
  errors?: unknown;
  message?: unknown;
}

async function extractJiraErrorMessage(response: Response): Promise<string | undefined> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('json')) {
    return undefined;
  }
  try {
    const data = (await response.json()) as JiraErrorPayload;
    const parts: string[] = [];

    if (Array.isArray(data.errorMessages)) {
      for (const msg of data.errorMessages) {
        if (typeof msg === 'string' && msg.trim()) {
          parts.push(msg.trim());
        }
      }
    }

    if (data.errors && typeof data.errors === 'object') {
      for (const [field, msg] of Object.entries(data.errors as Record<string, unknown>)) {
        if (typeof msg === 'string' && msg.trim()) {
          parts.push(`${field}: ${msg.trim()}`);
        }
      }
    }

    if (parts.length === 0 && typeof data.message === 'string' && data.message.trim()) {
      parts.push(data.message.trim());
    }

    return parts.length > 0 ? parts.join(' ') : undefined;
  } catch {
    return undefined;
  }
}

export interface AtlassianFetchOptions {
  site: SiteConfig;
  credentials?: ApiTokenCredentials;
  path: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface AtlassianUploadFileOptions {
  site: SiteConfig;
  credentials?: ApiTokenCredentials;
  path: string;
  formData: FormData;
  headers?: Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function resolveAtlassianRequestBase(
  site: SiteConfig,
  path: string,
): { baseUrl: string; normalizedPath: string; url: string } {
  let baseUrl: string;
  try {
    baseUrl = normalizeSiteUrl(site.baseUrl);
  } catch (error) {
    throw new ApiError(
      'VALIDATION_ERROR',
      error instanceof Error ? error.message : 'Invalid Atlassian site URL.',
    );
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return { baseUrl, normalizedPath, url: `${baseUrl}${normalizedPath}` };
}

async function normalizeAtlassianJsonResponse<T>(
  response: Response,
  baseUrl: string,
  normalizedPath: string,
): Promise<T> {
  if (response.status === 401) {
    throw new ApiError('SESSION_EXPIRED', 'Atlassian session expired or unauthorized.', {
      status: 401,
    });
  }

  if (response.redirected && response.url) {
    try {
      const targetOrigin = new URL(response.url).origin;
      const expectedOrigin = new URL(baseUrl).origin;
      if (targetOrigin !== expectedOrigin) {
        throw new ApiError(
          'SESSION_EXPIRED',
          'Redirected to Atlassian login. Please sign in to your Jira Cloud site.',
          { status: response.status },
        );
      }
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
    }
  }

  if (response.status === 403) {
    const detail = await extractJiraErrorMessage(response);
    throw new ApiError(
      'FORBIDDEN',
      detail ?? 'You do not have permission to access this Jira resource.',
      { status: 403 },
    );
  }

  if (response.status === 429 || response.status === 503) {
    const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
    const detail = await extractJiraErrorMessage(response);
    throw new ApiError(
      'RATE_LIMITED',
      detail ?? 'Atlassian API rate limit reached. Retrying automatically after backoff.',
      { status: response.status, retryAfterMs },
    );
  }

  if (response.status === 400) {
    const detail = (await extractJiraErrorMessage(response)) ?? 'Invalid request sent to Jira.';
    const isJqlEndpoint = normalizedPath.includes('/search/');
    const code: ApiErrorCode =
      isJqlEndpoint || /\bjql\b|unbounded/i.test(detail) ? 'INVALID_JQL' : 'VALIDATION_ERROR';
    throw new ApiError(code, detail, { status: 400 });
  }

  if (!response.ok) {
    const detail = await extractJiraErrorMessage(response);
    throw new ApiError(
      'UNKNOWN',
      detail ?? `Atlassian API returned HTTP ${response.status}.`,
      { status: response.status },
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('json')) {
    throw new ApiError(
      'SESSION_EXPIRED',
      'Received non-JSON response from Jira Cloud. Your browser session may have expired.',
      { status: response.status },
    );
  }

  return (await response.json()) as T;
}

export async function atlassianFetch<T>(options: AtlassianFetchOptions): Promise<T> {
  const {
    site,
    credentials,
    path,
    method = 'GET',
    body,
    headers: extraHeaders,
    timeoutMs = method === 'GET' ? 15_000 : 20_000,
    fetchImpl = fetch,
  } = options;

  const { baseUrl, normalizedPath, url } = resolveAtlassianRequestBase(site, path);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(extraHeaders ?? {}),
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let fetchCredentials: RequestCredentials;
  if (site.authMode === 'api_token') {
    if (!credentials?.email || !credentials?.token) {
      throw new ApiError(
        'SESSION_EXPIRED',
        'API token credentials are missing. Re-enter your email and token in Options.',
      );
    }
    fetchCredentials = 'omit';
    headers['Authorization'] = `Basic ${encodeBasicAuth(credentials.email, credentials.token)}`;
  } else {
    fetchCredentials = 'include';
    if (method !== 'GET') {
      headers['X-Atlassian-Token'] = 'no-check';
    }
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method,
      headers,
      credentials: fetchCredentials,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new ApiError('NETWORK_ERROR', `Request timed out after ${timeoutMs}ms.`);
    }
    throw new ApiError(
      'NETWORK_ERROR',
      error instanceof Error ? error.message : 'Network request failed.',
    );
  } finally {
    clearTimeout(timerId);
  }

  return normalizeAtlassianJsonResponse<T>(response, baseUrl, normalizedPath);
}

export async function atlassianUploadFile<T>(options: AtlassianUploadFileOptions): Promise<T> {
  const {
    site,
    credentials,
    path,
    formData,
    headers: extraHeaders,
    timeoutMs = 60_000,
    fetchImpl = fetch,
  } = options;

  const { baseUrl, normalizedPath, url } = resolveAtlassianRequestBase(site, path);

  // Do NOT set Content-Type manually so fetch sets the multipart/form-data boundary.
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Atlassian-Token': 'no-check',
    ...(extraHeaders ?? {}),
  };

  let fetchCredentials: RequestCredentials;
  if (site.authMode === 'api_token') {
    if (!credentials?.email || !credentials?.token) {
      throw new ApiError(
        'SESSION_EXPIRED',
        'API token credentials are missing. Re-enter your email and token in Options.',
      );
    }
    fetchCredentials = 'omit';
    headers['Authorization'] = `Basic ${encodeBasicAuth(credentials.email, credentials.token)}`;
  } else {
    fetchCredentials = 'include';
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      credentials: fetchCredentials,
      body: formData,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new ApiError('NETWORK_ERROR', `Request timed out after ${timeoutMs}ms.`);
    }
    throw new ApiError(
      'NETWORK_ERROR',
      error instanceof Error ? error.message : 'Network request failed.',
    );
  } finally {
    clearTimeout(timerId);
  }

  return normalizeAtlassianJsonResponse<T>(response, baseUrl, normalizedPath);
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
]);

const MAX_ATTACHMENT_PREVIEW_BYTES = 10 * 1024 * 1024;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export interface FetchImagePreviewOptions {
  site: SiteConfig;
  credentials?: ApiTokenCredentials;
  url: string;
  fallbackMimeType?: string;
  maxBytes?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Fetches an authenticated Jira attachment image and returns a base64 `data:` URL.
 * Strictly validates that the target URL belongs to the configured Atlassian Cloud origin.
 */
export async function atlassianFetchImageDataUrl(
  options: FetchImagePreviewOptions,
): Promise<string> {
  const {
    site,
    credentials,
    url,
    fallbackMimeType,
    maxBytes = MAX_ATTACHMENT_PREVIEW_BYTES,
    timeoutMs = 20_000,
    fetchImpl = fetch,
  } = options;

  let expectedOrigin: string;
  let targetUrl: URL;
  try {
    expectedOrigin = new URL(normalizeSiteUrl(site.baseUrl)).origin;
    targetUrl = new URL(url);
  } catch {
    throw new ApiError('VALIDATION_ERROR', 'Invalid attachment URL.');
  }

  if (targetUrl.protocol !== 'https:') {
    throw new ApiError('VALIDATION_ERROR', 'Attachment URL must use HTTPS.');
  }

  if (targetUrl.origin !== expectedOrigin) {
    throw new ApiError(
      'VALIDATION_ERROR',
      'Attachment URL does not match the configured Jira Cloud site.',
    );
  }

  // Ask Jira Cloud REST attachment endpoints to stream bytes directly from *.atlassian.net
  // instead of issuing a 303 redirect to api.media.atlassian.com -> S3 (which triggers CORS
  // failures in extension service workers).
  if (
    /^\/rest\/api\/\d+\/attachment\/(content|thumbnail)\//.test(targetUrl.pathname) &&
    !targetUrl.searchParams.has('redirect')
  ) {
    targetUrl.searchParams.set('redirect', 'false');
  }

  const headers: Record<string, string> = {
    Accept: 'image/*,*/*;q=0.8',
  };
  let requestCredentials: RequestCredentials = 'include';

  if (site.authMode === 'api_token') {
    if (!credentials?.email?.trim() || !credentials?.token?.trim()) {
      throw new ApiError(
        'SESSION_EXPIRED',
        'Personal API token credentials are missing. Configure them in Settings.',
        { status: 401 },
      );
    }
    headers.Authorization = `Basic ${encodeBasicAuth(credentials.email.trim(), credentials.token.trim())}`;
    requestCredentials = 'omit';
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(targetUrl.toString(), {
      method: 'GET',
      headers,
      credentials: requestCredentials,
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new ApiError('NETWORK_ERROR', `Image preview timed out after ${timeoutMs}ms.`);
    }
    throw new ApiError(
      'NETWORK_ERROR',
      error instanceof Error ? error.message : 'Failed to load image preview.',
    );
  } finally {
    clearTimeout(timerId);
  }

  if (response.status === 401) {
    throw new ApiError('SESSION_EXPIRED', 'Atlassian session expired or unauthorized.', {
      status: 401,
    });
  }
  if (!response.ok) {
    throw new ApiError('UNKNOWN', `Failed to load image (HTTP ${response.status}).`, {
      status: response.status,
    });
  }

  if (response.redirected && response.url) {
    try {
      const redirectedUrl = new URL(response.url);
      const host = redirectedUrl.hostname.toLowerCase();
      const trustedRedirectHost =
        redirectedUrl.origin === expectedOrigin ||
        host.endsWith('.atlassian.net') ||
        host.endsWith('.atlassian.com') ||
        host.endsWith('.atl-paas.net') ||
        host.endsWith('.amazonaws.com');
      if (redirectedUrl.protocol !== 'https:' || !trustedRedirectHost) {
        throw new ApiError('SESSION_EXPIRED', 'Atlassian session expired (redirected to login).', {
          status: 401,
        });
      }
      if (host === 'id.atlassian.com' || host === 'auth.atlassian.com') {
        throw new ApiError('SESSION_EXPIRED', 'Atlassian session expired (redirected to login).', {
          status: 401,
        });
      }
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError('VALIDATION_ERROR', 'Invalid redirect URL for attachment preview.');
    }
  }

  const headerMime = (response.headers.get('content-type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (headerMime === 'text/html' || headerMime === 'application/xhtml+xml') {
    throw new ApiError('SESSION_EXPIRED', 'Atlassian session expired (received HTML instead of image).', {
      status: 401,
    });
  }
  const normalizedFallback = (fallbackMimeType ?? '').split(';')[0].trim().toLowerCase();
  const canUseFallback = !headerMime || headerMime === 'application/octet-stream';
  const mimeType = ALLOWED_IMAGE_MIME_TYPES.has(headerMime)
    ? headerMime
    : canUseFallback && ALLOWED_IMAGE_MIME_TYPES.has(normalizedFallback)
      ? normalizedFallback
      : '';

  if (!mimeType) {
    throw new ApiError('VALIDATION_ERROR', 'Attachment is not a supported preview image.');
  }

  const contentLength = Number.parseInt(response.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ApiError('VALIDATION_ERROR', 'Image is too large for inline preview.');
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new ApiError('UNKNOWN', 'Received empty image response.');
  }
  if (buffer.byteLength > maxBytes) {
    throw new ApiError('VALIDATION_ERROR', 'Image is too large for inline preview.');
  }

  return `data:${mimeType};base64,${arrayBufferToBase64(buffer)}`;
}
