'use client';

import {
  Banner,
  BlockStack,
  Button,
  Card,
  EmptyState,
  FormLayout,
  IndexTable,
  InlineStack,
  Link,
  Modal,
  Page,
  Select,
  Text,
  TextField,
} from '@shopify/polaris';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { ApiConfigModal } from '@/components/forever/ApiConfigModal';
import type { CustomerSummary } from '@/components/forever/CustomerModal';
import {
  ErrorBanner,
  foreverFetch,
  formatDateTime,
  isHttpUrl,
  SiteStatusBadge,
  toRequestError,
  type ForeverRequestError,
} from '@/components/forever/shared';
import { PlusIcon } from '@/components/icons';
import { findTheme } from '@/lib/forever/themes';
import { getPath, isValidSlug, mergePatch, SLUG_MAX_LENGTH } from '@/lib/forever/wedding/content';
import { WEDDING_SAMPLE_CONTENT } from '@/lib/forever/wedding/sample';

interface SiteRow {
  slug: string;
  title?: string;
  status: 'draft' | 'published';
  publicUrl?: string;
  updatedAt?: string;
  customer: { id: string; name: string } | null;
}

function CreateSiteModal({ themeKey, onClose }: { themeKey: string; onClose: () => void }) {
  const t = useTranslations('foreverAdmin.siteList');
  const router = useRouter();
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ForeverRequestError | null>(null);

  useEffect(() => {
    foreverFetch<{ customers: CustomerSummary[] }>('/api/forever/customers')
      .then((data) => setCustomers(data.customers))
      .catch((reason) => setError(toRequestError(reason, t('loadError'))));
  }, [t]);

  async function create() {
    setSaving(true);
    setError(null);
    try {
      await foreverFetch(`/api/forever/themes/${themeKey}/sites`, {
        method: 'POST',
        body: JSON.stringify({
          slug,
          customerId: customerId || undefined,
          // Thiệp mới có sẵn nội dung và màu của trang mẫu để chỉ cần sửa chỗ chưa ưng.
          content: mergePatch(
            WEDDING_SAMPLE_CONTENT,
            title.trim() ? { meta: { title: title.trim() } } : {},
          ),
        }),
      });
      router.push(`/forever/themes/${themeKey}/${slug}`);
    } catch (reason) {
      setError(toRequestError(reason, t('createError')));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('createTitle')}
      primaryAction={{
        content: t('createButton'),
        onAction: () => void create(),
        loading: saving,
        disabled: !isValidSlug(slug),
      }}
      secondaryActions={[{ content: t('cancel'), onAction: onClose }]}
    >
      <Modal.Section>
        <FormLayout>
          <ErrorBanner error={error} />
          <Banner tone="info">{t('createHint')}</Banner>
          <TextField
            label={t('slug')}
            value={slug}
            onChange={(value) => setSlug(value.toLowerCase())}
            maxLength={SLUG_MAX_LENGTH}
            autoComplete="off"
            placeholder="an-binh"
            helpText={t('slugHelp')}
            error={slug && !isValidSlug(slug) ? t('slugError') : undefined}
          />
          <TextField
            label={t('metaTitle')}
            value={title}
            onChange={setTitle}
            autoComplete="off"
            placeholder={String(getPath(WEDDING_SAMPLE_CONTENT, 'meta.title'))}
            helpText={t('metaTitleHelp')}
          />
          <Select
            label={t('customer')}
            options={[
              { label: t('noCustomer'), value: '' },
              ...customers.map((customer) => ({ label: customer.name, value: customer.id })),
            ]}
            value={customerId}
            onChange={setCustomerId}
          />
        </FormLayout>
      </Modal.Section>
    </Modal>
  );
}

