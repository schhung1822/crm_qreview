'use client';

import { BlockStack, Button, Card, InlineGrid, InlineStack, Text, TextField } from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { DeleteIcon, PlusIcon } from '@/components/icons';
import { getPath, setPath, type JsonObject } from '@/lib/forever/wedding/content';
import {
  WEDDING_SAMPLE_CONTENT,
  WEDDING_SAMPLE_EVENT_LABELS,
  WEDDING_SAMPLE_SWATCHES,
  withSampleEventLabels,
} from '@/lib/forever/wedding/sample';
import { ColorField } from './ColorField';

interface FieldProps {
  path: string;
  label: string;
  multiline?: number;
  lines?: boolean; // Lưu thành mảng, mỗi dòng một phần tử.
  required?: boolean;
  help?: string;
  placeholder?: string;
  suggestion?: string; // Hiển thị khi chưa có giá trị.
  prepare?: (draft: JsonObject) => JsonObject; // Chạy trước khi ghi giá trị mới.
}

const SIDE_TEXT_FIELDS = ['fullName', 'shortName', 'address', 'mapUrl'] as const;
const HOME_FIELDS = [
  'heroTitle',
  'heroSubtitle',
  'windowText',
  'sectionTitle',
  'message',
  'viewMore',
] as const;
const CARD_COLORS = ['card', 'giftCard', 'accent', 'flowerOuter', 'flowerInner'] as const;
const MAX_THEME_COLORS = 8;

function sampleText(path: string): string | undefined {
  const value = getPath(WEDDING_SAMPLE_CONTENT, path);
  return typeof value === 'string' ? value : undefined;
}

