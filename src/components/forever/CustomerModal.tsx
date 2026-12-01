'use client';

import { FormLayout, Modal, TextField } from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ErrorBanner, foreverFetch, toRequestError, type ForeverRequestError } from './shared';

export interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  email: string;
  note: string;
}

// Thêm (không truyền customer) hoặc sửa khách hàng.
export function CustomerModal({
  customer,
  onClose,
  onSaved,
}: {
  customer?: CustomerSummary;
  onClose: () => void;
  onSaved: (customer: CustomerSummary) => void | Promise<void>;
}) {
  const t = useTranslations('foreverAdmin.customers');
  const [form, setForm] = useState({
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    email: customer?.email ?? '',
    note: customer?.note ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ForeverRequestError | null>(null);
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (value: string) => setForm((current) => ({ ...current, [key]: value })),
    autoComplete: 'off',
  });

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const data = await foreverFetch<{ customer: CustomerSummary }>(
        customer ? `/api/forever/customers/${customer.id}` : '/api/forever/customers',
        { method: customer ? 'PATCH' : 'POST', body: JSON.stringify(form) },
      );
      await onSaved(data.customer);
    } catch (reason) {
      setError(toRequestError(reason, t('saveError')));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={customer ? t('editTitle') : t('addTitle')}
      primaryAction={{
        content: t('save'),
        onAction: () => void save(),
        loading: saving,
        disabled: !form.name.trim(),
      }}
      secondaryActions={[{ content: t('cancel'), onAction: onClose }]}
    >
      <Modal.Section>
        <FormLayout>
          <ErrorBanner error={error} />
          <TextField label={t('name')} requiredIndicator maxLength={191} {...field('name')} />
          <TextField label={t('phone')} type="tel" maxLength={40} {...field('phone')} />
          <TextField label={t('email')} type="email" maxLength={191} {...field('email')} />
          <TextField label={t('note')} multiline={3} maxLength={5000} {...field('note')} />
        </FormLayout>
      </Modal.Section>
    </Modal>
  );
}
