import { describe, expect, it, vi } from 'vitest';
import { ApiError, atlassianFetch, parseRetryAfterMs } from '../api/client.ts';
import type { SiteConfig } from '../storage/schema.ts';

const SESSION_SITE: SiteConfig = {
  id: 'default',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'session',
};

const TOKEN_SITE: SiteConfig = {
  id: 'default',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'api_token',
};

function makeResponse(
  body: string,
  init: ResponseInit & { url?: string; redirected?: boolean } = {},
): Response {
  const { url, redirected, ...responseInit } = init;
  const response = new Response(body, responseInit);
  if (url !== undefined) {
    Object.defineProperty(response, 'url', { value: url });
  }
  if (redirected !== undefined) {
    Object.defineProperty(response, 'redirected', { value: redirected });
  }
  return response;
}

describe('parseRetryAfterMs', () => {
  it('parses integer seconds', () => {
    expect(parseRetryAfterMs('30')).toBe(30_000);
    expect(parseRetryAfterMs(' 0 ')).toBe(0);
  });

  it('parses HTTP-date values relative to now', () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    const futureDate = new Date(now + 45_000).toUTCString();
    expect(parseRetryAfterMs(futureDate, now)).toBe(45_000);

    const pastDate = new Date(now - 10_000).toUTCString();
    expect(parseRetryAfterMs(pastDate, now)).toBe(0);
  });

  it('returns undefined for null, empty, or invalid headers', () => {
    expect(parseRetryAfterMs(null)).toBeUndefined();
    expect(parseRetryAfterMs('')).toBeUndefined();
    expect(parseRetryAfterMs('not-a-date')).toBeUndefined();
  });
});

describe('atlassianFetch', () => {
  it('uses credentials: include in session mode and adds X-Atlassian-Token on POST', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json;charset=UTF-8' },
      }),
    );

    const data = await atlassianFetch<{ ok: boolean }>({
      site: SESSION_SITE,
      path: '/rest/api/3/search/jql',
      method: 'POST',
      body: { jql: 'assignee = currentUser()' },
      fetchImpl: mockFetch,
    });

    expect(data).toEqual({ ok: true });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/search/jql');
    expect(init?.credentials).toBe('include');
    const headers = init?.headers as Record<string, string>;
    expect(headers['X-Atlassian-Token']).toBe('no-check');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Accept']).toBe('application/json');
  });

  it('uses Basic Auth and credentials: omit in api_token mode', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse(JSON.stringify({ accountId: '123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await atlassianFetch({
      site: TOKEN_SITE,
      credentials: { email: 'alice@acme.com', token: 'secret-token' },
      path: '/rest/api/3/myself',
      fetchImpl: mockFetch,
    });

    const [, init] = mockFetch.mock.calls[0];
    expect(init?.credentials).toBe('omit');
    const headers = init?.headers as Record<string, string>;
    expect(headers['Authorization']).toBe(`Basic ${btoa('alice@acme.com:secret-token')}`);
    expect(headers['X-Atlassian-Token']).toBeUndefined();
  });

  it('throws SESSION_EXPIRED on 401', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse('', { status: 401 }),
    );

    await expect(
      atlassianFetch({ site: SESSION_SITE, path: '/rest/api/3/myself', fetchImpl: mockFetch }),
    ).rejects.toMatchObject({ code: 'SESSION_EXPIRED', status: 401 });
  });

  it('throws SESSION_EXPIRED on cross-origin redirect to id.atlassian.com', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse('<html>Login</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
        redirected: true,
        url: 'https://id.atlassian.com/login',
      }),
    );

    await expect(
      atlassianFetch({ site: SESSION_SITE, path: '/rest/api/3/myself', fetchImpl: mockFetch }),
    ).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('throws SESSION_EXPIRED on non-JSON 200 response', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse('<html>Sign in</html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    );

    await expect(
      atlassianFetch({ site: SESSION_SITE, path: '/rest/api/3/myself', fetchImpl: mockFetch }),
    ).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
  });

  it('throws FORBIDDEN on 403', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse(JSON.stringify({ errorMessages: ['No project permission'] }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(
      atlassianFetch({ site: SESSION_SITE, path: '/rest/api/3/myself', fetchImpl: mockFetch }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
      message: 'No project permission',
    });
  });

  it('throws RATE_LIMITED with retryAfterMs on 429 and 503', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse('', {
        status: 429,
        headers: { 'Retry-After': '120' },
      }),
    );

    await expect(
      atlassianFetch({ site: SESSION_SITE, path: '/rest/api/3/myself', fetchImpl: mockFetch }),
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
      retryAfterMs: 120_000,
    });
  });

  it('extracts Jira errorMessages and classifies 400 on /search/ as INVALID_JQL', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse(
        JSON.stringify({
          errorMessages: ['Unbounded JQL queries are not allowed here.'],
          errors: { jql: 'Must specify a restriction' },
        }),
        {
          status: 400,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );

    let caught: unknown;
    try {
      await atlassianFetch({
        site: SESSION_SITE,
        path: '/rest/api/3/search/jql',
        method: 'POST',
        body: { jql: 'ORDER BY updated DESC' },
        fetchImpl: mockFetch,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({
      code: 'INVALID_JQL',
      status: 400,
    });
    expect((caught as ApiError).message).toContain('Unbounded JQL');
    expect((caught as ApiError).message).toContain('jql: Must specify a restriction');
  });

  it('classifies non-JQL 400 errors as VALIDATION_ERROR', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      makeResponse(
        JSON.stringify({
          errors: { summary: 'Summary is required' },
        }),
        {
          status: 400,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );

    await expect(
      atlassianFetch({
        site: SESSION_SITE,
        path: '/rest/api/3/issue/ENG-1/transitions',
        method: 'POST',
        body: { transition: { id: '31' } },
        fetchImpl: mockFetch,
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
      message: 'summary: Summary is required',
    });
  });

  it('wraps network failures as NETWORK_ERROR', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      atlassianFetch({ site: SESSION_SITE, path: '/rest/api/3/myself', fetchImpl: mockFetch }),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: 'Failed to fetch',
    });
  });

  it('rejects non-Atlassian baseUrl with VALIDATION_ERROR before calling fetch', async () => {
    const mockFetch = vi.fn<typeof fetch>();

    await expect(
      atlassianFetch({
        site: { id: 'evil', baseUrl: 'https://evil.example.com', authMode: 'session' },
        path: '/rest/api/3/myself',
        fetchImpl: mockFetch,
      }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
