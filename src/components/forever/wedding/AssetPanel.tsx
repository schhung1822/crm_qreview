'use client';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  Checkbox,
  DropZone,
  InlineGrid,
  InlineStack,
  Modal,
  ProgressBar,
  Text,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  checkAssetFile,
  WEDDING_ASSETS,
  type Wedding,
  type WeddingAssetName,
} from '@/lib/forever/wedding/content';
import type { ProcessResult, UploadTarget } from '@/lib/forever/wedding/client';
import {
  ErrorBanner,
  foreverFetch,
  ForeverRequestError,
  isHttpUrl,
  toRequestError,
} from '../shared';

type Staged = Partial<Record<WeddingAssetName, File>>;

interface Report {
  processed: string[];
  failed: ProcessResult['failed'];
  warnings: string[];
}

function CurrentAsset({ files, label }: { files: Record<string, string>; label: string }) {
  return (
    <InlineStack gap="200">
      {Object.entries(files)
        .filter(([, url]) => isHttpUrl(url))
        .map(([filename, url]) => {
          if (/\.(webp|png|jpe?g|gif|avif)(\?|$)/i.test(url)) {
            return (
              <a key={filename} href={url} target="_blank" rel="noreferrer">
                {/* Ảnh nằm trên R2 của theme nên không dùng next/image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="forever-asset-thumb" src={url} alt={`${label}: ${filename}`} loading="lazy" />
              </a>
            );
          }
          if (/\.(mp3|m4a|ogg)(\?|$)/i.test(url)) {
            return <audio key={filename} controls preload="none" src={url} />;
          }
          return (
            <a key={filename} href={url} target="_blank" rel="noreferrer">
              {filename}
            </a>
          );
        })}
    </InlineStack>
  );
}

export function AssetPanel({
  apiBase,
  wedding,
  disabled,
  onBusyChange,
  onWeddingChange,
}: {
  apiBase: string; // /api/forever/themes/<theme>/sites/<slug>
  wedding: Wedding;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onWeddingChange: (wedding: Wedding | null) => void | Promise<void>;
}) {
  const t = useTranslations('foreverAdmin.assets');
  const [staged, setStaged] = useState<Staged>({});
  const [keepColor, setKeepColor] = useState(false);
  const [progress, setProgress] = useState<{ percent: number; message: string } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<ForeverRequestError | null>(null);
  const [fileErrors, setFileErrors] = useState<Partial<Record<WeddingAssetName, string>>>({});
  const [confirming, setConfirming] = useState(false);

  const names = WEDDING_ASSETS.map((asset) => asset.name).filter((name) => staged[name]);
  const busy = progress !== null;

  function stage(name: WeddingAssetName, file: File) {
    const problem = checkAssetFile(name, file.type, file.size);
    setFileErrors((current) => ({
      ...current,
      [name]: problem ? t(problem === 'size' ? 'errorSize' : 'errorType') : undefined,
    }));
    if (!problem) setStaged((current) => ({ ...current, [name]: file }));
  }

  function unstage(name: WeddingAssetName) {
    setStaged((current) => {
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  async function putFile(target: UploadTarget, file: File) {
    let response: Response;
    try {
      // Không gửi header Authorization: link đã được ký sẵn.
      response = await fetch(target.url, { method: 'PUT', headers: target.headers, body: file });
    } catch {
      // Trình duyệt chặn (thường do bucket chưa cho phép địa chỉ CRM trong CORS).
      throw new ForeverRequestError(t('corsError', { origin: window.location.origin }));
    }
    if (!response.ok) {
      throw new ForeverRequestError(t('putError', { name: target.name, status: response.status }));
    }
  }

  async function uploadAndProcess() {
    setConfirming(false);
    setError(null);
    setReport(null);
    onBusyChange(true);
    const total = names.length * 2;
    let done = 0;
    const step = (message: string) =>
      setProgress({ percent: Math.round((done / total) * 100), message });
    const result: Report = { processed: [], failed: [], warnings: [] };
    try {
      step(t('requesting'));
      const { uploads } = await foreverFetch<{ uploads: UploadTarget[] }>(`${apiBase}/uploads`, {
        method: 'POST',
        body: JSON.stringify({
          files: names.map((name) => ({
            name,
            contentType: staged[name]!.type,
            size: staged[name]!.size,
          })),
        }),
      });
      for (const name of names) {
        step(t('uploading', { name: t(`names.${name}`) }));
        const target = uploads.find((upload) => upload.name === name);
        if (!target) throw new ForeverRequestError(t('missingTarget', { name }));
        await putFile(target, staged[name]!);
        done += 1;
      }
      // Xử lý từng file một: mỗi lần gọi bị giới hạn 60 giây.
      for (const name of names) {
        step(t('processing', { name: t(`names.${name}`) }));
        try {
          const processed = await foreverFetch<ProcessResult>(`${apiBase}/process`, {
            method: 'POST',
            body: JSON.stringify({
              names: [name],
              keepBackgroundColor: name === 'background' ? keepColor : undefined,
            }),
          });
          result.processed.push(...processed.processed);
          result.failed.push(...processed.failed);
          result.warnings.push(...processed.warnings);
          if (!processed.failed.some((item) => item.name === name)) unstage(name);
        } catch (reason) {
          result.failed.push({ name, message: toRequestError(reason, t('processError')).message });
        }
        done += 1;
      }
      setReport(result);
    } catch (reason) {
      setError(toRequestError(reason, t('processError')));
    } finally {
      setProgress(null);
      onBusyChange(false);
      // Tải lại để thấy ảnh mới và danh sách còn thiếu.
      await onWeddingChange(null);
    }
  }

  return (
    <BlockStack gap="300">
      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {report?.failed.length ? (
        <Banner tone="critical" title={t('failedTitle')}>
          {report.failed.map((item) => (
            <Text key={item.name} as="p" breakWord>
              {item.name}
              {item.message ? `: ${item.message}` : ''}
            </Text>
          ))}
        </Banner>
      ) : null}
      {report?.warnings.length ? (
        <Banner tone="warning" title={t('warningTitle')}>
          {report.warnings.map((warning, index) => (
            <Text key={`${index}-${warning}`} as="p" breakWord>
              {warning}
            </Text>
          ))}
        </Banner>
      ) : null}
      {report?.processed.length ? (
        <Banner tone="success">{t('processedCount', { n: report.processed.length })}</Banner>
      ) : null}

      <Card>
        <BlockStack gap="300">
          <Text as="p" tone="subdued">
            {t('intro')}
          </Text>
          {staged.background ? (
            <Checkbox
              label={t('keepColor')}
              helpText={t('keepColorHelp')}
              checked={keepColor}
              onChange={setKeepColor}
              disabled={busy}
            />
          ) : null}
          {progress ? (
            <BlockStack gap="100">
              <ProgressBar progress={progress.percent} size="small" />
              <Text as="p" variant="bodySm">
                {progress.message}
              </Text>
            </BlockStack>
          ) : null}
          <InlineStack>
            <Button
              variant="primary"
              loading={busy}
              disabled={!names.length || disabled}
              onClick={() =>
                wedding.status === 'published' ? setConfirming(true) : void uploadAndProcess()
              }
            >
              {t('uploadButton', { n: names.length })}
            </Button>
          </InlineStack>
        </BlockStack>
      </Card>

      <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
        {WEDDING_ASSETS.map((asset) => {
          const current = wedding.assets[asset.name];
          const file = staged[asset.name];
          return (
            <Card key={asset.name}>
              <BlockStack gap="200">
                <InlineStack align="space-between" blockAlign="center" gap="200">
                  <Text as="h3" variant="headingSm">
                    {t(`names.${asset.name}`)}
                  </Text>
                  <Badge tone={current ? 'success' : asset.required ? 'attention' : undefined}>
                    {t(current ? 'uploaded' : asset.required ? 'missing' : 'optional')}
                  </Badge>
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">
                  {t(`hints.${asset.name}`)}
                </Text>
                {current ? <CurrentAsset files={current} label={t(`names.${asset.name}`)} /> : null}
                <DropZone
                  allowMultiple={false}
                  accept={asset.accept.join(',')}
                  disabled={busy || disabled}
                  variableHeight
                  label={t(`names.${asset.name}`)}
                  labelHidden
                  error={Boolean(fileErrors[asset.name])}
                  onDrop={(files) => {
                    if (files[0]) stage(asset.name, files[0]);
                  }}
                >
                  <div className="forever-dropzone">
                    <Text as="p" variant="bodySm" alignment="center" breakWord>
                      {file ? t('staged', { file: file.name }) : t(current ? 'replace' : 'choose')}
                    </Text>
                  </div>
                </DropZone>
                {fileErrors[asset.name] ? (
                  <Text as="p" variant="bodySm" tone="critical">
                    {fileErrors[asset.name]}
                  </Text>
                ) : null}
                {file ? (
                  <InlineStack>
                    <Button variant="plain" disabled={busy} onClick={() => unstage(asset.name)}>
                      {t('removeStaged')}
                    </Button>
                  </InlineStack>
                ) : null}
              </BlockStack>
            </Card>
          );
        })}
      </InlineGrid>

      {confirming ? (
        <Modal
          open
          onClose={() => setConfirming(false)}
          title={t('confirmTitle')}
          primaryAction={{ content: t('confirm'), onAction: () => void uploadAndProcess() }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setConfirming(false) }]}
        >
          <Modal.Section>
            <BlockStack gap="200">
              <Text as="p">{t('confirmBody')}</Text>
              <Text as="p" fontWeight="semibold">
                {names.map((name) => t(`names.${name}`)).join(', ')}
              </Text>
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}
    </BlockStack>
  );
}