export default function ForeverThemeSitesPage() {
  const t = useTranslations('foreverAdmin');
  const params = useParams<{ theme: string }>();
  const theme = findTheme(String(params.theme));
  const themeKey = theme?.key;
  const [sites, setSites] = useState<SiteRow[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ForeverRequestError | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    async (after?: string) => {
      if (!themeKey) return;
      setError(null);
      try {
        const query = after ? `?cursor=${encodeURIComponent(after)}` : '';
        const data = await foreverFetch<{ sites: SiteRow[]; nextCursor: string | null }>(
          `/api/forever/themes/${themeKey}/sites${query}`,
        );
        setSites((current) => (after ? [...(current ?? []), ...data.sites] : data.sites));
        setCursor(data.nextCursor);
      } catch (reason) {
        setError(toRequestError(reason, t('siteList.loadError')));
        setSites((current) => current ?? []);
      }
    },
    [themeKey, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const back = { content: t('themeList.title'), url: '/forever/themes' };

  if (!theme) {
    return (
      <Page title={t('themeList.title')} backAction={back}>
        <Banner tone="critical">{t('siteList.unknownTheme')}</Banner>
      </Page>
    );
  }

  const notConfigured = error?.code === 'not_configured';

  return (
    <Page
      title={t(`themes.${theme.key}.name`)}
      subtitle={t(`themes.${theme.key}.description`)}
      backAction={back}
      primaryAction={{
        content: t('siteList.create'),
        icon: PlusIcon,
        disabled: notConfigured,
        onAction: () => setCreating(true),
      }}
      secondaryActions={[{ content: t('siteList.apiConfig'), onAction: () => setConfigOpen(true) }]}
    >
      <BlockStack gap="300">
        {notConfigured ? (
          <Banner
            tone="warning"
            action={{ content: t('siteList.apiConfig'), onAction: () => setConfigOpen(true) }}
          >
            {t('siteList.notConfigured')}
          </Banner>
        ) : (
          <ErrorBanner error={error} />
        )}

        {sites === null ? (
          <Card>
            <Text as="p" tone="subdued">
              {t('siteList.loading')}
            </Text>
          </Card>
        ) : sites.length === 0 ? (
          error ? null : (
            <Card>
              <EmptyState
                heading={t('siteList.emptyHeading')}
                action={{ content: t('siteList.create'), onAction: () => setCreating(true) }}
                image="/images/logo_duongban.webp"
              >
                <p>{t('siteList.emptyBody')}</p>
              </EmptyState>
            </Card>
          )
        ) : (
          <Card padding="0">
            <IndexTable
              selectable={false}
              itemCount={sites.length}
              headings={[
                { title: t('siteList.columns.site') },
                { title: t('siteList.columns.customer') },
                { title: t('siteList.columns.status') },
                { title: t('siteList.columns.updated') },
                { title: t('siteList.columns.view') },
              ]}
            >
              {sites.map((site, index) => (
                <IndexTable.Row id={site.slug} key={site.slug} position={index}>
                  <IndexTable.Cell>
                    <BlockStack gap="050">
                      <Link url={`/forever/themes/${theme.key}/${site.slug}`} removeUnderline>
                        {site.title || site.slug}
                      </Link>
                      <Text as="span" variant="bodySm" tone="subdued">
                        {site.slug}
                      </Text>
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>{site.customer?.name ?? t('siteList.noCustomer')}</IndexTable.Cell>
                  <IndexTable.Cell>
                    <SiteStatusBadge status={site.status} />
                  </IndexTable.Cell>
                  <IndexTable.Cell>{formatDateTime(site.updatedAt)}</IndexTable.Cell>
                  <IndexTable.Cell>
                    {site.status === 'published' && isHttpUrl(site.publicUrl) ? (
                      <a href={site.publicUrl} target="_blank" rel="noreferrer">
                        {t('siteList.open')}
                      </a>
                    ) : null}
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          </Card>
        )}

        {cursor ? (
          <InlineStack align="center">
            <Button
              loading={loadingMore}
              onClick={async () => {
                setLoadingMore(true);
                await load(cursor);
                setLoadingMore(false);
              }}
            >
              {t('siteList.loadMore')}
            </Button>
          </InlineStack>
        ) : null}
      </BlockStack>

      {configOpen ? (
        <ApiConfigModal
          themeKey={theme.key}
          onClose={() => setConfigOpen(false)}
          onSaved={async () => {
            setConfigOpen(false);
            setSites(null);
            await load();
          }}
        />
      ) : null}
      {creating ? <CreateSiteModal themeKey={theme.key} onClose={() => setCreating(false)} /> : null}
    </Page>
  );
}
