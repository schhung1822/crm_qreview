'use client';

import { Badge, Banner, BlockStack, Text } from '@shopify/polaris';
import { useTranslations } from 'next-intl';

export class ForeverRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function foreverFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ForeverRequestError(data.error || `HTTP ${response.status}`, data.code, data.details);
  }
  return data as T;
}

export function toRequestError(error: unknown, fallback: string): ForeverRequestError {
  return error instanceof ForeverRequestError ? error : new ForeverRequestError(fallback);
}

// API theme trả `details` để chỉ rõ trường sai; hiện nguyên văn cho người dùng.
function detailLines(details: unknown, prefix = ''): string[] {
  if (details === null || details === undefined) return [];
  if (typeof details !== 'object') return [prefix ? `${prefix}: ${String(details)}` : String(details)];
  return Object.entries(details).flatMap(([key, value]) =>
    detailLines(value, Array.isArray(details) ? prefix : prefix ? `${prefix}.${key}` : key),
  );
}

export function ErrorBanner({
  error,
  onDismiss,
}: {
  error: ForeverRequestError | null;
  onDismiss?: () => void;
}) {
  if (!error) return null;
  const lines = detailLines(error.details).slice(0, 20);
  return (
    <Banner tone="critical" onDismiss={onDismiss}>
      <BlockStack gap="100">
        <Text as="p" breakWord>
          {error.message}
        </Text>
        {lines.map((line, index) => (
          <Text key={`${index}-${line}`} as="p" variant="bodySm" breakWord>
            {line}
          </Text>
        ))}
      </BlockStack>
    </Banner>
  );
}

export function SiteStatusBadge({ status }: { status: 'draft' | 'published' }) {
  const t = useTranslations('foreverAdmin');
  return (
    <Badge tone={status === 'published' ? 'success' : undefined}>{t(`status.${status}`)}</Badge>
  );
}

export function formatDateTime(value?: string): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

export function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}
