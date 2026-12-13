import { describe, expect, it, vi } from 'vitest';
import { adfToEditableText, textToAdf } from '../adf/builder.ts';
import { ApiError, atlassianFetchImageDataUrl } from '../api/client.ts';
import { deleteJiraComment, updateJiraComment } from '../api/jira.ts';
import { LANGUAGE_OPTIONS, resolveLocale, translate } from '../i18n/index.tsx';
import { loadLocaleMessages } from '../i18n/loader.ts';
import { EN_MESSAGES, MESSAGES } from '../i18n/messages.ts';
import type { SiteConfig } from '../storage/schema.ts';

const SITE: SiteConfig = {
  id: 'site-1',
  baseUrl: 'https://acme.atlassian.net',
  authMode: 'session',
};

describe('adfToEditableText', () => {
  it('round-trips formatted paragraphs, code blocks, bullet lists, and mentions', () => {
    const mentions = [{ accountId: 'acc-1', displayName: 'Alice Smith' }];
    const doc = textToAdf(
      'Hi @Alice Smith, check **this** and `inline`.\n\n- first item\n- second item\n\n```ts\nconst x = 1;\n```',
      mentions,
    );

    const editable = adfToEditableText(doc);
    expect(editable.text).toContain('@Alice Smith');
    expect(editable.text).toContain('**this**');
    expect(editable.text).toContain('`inline`');
    expect(editable.text).toContain('- first item');
    expect(editable.text).toContain('```ts\nconst x = 1;\n```');
    expect(editable.mentions).toEqual([{ accountId: 'acc-1', displayName: 'Alice Smith' }]);
  });
});

describe('comment edit & delete API', () => {
  it('sends PUT with ADF body when updating a comment', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: '10042',
          author: { accountId: 'acc-1', displayName: 'Alice' },
          body: textToAdf('Updated note'),
          created: '2026-01-01T10:00:00.000Z',
          updated: '2026-01-01T11:00:00.000Z',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const updated = await updateJiraComment(
      SITE,
      'SUP-42',
      '10042',
      'Updated note',
      undefined,
      fetchMock as unknown as typeof fetch,
    );

    expect(updated.id).toBe('10042');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/SUP-42/comment/10042');
    expect(init.method).toBe('PUT');
  });

  it('sends DELETE when deleting a comment', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));

    await deleteJiraComment(
      SITE,
      'SUP-42',
      '10042',
      undefined,
      fetchMock as unknown as typeof fetch,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://acme.atlassian.net/rest/api/3/issue/SUP-42/comment/10042');
    expect(init.method).toBe('DELETE');
  });
});

describe('atlassianFetchImageDataUrl', () => {
  it('rejects attachment URLs on a different origin than the configured site', async () => {
    await expect(
      atlassianFetchImageDataUrl({
        site: SITE,
        url: 'https://evil.example.com/secret.png',
      }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('returns a base64 data URL for valid same-origin raster images', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71]);
    const fetchMock = vi.fn(async () =>
      new Response(pngBytes, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      }),
    );

    const dataUrl = await atlassianFetchImageDataUrl({
      site: SITE,
      url: 'https://acme.atlassian.net/rest/api/3/attachment/content/55',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(dataUrl).toBe('data:image/png;base64,iVBORw==');
    const [calledUrl] = (fetchMock.mock.calls[0] as unknown as [string, RequestInit]) ?? [];
    expect(calledUrl).toBe('https://acme.atlassian.net/rest/api/3/attachment/content/55?redirect=false');
  });
});

describe('i18n 10-language localization', () => {
  it('covers all 10 supported locales with non-empty strings for every key', () => {
    const expectedLocales = [
      'en',
      'de',
      'fr',
      'es',
      'it',
      'pt_BR',
      'pl',
      'ja',
      'ko',
      'zh_CN',
    ] as const;
    expect(LANGUAGE_OPTIONS.map((o) => o.value)).toEqual(['auto', ...expectedLocales]);

    const keys = Object.keys(EN_MESSAGES) as (keyof typeof EN_MESSAGES)[];
    for (const locale of expectedLocales) {
      for (const key of keys) {
        expect(MESSAGES[locale][key]).toBeTruthy();
      }
    }
  });

  it('interpolates variables and resolves explicit locales including it, ko, and zh_CN', async () => {
    await Promise.all(['pl', 'ja', 'it', 'ko', 'zh_CN'].map((l) => loadLocaleMessages(l as never)));
    expect(resolveLocale('pl')).toBe('pl');
    expect(resolveLocale('it')).toBe('it');
    expect(resolveLocale('ko')).toBe('ko');
    expect(resolveLocale('zh_CN')).toBe('zh_CN');
    expect(translate('pl', 'popup.allQueues', { count: 12 })).toBe('Wszystkie kolejki (12)');
    expect(translate('ja', 'comments.internalNote')).toBe('内部メモ');
    expect(translate('it', 'popup.allQueues', { count: 5 })).toBe('Tutte le code (5)');
    expect(translate('ko', 'comments.internalNote')).toBe('내부 메모');
    expect(translate('zh_CN', 'options.title')).toBe('Q Brief 设置');
  });
});
