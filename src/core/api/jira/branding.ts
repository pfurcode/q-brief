import type { ApiTokenCredentials, SiteConfig } from '../../storage/schema.ts';
import { atlassianFetch, atlassianFetchImageDataUrl } from '../client.ts';
import type { SiteBrandingResult } from './types.ts';

interface RawServerInfo {
  serverTitle?: string;
}

interface RawApplicationProperty {
  id?: string;
  key?: string;
  value?: string;
}

const TRUSTED_ATLASSIAN_LOGO_HOST_RE = /(?:^|\.)(?:atlassian\.net|atl-paas\.net|atlassian\.com)$/i;
const SITE_LOGO_MAX_BYTES = 512 * 1024;
const SITE_LOGO_TIMEOUT_MS = 8_000;

function isTrustedLogoUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!TRUSTED_ATLASSIAN_LOGO_HOST_RE.test(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractSiteLogoFromHtml(html: string, origin: string): string | null {
  // 1. Direct look-and-feel or Atlassian org avatar CDN references
  const directPatterns = [
    /https:\/\/[a-z0-9.-]+\.(?:atlassian\.net|atl-paas\.net)\/[^"'\s<>)]*(?:jira-logo-scaled|site-admin-avatar|custom-logo|tenant-logo)[^"'\s<>)]*/i,
    /["'](\/[^"'\s<>]*jira-logo-scaled[^"'\s<>]*)["']/i,
  ];
  for (const pattern of directPatterns) {
    const match = pattern.exec(html);
    const candidate = match?.[1] ?? match?.[0];
    if (candidate) {
      try {
        const resolved = new URL(candidate, origin).toString();
        const trusted = isTrustedLogoUrl(resolved);
        if (trusted) return trusted;
      } catch {
        // ignore malformed candidate
      }
    }
  }

  // 2. Site favicon / touch icon link tags on trusted Atlassian hosts
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    if (
      !/\brel\s*=\s*["'][^"']*(?:apple-touch-icon|shortcut\s+icon|\bicon\b)[^"']*["']/i.test(tag)
    ) {
      continue;
    }
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!hrefMatch?.[1]) continue;
    try {
      const resolved = new URL(hrefMatch[1], origin).toString();
      const trusted = isTrustedLogoUrl(resolved);
      if (trusted) return trusted;
    } catch {
      // ignore malformed href
    }
  }

  return null;
}

/**
 * Fetches the Jira Cloud site / company logo (the org logo shown in Jira's top-left navbar)
 * and site title. Uses Look & Feel application properties when available (admins), standard
 * tenant scaled-logo paths (all authenticated users), and an HTML metadata fallback.
 */
export async function getSiteBranding(
  site: SiteConfig,
  credentials?: ApiTokenCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<SiteBrandingResult> {
  const origin = new URL(site.baseUrl).origin;

  let siteTitle: string | undefined;
  try {
    const info = await atlassianFetch<RawServerInfo>({
      site,
      credentials,
      path: '/rest/api/3/serverInfo',
      method: 'GET',
      timeoutMs: SITE_LOGO_TIMEOUT_MS,
      fetchImpl,
    });
    if (typeof info?.serverTitle === 'string' && info.serverTitle.trim()) {
      siteTitle = info.serverTitle.trim();
    }
  } catch {
    // Best-effort
  }

  const sameOriginCandidates: string[] = [];
  const seenCandidates = new Set<string>();
  let externalLogoUrl: string | null = null;

  const addCandidate = (raw: string) => {
    try {
      const resolved = new URL(raw, origin);
      if (resolved.protocol !== 'https:') return;
      const href = resolved.toString();
      if (resolved.origin === origin) {
        if (!seenCandidates.has(href)) {
          seenCandidates.add(href);
          sameOriginCandidates.push(href);
        }
      } else if (!externalLogoUrl) {
        externalLogoUrl = href;
      }
    } catch {
      // ignore invalid URL
    }
  };

  // 1. Admin Look & Feel property (silently ignored for non-admins / 403)
  try {
    const prop = await atlassianFetch<RawApplicationProperty>({
      site,
      credentials,
      path: '/rest/api/3/application-properties?key=jira.lf.logo.url',
      method: 'GET',
      timeoutMs: SITE_LOGO_TIMEOUT_MS,
      fetchImpl,
    });
    if (typeof prop?.value === 'string' && prop.value.trim()) {
      addCandidate(prop.value.trim());
    }
  } catch {
    // Non-admin users receive 403 — fall through to standard tenant logo endpoints
  }

  // 2. Standard Jira Cloud tenant Look & Feel logo paths
  addCandidate(`${origin}/jira-logo-scaled.png`);
  addCandidate(`${origin}/jira/jira-logo-scaled.png`);
  addCandidate(`${origin}/jira-favicon-scaled.png`);

  for (const url of sameOriginCandidates) {
    try {
      const dataUrl = await atlassianFetchImageDataUrl({
        site,
        credentials,
        url,
        fallbackMimeType: 'image/png',
        maxBytes: SITE_LOGO_MAX_BYTES,
        timeoutMs: SITE_LOGO_TIMEOUT_MS,
        fetchImpl,
      });
      return {
        logoUrl: dataUrl,
        ...(siteTitle ? { siteTitle } : {}),
      };
    } catch {
      // Try next candidate
    }
  }

  if (externalLogoUrl) {
    return {
      logoUrl: externalLogoUrl,
      ...(siteTitle ? { siteTitle } : {}),
    };
  }

  // 3. Last-resort HTML fallback in browser-session mode (picks up Atlassian Admin brand CDN icons)
  if (site.authMode === 'session') {
    for (const pagePath of ['/jira/your-work', '/']) {
      try {
        const controller = new AbortController();
        const timerId = setTimeout(() => controller.abort(), SITE_LOGO_TIMEOUT_MS);
        try {
          const res = await fetchImpl(`${origin}${pagePath}`, {
            method: 'GET',
            headers: { Accept: 'text/html' },
            credentials: 'include',
            redirect: 'follow',
            signal: controller.signal,
          });
          if (!res.ok) continue;
          const html = await res.text();
          const discovered = extractSiteLogoFromHtml(html, origin);
          if (!discovered) continue;
          const parsedDiscovered = new URL(discovered);
          if (parsedDiscovered.origin === origin) {
            try {
              const dataUrl = await atlassianFetchImageDataUrl({
                site,
                credentials,
                url: discovered,
                fallbackMimeType: 'image/png',
                maxBytes: SITE_LOGO_MAX_BYTES,
                timeoutMs: SITE_LOGO_TIMEOUT_MS,
                fetchImpl,
              });
              return {
                logoUrl: dataUrl,
                ...(siteTitle ? { siteTitle } : {}),
              };
            } catch {
              // Fall back to direct URL if same-origin non-raster (e.g. .ico/.svg)
            }
          }
          return {
            logoUrl: discovered,
            ...(siteTitle ? { siteTitle } : {}),
          };
        } finally {
          clearTimeout(timerId);
        }
      } catch {
        // Best-effort
      }
    }
  }

  return {
    logoUrl: null,
    ...(siteTitle ? { siteTitle } : {}),
  };
}
