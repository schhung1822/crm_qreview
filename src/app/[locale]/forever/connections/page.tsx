'use client';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  EmptyState,
  InlineStack,
  Modal,
  Page,
  Text,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { AddConnectionModal, PROVIDER_CFG } from '@/components/AddConnectionModal';
import { useBrand } from '@/components/BrandProvider';
import { DeleteIcon, PlusIcon } from '@/components/icons';
import { ProviderLogo } from '@/components/provider-logos';
import { BRAND_CONFIG } from '@/lib/brands';
import type { ConnectionProvider } from '@/lib/connection-providers';

interface BrandConnection {
  id: string;
  provider: ConnectionProvider;
  label: string;
  status: 'active' | 'error';
}

export default function ForeverConnectionsPage() {
  const t = useTranslations('brandPages');
  const brand = useBrand();
  const { name } = BRAND_CONFIG[brand];
  const [connections, setConnections] = useState<BrandConnection[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<BrandConnection | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const response = await fetch(`/api/connections?brand=${brand}`);
      if (!response.ok) throw new Error();
      setConnections((await response.json()).connections);
    } catch {
      setError(t('loadError'));
      setConnections([]);
    }
  }, [brand, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(connection: BrandConnection) {
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/connections?id=${encodeURIComponent(connection.id)}&brand=${brand}`,
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error();
      await load();
    } catch {
      setError(t('deleteError'));
    } finally {
      setDeleting(false);
      setRemoving(null);
    }
  }

  return (
    <Page
      title={t('connectionsTitle', { brand: name })}
      subtitle={t('connectionsSubtitle', { brand: name })}
      primaryAction={{ content: t('addConnection'), icon: PlusIcon, onAction: () => setAdding(true) }}
    >
      <BlockStack gap="300">
        {error ? <Banner tone="critical">{error}</Banner> : null}
        {connections === null ? (
          <Card>
            <Text as="p" tone="subdued">
              {t('loading')}
            </Text>
          </Card>
        ) : connections.length === 0 ? (
          <Card>
            <EmptyState
              heading={t('emptyHeading', { brand: name })}
              action={{ content: t('addConnection'), onAction: () => setAdding(true) }}
              image="/images/logo_duongban.webp"
            >
              <p>{t('emptyBody')}</p>
            </EmptyState>
          </Card>
        ) : (
          connections.map((connection) => (
            <Card key={connection.id}>
              <InlineStack align="space-between" blockAlign="center" gap="300" wrap={false}>
                <InlineStack gap="300" blockAlign="center" wrap={false}>
                  <ProviderLogo id={connection.provider} size={34} />
                  <BlockStack gap="050">
                    <Text as="h2" variant="headingSm" breakWord>
                      {connection.label}
                    </Text>
                    <Text as="span" variant="bodySm" tone="subdued">
                      {PROVIDER_CFG[connection.provider].name}
                    </Text>
                  </BlockStack>
                </InlineStack>
                <InlineStack gap="200" blockAlign="center" wrap={false}>
                  <Badge tone={connection.status === 'active' ? 'success' : 'critical'}>
                    {t(connection.status === 'active' ? 'statusActive' : 'statusError')}
                  </Badge>
                  <Button
                    icon={DeleteIcon}
                    accessibilityLabel={t('deleteLabel', { name: connection.label })}
                    onClick={() => setRemoving(connection)}
                  />
                </InlineStack>
              </InlineStack>
            </Card>
          ))
        )}
      </BlockStack>

      {adding ? (
        <AddConnectionModal
          brand={brand}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await load();
          }}
        />
      ) : null}

      {removing ? (
        <Modal
          open
          onClose={() => setRemoving(null)}
          title={t('deleteTitle')}
          primaryAction={{
            content: t('delete'),
            destructive: true,
            loading: deleting,
            onAction: () => void remove(removing),
          }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setRemoving(null) }]}
        >
          <Modal.Section>
            <Text as="p" breakWord>
              {t('deleteBody', { name: removing.label })}
            </Text>
          </Modal.Section>
        </Modal>
      ) : null}
    </Page>
  );
}
