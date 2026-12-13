import { sanitizeUrl } from './sanitize.ts';
import type { AdfDoc, AdfMark, AdfNode } from './types.ts';

export interface AdfMentionRef {
  accountId: string;
  displayName: string;
}

const FENCE_OPEN_RE = /^```([^\s`]*)\s*$/;
const FENCE_CLOSE_RE = /^```\s*$/;
const BULLET_ITEM_RE = /^[-*]\s+(.*)$/;
const INLINE_TOKEN_RE =
  /`([^`\n]+)`|\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*|\*([^\s*](?:[^*\n]*?[^\s*])?)\*|(https?:\/\/[^\s<>`]+)/g;

function emptyDoc(): AdfDoc {
  return {
    version: 1,
    type: 'doc',
    content: [{ type: 'paragraph', content: [] }],
  };
}

function pushPlainText(nodes: AdfNode[], text: string): void {
  if (!text) {
    return;
  }
  const prev = nodes[nodes.length - 1];
  if (prev && prev.type === 'text' && (!prev.marks || prev.marks.length === 0)) {
    prev.text = `${prev.text ?? ''}${text}`;
    return;
  }
  nodes.push({ type: 'text', text });
}

function pushMarkedText(nodes: AdfNode[], text: string, marks: AdfMark[]): void {
  if (!text) {
    return;
  }
  nodes.push({ type: 'text', text, marks });
}

function splitUrlTrailingPunctuation(raw: string): { url: string; trailing: string } {
  let url = raw;
  let trailing = '';

  while (url.length > 0) {
    const last = url[url.length - 1];
    if (
      last === '.' ||
      last === ',' ||
      last === ';' ||
      last === ':' ||
      last === '!' ||
      last === '?'
    ) {
      trailing = last + trailing;
      url = url.slice(0, -1);
    } else if (last === ')') {
      const opens = (url.match(/\(/g) ?? []).length;
      const closes = (url.match(/\)/g) ?? []).length;
      if (closes > opens) {
        trailing = last + trailing;
        url = url.slice(0, -1);
      } else {
        break;
      }
    } else if (last === ']') {
      const opens = (url.match(/\[/g) ?? []).length;
      const closes = (url.match(/\]/g) ?? []).length;
      if (closes > opens) {
        trailing = last + trailing;
        url = url.slice(0, -1);
      } else {
        break;
      }
    } else {
      break;
    }
  }

  return { url, trailing };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface CompiledMentions {
  regex: RegExp;
  byToken: Map<string, AdfMentionRef>;
}

function compileMentions(mentions?: readonly AdfMentionRef[]): CompiledMentions | null {
  if (!mentions || mentions.length === 0) {
    return null;
  }

  const byToken = new Map<string, AdfMentionRef>();
  for (const m of mentions) {
    const id = typeof m?.accountId === 'string' ? m.accountId.trim() : '';
    const name = typeof m?.displayName === 'string' ? m.displayName.trim() : '';
    if (!id || !name) continue;
    const token = `@${name}`;
    if (!byToken.has(token)) {
      byToken.set(token, { accountId: id, displayName: name });
    }
  }

  if (byToken.size === 0) {
    return null;
  }

  const sortedTokens = Array.from(byToken.keys()).sort((a, b) => b.length - a.length);
  const alternation = sortedTokens.map(escapeRegExp).join('|');
  // Match @Display Name when preceded by start or non-word char, and followed by end or non-word char
  const regex = new RegExp(`(?<![\\w@])(${alternation})(?![\\w])`, 'g');
  return { regex, byToken };
}

function pushPlainTextWithMentions(
  nodes: AdfNode[],
  text: string,
  compiled: CompiledMentions | null,
): void {
  if (!text) {
    return;
  }
  if (!compiled) {
    pushPlainText(nodes, text);
    return;
  }

  compiled.regex.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = compiled.regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushPlainText(nodes, text.slice(lastIndex, match.index));
    }
    const token = match[1];
    const ref = compiled.byToken.get(token);
    if (ref) {
      nodes.push({
        type: 'mention',
        attrs: {
          id: ref.accountId,
          text: token,
        },
      });
    } else {
      pushPlainText(nodes, token);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    pushPlainText(nodes, text.slice(lastIndex));
  }
}

function parseInline(text: string, compiled: CompiledMentions | null): AdfNode[] {
  const nodes: AdfNode[] = [];
  if (!text) {
    return nodes;
  }

  INLINE_TOKEN_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushPlainTextWithMentions(nodes, text.slice(lastIndex, match.index), compiled);
    }

    const [, codeText, boldText, italicText, rawUrl] = match;

    if (codeText !== undefined) {
      pushMarkedText(nodes, codeText, [{ type: 'code' }]);
    } else if (boldText !== undefined) {
      pushMarkedText(nodes, boldText, [{ type: 'strong' }]);
    } else if (italicText !== undefined) {
      pushMarkedText(nodes, italicText, [{ type: 'em' }]);
    } else if (rawUrl !== undefined) {
      const { url, trailing } = splitUrlTrailingPunctuation(rawUrl);
      const safeHref = sanitizeUrl(url);
      if (safeHref) {
        pushMarkedText(nodes, url, [{ type: 'link', attrs: { href: safeHref } }]);
      } else {
        pushPlainText(nodes, url);
      }
      if (trailing) {
        pushPlainTextWithMentions(nodes, trailing, compiled);
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    pushPlainTextWithMentions(nodes, text.slice(lastIndex), compiled);
  }

  return nodes;
}

function findClosingFence(lines: readonly string[], openIndex: number): number {
  for (let i = openIndex + 1; i < lines.length; i += 1) {
    if (FENCE_CLOSE_RE.test(lines[i])) {
      return i;
    }
  }
  return -1;
}

function buildParagraph(lines: readonly string[], compiled: CompiledMentions | null): AdfNode {
  const content: AdfNode[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) {
      content.push({ type: 'hardBreak' });
    }
    content.push(...parseInline(lines[i], compiled));
  }
  return { type: 'paragraph', content };
}

/**
 * Converts plain text and lightweight Markdown into a valid ADF v1 document.
 * Always returns a valid `AdfDoc` even for empty, whitespace-only, or ambiguous input.
 */
export function textToAdf(input: string, mentions?: readonly AdfMentionRef[]): AdfDoc {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return emptyDoc();
  }

  const compiled = compileMentions(mentions);
  const normalized = input.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: AdfNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().length === 0) {
      i += 1;
      continue;
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const closeIndex = findClosingFence(lines, i);
      if (closeIndex !== -1) {
        const language = fenceMatch[1]?.trim();
        const codeText = lines.slice(i + 1, closeIndex).join('\n');
        blocks.push({
          type: 'codeBlock',
          ...(language ? { attrs: { language } } : {}),
          content: codeText.length > 0 ? [{ type: 'text', text: codeText }] : [],
        });
        i = closeIndex + 1;
        continue;
      }
    }

    if (BULLET_ITEM_RE.test(line)) {
      const listItems: AdfNode[] = [];
      while (i < lines.length) {
        const itemMatch = BULLET_ITEM_RE.exec(lines[i]);
        if (!itemMatch) {
          break;
        }
        listItems.push({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: parseInline(itemMatch[1], compiled),
            },
          ],
        });
        i += 1;
      }
      blocks.push({ type: 'bulletList', content: listItems });
      continue;
    }

    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i];
      if (current.trim().length === 0) {
        break;
      }
      if (paragraphLines.length > 0) {
        if (BULLET_ITEM_RE.test(current)) {
          break;
        }
        if (FENCE_OPEN_RE.test(current) && findClosingFence(lines, i) !== -1) {
          break;
        }
      }
      paragraphLines.push(current);
      i += 1;
    }

    if (paragraphLines.length > 0) {
      blocks.push(buildParagraph(paragraphLines, compiled));
    }
  }

  if (blocks.length === 0) {
    return emptyDoc();
  }

  return {
    version: 1,
    type: 'doc',
    content: blocks,
  };
}

function serializeInlineNodes(
  nodes: readonly AdfNode[] | undefined,
  mentionsOut: Map<string, AdfMentionRef>,
): string {
  if (!Array.isArray(nodes)) return '';
  const parts: string[] = [];

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    switch (node.type) {
      case 'text': {
        let text = typeof node.text === 'string' ? node.text : '';
        const marks: readonly AdfMark[] = Array.isArray(node.marks) ? node.marks : [];
        const hasCode = marks.some((m: AdfMark) => m?.type === 'code');
        const hasStrong = marks.some((m: AdfMark) => m?.type === 'strong');
        const hasEm = marks.some((m: AdfMark) => m?.type === 'em');
        const linkMark = marks.find((m: AdfMark) => m?.type === 'link');
        const linkHref =
          linkMark?.attrs && typeof linkMark.attrs.href === 'string' ? linkMark.attrs.href : '';

        if (hasCode) {
          text = `\`${text}\``;
        } else {
          if (hasStrong) text = `**${text}**`;
          if (hasEm) text = `*${text}*`;
          if (linkHref && text !== linkHref && !text.includes(linkHref)) {
            text = `${text} (${linkHref})`;
          }
        }
        parts.push(text);
        break;
      }
      case 'hardBreak':
        parts.push('\n');
        break;
      case 'mention': {
        const id = typeof node.attrs?.id === 'string' ? node.attrs.id.trim() : '';
        const rawText = typeof node.attrs?.text === 'string' ? node.attrs.text.trim() : '';
        const displayName = rawText.replace(/^@/, '') || id;
        const token = displayName ? `@${displayName}` : '';
        if (id && displayName && !mentionsOut.has(id)) {
          mentionsOut.set(id, { accountId: id, displayName });
        }
        if (token) parts.push(token);
        break;
      }
      case 'inlineCard': {
        const url = typeof node.attrs?.url === 'string' ? node.attrs.url : '';
        if (url) parts.push(url);
        break;
      }
      case 'emoji': {
        const text =
          typeof node.attrs?.text === 'string'
            ? node.attrs.text
            : typeof node.attrs?.shortName === 'string'
              ? node.attrs.shortName
              : '';
        if (text) parts.push(text);
        break;
      }
      default: {
        if (Array.isArray(node.content)) {
          parts.push(serializeInlineNodes(node.content, mentionsOut));
        }
        break;
      }
    }
  }

  return parts.join('');
}

