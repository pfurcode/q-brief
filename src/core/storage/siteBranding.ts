export interface SiteBranding {
  siteId: string;
  baseUrl: string;
  logoUrl: string | null;
  siteTitle?: string;
  fetchedAt: number;
}

const SITE_BRANDING_KEY = 'qbrief_site_branding_v1';
const CACHE_TTL_FOUND_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MISSING_MS = 10 * 60 * 1000;

export function isSiteBrandingFresh(
  branding: SiteBranding | null | undefined,
  siteId: string,
  baseUrl: string,
  now = Date.now(),
): branding is SiteBranding {
  if (!branding || branding.siteId !== siteId || branding.baseUrl !== baseUrl) {
    return false;
  }
  const ttl = branding.logoUrl ? CACHE_TTL_FOUND_MS : CACHE_TTL_MISSING_MS;
  return now - branding.fetchedAt < ttl;
}

export async function getCachedSiteBranding(
  siteId: string | null | undefined,
  baseUrl: string | null | undefined,
): Promise<SiteBranding | null> {
  if (!siteId || !baseUrl || typeof chrome === 'undefined' || !chrome.storage?.local) {
    return null;
  }
  try {
    const res = await chrome.storage.local.get(SITE_BRANDING_KEY);
    const stored = res[SITE_BRANDING_KEY] as Partial<SiteBranding> | undefined;
    if (
      !stored ||
      stored.siteId !== siteId ||
      stored.baseUrl !== baseUrl ||
      typeof stored.fetchedAt !== 'number'
    ) {
      return null;
    }
    return {
      siteId: stored.siteId,
      baseUrl: stored.baseUrl,
      logoUrl: typeof stored.logoUrl === 'string' && stored.logoUrl ? stored.logoUrl : null,
      ...(typeof stored.siteTitle === 'string' && stored.siteTitle.trim()
        ? { siteTitle: stored.siteTitle.trim() }
        : {}),
      fetchedAt: stored.fetchedAt,
    };
  } catch {
    return null;
  }
}

export async function setCachedSiteBranding(branding: SiteBranding): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return;
  }
  try {
    await chrome.storage.local.set({ [SITE_BRANDING_KEY]: branding });
  } catch {
    // ignore storage write failures
  }
}
