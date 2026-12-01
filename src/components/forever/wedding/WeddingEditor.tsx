'use client';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineGrid,
  InlineStack,
  Modal,
  Page,
  Select,
  Tabs,
  Text,
  TextField,
} from '@shopify/polaris';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPatch,
  describeChanges,
  findContentIssues,
  isPlainObject,
  mergePatch,
  normalizeDraft,
  pruneContent,
  WeddingContentSchema,
  type JsonObject,
  type JsonValue,
  type Wedding,
} from '@/lib/forever/wedding/content';
import { findTheme } from '@/lib/forever/themes';
import { fillMissingFromSample, WEDDING_SAMPLE_EVENT_LABELS } from '@/lib/forever/wedding/sample';
import { CustomerModal, type CustomerSummary } from '../CustomerModal';
import {
  ErrorBanner,
  foreverFetch,
  ForeverRequestError,
  isHttpUrl,
  SiteStatusBadge,
  toRequestError,
} from '../shared';
import { AssetPanel } from './AssetPanel';
import { ContentForm } from './ContentForm';

type Confirm = 'save' | 'publish' | 'unpublish' | 'delete' | null;
const TABS = ['content', 'assets', 'advanced'] as const;

function showValue(value: JsonValue | undefined, empty: string): string {
  if (value === undefined) return empty;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function WeddingEditor({ themeKey, slug }: { themeKey: string; slug: string }) {
  const t = useTranslations('foreverAdmin.wedding');
  const router = useRouter();
  const listPath = `/forever/themes/${themeKey}`;
  const apiBase = `/api/forever/themes/${themeKey}/sites/${encodeURIComponent(slug)}`;

  const [wedding, setWedding] = useState<Wedding | null>(null);
  const [draft, setDraft] = useState<JsonObject>({});
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [tab, setTab] = useState(0);
  const [json, setJson] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [error, setError] = useState<ForeverRequestError | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [assetBusy, setAssetBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [deleteText, setDeleteText] = useState('');
  const [addingCustomer, setAddingCustomer] = useState(false);

  // Bản gốc + bản đang sửa mới nhất, để tải lại mà không mất phần chưa lưu.
  const latest = useRef<{ wedding: Wedding | null; draft: JsonObject }>({ wedding: null, draft: {} });
  latest.current = { wedding, draft };

  const applyWedding = useCallback((next: Wedding, keepEdits: boolean) => {
    const { wedding: previous, draft: editing } = latest.current;
    const pending =
      keepEdits && previous
        ? buildPatch(previous.content, normalizeDraft(editing, WEDDING_SAMPLE_EVENT_LABELS))
        : {};
    setWedding(next);
    setDraft(mergePatch(next.content, pending));
  }, []);

  const load = useCallback(
    async (keepEdits = true) => {
      try {
        const data = await foreverFetch<{ wedding: Wedding; customerId: string | null }>(apiBase);
        applyWedding(data.wedding, keepEdits);
        setCustomerId(data.customerId ?? '');
      } catch (reason) {
        setError(toRequestError(reason, t('loadError')));
      }
    },
    [apiBase, applyWedding, t],
  );

  const loadCustomers = useCallback(async () => {
    try {
      const data = await foreverFetch<{ customers: CustomerSummary[] }>('/api/forever/customers');
      setCustomers(data.customers);
    } catch (reason) {
      setError(toRequestError(reason, t('loadError')));
    }
  }, [t]);

  useEffect(() => {
    void load(false);
    void loadCustomers();
  }, [load, loadCustomers]);

  const patch = useMemo(
    () =>
      wedding
        ? buildPatch(wedding.content, normalizeDraft(draft, WEDDING_SAMPLE_EVENT_LABELS))
        : {},
    [wedding, draft],
  );
  const changes = useMemo(
    () => (wedding ? describeChanges(pruneContent(wedding.content), patch) : []),
    [wedding, patch],
  );
  const issues = useMemo(() => findContentIssues(draft, WEDDING_SAMPLE_EVENT_LABELS), [draft]);
  // Số mục còn trống có nội dung mẫu (thiệp tạo ngoài CRM hoặc tạo trước đây).
  const sampleCount = useMemo(() => {
    const filled = fillMissingFromSample(draft);
    return describeChanges(pruneContent(draft), buildPatch(draft, filled)).length;
  }, [draft]);
  const dirty = changes.length > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await action();
    } catch (reason) {
      setError(toRequestError(reason, t('actionError')));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  // Sau thao tác ghi: server trả bản mới; nếu không đọc lại được thì tự tải.
  async function settle(next: Wedding | null, keepEdits: boolean) {
    if (next) applyWedding(next, keepEdits);
    else await load(keepEdits);
  }

  const save = () =>
    run(async () => {
      const data = await foreverFetch<{ wedding: Wedding | null }>(apiBase, {
        method: 'PATCH',
        body: JSON.stringify({ patch, expectedUpdatedAt: wedding?.updatedAt }),
      });
      await settle(data.wedding, false);
      setNotice(t('saved'));
    });

  const setPublished = (publish: boolean) =>
    run(async () => {
      const data = await foreverFetch<{ wedding: Wedding | null }>(`${apiBase}/publish`, {
        method: publish ? 'POST' : 'DELETE',
      });
      await settle(data.wedding, true);
      setNotice(t(publish ? 'publishedNotice' : 'unpublishedNotice'));
    });

  const remove = () =>
    run(async () => {
      await foreverFetch(`${apiBase}?confirm=${encodeURIComponent(slug)}`, { method: 'DELETE' });
      setDraft(wedding?.content ?? {});
      router.push(listPath);
    });

  const assignCustomer = (value: string) =>
    run(async () => {
      await foreverFetch(`${apiBase}/customer`, {
        method: 'PUT',
        body: JSON.stringify({ customerId: value || null }),
      });
      setCustomerId(value);
      setNotice(t('customerSaved'));
    });

  function openTab(index: number) {
    if (assetBusy) return;
    if (TABS[index] === 'advanced') setJson(JSON.stringify(draft, null, 2));
    setJsonError('');
    setTab(index);
  }

  function applyJson() {
    try {
      const parsed: unknown = JSON.parse(json);
      if (!isPlainObject(parsed) || !WeddingContentSchema.safeParse(parsed).success) {
        setJsonError(t('jsonInvalidShape'));
        return;
      }
      setDraft(parsed);
      setJsonError('');
      setNotice(t('jsonApplied'));
    } catch {
      setJsonError(t('jsonInvalid'));
    }
  }

  const back = { content: t('back'), url: listPath };

  if (!wedding) {
    return (
      <Page title={slug} backAction={back}>
        <BlockStack gap="300">
          <ErrorBanner error={error} />
          {error?.code === 'not_found' ? (
            // Thiệp đã mất trên website nhưng CRM còn liên kết → cho dọn.
            <InlineStack>
              <Button tone="critical" loading={busy} onClick={() => void remove()}>
                {t('removeFromCrm')}
              </Button>
            </InlineStack>
          ) : null}
          {!error ? (
            <Card>
              <Text as="p" tone="subdued">
                {t('loading')}
              </Text>
            </Card>
          ) : null}
        </BlockStack>
      </Page>
    );
  }

  const published = wedding.status === 'published';
  const sampleUrl = findTheme(themeKey)?.sampleUrl;
  const customerOptions = [
    { label: t('noCustomer'), value: '' },
    ...customers.map((customer) => ({
      label: customer.phone ? `${customer.name} · ${customer.phone}` : customer.name,
      value: customer.id,
    })),
  ];

  return (
    <Page
      fullWidth
      title={slug}
      titleMetadata={<SiteStatusBadge status={wedding.status} />}
      backAction={back}
      primaryAction={{
        content: t('review', { n: changes.length }),
        disabled: !dirty || issues.length > 0 || busy || assetBusy,
        onAction: () => setConfirm('save'),
      }}
      secondaryActions={[
        ...(sampleUrl ? [{ content: t('viewSample'), url: sampleUrl, external: true }] : []),
        ...(dirty
          ? [{ content: t('discard'), onAction: () => setDraft(wedding.content), disabled: busy }]
          : []),
      ]}
    >
      <BlockStack gap="300">
        <ErrorBanner error={error} onDismiss={() => setError(null)} />
        {notice ? (
          <Banner tone="success" onDismiss={() => setNotice('')}>
            {notice}
          </Banner>
        ) : null}
        {published ? <Banner tone="warning">{t('liveWarning')}</Banner> : null}
        {issues.length ? (
          <Banner tone="critical">
            {issues.map((issue) => (
              <Text key={issue.path} as="p">
                {t(`issues.${issue.kind}`, { path: issue.path })}
              </Text>
            ))}
          </Banner>
        ) : null}

        <InlineGrid columns={{ xs: 1, md: ['twoThirds', 'oneThird'] }} gap="400" alignItems="start">
          <BlockStack gap="300">
            <Card padding="0">
              <Tabs
                tabs={TABS.map((id) => ({ id, content: t(`tabs.${id}`) }))}
                selected={tab}
                onSelect={openTab}
              />
            </Card>

            {TABS[tab] === 'content' && sampleCount > 0 ? (
              <Banner
                tone="info"
                action={{
                  content: t('fillSample'),
                  disabled: busy,
                  onAction: () => setDraft(fillMissingFromSample(draft)),
                }}
                secondaryAction={
                  sampleUrl ? { content: t('viewSample'), url: sampleUrl, external: true } : undefined
                }
              >
                {t('fillSampleHint', { n: sampleCount })}
              </Banner>
            ) : null}

            {TABS[tab] === 'content' ? (
              <ContentForm draft={draft} disabled={busy} onChange={setDraft} />
            ) : null}

            {/* Giữ panel ảnh luôn được gắn để không mất file đã chọn khi đổi tab. */}
            <div hidden={TABS[tab] !== 'assets'}>
              <AssetPanel
                apiBase={apiBase}
                wedding={wedding}
                disabled={busy}
                onBusyChange={setAssetBusy}
                onWeddingChange={(next) => settle(next, true)}
              />
            </div>

            {TABS[tab] === 'advanced' ? (
              <Card>
                <BlockStack gap="300">
                  <TextField
                    label={t('jsonLabel')}
                    helpText={t('jsonHelp')}
                    value={json}
                    onChange={setJson}
                    multiline={20}
                    maxHeight={600}
                    monospaced
                    autoComplete="off"
                    error={jsonError || undefined}
                  />
                  <InlineStack>
                    <Button onClick={applyJson} disabled={busy}>
                      {t('jsonApply')}
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            ) : null}
          </BlockStack>

          <BlockStack gap="300">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">
                  {t('publishTitle')}
                </Text>
                {wedding.missing.length ? (
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm">
                      {t('missingTitle')}
                    </Text>
                    <InlineStack gap="100">
                      {wedding.missing.map((item) => (
                        <Badge key={item} tone="attention">
                          {item}
                        </Badge>
                      ))}
                    </InlineStack>
                  </BlockStack>
                ) : (
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t(published ? 'isLive' : 'ready')}
                  </Text>
                )}
                {published ? (
                  <Button disabled={busy || assetBusy} onClick={() => setConfirm('unpublish')}>
                    {t('unpublish')}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    disabled={busy || assetBusy || dirty || wedding.missing.length > 0}
                    onClick={() => setConfirm('publish')}
                  >
                    {t('publish')}
                  </Button>
                )}
                {!published && dirty ? (
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t('saveFirst')}
                  </Text>
                ) : null}
                {published ? (
                  <BlockStack gap="100">
                    {(['home', 'groom', 'bride'] as const).map((key) =>
                      isHttpUrl(wedding.urls[key]) ? (
                        <a key={key} href={wedding.urls[key]} target="_blank" rel="noreferrer">
                          {t(`links.${key}`)}
                        </a>
                      ) : null,
                    )}
                  </BlockStack>
                ) : (
                  <Text as="p" variant="bodySm" tone="subdued">
                    {t('noPreview')}
                  </Text>
                )}
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="300">
                <Select
                  label={t('customerLabel')}
                  options={customerOptions}
                  value={customerId}
                  onChange={(value) => void assignCustomer(value)}
                  disabled={busy}
                  helpText={t('customerHelp')}
                />
                <Button disabled={busy} onClick={() => setAddingCustomer(true)}>
                  {t('newCustomer')}
                </Button>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="200">
                <Text as="p" variant="bodySm" tone="subdued">
                  {t('deleteHint')}
                </Text>
                <Button
                  tone="critical"
                  disabled={busy || assetBusy}
                  onClick={() => {
                    setDeleteText('');
                    setConfirm('delete');
                  }}
                >
                  {t('delete')}
                </Button>
              </BlockStack>
            </Card>
          </BlockStack>
        </InlineGrid>
      </BlockStack>

      {confirm === 'save' ? (
        <Modal
          open
          size="large"
          onClose={() => setConfirm(null)}
          title={t('changesTitle')}
          primaryAction={{
            content: t(published ? 'applyLive' : 'applyDraft'),
            loading: busy,
            onAction: () => void save(),
          }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setConfirm(null) }]}
        >
          <Modal.Section>
            <BlockStack gap="300">
              {published ? <Banner tone="warning">{t('liveWarning')}</Banner> : null}
              {changes.map((change) => (
                <BlockStack key={change.path} gap="050">
                  <Text as="h3" variant="headingXs" breakWord>
                    {change.path}
                  </Text>
                  <Text as="p" tone="subdued" breakWord>
                    {t('before')}: {showValue(change.before, t('emptyValue'))}
                  </Text>
                  <Text as="p" breakWord>
                    {t('after')}: {showValue(change.after, t('resetValue'))}
                  </Text>
                </BlockStack>
              ))}
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}

      {confirm === 'publish' || confirm === 'unpublish' ? (
        <Modal
          open
          onClose={() => setConfirm(null)}
          title={t(confirm === 'publish' ? 'publish' : 'unpublish')}
          primaryAction={{
            content: t(confirm === 'publish' ? 'publish' : 'unpublish'),
            loading: busy,
            destructive: confirm === 'unpublish',
            onAction: () => void setPublished(confirm === 'publish'),
          }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setConfirm(null) }]}
        >
          <Modal.Section>
            <BlockStack gap="200">
              <Text as="p">
                {t(confirm === 'publish' ? 'publishBody' : 'unpublishBody', { slug })}
              </Text>
              {isHttpUrl(wedding.urls.home) ? (
                <Text as="p" tone="subdued" breakWord>
                  {wedding.urls.home}
                </Text>
              ) : null}
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}

      {confirm === 'delete' ? (
        <Modal
          open
          onClose={() => setConfirm(null)}
          title={t('delete')}
          primaryAction={{
            content: t('delete'),
            destructive: true,
            loading: busy,
            disabled: deleteText !== slug,
            onAction: () => void remove(),
          }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setConfirm(null) }]}
        >
          <Modal.Section>
            <BlockStack gap="300">
              <Banner tone="critical">{t('deleteWarning')}</Banner>
              <TextField
                label={t('deleteType', { slug })}
                value={deleteText}
                onChange={setDeleteText}
                autoComplete="off"
              />
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}

      {addingCustomer ? (
        <CustomerModal
          onClose={() => setAddingCustomer(false)}
          onSaved={async (customer) => {
            setAddingCustomer(false);
            await loadCustomers();
            await assignCustomer(customer.id);
          }}
        />
      ) : null}
    </Page>
  );
}