function serializeBlockNodes(
  nodes: readonly AdfNode[] | undefined,
  mentionsOut: Map<string, AdfMentionRef>,
): string[] {
  if (!Array.isArray(nodes)) return [];
  const blocks: string[] = [];

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    switch (node.type) {
      case 'paragraph':
      case 'heading': {
        const line = serializeInlineNodes(node.content, mentionsOut);
        if (line.trim().length > 0) blocks.push(line);
        break;
      }
      case 'codeBlock': {
        const lang = typeof node.attrs?.language === 'string' ? node.attrs.language.trim() : '';
        const code = Array.isArray(node.content)
          ? (node.content as AdfNode[])
              .map((c: AdfNode) => (typeof c.text === 'string' ? c.text : ''))
              .join('')
          : '';
        blocks.push(`\`\`\`${lang}\n${code}\n\`\`\``);
        break;
      }
      case 'bulletList': {
        const items = Array.isArray(node.content) ? node.content : [];
        const lines: string[] = [];
        for (const item of items) {
          const itemText = serializeBlockNodes(item.content, mentionsOut).join(' ');
          if (itemText) lines.push(`- ${itemText}`);
        }
        if (lines.length > 0) blocks.push(lines.join('\n'));
        break;
      }
      case 'orderedList': {
        const items: readonly AdfNode[] = Array.isArray(node.content) ? node.content : [];
        const lines: string[] = [];
        items.forEach((item: AdfNode, idx: number) => {
          const itemText = serializeBlockNodes(item.content, mentionsOut).join(' ');
          if (itemText) lines.push(`${idx + 1}. ${itemText}`);
        });
        if (lines.length > 0) blocks.push(lines.join('\n'));
        break;
      }
      case 'blockquote': {
        const inner = serializeBlockNodes(node.content, mentionsOut).join('\n');
        if (inner) {
          blocks.push(
            inner
              .split('\n')
              .map((l) => `> ${l}`)
              .join('\n'),
          );
        }
        break;
      }
      case 'rule':
        blocks.push('---');
        break;
      default: {
        if (Array.isArray(node.content)) {
          const nested = serializeBlockNodes(node.content, mentionsOut);
          if (nested.length > 0) blocks.push(nested.join('\n\n'));
        }
        break;
      }
    }
  }

  return blocks;
}

/**
 * Converts an existing ADF document (or plain string) back into editable lightweight Markdown,
 * also extracting any existing mention references so they round-trip cleanly on save.
 */
export function adfToEditableText(
  value: AdfDoc | string | null | undefined,
): { text: string; mentions: AdfMentionRef[] } {
  if (!value) return { text: '', mentions: [] };
  if (typeof value === 'string') return { text: value, mentions: [] };

  const mentionsMap = new Map<string, AdfMentionRef>();
  const blocks = serializeBlockNodes(value.content, mentionsMap);
  return {
    text: blocks.join('\n\n'),
    mentions: Array.from(mentionsMap.values()),
  };
}
