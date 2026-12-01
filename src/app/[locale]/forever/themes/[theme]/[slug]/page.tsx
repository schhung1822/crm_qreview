'use client';

import { Banner, Page } from '@shopify/polaris';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { WeddingEditor } from '@/components/forever/wedding/WeddingEditor';
import { findTheme } from '@/lib/forever/themes';
import { isValidSlug } from '@/lib/forever/wedding/content';

// Mỗi kiểu theme có màn hình soạn riêng; hiện mới có kiểu thiệp cưới.
export default function ForeverSiteEditorPage() {
  const t = useTranslations('foreverAdmin');
  const params = useParams<{ theme: string; slug: string }>();
  const theme = findTheme(String(params.theme));
  const slug = String(params.slug);

  if (theme?.type !== 'wedding' || !isValidSlug(slug)) {
    return (
      <Page
        title={t('themeList.title')}
        backAction={{ content: t('themeList.title'), url: '/forever/themes' }}
      >
        <Banner tone="critical">{t('siteList.unknownTheme')}</Banner>
      </Page>
    );
  }
  return <WeddingEditor key={slug} themeKey={theme.key} slug={slug} />;
}
