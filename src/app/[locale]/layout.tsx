import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppFrame } from '@/components/AppFrame';
import { PageViewTracker } from '@/components/PageViewTracker';
import { PixelScripts } from '@/components/PixelScripts';
import { PolarisProvider } from '@/components/PolarisProvider';
import { getCurrentUser } from '@/lib/auth/current';
import { isSuperadminUser } from '@/lib/auth/superadmin';
import { getUsage } from '@/lib/ai/usage';
import { getBrandingSafe } from '@/lib/store/branding';
import viMessages from '@/messages/vi.json';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  if ((await params).locale !== 'vi') notFound();

  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const [usage, branding, isSuperadmin] = await Promise.all([
    getUsage(),
    getBrandingSafe('app-layout'),
    isSuperadminUser(user.id),
  ]);

  return (
    <NextIntlClientProvider locale="vi" messages={viMessages as AbstractIntlMessages}>
      <PixelScripts />
      <PageViewTracker />
      <PolarisProvider>
        <AppFrame
          user={{ ...user, isSuperadmin }}
          tokenIn={usage.totals.inTokens}
          tokenOut={usage.totals.outTokens}
          branding={branding}
        >
          {children}
        </AppFrame>
      </PolarisProvider>
    </NextIntlClientProvider>
  );
}
