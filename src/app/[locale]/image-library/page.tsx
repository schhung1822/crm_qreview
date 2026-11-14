'use client';

// Thư viện media: xem ảnh + video của BIZ HIỆN TẠI (AI tạo + tải lên), đổi tên, xóa, tải lên,
// copy URL. Media cô lập theo biz (index metadata riêng mỗi biz); gate content:write + kiểm chủ ở API.
// Route giữ /image-library để không phá link/bookmark cũ.
import {
  Badge,
  BlockStack,
  Box,
  Button,
  Card,
  Checkbox,
  InlineStack,
  Modal,
  Page,
  ProgressBar,
  Spinner,
  Tabs,
  Text,
  TextField,
  Toast,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IMAGE_MAX_BYTES, VIDEO_MAX_BYTES, VIDEO_UPLOAD_TYPES } from '@/lib/media/limits';

interface LibMedia {
  file: string;
  url: string;
  name: string;
  mediaType: 'image' | 'video';
  kind: 'ai' | 'upload' | 'other';
  size: number;
  createdAt: string;
}

type Filter = 'all' | 'image' | 'video';
const FILTERS: Filter[] = ['all', 'image', 'video'];

const MB = 1024 * 1024;
const ACCEPT = ['image/*', ...Object.keys(VIDEO_UPLOAD_TYPES)].join(',');

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / MB).toFixed(1)} MB`;
}

function fmtDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function baseName(file: File): string {
  return file.name.replace(/\.[^.]+$/, '');
}

function readDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(file);
  });
}

// XHR thay vì fetch để có tiến trình tải lên (fetch chưa báo upload progress).
function uploadVideo(file: File, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/image-library/upload-video?name=${encodeURIComponent(baseName(file))}`);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message = '';
      try {
        message = (JSON.parse(xhr.responseText) as { error?: string }).error ?? '';
      } catch {
        /* phản hồi không phải JSON (vd proxy chặn file lớn) */
      }
      reject(new Error(message || `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error(''));
    xhr.send(file);
  });
}

export default function MediaLibraryPage() {
  const t = useTranslations('mediaLibrary');
  const [items, setItems] = useState<LibMedia[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [names, setNames] = useState<Record<string, string>>({});
  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<LibMedia | null>(null);
  const [toast, setToast] = useState<{ content: string; error?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  // Chọn nhiều để xóa hàng loạt.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const counts = useMemo(() => {
    const list = items ?? [];
    return {
      all: list.length,
      image: list.filter((i) => i.mediaType === 'image').length,
      video: list.filter((i) => i.mediaType === 'video').length,
    };
  }, [items]);
  const visible = useMemo(
    () => (items ?? []).filter((i) => filter === 'all' || i.mediaType === filter),
    [items, filter],
  );

  const toggleSel = (file: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(file)) n.delete(file);
      else n.add(file);
      return n;
    });
  const allVisibleSelected = visible.length > 0 && visible.every((i) => selected.has(i.file));
  const selectAll = () => setSelected(new Set(visible.map((i) => i.file)));
  const clearSel = () => setSelected(new Set());

  const load = useCallback(async () => {
    const r = await fetch('/api/image-library');
    const d = (await r.json().catch(() => null)) as { images?: LibMedia[] } | null;
    const list = d?.images ?? [];
    setItems(list);
    setNames(Object.fromEntries(list.map((i) => [i.file, i.name])));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function uploadOne(file: File): Promise<void> {
    const isVideo = Boolean(VIDEO_UPLOAD_TYPES[file.type]);
    if (!isVideo && !file.type.startsWith('image/')) throw new Error(t('errUnsupported'));
    const max = isVideo ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
    if (file.size > max) throw new Error(t('errTooLarge', { mb: Math.round(max / MB) }));
    setProgress({ name: file.name, percent: 0 });
    if (isVideo) {
      await uploadVideo(file, (percent) => setProgress({ name: file.name, percent }));
      return;
    }
    const dataUri = await readDataUri(file);
    const res = await fetch('/api/image-library/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUri, name: baseName(file) }),
    });
    if (!res.ok) {
      const d = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(d?.error ?? '');
    }
    setProgress({ name: file.name, percent: 100 });
  }

  async function upload(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    let done = 0;
    try {
      for (const file of list) {
        try {
          await uploadOne(file);
          done += 1;
        } catch (error) {
          const reason = error instanceof Error && error.message ? error.message : t('errNetwork');
          setToast({ content: t('toastUploadFailed', { name: file.name, reason }), error: true });
        }
      }
      if (done) {
        await load();
        if (done === list.length) setToast({ content: t('toastUploaded', { n: done }) });
      }
    } finally {
      setProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function deleteFiles(files: string[]): Promise<void> {
    const res = await fetch('/api/image-library', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files }),
    });
    const d = (await res.json().catch(() => null)) as { deleted?: number } | null;
    if (!res.ok) {
      setToast({ content: t('toastDeleteFailed'), error: true });
      return;
    }
    const gone = new Set(files);
    setItems((list) => (list ? list.filter((i) => !gone.has(i.file)) : list));
    setSelected((s) => new Set([...s].filter((f) => !gone.has(f))));
    setToast({ content: t('toastDeleted', { n: d?.deleted ?? files.length }) });
  }

  async function bulkDelete() {
    const files = [...selected];
    if (!files.length) return;
    setBulkBusy(true);
    try {
      await deleteFiles(files);
    } finally {
      setBulkBusy(false);
      setBulkOpen(false);
      setConfirmText('');
    }
  }

  async function doDelete(item: LibMedia) {
    setBusy(item.file);
    try {
      await deleteFiles([item.file]);
    } finally {
      setBusy(null);
      setPendingDelete(null);
    }
  }

  async function saveName(item: LibMedia) {
    const name = (names[item.file] ?? '').trim();
    if (!name || name === item.name) {
      setNames((current) => ({ ...current, [item.file]: item.name }));
      setEditingFile(null);
      return;
    }
    setBusy(item.file);
    try {
      const res = await fetch('/api/image-library', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: item.file, name }),
      });
      if (res.ok) {
        setItems((list) => (list ? list.map((i) => (i.file === item.file ? { ...i, name } : i)) : list));
        setToast({ content: t('toastRenamed') });
        setEditingFile(null);
      } else setToast({ content: t('toastRenameFailed'), error: true });
    } finally {
      setBusy(null);
    }
  }

  async function copyUrl(url: string) {
    const abs = `${window.location.origin}${url}`;
    try {
      await navigator.clipboard.writeText(abs);
      setToast({ content: t('toastCopied') });
    } catch {
      setToast({ content: abs });
    }
  }

  function cancelRename(item: LibMedia) {
    setNames((current) => ({ ...current, [item.file]: item.name }));
    setEditingFile(null);
  }

  const kindLabel: Record<LibMedia['kind'], string> = {
    ai: t('kindAi'),
    upload: t('kindUpload'),
    other: t('kindOther'),
  };
  const tabs = [
    { id: 'all', content: t('filterAll', { n: counts.all }) },
    { id: 'image', content: t('filterImage', { n: counts.image }) },
    { id: 'video', content: t('filterVideo', { n: counts.video }) },
  ];

  return (
    <Page
      title={t('title')}
      subtitle={t('subtitle')}
      primaryAction={{
        content: t('upload'),
        loading: progress !== null,
        onAction: () => fileRef.current?.click(),
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => void upload(e.target.files)}
      />

      <BlockStack gap="300">
        <Text as="p" tone="subdued" variant="bodySm">
          {t('uploadHint', { imageMb: IMAGE_MAX_BYTES / MB, videoMb: VIDEO_MAX_BYTES / MB })}
        </Text>

        {progress ? (
          <Card>
            <BlockStack gap="200">
              <Text as="p" variant="bodySm">
                {t('uploadingProgress', { name: progress.name, percent: progress.percent })}
              </Text>
              <ProgressBar progress={progress.percent} size="small" />
            </BlockStack>
          </Card>
        ) : null}

        {items === null ? (
          <Box padding="600">
            <InlineStack align="center">
              <Spinner size="small" />
            </InlineStack>
          </Box>
        ) : items.length === 0 ? (
          <Card>
            <Box paddingBlock="800" paddingInline="400">
              <BlockStack gap="300" inlineAlign="center">
                <Text as="h2" variant="headingMd" alignment="center">{t('emptyTitle')}</Text>
                <Text as="p" tone="subdued" alignment="center">{t('emptyBody')}</Text>
                <Button variant="primary" onClick={() => fileRef.current?.click()}>{t('emptyAction')}</Button>
              </BlockStack>
            </Box>
          </Card>
        ) : (
          <>
            <Tabs
              tabs={tabs}
              selected={FILTERS.indexOf(filter)}
              onSelect={(index) => {
                setFilter(FILTERS[index]);
                clearSel();
              }}
            />

            {visible.length === 0 ? (
              <Card>
                <Text as="p" tone="subdued" alignment="center">{t('emptyFilter')}</Text>
              </Card>
            ) : (
              <>
                <div className={`image-library-toolbar${selected.size ? ' image-library-toolbar--active' : ''}`}>
                  <InlineStack align="space-between" blockAlign="center" wrap gap="200">
                    <BlockStack gap="050">
                      <Text as="p" fontWeight="semibold">
                        {selected.size ? t('selectedCount', { n: selected.size }) : t('totalCount', { n: visible.length })}
                      </Text>
                      <Text as="p" tone="subdued" variant="bodySm">
                        {selected.size ? t('selectedHint') : t('idleHint')}
                      </Text>
                    </BlockStack>
                    <InlineStack gap="200">
                      <Button onClick={allVisibleSelected ? clearSel : selectAll}>
                        {allVisibleSelected ? t('clearAll') : t('selectAll')}
                      </Button>
                      {selected.size > 0 ? (
                        <Button
                          tone="critical"
                          onClick={() => {
                            setConfirmText('');
                            setBulkOpen(true);
                          }}
                        >
                          {t('deleteSelected', { n: selected.size })}
                        </Button>
                      ) : null}
                    </InlineStack>
                  </InlineStack>
                </div>

                <div className="image-library-grid">
                  {visible.map((item) => (
                    <article
                      key={item.file}
                      className={`image-library-card${selected.has(item.file) ? ' image-library-card--selected' : ''}`}
                    >
                      <div className="image-library-card__preview">
                        {!item.url ? (
                          <div className="image-library-card__missing">{t('noPreview')}</div>
                        ) : item.mediaType === 'video' ? (
                          <video src={item.url} controls muted playsInline preload="metadata" aria-label={item.name} />
                        ) : (
                          <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={t('openMedia', { name: item.name })}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={item.url} alt={item.name} loading="lazy" />
                          </a>
                        )}
                        <div className="image-library-card__select">
                          <Checkbox
                            label={t('selectMedia', { name: item.name })}
                            labelHidden
                            checked={selected.has(item.file)}
                            onChange={() => toggleSel(item.file)}
                          />
                        </div>
                        <div className="image-library-card__kind">
                          <InlineStack gap="100">
                            {item.mediaType === 'video' ? <Badge tone="attention">{t('typeVideo')}</Badge> : null}
                            <Badge tone={item.kind === 'ai' ? 'info' : item.kind === 'upload' ? 'success' : undefined}>
                              {kindLabel[item.kind]}
                            </Badge>
                          </InlineStack>
                        </div>
                      </div>

                      <div className="image-library-card__body">
                        {editingFile === item.file ? (
                          <BlockStack gap="200">
                            <TextField
                              label={t('nameLabel')}
                              labelHidden
                              value={names[item.file] ?? ''}
                              onChange={(value) => setNames((current) => ({ ...current, [item.file]: value }))}
                              autoComplete="off"
                            />
                            <InlineStack align="end" gap="150">
                              <Button size="slim" variant="plain" disabled={busy === item.file} onClick={() => cancelRename(item)}>
                                {t('cancel')}
                              </Button>
                              <Button
                                size="slim"
                                variant="primary"
                                loading={busy === item.file}
                                disabled={!(names[item.file] ?? '').trim() || (names[item.file] ?? '').trim() === item.name}
                                onClick={() => void saveName(item)}
                              >
                                {t('save')}
                              </Button>
                            </InlineStack>
                          </BlockStack>
                        ) : (
                          <div className="image-library-card__title" title={item.name}>
                            <Text as="h3" fontWeight="semibold" truncate>{item.name || t('untitled')}</Text>
                          </div>
                        )}

                        <InlineStack gap="150" blockAlign="center">
                          <Text as="span" tone="subdued" variant="bodySm">{fmtBytes(item.size)}</Text>
                          {fmtDate(item.createdAt) ? <span className="image-library-card__dot" aria-hidden="true">·</span> : null}
                          {fmtDate(item.createdAt) ? (
                            <Text as="span" tone="subdued" variant="bodySm">{fmtDate(item.createdAt)}</Text>
                          ) : null}
                        </InlineStack>
                      </div>

                      <div className="image-library-card__actions">
                        <Button size="slim" disabled={!item.url} onClick={() => void copyUrl(item.url)}>{t('copyUrl')}</Button>
                        <InlineStack gap="100">
                          <Button
                            size="slim"
                            variant="plain"
                            onClick={() => {
                              setNames((current) => ({ ...current, [item.file]: item.name }));
                              setEditingFile(item.file);
                            }}
                          >
                            {t('rename')}
                          </Button>
                          <Button size="slim" tone="critical" variant="plain" onClick={() => setPendingDelete(item)}>
                            {t('delete')}
                          </Button>
                        </InlineStack>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </BlockStack>

      {pendingDelete ? (
        <Modal
          open
          onClose={() => setPendingDelete(null)}
          title={t('deleteOneTitle')}
          primaryAction={{
            content: t('delete'),
            destructive: true,
            loading: busy === pendingDelete.file,
            onAction: () => void doDelete(pendingDelete),
          }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setPendingDelete(null) }]}
        >
          <Modal.Section>
            <Text as="p">{t('deleteOneBody')}</Text>
          </Modal.Section>
        </Modal>
      ) : null}

      {bulkOpen ? (
        <Modal
          open
          onClose={() => {
            setBulkOpen(false);
            setConfirmText('');
          }}
          title={t('deleteManyTitle', { n: selected.size })}
          primaryAction={{
            content: t('deleteSelected', { n: selected.size }),
            destructive: true,
            loading: bulkBusy,
            // Xóa NHIỀU mục (>1) bắt buộc gõ đúng "DELETE" mới cho phép.
            disabled: selected.size > 1 && confirmText.trim() !== 'DELETE',
            onAction: () => void bulkDelete(),
          }}
          secondaryActions={[
            {
              content: t('cancel'),
              onAction: () => {
                setBulkOpen(false);
                setConfirmText('');
              },
            },
          ]}
        >
          <Modal.Section>
            <BlockStack gap="300">
              <Text as="p">{t('deleteManyBody', { n: selected.size })}</Text>
              {selected.size > 1 ? (
                <TextField
                  label={t('confirmLabel')}
                  value={confirmText}
                  onChange={setConfirmText}
                  autoComplete="off"
                  placeholder="DELETE"
                  error={confirmText.length > 0 && confirmText.trim() !== 'DELETE' ? t('confirmError') : undefined}
                />
              ) : null}
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}

      {toast ? <Toast content={toast.content} error={toast.error} onDismiss={() => setToast(null)} /> : null}
    </Page>
  );
}
