'use client';

import {
  BlockStack,
  Button,
  ColorPicker,
  hexToRgb,
  hsbToHex,
  InlineStack,
  Popover,
  rgbToHsb,
  Text,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { resolveCssColor } from '@/lib/forever/wedding/colors';
import { WEDDING_SAMPLE_SWATCHES } from '@/lib/forever/wedding/sample';

interface Hsb {
  hue: number;
  saturation: number;
  brightness: number;
}

function toHsb(color: string): Hsb {
  const { hue, saturation, brightness } = rgbToHsb(hexToRgb(resolveCssColor(color) ?? '#ffffff'));
  return { hue, saturation, brightness };
}

function Swatch({ color }: { color: string }) {
  return <span aria-hidden="true" className="forever-color-swatch" style={{ background: color }} />;
}

// Nút màu: bấm để mở bảng chọn, không phải gõ mã màu.
export function ColorField({
  label,
  value,
  sampleValue,
  disabled,
  swatches = WEDDING_SAMPLE_SWATCHES,
  onChange,
}: {
  label: string;
  value: string; // '' = chưa đặt, website dùng màu mẫu.
  sampleValue?: string;
  disabled?: boolean;
  swatches?: readonly string[]; // Ô chọn nhanh trong bảng màu.
  onChange: (color: string) => void;
}) {
  const t = useTranslations('foreverAdmin.colors');
  const [open, setOpen] = useState(false);
  // Giữ HSB riêng khi đang chọn: đổi qua lại với mã hex sẽ mất sắc độ ở màu đen/trắng/xám.
  const [hsb, setHsb] = useState<Hsb>(() => toHsb('#ffffff'));
  const shown = value || sampleValue || '';
  const isSample =
    !value || (sampleValue && resolveCssColor(value) === resolveCssColor(sampleValue));

  function toggle() {
    if (!open) setHsb(toHsb(shown || '#ffffff'));
    setOpen((current) => !current);
  }

  return (
    <BlockStack gap="100">
      <Text as="span" variant="bodyMd">
        {label}
      </Text>
      <InlineStack gap="200" blockAlign="center">
        <Popover
          active={open}
          onClose={() => setOpen(false)}
          preferredAlignment="left"
          activator={
            <Button
              disabled={disabled}
              disclosure
              onClick={toggle}
              icon={<Swatch color={shown || 'transparent'} />}
              accessibilityLabel={t('choose', { label })}
            >
              {isSample ? t('sample') : t('custom')}
            </Button>
          }
        >
          <div className="forever-color-popover">
            <BlockStack gap="300">
              <ColorPicker
                color={hsb}
                onChange={(next) => {
                  setHsb(next);
                  onChange(hsbToHex(next).toLowerCase());
                }}
              />
              <div className="forever-color-presets">
                {swatches.map((color, index) => (
                  <button
                    key={color}
                    type="button"
                    className="forever-color-preset"
                    style={{ background: color }}
                    aria-label={t('preset', { n: index + 1 })}
                    aria-pressed={resolveCssColor(shown) === color}
                    onClick={() => {
                      setHsb(toHsb(color));
                      onChange(color);
                    }}
                  />
                ))}
              </div>
            </BlockStack>
          </div>
        </Popover>
        {!isSample && sampleValue ? (
          <Button variant="plain" disabled={disabled} onClick={() => onChange(sampleValue)}>
            {t('reset')}
          </Button>
        ) : null}
      </InlineStack>
    </BlockStack>
  );
}
