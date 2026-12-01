'use client';

import { Banner, FormLayout, Modal, TextField } from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ErrorBanner, foreverFetch, toRequestError, type ForeverRequestError } from './shared';

interface ConfigStatus {
  baseUrl: string;
  hasKey: boolean;
  source: 'store' | 'env' | 'none';
  maskedKey?: string;
}

export function ApiConfigModal({
  themeKey,
  onClose,
  onSaved,
}: {
  themeKey: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const t = useTranslations('foreverAdmin.config');
  const [status, setStatus] = useState<ConfigStatus | null>(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [tested, setTested] = useState(false);
  const [error, setError] = useState<ForeverRequestError | null>(null);
  const url = `/api/forever/themes/${themeKey}/config`;

  useEffect(() => {
    foreverFetch<{ config: ConfigStatus }>(url)
      .then(({ config }) => {
        setStatus(config);
        setBaseUrl(config.baseUrl);
      })
      .catch((reason) => setError(toRequestError(reason, t('loadError'))));
  }, [url, t]);

  async function send(kind: 'save' | 'test') {
    setBusy(kind);
    setError(null);
    setTested(false);
    try {
      await foreverFetch(url, {
        method: kind === 'save' ? 'PUT' : 'POST',
        body: JSON.stringify({ baseUrl: baseUrl.trim(), apiKey: apiKey.trim() || undefined }),
      });
      if (kind === 'save') await onSaved();
      else setTested(true);
    } catch (reason) {
      setError(toRequestError(reason, t('saveError')));
    } finally {
      setBusy(null);
    }
  }

  const disabled = !status || !baseUrl.trim() || (!status.hasKey && !apiKey.trim());

  return (
    <Modal
      open
      onClose={onClose}
      title={t('title')}
      primaryAction={{
        content: t('save'),
        onAction: () => void send('save'),
        loading: busy === 'save',
        disabled,
      }}
      secondaryActions={[
        { content: t('test'), onAction: () => void send('test'), loading: busy === 'test', disabled },
        { content: t('cancel'), onAction: onClose },
      ]}
    >
      <Modal.Section>
        <FormLayout>
          <ErrorBanner error={error} />
          {tested ? <Banner tone="success">{t('testOk')}</Banner> : null}
          <TextField
            label={t('baseUrl')}
            type="url"
            value={baseUrl}
            onChange={(value) => {
              setBaseUrl(value);
              setTested(false);
            }}
            autoComplete="off"
            helpText={t('baseUrlHelp')}
          />
          <TextField
            label={t('apiKey')}
            type="password"
            value={apiKey}
            onChange={(value) => {
              setApiKey(value);
              setTested(false);
            }}
            autoComplete="new-password"
            placeholder={status?.maskedKey}
            helpText={
              status?.source === 'env' ? t('keyFromEnv') : status?.hasKey ? t('keyKeep') : t('keyHelp')
            }
          />
        </FormLayout>
      </Modal.Section>
    </Modal>
  );
}
