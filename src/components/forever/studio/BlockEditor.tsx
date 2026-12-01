'use client';

import {
  ActionList,
  BlockStack,
  Button,
  Card,
  Checkbox,
  DropZone,
  InlineStack,
  Popover,
  Select,
  Text,
  TextField,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardIcon,
  DeleteIcon,
  PlusIcon,
} from '@/components/icons';
import {
  BLOCK_TYPES,
  MAX_BLOCKS,
  MAX_ITEMS,
  MAX_SHOWCASE_IMAGES,
  type Block,
} from '@/lib/forever/studio/design';
import { createBlock, newBlockId } from '@/lib/forever/studio/presets';
import { readImageFile } from './files';

type Item = { title: string; desc: string };

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [entry] = next.splice(from, 1);
  next.splice(to, 0, entry);
  return next;
}

// Cụm nút sắp xếp / xóa dùng cho cả thành phần lẫn từng mục bên trong.
function RowActions({
  label,
  index,
  count,
  onMove,
  onRemove,
  onDuplicate,
}: {
  label: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  onDuplicate?: () => void;
}) {
  const t = useTranslations('foreverStudio.blocks');
  return (
    <InlineStack gap="050" wrap={false}>
      <Button
        variant="tertiary"
        icon={ChevronUpIcon}
        disabled={index === 0}
        accessibilityLabel={t('moveUp', { name: label })}
        onClick={() => onMove(index - 1)}
      />
      <Button
        variant="tertiary"
        icon={ChevronDownIcon}
        disabled={index === count - 1}
        accessibilityLabel={t('moveDown', { name: label })}
        onClick={() => onMove(index + 1)}
      />
      {onDuplicate ? (
        <Button
          variant="tertiary"
          icon={ClipboardIcon}
          disabled={count >= MAX_BLOCKS}
          accessibilityLabel={t('duplicate', { name: label })}
          onClick={onDuplicate}
        />
      ) : null}
      <Button
        variant="tertiary"
        tone="critical"
        icon={DeleteIcon}
        accessibilityLabel={t('remove', { name: label })}
        onClick={onRemove}
      />
    </InlineStack>
  );
}

function ItemsEditor({ items, onChange }: { items: Item[]; onChange: (items: Item[]) => void }) {
  const t = useTranslations('foreverStudio.blocks');
  const patch = (index: number, next: Partial<Item>) =>
    onChange(items.map((item, at) => (at === index ? { ...item, ...next } : item)));
  return (
    <BlockStack gap="300">
      {items.map((item, index) => (
        <div key={index} className="forever-studio-item">
          <BlockStack gap="150">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="span" variant="bodySm" tone="subdued">
                {t('itemN', { n: index + 1 })}
              </Text>
              <RowActions
                label={t('itemN', { n: index + 1 })}
                index={index}
                count={items.length}
                onMove={(to) => onChange(move(items, index, to))}
                onRemove={() => onChange(items.filter((_, at) => at !== index))}
              />
            </InlineStack>
            <TextField
              label={t('itemTitle')}
              value={item.title}
              onChange={(title) => patch(index, { title })}
              autoComplete="off"
            />
            <TextField
              label={t('itemDesc')}
              value={item.desc}
              onChange={(desc) => patch(index, { desc })}
              multiline={1}
              autoComplete="off"
            />
          </BlockStack>
        </div>
      ))}
      <InlineStack>
        <Button
          icon={PlusIcon}
          disabled={items.length >= MAX_ITEMS}
          onClick={() => onChange([...items, { title: t('newItem'), desc: '' }])}
        >
          {t('addItem')}
        </Button>
      </InlineStack>
    </BlockStack>
  );
}

