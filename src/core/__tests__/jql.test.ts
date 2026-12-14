import { describe, expect, it } from 'vitest';
import {
  createDefaultQueues,
  hasBoundingClause,
  JQL_PRESETS,
  validateJql,
} from '../api/jql.ts';

describe('JQL_PRESETS', () => {
  it('provides 5 valid bounded presets including Waiting for My Approval', () => {
    expect(JQL_PRESETS).toHaveLength(5);
    expect(JQL_PRESETS.some((p) => p.id === 'waiting-for-my-approval')).toBe(true);
    for (const preset of JQL_PRESETS) {
      expect(preset.id).toBeTruthy();
      expect(preset.name).toBeTruthy();
      expect(preset.description).toBeTruthy();
      expect(hasBoundingClause(preset.jql)).toBe(true);
      expect(validateJql(preset.jql)).toEqual({ valid: true });
    }
  });
});

describe('hasBoundingClause', () => {
  it('detects common bounding fields with various operators', () => {
    expect(hasBoundingClause('project = ENG AND status != Done')).toBe(true);
    expect(hasBoundingClause('assignee = currentUser()')).toBe(true);
    expect(hasBoundingClause('updated >= -7d')).toBe(true);
    expect(hasBoundingClause('key in (ENG-1, ENG-2)')).toBe(true);
    expect(hasBoundingClause('(sprint in openSprints())')).toBe(true);
    expect(hasBoundingClause('reporter is not EMPTY')).toBe(true);
    expect(hasBoundingClause('watcher = currentUser()')).toBe(true);
  });

  it('returns false for unbounded queries', () => {
    expect(hasBoundingClause('')).toBe(false);
    expect(hasBoundingClause('ORDER BY updated DESC')).toBe(false);
    expect(hasBoundingClause('status != Done ORDER BY updated DESC')).toBe(false);
    expect(hasBoundingClause('priority = High AND issuetype = Bug')).toBe(false);
  });

  it('does not falsely match bounding field names inside quoted strings', () => {
    expect(hasBoundingClause('summary ~ "project = ENG"')).toBe(false);
    expect(hasBoundingClause("text ~ 'updated >= -7d'")).toBe(false);
  });
});

describe('validateJql', () => {
  it('rejects empty or whitespace-only queries', () => {
    expect(validateJql('')).toEqual({ valid: false, error: expect.stringMatching(/empty/i) });
    expect(validateJql('   \t  ')).toEqual({
      valid: false,
      error: expect.stringMatching(/empty/i),
    });
  });

  it('rejects unclosed quotes', () => {
    expect(validateJql('project = "ENG')).toEqual({
      valid: false,
      error: expect.stringMatching(/quote/i),
    });
    expect(validateJql("summary ~ 'unterminated")).toEqual({
      valid: false,
      error: expect.stringMatching(/quote/i),
    });
  });

  it('allows escaped quotes inside quoted strings', () => {
    expect(validateJql('project = ENG AND summary ~ "foo \\"bar\\""')).toEqual({ valid: true });
  });

  it('rejects unbalanced parentheses', () => {
    expect(validateJql('(project = ENG AND status != Done')).toEqual({
      valid: false,
      error: expect.stringMatching(/parentheses/i),
    });
    expect(validateJql('project = ENG)')).toEqual({
      valid: false,
      error: expect.stringMatching(/parentheses/i),
    });
  });

  it('ignores parentheses inside quoted strings', () => {
    expect(validateJql('project = ENG AND summary ~ "hello (world"')).toEqual({ valid: true });
  });

  it('warns on unbounded queries while keeping valid: true', () => {
    const result = validateJql('status != Done ORDER BY updated DESC');
    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.warning).toMatch(/unbounded/i);
    expect(result.warning).toMatch(/updated >= -30d/);
  });

  it('recognizes approval queries as bounded without warning', () => {
    expect(hasBoundingClause('approval = myPending() ORDER BY updated DESC')).toBe(true);
    expect(validateJql('approval = myPending() ORDER BY updated DESC')).toEqual({ valid: true });
  });
});

describe('createDefaultQueues', () => {
  it('creates starter queues bound to the given siteId with My Open Issues enabled', () => {
    const queues = createDefaultQueues('default');
    expect(queues.length).toBeGreaterThanOrEqual(1);
    const primary = queues[0];
    expect(primary.siteId).toBe('default');
    expect(primary.kind).toBe('jql');
    expect(primary.enabled).toBe(true);
    expect(primary.includeInBadge).toBe(true);
    expect(primary.jql).toBeTruthy();
    expect(hasBoundingClause(primary.jql!)).toBe(true);
  });
});
