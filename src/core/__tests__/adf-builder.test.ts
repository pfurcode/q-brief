import { describe, expect, it } from 'vitest';
import { textToAdf } from '../adf/builder.ts';
import { isAdfDoc } from '../adf/types.ts';

describe('textToAdf', () => {
  it('returns a valid empty paragraph document for empty or whitespace-only input', () => {
    const empty = textToAdf('');
    const spaces = textToAdf('   \n\t\r\n  ');

    expect(isAdfDoc(empty)).toBe(true);
    expect(empty).toEqual({
      version: 1,
      type: 'doc',
      content: [{ type: 'paragraph', content: [] }],
    });
    expect(spaces).toEqual(empty);
  });

  it('splits blank-line-separated paragraphs and converts single newlines to hardBreak', () => {
    const doc = textToAdf('First line\nSecond line\r\n\r\nSecond paragraph');

    expect(isAdfDoc(doc)).toBe(true);
    expect(doc).toEqual({
      version: 1,
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'First line' },
            { type: 'hardBreak' },
            { type: 'text', text: 'Second line' },
          ],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Second paragraph' }],
        },
      ],
    });
  });

  it('converts fenced code blocks with and without language', () => {
    const input = [
      'Before code',
      '```ts',
      'const x = 1;',
      'console.log(x);',
      '```',
      '',
      '```',
      'plain snippet',
      '```',
    ].join('\n');

    const doc = textToAdf(input);

    expect(isAdfDoc(doc)).toBe(true);
    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Before code' }],
      },
      {
        type: 'codeBlock',
        attrs: { language: 'ts' },
        content: [{ type: 'text', text: 'const x = 1;\nconsole.log(x);' }],
      },
      {
        type: 'codeBlock',
        content: [{ type: 'text', text: 'plain snippet' }],
      },
    ]);
  });

  it('converts consecutive - and * lines into bulletList items with inline formatting', () => {
    const input = [
      '- First **important** item',
      '* Second `code` item',
      '- Third *italic* item',
    ].join('\n');

    const doc = textToAdf(input);

    expect(isAdfDoc(doc)).toBe(true);
    expect(doc.content).toEqual([
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'First ' },
                  { type: 'text', text: 'important', marks: [{ type: 'strong' }] },
                  { type: 'text', text: ' item' },
                ],
              },
            ],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Second ' },
                  { type: 'text', text: 'code', marks: [{ type: 'code' }] },
                  { type: 'text', text: ' item' },
                ],
              },
            ],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Third ' },
                  { type: 'text', text: 'italic', marks: [{ type: 'em' }] },
                  { type: 'text', text: ' item' },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  it('parses inline bold, italic, code, and safe http/https URLs', () => {
    const doc = textToAdf(
      'Check **status** in `prod` (*urgent*): https://acme.atlassian.net/browse/ENG-42. Also http://example.com/ok',
    );

    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Check ' },
          { type: 'text', text: 'status', marks: [{ type: 'strong' }] },
          { type: 'text', text: ' in ' },
          { type: 'text', text: 'prod', marks: [{ type: 'code' }] },
          { type: 'text', text: ' (' },
          { type: 'text', text: 'urgent', marks: [{ type: 'em' }] },
          { type: 'text', text: '): ' },
          {
            type: 'text',
            text: 'https://acme.atlassian.net/browse/ENG-42',
            marks: [
              {
                type: 'link',
                attrs: { href: 'https://acme.atlassian.net/browse/ENG-42' },
              },
            ],
          },
          { type: 'text', text: '. Also ' },
          {
            type: 'text',
            text: 'http://example.com/ok',
            marks: [
              {
                type: 'link',
                attrs: { href: 'http://example.com/ok' },
              },
            ],
          },
        ],
      },
    ]);
  });

  it('keeps URLs inside inline code as code marks and does not link disallowed schemes', () => {
    const doc = textToAdf('Run `https://example.com/cmd` and ignore javascript:alert(1)');

    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Run ' },
          { type: 'text', text: 'https://example.com/cmd', marks: [{ type: 'code' }] },
          { type: 'text', text: ' and ignore javascript:alert(1)' },
        ],
      },
    ]);
  });

  it('falls back safely to plain paragraph text for unclosed fences or ambiguous syntax', () => {
    const input = '```ts\nconst unclosed = 2 * 3 * 4;\n**unmatched bold';
    const doc = textToAdf(input);

    expect(isAdfDoc(doc)).toBe(true);
    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '```ts' },
          { type: 'hardBreak' },
          { type: 'text', text: 'const unclosed = 2 * 3 * 4;' },
          { type: 'hardBreak' },
          { type: 'text', text: '**unmatched bold' },
        ],
      },
    ]);
  });

  it('converts selected @mentions into ADF mention nodes without touching inline code or plain @text', () => {
    const doc = textToAdf(
      'Hey @Alice Smith and @Alice, check `@Alice Smith` and @Unknown.',
      [
        { accountId: 'acc-1', displayName: 'Alice' },
        { accountId: 'acc-2', displayName: 'Alice Smith' },
      ],
    );

    expect(doc.content).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hey ' },
          { type: 'mention', attrs: { id: 'acc-2', text: '@Alice Smith' } },
          { type: 'text', text: ' and ' },
          { type: 'mention', attrs: { id: 'acc-1', text: '@Alice' } },
          { type: 'text', text: ', check ' },
          { type: 'text', text: '@Alice Smith', marks: [{ type: 'code' }] },
          { type: 'text', text: ' and @Unknown.' },
        ],
      },
    ]);
  });
});