function BlockFields({ block, onChange }: { block: Block; onChange: (block: Block) => void }) {
  const t = useTranslations('foreverStudio.blocks');
  const [reading, setReading] = useState(false);

  switch (block.type) {
    case 'heading':
      return (
        <BlockStack gap="200">
          <TextField
            label={t('headingText')}
            value={block.text}
            onChange={(text) => onChange({ ...block, text })}
            multiline={1}
            autoComplete="off"
          />
          <TextField
            label={t('headingHighlight')}
            value={block.highlight}
            onChange={(highlight) => onChange({ ...block, highlight })}
            multiline={1}
            autoComplete="off"
          />
          <Checkbox
            label={t('headingNewline')}
            checked={block.newline}
            onChange={(newline) => onChange({ ...block, newline })}
          />
          <Select
            label={t('headingSize')}
            options={[
              { label: t('sizeLarge'), value: 'large' },
              { label: t('sizeMedium'), value: 'medium' },
            ]}
            value={block.size}
            onChange={(size) => onChange({ ...block, size: size as 'large' | 'medium' })}
          />
        </BlockStack>
      );
    case 'text':
    case 'callout':
      return (
        <TextField
          label={t('content')}
          value={block.text}
          onChange={(text) => onChange({ ...block, text })}
          multiline={3}
          autoComplete="off"
          helpText={block.type === 'callout' ? t('boldHelp') : undefined}
        />
      );
    case 'cards':
    case 'grid':
      return <ItemsEditor items={block.items} onChange={(items) => onChange({ ...block, items })} />;
    case 'list':
      return (
        <BlockStack gap="300">
          <Select
            label={t('marker')}
            options={[
              { label: t('markerNumber'), value: 'number' },
              { label: t('markerLetter'), value: 'letter' },
            ]}
            value={block.marker}
            onChange={(marker) => onChange({ ...block, marker: marker as 'number' | 'letter' })}
          />
          <ItemsEditor items={block.items} onChange={(items) => onChange({ ...block, items })} />
        </BlockStack>
      );
    case 'stat':
      return (
        <BlockStack gap="200">
          <TextField
            label={t('statValue')}
            value={block.value}
            onChange={(value) => onChange({ ...block, value })}
            maxLength={12}
            autoComplete="off"
            helpText={t('statHelp')}
          />
          <TextField
            label={t('statLabel')}
            value={block.label}
            onChange={(label) => onChange({ ...block, label })}
            multiline={2}
            autoComplete="off"
          />
        </BlockStack>
      );
    case 'coupon':
      return (
        <BlockStack gap="200">
          <TextField
            label={t('couponLabel')}
            value={block.label}
            onChange={(label) => onChange({ ...block, label })}
            autoComplete="off"
          />
          <TextField
            label={t('couponCode')}
            value={block.code}
            onChange={(code) => onChange({ ...block, code })}
            autoComplete="off"
          />
          <TextField
            label={t('couponNote')}
            value={block.note}
            onChange={(note) => onChange({ ...block, note })}
            autoComplete="off"
          />
        </BlockStack>
      );
    case 'images':
      return (
        <BlockStack gap="200">
          <Text as="p" variant="bodySm" tone="subdued">
            {t('imagesHelp', { max: MAX_SHOWCASE_IMAGES })}
          </Text>
          <InlineStack gap="200">
            {block.images.map((source, index) => (
              <BlockStack key={index} gap="100" inlineAlign="center">
                {/* Ảnh người dùng chọn từ máy (data URL) nên không dùng next/image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="forever-asset-thumb"
                  src={source}
                  alt={t('imageN', { n: index + 1 })}
                />
                <Button
                  variant="plain"
                  tone="critical"
                  accessibilityLabel={t('remove', { name: t('imageN', { n: index + 1 }) })}
                  onClick={() =>
                    onChange({ ...block, images: block.images.filter((_, at) => at !== index) })
                  }
                >
                  {t('removeImage')}
                </Button>
              </BlockStack>
            ))}
          </InlineStack>
          {block.images.length < MAX_SHOWCASE_IMAGES ? (
            <DropZone
              accept="image/png,image/jpeg,image/webp"
              type="image"
              variableHeight
              disabled={reading}
              label={t('chooseImages')}
              labelHidden
              onDrop={async (_files, accepted) => {
                setReading(true);
                try {
                  const room = MAX_SHOWCASE_IMAGES - block.images.length;
                  const added = await Promise.all(
                    accepted.slice(0, room).map((file) => readImageFile(file, 1200, 'image/webp')),
                  );
                  onChange({ ...block, images: [...block.images, ...added] });
                } finally {
                  setReading(false);
                }
              }}
            >
              <div className="forever-dropzone">
                <Text as="p" variant="bodySm" alignment="center">
                  {t('chooseImages')}
                </Text>
              </div>
            </DropZone>
          ) : null}
        </BlockStack>
      );
  }
}

export function BlockEditor({
  blocks,
  onChange,
}: {
  blocks: Block[];
  onChange: (blocks: Block[]) => void;
}) {
  const t = useTranslations('foreverStudio.blocks');
  const [openId, setOpenId] = useState('');
  const [adding, setAdding] = useState(false);

  function add(block: Block) {
    onChange([...blocks, block]);
    setOpenId(block.id);
    setAdding(false);
  }

  return (
    <BlockStack gap="200">
      {blocks.map((block, index) => {
        const open = openId === block.id;
        const name = t(`types.${block.type}`);
        return (
          <Card key={block.id} padding="300">
            <BlockStack gap="300">
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <Button
                  variant="plain"
                  disclosure={open ? 'up' : 'down'}
                  ariaExpanded={open}
                  onClick={() => setOpenId(open ? '' : block.id)}
                >
                  {name}
                </Button>
                <RowActions
                  label={name}
                  index={index}
                  count={blocks.length}
                  onMove={(to) => onChange(move(blocks, index, to))}
                  onRemove={() => onChange(blocks.filter((item) => item.id !== block.id))}
                  onDuplicate={
                    block.type === 'images'
                      ? undefined
                      : () => {
                          const copy = { ...structuredClone(block), id: newBlockId() };
                          onChange([
                            ...blocks.slice(0, index + 1),
                            copy,
                            ...blocks.slice(index + 1),
                          ]);
                          setOpenId(copy.id);
                        }
                  }
                />
              </InlineStack>
              {open ? (
                <BlockFields
                  block={block}
                  onChange={(next) =>
                    onChange(blocks.map((item) => (item.id === next.id ? next : item)))
                  }
                />
              ) : null}
            </BlockStack>
          </Card>
        );
      })}

      <Popover
        active={adding}
        onClose={() => setAdding(false)}
        activator={
          <Button
            fullWidth
            icon={PlusIcon}
            disclosure
            disabled={blocks.length >= MAX_BLOCKS}
            onClick={() => setAdding((value) => !value)}
          >
            {t('add')}
          </Button>
        }
      >
        <ActionList
          actionRole="menuitem"
          items={BLOCK_TYPES.map((type) => ({
            content: t(`types.${type}`),
            helpText: t(`descriptions.${type}`),
            // Chỉ cần một khối ảnh vì nó luôn nằm ở đáy khung.
            disabled: type === 'images' && blocks.some((block) => block.type === 'images'),
            onAction: () => add(createBlock(type)),
          }))}
        />
      </Popover>
    </BlockStack>
  );
}
