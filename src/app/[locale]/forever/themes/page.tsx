'use client';

import { Badge, BlockStack, Button, Card, InlineGrid, InlineStack, Page, Text } from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  ErrorBanner,
  foreverFetch,
  toRequestError,
  type ForeverRequestError,
} from '@/components/forever/shared';

interface ThemeSummary {
  key: string;
  configured: boolean;
  siteCount: number;
  customerCount: number;
}

export default function ForeverThemesPage() {
  const t = useTranslations('foreverAdmin');
  const [themes, setThemes] = useState<ThemeSummary[] | null>(null);
  const [error, setError] = useState<ForeverRequestError | null>(null);

  useEffect(() => {
    foreverFetch<{ themes: ThemeSummary[] }>('/api/forever/themes')
      .then((data) => setThemes(data.themes))
      .catch((reason) => {
        setError(toRequestError(reason, t('themeList.loadError')));
        setThemes([]);
      });
  }, [t]);

  return (
    <Page title={t('themeList.title')} subtitle={t('themeList.subtitle')}>
      <BlockStack gap="300">
        <ErrorBanner error={error} />
        {themes === null ? (
          <Card>
            <Text as="p" tone="subdued">
              {t('themeList.loading')}
            </Text>
          </Card>
        ) : (
          <InlineGrid columns={{ xs: 1, md: 2, lg: 3 }} gap="300">
            {themes.map((theme) => (
              <Card key={theme.key}>
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="center" gap="200">
                    <Text as="h2" variant="headingMd">
                      {t(`themes.${theme.key}.name`)}
                    </Text>
                    <Badge tone={theme.configured ? 'success' : 'attention'}>
                      {t(theme.configured ? 'themeList.configured' : 'themeList.notConfigured')}
                    </Badge>
                  </InlineStack>
                  <Text as="p" tone="subdued">
                    {t(`themes.${theme.key}.description`)}
                  </Text>
                  <Text as="p" variant="bodySm">
                    {t('themeList.counts', {
                      sites: theme.siteCount,
                      customers: theme.customerCount,
                    })}
                  </Text>
                  <InlineStack>
                    <Button variant="primary" url={`/forever/themes/${theme.key}`}>
                      {t('themeList.manage')}
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            ))}
          </InlineGrid>
        )}
      </BlockStack>
    </Page>
  );
}
