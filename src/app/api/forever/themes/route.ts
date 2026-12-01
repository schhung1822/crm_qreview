import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth/current';
import { getThemeConfigStatus } from '@/lib/forever/config';
import { foreverErrorResponse } from '@/lib/forever/server';
import { FOREVER_THEMES } from '@/lib/forever/themes';
import { listForeverSites } from '@/lib/store/forever';

export const dynamic = 'force-dynamic';

export async function GET() {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  try {
    const sites = await listForeverSites();
    const themes = await Promise.all(
      FOREVER_THEMES.map(async (theme) => {
        const own = sites.filter((site) => site.themeKey === theme.key);
        return {
          key: theme.key,
          type: theme.type,
          configured: (await getThemeConfigStatus(theme)).hasKey,
          siteCount: own.length,
          customerCount: new Set(own.map((site) => site.customerId).filter(Boolean)).size,
        };
      }),
    );
    return NextResponse.json({ themes });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
