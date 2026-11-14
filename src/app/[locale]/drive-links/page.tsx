'use client';

import {
  Banner,
  BlockStack,
  Button,
  ButtonGroup,
  Card,
  EmptyState,
  InlineStack,
  Modal,
  Page,
  Text,
  TextField,
} from '@shopify/polaris';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DriveLinkRecord } from '@/lib/store/drive-links';

interface FormState {
  id?: string;
  title: string;
  url: string;
}

const EMPTY_FORM: FormState = { title: '', url: '' };

function domainLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Google Drive';
  }
}

export default function DriveLinksPage() {
  const [links, setLinks] = useState<DriveLinkRecord[] | null>(null);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DriveLinkRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const response = await fetch('/api/drive-links', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.error || 'Không thể tải danh sách link Drive.');
      setLinks(data.links ?? []);
    } catch (loadError) {
      setLinks([]);
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Không thể tải danh sách link Drive.',
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredLinks = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase('vi');
    if (!keyword) return links ?? [];
    return (links ?? []).filter((link) =>
      `${link.title} ${link.url}`.toLocaleLowerCase('vi').includes(keyword),
    );
  }, [links, query]);

  function openCreate() {
    setForm({ ...EMPTY_FORM });
    setFormError('');
    setNotice('');
  }

  function openEdit(link: DriveLinkRecord) {
    setForm({ id: link.id, title: link.title, url: link.url });
    setFormError('');
    setNotice('');
  }

  async function save() {
    if (!form) return;
    setSaving(true);
    setFormError('');
    try {
      const response = await fetch('/api/drive-links', {
        method: form.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Không thể lưu link Drive.');
      setForm(null);
      setNotice(form.id ? 'Đã cập nhật link Drive.' : 'Đã thêm link Drive.');
      await load();
    } catch (saveError) {
      setFormError(
        saveError instanceof Error ? saveError.message : 'Không thể lưu link Drive.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      const response = await fetch(
        `/api/drive-links?id=${encodeURIComponent(deleteTarget.id)}`,
        {
          method: 'DELETE',
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Không thể xóa link Drive.');
      setDeleteTarget(null);
      setNotice('Đã xóa link Drive.');
      await load();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Không thể xóa link Drive.',
      );
    } finally {
      setDeleting(false);
    }
  }

  const loading = links === null;

  return (
    <Page
      title="Link Drive"
      subtitle="Lưu và mở nhanh các tài liệu Google Drive dùng cho nội dung."
      primaryAction={{ content: 'Thêm link Drive', onAction: openCreate }}
    >
      <BlockStack gap="400">
        {notice ? (
          <Banner tone="success" onDismiss={() => setNotice('')}>
            <p>{notice}</p>
          </Banner>
        ) : null}
        {error ? (
          <Banner tone="critical" onDismiss={() => setError('')}>
            <p>{error}</p>
          </Banner>
        ) : null}

        <Card>
          <TextField
            label="Tìm kiếm"
            labelHidden
            value={query}
            onChange={setQuery}
            placeholder="Tìm theo tiêu đề hoặc đường dẫn..."
            autoComplete="off"
            clearButton
            onClearButtonClick={() => setQuery('')}
          />
        </Card>

        {loading ? (
          <Card>
            <Text as="p" tone="subdued">
              Đang tải danh sách link Drive...
            </Text>
          </Card>
        ) : filteredLinks.length === 0 ? (
          <Card>
            <EmptyState
              heading={query ? 'Không tìm thấy link phù hợp' : 'Chưa có link Drive'}
              action={
                query
                  ? { content: 'Xóa tìm kiếm', onAction: () => setQuery('') }
                  : { content: 'Thêm link đầu tiên', onAction: openCreate }
              }
              image="/images/logo_duongban.webp"
            >
              <p>
                {query
                  ? 'Thử tìm bằng từ khóa khác.'
                  : 'Thêm các tài liệu thường dùng để mở nhanh tại đây.'}
              </p>
            </EmptyState>
          </Card>
        ) : (
          <BlockStack gap="200">
            {filteredLinks.map((link) => (
              <Card key={link.id}>
                <InlineStack align="space-between" gap="300" blockAlign="center">
                  <div style={{ minWidth: 0, flex: '1 1 320px' }}>
                    <BlockStack gap="100">
                      <Text as="h2" variant="headingSm">
                        {link.title}
                      </Text>
                      <Text as="p" tone="subdued">
                        {domainLabel(link.url)} · {link.url}
                      </Text>
                    </BlockStack>
                  </div>
                  <ButtonGroup>
                    <Button url={link.url} target="_blank" variant="primary">
                      Mở link
                    </Button>
                    <Button onClick={() => openEdit(link)}>Chỉnh sửa</Button>
                    <Button tone="critical" onClick={() => setDeleteTarget(link)}>
                      Xóa
                    </Button>
                  </ButtonGroup>
                </InlineStack>
              </Card>
            ))}
          </BlockStack>
        )}

        {links && links.length ? (
          <Text as="p" tone="subdued">
            {query
              ? `Hiển thị ${filteredLinks.length} / ${links.length} link`
              : `${links.length} link Drive`}
          </Text>
        ) : null}
      </BlockStack>

      {form ? (
        <Modal
          open
          onClose={() => setForm(null)}
          title={form.id ? 'Chỉnh sửa link Drive' : 'Thêm link Drive'}
          primaryAction={{
            content: form.id ? 'Lưu thay đổi' : 'Thêm link',
            onAction: () => void save(),
            loading: saving,
            disabled: !form.title.trim() || !form.url.trim(),
          }}
          secondaryActions={[
            { content: 'Hủy', onAction: () => setForm(null), disabled: saving },
          ]}
        >
          <Modal.Section>
            <BlockStack gap="300">
              {formError ? (
                <Banner tone="critical">
                  <p>{formError}</p>
                </Banner>
              ) : null}
              <TextField
                label="Tiêu đề"
                value={form.title}
                onChange={(title) =>
                  setForm((current) => (current ? { ...current, title } : current))
                }
                autoComplete="off"
                maxLength={255}
                showCharacterCount
              />
              <TextField
                label="Link Drive"
                value={form.url}
                onChange={(url) =>
                  setForm((current) => (current ? { ...current, url } : current))
                }
                placeholder="https://drive.google.com/..."
                type="url"
                autoComplete="off"
                helpText="Có thể dùng link file, thư mục hoặc tài liệu được chia sẻ."
              />
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}

      {deleteTarget ? (
        <Modal
          open
          onClose={() => setDeleteTarget(null)}
          title="Xóa link Drive?"
          primaryAction={{
            content: 'Xóa link',
            onAction: () => void remove(),
            loading: deleting,
            destructive: true,
          }}
          secondaryActions={[
            { content: 'Hủy', onAction: () => setDeleteTarget(null), disabled: deleting },
          ]}
        >
          <Modal.Section>
            <Text as="p">
              Link “{deleteTarget.title}” sẽ bị xóa khỏi danh sách. File trên Google Drive
              không bị ảnh hưởng.
            </Text>
          </Modal.Section>
        </Modal>
      ) : null}
    </Page>
  );
}
