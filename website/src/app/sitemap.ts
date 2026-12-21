import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Static export needs the sitemap rendered at build time; it lands at /padstatus/sitemap.xml.
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, changeFrequency: 'monthly', priority: 1 }];
}
