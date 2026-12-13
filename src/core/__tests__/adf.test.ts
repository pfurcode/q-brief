import { describe, expect, it } from 'vitest';
import {
  formatMarkdownIssueLink,
  sanitizeHexColor,
  sanitizeImageUrl,
  sanitizeUrl,
} from '../adf/sanitize.ts';
import { isAdfDoc, type AdfDoc } from '../adf/types.ts';

describe('isAdfDoc', () => {
  it('accepts a valid ADF v1 document', () => {
    const doc: AdfDoc = {
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Hello Q Brief',
              marks: [{ type: 'strong' }],
            },
          ],
        },
      ],
    };

    expect(isAdfDoc(doc)).toBe(true);
    expect(isAdfDoc({ version: 1, type: 'doc', content: [] })).toBe(true);
  });

  it('rejects non-objects, wrong version, wrong type, and invalid content', () => {
    expect(isAdfDoc(null)).toBe(false);
    expect(isAdfDoc(undefined)).toBe(false);
    expect(isAdfDoc('plain text')).toBe(false);
    expect(isAdfDoc(42)).toBe(false);
    expect(isAdfDoc({ version: 2, type: 'doc', content: [] })).toBe(false);
    expect(isAdfDoc({ version: 1, type: 'paragraph', content: [] })).toBe(false);
    expect(isAdfDoc({ version: 1, type: 'doc', content: 'not-array' })).toBe(false);
    expect(isAdfDoc({ version: 1, type: 'doc', content: [null] })).toBe(false);
    expect(isAdfDoc({ version: 1, type: 'doc', content: [{ text: 'missing type' }] })).toBe(
      false,
    );
  });
});

describe('sanitizeUrl', () => {
  it('allows https, http, and mailto URLs', () => {
    expect(sanitizeUrl('https://acme.atlassian.net/browse/ENG-1')).toBe(
      'https://acme.atlassian.net/browse/ENG-1',
    );
    expect(sanitizeUrl('  http://example.com/path?a=1  ')).toBe('http://example.com/path?a=1');
    expect(sanitizeUrl('mailto:support@acme.com')).toBe('mailto:support@acme.com');
  });

  it('rejects javascript, data, vbscript, malformed, and non-string URLs', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeUrl('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeUrl('https://example.com/\u0000evil')).toBeNull();
    expect(sanitizeUrl('/relative/path')).toBeNull();
    expect(sanitizeUrl('not a url')).toBeNull();
    expect(sanitizeUrl('')).toBeNull();
    expect(sanitizeUrl(null)).toBeNull();
    expect(sanitizeUrl(123)).toBeNull();
  });
});

describe('sanitizeHexColor', () => {
  it('allows valid #RGB and #RRGGBB hex strings', () => {
    expect(sanitizeHexColor('#f0a')).toBe('#f0a');
    expect(sanitizeHexColor('#ABC')).toBe('#ABC');
    expect(sanitizeHexColor('#1a2b3c')).toBe('#1a2b3c');
    expect(sanitizeHexColor('  #FF00AA  ')).toBe('#FF00AA');
  });

  it('rejects invalid hex formats, CSS functions, and non-strings', () => {
    expect(sanitizeHexColor('red')).toBeNull();
    expect(sanitizeHexColor('rgb(255, 0, 0)')).toBeNull();
    expect(sanitizeHexColor('123456')).toBeNull();
    expect(sanitizeHexColor('#12')).toBeNull();
    expect(sanitizeHexColor('#1234')).toBeNull();
    expect(sanitizeHexColor('#12345')).toBeNull();
    expect(sanitizeHexColor('#12345678')).toBeNull();
    expect(sanitizeHexColor('#GGGGGG')).toBeNull();
    expect(sanitizeHexColor('')).toBeNull();
    expect(sanitizeHexColor(undefined)).toBeNull();
  });
});

describe('sanitizeImageUrl', () => {
  it('allows HTTPS URLs on Atlassian and avatar CDN hosts', () => {
    expect(sanitizeImageUrl('https://acme.atlassian.net/rest/api/2/universal_avatar/1')).toBe(
      'https://acme.atlassian.net/rest/api/2/universal_avatar/1',
    );
    expect(sanitizeImageUrl('https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/abc')).toBe(
      'https://avatar-management--avatars.us-west-2.prod.public.atl-paas.net/abc',
    );
    expect(sanitizeImageUrl('https://secure.gravatar.com/avatar/123')).toBe(
      'https://secure.gravatar.com/avatar/123',
    );
  });

  it('rejects http, mailto, javascript, userinfo, and arbitrary external hosts', () => {
    expect(sanitizeImageUrl('http://acme.atlassian.net/icon.png')).toBeNull();
    expect(sanitizeImageUrl('mailto:test@acme.com')).toBeNull();
    expect(sanitizeImageUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeImageUrl('https://evil.example.com/tracker.png')).toBeNull();
    expect(sanitizeImageUrl('https://user:pass@acme.atlassian.net/icon.png')).toBeNull();
    expect(sanitizeImageUrl('https://acme.atlassian.net:8443/icon.png')).toBeNull();
    expect(sanitizeImageUrl('https://atlassian.net/icon.png')).toBeNull();
  });
});

describe('formatMarkdownIssueLink', () => {
  it('formats standard links and escapes brackets/parentheses', () => {
    expect(formatMarkdownIssueLink('ENG-42', 'https://acme.atlassian.net/browse/ENG-42')).toBe(
      '[ENG-42](https://acme.atlassian.net/browse/ENG-42)',
    );
    expect(formatMarkdownIssueLink('ENG-[1]', 'https://acme.atlassian.net/browse/ENG-(1)')).toBe(
      '[ENG-\\[1\\]](https://acme.atlassian.net/browse/ENG-%281%29)',
    );
    expect(formatMarkdownIssueLink('ENG-42', null)).toBe('ENG-42');
  });
});
