'use client';

import { Banner, BlockStack, Box, Button, InlineStack, Select, Text } from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { MagicIcon } from '@/components/icons';
import { isSourceUrl } from '@/lib/social-publishing/source';

interface ModelOption {
  id: string;
  label: string;
}

interface Props {
  // Link bài viết nguồn đang nhập trong modal (AI đọc trang này để tóm tắt).
  url: string;
  title: string;
  currentText: string;
  onApply: (content: string) => void;
}

// Khối "Tóm tắt bằng AI" trong modal chỉnh sửa bài đăng: chọn model kie.ai → AI đọc bài nguồn →
// điền bản tóm tắt vào ô nội dung. KHÔNG tự đăng — người dùng đọc lại rồi tự bấm duyệt.
export function SocialPostAiSummary({ url, title, currentText, onApply }: Props) {
  const t = useTranslations('socialPosts.ai');
  const [config, setConfig] = useState<{
    configured: boolean;
    defaultModel: string;
    models: ModelOption[];
  } | null>(null);
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ previous: string; credits?: number } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/social-posts/summarize')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setConfig(data);
        setModel(data.defaultModel);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const sourceUrl = url.trim();
  const hasSource = isSourceUrl(sourceUrl);

  async function run() {
    setBusy(true);
    setError('');
    setDone(null);
    try {
      const response = await fetch('/api/social-posts/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: sourceUrl, model, title: title.trim() || undefined }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.content !== 'string') {
        setError(data.error || t('failed'));
        return;
      }
      setDone({ previous: currentText, credits: data.credits });
      onApply(data.content);
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  if (!config) return null;

  return (
    <Box
      padding="300"
      borderRadius="200"
      borderWidth="025"
      borderColor="border-secondary"
      background="bg-surface-secondary"
    >
      <BlockStack gap="200">
        <BlockStack gap="050">
          <Text as="h3" variant="headingSm">
            {t('title')}
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            {t('help')}
          </Text>
        </BlockStack>

        {!config.configured ? (
          <Banner tone="info" action={{ content: t('openSettings'), url: '/settings' }}>
            {t('notConfigured')}
          </Banner>
        ) : (
          <InlineStack gap="200" blockAlign="end" wrap>
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <Select
                label={t('modelLabel')}
                value={model}
                onChange={setModel}
                disabled={busy}
                options={config.models.map((item) => ({
                  label:
                    item.id === config.defaultModel
                      ? t('cheapest', { name: item.label })
                      : item.label,
                  value: item.id,
                }))}
              />
            </div>
            <Button
              icon={MagicIcon}
              loading={busy}
              disabled={!hasSource || busy}
              onClick={() => void run()}
            >
              {t('run')}
            </Button>
          </InlineStack>
        )}

        {config.configured && !hasSource ? (
          <Text as="p" variant="bodySm" tone="subdued">
            {t('needSource')}
          </Text>
        ) : null}
        {busy ? (
          <Text as="p" variant="bodySm" tone="subdued">
            {t('running')}
          </Text>
        ) : null}
        {error ? (
          <Banner tone="critical" onDismiss={() => setError('')}>
            {error}
          </Banner>
        ) : null}
        {done ? (
          <Banner
            tone="success"
            onDismiss={() => setDone(null)}
            action={{
              content: t('undo'),
              onAction: () => {
                onApply(done.previous);
                setDone(null);
              },
            }}
          >
            {done.credits
              ? t('doneCredits', { credits: Number(done.credits.toFixed(4)) })
              : t('done')}
          </Banner>
        ) : null}
      </BlockStack>
    </Box>
  );
}
