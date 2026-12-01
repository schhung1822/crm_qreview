'use client';

import {
  BlockStack,
  Button,
  Card,
  Checkbox,
  DropZone,
  InlineGrid,
  InlineStack,
  RangeSlider,
  Select,
  Text,
  TextField,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { ColorField } from '@/components/forever/wedding/ColorField';
import type { Design, FooterType } from '@/lib/forever/studio/design';
import { defaultPalette } from '@/lib/forever/studio/presets';
import { readImageFile } from './files';

const SWATCHES = [
  '#e54252',
  '#ff7da0',
  '#fb9a86',
  '#f8d9cc',
  '#f7cfda',
  '#69594a',
  '#6b8e23',
  '#3563a8',
  '#272727',
  '#ffffff',
];

export function FrameSettings({
  design,
  onChange,
}: {
  design: Design;
  onChange: (design: Design) => void;
}) {
  const t = useTranslations('foreverStudio.frame');
  const defaults = defaultPalette();
  const { brand, tag, footer, style } = design;
  const setBrand = (next: Partial<Design['brand']>) =>
    onChange({ ...design, brand: { ...brand, ...next } });
  const setFooter = (next: Partial<Design['footer']>) =>
    onChange({ ...design, footer: { ...footer, ...next } });

  function colorField(key: 'soft' | 'bold' | 'accent', index: 0 | 1, label: string) {
    return (
      <ColorField
        key={`${key}-${index}`}
        label={label}
        value={design.palette[key][index]}
        sampleValue={defaults[key][index]}
        swatches={SWATCHES}
        onChange={(color) => {
          const pair: [string, string] = [...design.palette[key]];
          pair[index] = color;
          onChange({ ...design, palette: { ...design.palette, [key]: pair } });
        }}
      />
    );
  }

  // Một dòng "bật/tắt + ô chữ".
  function toggleText(
    label: string,
    checked: boolean,
    onToggle: (value: boolean) => void,
    value: string,
    onText: (value: string) => void,
  ) {
    return (
      <BlockStack gap="100">
        <Checkbox label={label} checked={checked} onChange={onToggle} />
        {checked ? (
          <TextField label={label} labelHidden value={value} onChange={onText} autoComplete="off" />
        ) : null}
      </BlockStack>
    );
  }

  function section(title: string, children: React.ReactNode) {
    return (
      <Card padding="300">
        <BlockStack gap="300">
          <Text as="h3" variant="headingSm">
            {title}
          </Text>
          {children}
        </BlockStack>
      </Card>
    );
  }

  return (
    <BlockStack gap="200">
      {section(
        t('background'),
        <>
          <InlineGrid columns={{ xs: 1, sm: 2 }} gap="200">
            <Select
              label={t('style')}
              options={[
                { label: t('styleSoft'), value: 'soft' },
                { label: t('styleBold'), value: 'bold' },
              ]}
              value={style}
              onChange={(value) => onChange({ ...design, style: value as Design['style'] })}
            />
            <Select
              label={t('size')}
              options={[
                { label: t('sizePortrait'), value: 'portrait' },
                { label: t('sizeSquare'), value: 'square' },
              ]}
              value={design.size}
              onChange={(value) => onChange({ ...design, size: value as Design['size'] })}
            />
          </InlineGrid>
          <InlineGrid columns={2} gap="200">
            {colorField(style, 0, t('color1'))}
            {colorField(style, 1, t('color2'))}
          </InlineGrid>
          <Select
            label={t('direction')}
            options={(['tl', 'tr', 'bl', 'br'] as const).map((value) => ({
              label: t(`directions.${value}`),
              value,
            }))}
            value={design.direction}
            onChange={(value) => onChange({ ...design, direction: value as Design['direction'] })}
          />
          <RangeSlider
            label={t('noise', { n: design.noise })}
            min={0}
            max={100}
            step={5}
            value={design.noise}
            onChange={(value) => onChange({ ...design, noise: Number(value) })}
          />
          <Text as="p" variant="bodySm" tone="subdued">
            {t('accentHelp')}
          </Text>
          <InlineGrid columns={2} gap="200">
            {colorField('accent', 0, t('accent1'))}
            {colorField('accent', 1, t('accent2'))}
          </InlineGrid>
          <InlineStack>
            <Button variant="plain" onClick={() => onChange({ ...design, palette: defaults })}>
              {t('resetColors')}
            </Button>
          </InlineStack>
        </>,
      )}

      {section(
        t('header'),
        <>
          <Checkbox
            label={t('showLogo')}
            checked={brand.showLogo}
            onChange={(showLogo) => setBrand({ showLogo })}
          />
          {brand.showLogo ? (
            <BlockStack gap="200">
              <DropZone
                accept="image/png,image/jpeg,image/webp"
                type="image"
                allowMultiple={false}
                variableHeight
                label={t('uploadLogo')}
                labelHidden
                onDrop={async (_files, accepted) => {
                  if (accepted[0]) setBrand({ logo: await readImageFile(accepted[0], 480, 'image/png') });
                }}
              >
                <div className="forever-dropzone">
                  <Text as="p" variant="bodySm" alignment="center">
                    {t(brand.logo ? 'replaceLogo' : 'uploadLogo')}
                  </Text>
                </div>
              </DropZone>
              {brand.logo ? (
                <InlineStack>
                  <Button variant="plain" onClick={() => setBrand({ logo: undefined })}>
                    {t('defaultLogo')}
                  </Button>
                </InlineStack>
              ) : null}
            </BlockStack>
          ) : null}
          {toggleText(
            t('showName'),
            brand.showName,
            (showName) => setBrand({ showName }),
            brand.name,
            (name) => setBrand({ name }),
          )}
          {brand.logo ? null : (
            <Text as="p" variant="bodySm" tone="subdued">
              {t('showNameHelp')}
            </Text>
          )}
          {toggleText(
            t('showTag'),
            tag.show,
            (show) => onChange({ ...design, tag: { ...tag, show } }),
            tag.text,
            (text) => onChange({ ...design, tag: { ...tag, text } }),
          )}
        </>,
      )}

      {section(
        t('footer'),
        <>
          <Select
            label={t('footerType')}
            options={(['link', 'cta', 'none'] as const).map((value) => ({
              label: t(`footerTypes.${value}`),
              value,
            }))}
            value={footer.type}
            onChange={(value) => setFooter({ type: value as FooterType })}
          />
          {footer.type === 'link' ? (
            <>
              {toggleText(
                t('showCaption'),
                footer.showCaption,
                (showCaption) => setFooter({ showCaption }),
                footer.caption,
                (caption) => setFooter({ caption }),
              )}
              {toggleText(
                t('showWebsite'),
                footer.showWebsite,
                (showWebsite) => setFooter({ showWebsite }),
                footer.website,
                (website) => setFooter({ website }),
              )}
            </>
          ) : null}
          {footer.type === 'cta' ? (
            <>
              {toggleText(
                t('showCta'),
                footer.showCta,
                (showCta) => setFooter({ showCta }),
                footer.ctaText,
                (ctaText) => setFooter({ ctaText }),
              )}
              <Checkbox
                label={t('showContact')}
                checked={footer.showContact}
                onChange={(showContact) => setFooter({ showContact })}
              />
              {footer.showContact ? (
                <InlineGrid columns={2} gap="200">
                  <TextField
                    label={t('contactLabel')}
                    value={footer.contactLabel}
                    onChange={(contactLabel) => setFooter({ contactLabel })}
                    autoComplete="off"
                  />
                  <TextField
                    label={t('contactValue')}
                    value={footer.contactValue}
                    onChange={(contactValue) => setFooter({ contactValue })}
                    autoComplete="off"
                  />
                </InlineGrid>
              ) : null}
            </>
          ) : null}
        </>,
      )}
    </BlockStack>
  );
}