export function ContentForm({
  draft,
  disabled,
  onChange,
}: {
  draft: JsonObject;
  disabled: boolean;
  onChange: (next: JsonObject) => void;
}) {
  const t = useTranslations('foreverAdmin.wedding');

  function field({
    path,
    label,
    multiline,
    lines,
    required,
    help,
    placeholder,
    suggestion,
    prepare,
  }: FieldProps) {
    const raw = getPath(draft, path);
    const isLineList = Array.isArray(raw) && raw.every((item) => typeof item === 'string');
    const asLines = lines || isLineList;
    // Dạng dữ liệu form không hiểu được thì khóa lại, tránh ghi đè sai (sửa ở tab Nâng cao).
    const unsupported = typeof raw === 'object' && raw !== null && !isLineList;
    const value = unsupported
      ? JSON.stringify(raw)
      : Array.isArray(raw)
        ? raw.join('\n')
        : raw === undefined || raw === null
          ? (suggestion ?? '')
          : String(raw);
    return (
      <TextField
        key={path}
        label={label}
        value={value}
        onChange={(next) =>
          onChange(
            setPath(prepare ? prepare(draft) : draft, path, asLines ? next.split('\n') : next),
          )
        }
        placeholder={placeholder ?? sampleText(path)}
        multiline={asLines ? (multiline ?? 3) : multiline}
        autoComplete="off"
        disabled={disabled || unsupported}
        requiredIndicator={required}
        helpText={unsupported ? t('editInAdvanced') : help}
      />
    );
  }

  function colorField(path: string, label: string) {
    const raw = getPath(draft, path);
    return (
      <ColorField
        key={path}
        label={label}
        value={typeof raw === 'string' ? raw : ''}
        sampleValue={sampleText(path)}
        disabled={disabled}
        onChange={(color) => onChange(setPath(draft, path, color))}
      />
    );
  }

  // Danh sách màu nền trang chủ: 1–8 màu, màu đầu là mặc định.
  function themeColorFields() {
    const raw = getPath(draft, 'theme.colors');
    const sample = getPath(WEDDING_SAMPLE_CONTENT, 'theme.colors') as string[];
    const colors = Array.isArray(raw)
      ? raw.filter((item): item is string => typeof item === 'string')
      : sample;
    const write = (next: string[]) => onChange(setPath(draft, 'theme.colors', next));
    return (
      <BlockStack gap="300">
        <BlockStack gap="100">
          <Text as="h3" variant="headingXs">
            {t('fields.themeColors')}
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            {t('help.themeColors')}
          </Text>
        </BlockStack>
        <InlineStack gap="400" blockAlign="end">
          {colors.map((color, index) => (
            <InlineStack key={index} gap="100" blockAlign="end" wrap={false}>
              <ColorField
                label={index === 0 ? t('defaultColor') : t('colorN', { n: index + 1 })}
                value={color}
                sampleValue={sample[index]}
                disabled={disabled}
                onChange={(next) =>
                  write(colors.map((item, at) => (at === index ? next : item)))
                }
              />
              {colors.length > 1 ? (
                <Button
                  variant="tertiary"
                  icon={DeleteIcon}
                  disabled={disabled}
                  accessibilityLabel={t('removeColor', { n: index + 1 })}
                  onClick={() => write(colors.filter((_, at) => at !== index))}
                />
              ) : null}
            </InlineStack>
          ))}
          <Button
            icon={PlusIcon}
            disabled={disabled || colors.length >= MAX_THEME_COLORS}
            onClick={() =>
              write([...colors, WEDDING_SAMPLE_SWATCHES[colors.length % WEDDING_SAMPLE_SWATCHES.length]])
            }
          >
            {t('addColor')}
          </Button>
        </InlineStack>
      </BlockStack>
    );
  }

  // `events` luôn có đúng 2 mốc.
  // Mốc chung có sẵn chữ gợi ý; mốc riêng từng bên là tùy chọn nên chỉ hiện làm chữ mờ.
  function eventFields(base: string, shared = false) {
    return [0, 1].map((index) => (
      <InlineGrid key={`${base}-${index}`} columns={{ xs: 1, sm: 2 }} gap="300">
        {field({
          path: `${base}.${index}.label`,
          label: t('eventLabel', { n: index + 1 }),
          suggestion: shared ? WEDDING_SAMPLE_EVENT_LABELS[index] : undefined,
          placeholder: WEDDING_SAMPLE_EVENT_LABELS[index],
        })}
        {field({
          path: `${base}.${index}.time`,
          label: t('eventTime', { n: index + 1 }),
          placeholder: t(`placeholders.time${index + 1}`),
          prepare: shared ? withSampleEventLabels : undefined,
        })}
      </InlineGrid>
    ));
  }

  function section(title: string, children: React.ReactNode, help?: string) {
    return (
      <Card>
        <BlockStack gap="300">
          <BlockStack gap="100">
            <Text as="h2" variant="headingSm">
              {title}
            </Text>
            {help ? (
              <Text as="p" variant="bodySm" tone="subdued">
                {help}
              </Text>
            ) : null}
          </BlockStack>
          {children}
        </BlockStack>
      </Card>
    );
  }

  return (
    <BlockStack gap="300">
      {section(
        t('sections.meta'),
        <>
          {field({ path: 'meta.title', label: t('fields.metaTitle'), help: t('help.metaTitle') })}
          {field({ path: 'meta.description', label: t('fields.metaDescription'), multiline: 2 })}
        </>,
      )}

      {section(t('sections.events'), <>{eventFields('events', true)}</>, t('help.events'))}

      <InlineGrid columns={{ xs: 1, lg: 2 }} gap="300">
        {(['groom', 'bride'] as const).map((side) => (
          <div key={side}>
            {section(
              t(`sections.${side}`),
              <>
                {SIDE_TEXT_FIELDS.map((key) =>
                  field({
                    path: `${side}.${key}`,
                    label: t(`fields.${key}`),
                    required: true,
                    help: key === 'mapUrl' ? t('help.mapUrl') : undefined,
                    placeholder: t(`placeholders.${side}.${key}`),
                  }),
                )}
                {field({
                  path: `${side}.gift.accountName`,
                  label: t('fields.accountName'),
                  help: t('help.accountName'),
                })}
                {colorField(`${side}.nameColor`, t('fields.nameColor'))}
                <Text as="h3" variant="headingXs">
                  {t('sideEvents')}
                </Text>
                {eventFields(`${side}.events`)}
              </>,
            )}
          </div>
        ))}
      </InlineGrid>

      {section(
        t('sections.home'),
        <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
          {HOME_FIELDS.map((key) =>
            field({
              path: `home.${key}`,
              label: t(`fields.${key}`),
              multiline: key === 'message' ? 3 : undefined,
            }),
          )}
        </InlineGrid>,
        t('help.defaults'),
      )}

      {section(
        t('sections.invitation'),
        <>
          {field({ path: 'invitation.title', label: t('fields.invitationTitle') })}
          {field({
            path: 'invitation.giftMessage',
            label: t('fields.giftMessage'),
            lines: true,
            help: t('help.giftMessage'),
          })}
          {field({ path: 'invitation.thankYou', label: t('fields.thankYou') })}
          {field({ path: 'invitation.scrollHint', label: t('fields.scrollHint') })}
          <InlineGrid columns={{ xs: 2, md: 3 }} gap="300">
            {CARD_COLORS.map((key) => colorField(`invitation.colors.${key}`, t(`fields.${key}`)))}
          </InlineGrid>
        </>,
        t('help.defaults'),
      )}

      {section(
        t('sections.style'),
        <>
          {themeColorFields()}
          {field({ path: 'music.volume', label: t('fields.volume'), help: t('help.volume') })}
        </>,
      )}
    </BlockStack>
  );
}
