import { useEffect, useState } from 'react';
import { sendRuntimeMessage } from '../../core/messaging/bus.ts';
import {
  getCachedSiteBranding,
  isSiteBrandingFresh,
  type SiteBranding,
} from '../../core/storage/siteBranding.ts';
import type { SiteConfig } from '../../core/storage/schema.ts';

export function useSiteBranding(site: SiteConfig | null | undefined): SiteBranding | null {
  const siteId = site?.id ?? null;
  const baseUrl = site?.baseUrl ?? null;
  const [branding, setBranding] = useState<SiteBranding | null>(null);

  useEffect(() => {
    if (!siteId || !baseUrl) {
      setBranding(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const cached = await getCachedSiteBranding(siteId, baseUrl);
      if (cancelled) return;
      if (cached) {
        setBranding(cached);
        if (isSiteBrandingFresh(cached, siteId, baseUrl)) {
          return;
        }
      } else {
        setBranding(null);
      }

      const res = await sendRuntimeMessage<SiteBranding>({ type: 'GET_SITE_BRANDING' });
      if (!cancelled && res.ok && res.data) {
        setBranding(res.data);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [siteId, baseUrl]);

  return branding;
}
