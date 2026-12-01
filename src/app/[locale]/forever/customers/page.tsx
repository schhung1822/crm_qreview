'use client';

import {
  BlockStack,
  Button,
  Card,
  EmptyState,
  IndexTable,
  InlineGrid,
  InlineStack,
  Link,
  Modal,
  Page,
  Select,
  Text,
  TextField,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CustomerModal, type CustomerSummary } from '@/components/forever/CustomerModal';
import {
  ErrorBanner,
  foreverFetch,
  isHttpUrl,
  SiteStatusBadge,
  toRequestError,
  type ForeverRequestError,
} from '@/components/forever/shared';
import { DeleteIcon, EditIcon, PlusIcon } from '@/components/icons';
import { FOREVER_THEMES } from '@/lib/forever/themes';

interface CustomerRow extends CustomerSummary {
  sites: Array<{
    id: string;
    themeKey: string;
    slug: string;
    title?: string;
    status: 'draft' | 'published';
    publicUrl?: string;
  }>;
}

export default function ForeverCustomersPage() {
  const t = useTranslations('foreverAdmin');
  const [customers, setCustomers] = useState<CustomerRow[] | null>(null);
  const [error, setError] = useState<ForeverRequestError | null>(null);
  const [query, setQuery] = useState('');
  const [themeFilter, setThemeFilter] = useState('');
  const [editing, setEditing] = useState<CustomerRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<CustomerRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const themeName = (key: string) =>
    FOREVER_THEMES.some((theme) => theme.key === key) ? t(`themes.${key}.name`) : key;

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await foreverFetch<{ customers: CustomerRow[] }>('/api/forever/customers');
      setCustomers(data.customers);
    } catch (reason) {
      setError(toRequestError(reason, t('customers.loadError')));
      setCustomers([]);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (customers ?? []).filter(
      (customer) =>
        (!themeFilter || customer.sites.some((site) => site.themeKey === themeFilter)) &&
        (!needle ||
          [
            customer.name,
            customer.phone,
            customer.email,
            ...customer.sites.flatMap((site) => [site.slug, site.title ?? '']),
          ].some((value) => value.toLowerCase().includes(needle))),
    );
  }, [customers, query, themeFilter]);

  async function remove(customer: CustomerRow) {
    setDeleting(true);
    try {
      await foreverFetch(`/api/forever/customers/${customer.id}`, { method: 'DELETE' });
      await load();
    } catch (reason) {
      setError(toRequestError(reason, t('customers.deleteError')));
    } finally {
      setDeleting(false);
      setRemoving(null);
    }
  }

  return (
    <Page
      fullWidth
      title={t('customers.title')}
      subtitle={t('customers.subtitle')}
      primaryAction={{
        content: t('customers.addTitle'),
        icon: PlusIcon,
        onAction: () => setEditing('new'),
      }}
    >
      <BlockStack gap="300">
        <ErrorBanner error={error} />
        {customers === null ? (
          <Card>
            <Text as="p" tone="subdued">
              {t('customers.loading')}
            </Text>
          </Card>
        ) : customers.length === 0 ? (
          error ? null : (
            <Card>
              <EmptyState
                heading={t('customers.emptyHeading')}
                action={{ content: t('customers.addTitle'), onAction: () => setEditing('new') }}
                image="/images/logo_duongban.webp"
              >
                <p>{t('customers.emptyBody')}</p>
              </EmptyState>
            </Card>
          )
        ) : (
          <>
            <Card>
              <InlineGrid columns={{ xs: 1, sm: '2fr 1fr' }} gap="300">
                <TextField
                  label={t('customers.search')}
                  value={query}
                  onChange={setQuery}
                  autoComplete="off"
                  clearButton
                  onClearButtonClick={() => setQuery('')}
                />
                <Select
                  label={t('customers.themeFilter')}
                  options={[
                    { label: t('customers.allThemes'), value: '' },
                    ...FOREVER_THEMES.map((theme) => ({
                      label: themeName(theme.key),
                      value: theme.key,
                    })),
                  ]}
                  value={themeFilter}
                  onChange={setThemeFilter}
                />
              </InlineGrid>
            </Card>
            <Card padding="0">
              <IndexTable
                selectable={false}
                itemCount={visible.length}
                headings={[
                  { title: t('customers.columns.customer') },
                  { title: t('customers.columns.contact') },
                  { title: t('customers.columns.themes') },
                  { title: t('customers.columns.actions') },
                ]}
              >
                {visible.map((customer, index) => (
                  <IndexTable.Row id={customer.id} key={customer.id} position={index}>
                    <IndexTable.Cell>
                      <div className="forever-cell">
                        <BlockStack gap="050">
                          <Text as="span" fontWeight="semibold" breakWord>
                            {customer.name}
                          </Text>
                          {customer.note ? (
                            <Text as="span" variant="bodySm" tone="subdued" breakWord>
                              {customer.note}
                            </Text>
                          ) : null}
                        </BlockStack>
                      </div>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <BlockStack gap="050">
                        <span>{customer.phone}</span>
                        <span>{customer.email}</span>
                      </BlockStack>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      {customer.sites.length ? (
                        <BlockStack gap="150">
                          {customer.sites.map((site) => (
                            <InlineStack key={site.id} gap="200" blockAlign="center">
                              <Text as="span" variant="bodySm" tone="subdued">
                                {themeName(site.themeKey)}
                              </Text>
                              <Link
                                url={`/forever/themes/${site.themeKey}/${site.slug}`}
                                removeUnderline
                              >
                                {site.title || site.slug}
                              </Link>
                              <SiteStatusBadge status={site.status} />
                              {site.status === 'published' && isHttpUrl(site.publicUrl) ? (
                                <a href={site.publicUrl} target="_blank" rel="noreferrer">
                                  {t('siteList.open')}
                                </a>
                              ) : null}
                            </InlineStack>
                          ))}
                        </BlockStack>
                      ) : (
                        <Text as="span" tone="subdued">
                          {t('customers.noSites')}
                        </Text>
                      )}
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <InlineStack gap="100" wrap={false}>
                        <Button
                          icon={EditIcon}
                          accessibilityLabel={t('customers.editLabel', { name: customer.name })}
                          onClick={() => setEditing(customer)}
                        />
                        <Button
                          icon={DeleteIcon}
                          accessibilityLabel={t('customers.deleteLabel', { name: customer.name })}
                          onClick={() => setRemoving(customer)}
                        />
                      </InlineStack>
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            </Card>
          </>
        )}
      </BlockStack>

      {editing ? (
        <CustomerModal
          customer={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      ) : null}

      {removing ? (
        <Modal
          open
          onClose={() => setRemoving(null)}
          title={t('customers.deleteTitle')}
          primaryAction={{
            content: t('customers.delete'),
            destructive: true,
            loading: deleting,
            onAction: () => void remove(removing),
          }}
          secondaryActions={[{ content: t('customers.cancel'), onAction: () => setRemoving(null) }]}
        >
          <Modal.Section>
            <Text as="p" breakWord>
              {t('customers.deleteBody', { name: removing.name, n: removing.sites.length })}
            </Text>
          </Modal.Section>
        </Modal>
      ) : null}
    </Page>
  );
}
