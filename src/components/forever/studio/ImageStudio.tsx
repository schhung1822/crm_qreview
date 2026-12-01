'use client';

import {
  Banner,
  BlockStack,
  Button,
  ButtonGroup,
  InlineGrid,
  InlineStack,
  Modal,
  Text,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DesignSchema,
  EXPORT_SCALE,
  exportDimensions,
  SIZES,
  type Design,
} from '@/lib/forever/studio/design';
import { createNoiseTile } from '@/lib/forever/studio/noise';
import {
  createDesign,
  findPlaceholders,
  PRESET_IDS,
  upgradeOldDraft,
  type PresetId,
} from '@/lib/forever/studio/presets';
import { renderDesign, type RenderAssets, type RenderResult } from '@/lib/forever/studio/render';
import { BlockEditor } from './BlockEditor';
import { loadImage } from './files';
import { FrameSettings } from './FrameSettings';

const STORAGE_KEY = 'forever-studio-design-v2';
const OLD_STORAGE_KEY = 'forever-studio-design-v1';
const MAX_UPLOAD_BYTES = 3.8 * 1024 * 1024;
const TABS = ['presets', 'content', 'frame'] as const;

function readDraft(key: string): Design | null {
  try {
    const parsed = DesignSchema.safeParse(JSON.parse(window.localStorage.getItem(key) ?? 'null'));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function readSavedDesign(): Design | null {
  const current = readDraft(STORAGE_KEY);
  if (current) return current;
  const old = readDraft(OLD_STORAGE_KEY);
  return old ? upgradeOldDraft(old) : null;
}

// Bản nháp không kèm ảnh khối trưng bày vì dung lượng quá lớn cho localStorage.
function saveDesign(design: Design) {
  try {
    const blocks = design.blocks.map((block) =>
      block.type === 'images' ? { ...block, images: [] } : block,
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...design, blocks }));
  } catch {
    // Hết chỗ hoặc bị chặn: vẫn làm việc được, chỉ không lưu nháp.
  }
}

// Tải font Inter của app và ảnh dùng trong thiết kế trước khi vẽ.
function useStudioAssets(design: Design, defaultLogoUrl: string) {
  const [fontFamily, setFontFamily] = useState('');
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [images, setImages] = useState(new Map<string, HTMLImageElement>());
  const noiseTile = useMemo(() => createNoiseTile(), []);

  useEffect(() => {
    let active = true;
    const family =
      getComputedStyle(document.documentElement).getPropertyValue('--font-inter').trim() ||
      'Inter, sans-serif';
    // Chữ mẫu có dấu để trình duyệt tải đúng bộ glyph tiếng Việt.
    Promise.all([400, 700, 800].map((weight) => document.fonts.load(`${weight} 40px ${family}`, 'Cưới thiệp')))
      .catch(() => {})
      .finally(() => {
        if (active) setFontFamily(family);
      });
    return () => {
      active = false;
    };
  }, []);

  const logoSource = design.brand.logo || defaultLogoUrl;
  useEffect(() => {
    let active = true;
    void loadImage(logoSource).then((image) => {
      if (active) setLogo(image);
    });
    return () => {
      active = false;
    };
  }, [logoSource]);

  const sources = design.blocks.flatMap((block) => (block.type === 'images' ? block.images : []));
  const sourceKey = sources.join('|');
  useEffect(() => {
    let active = true;
    void Promise.all(
      sourceKey.split('|').filter(Boolean).map(async (source) => [source, await loadImage(source)] as const),
    ).then((entries) => {
      if (!active) return;
      setImages(new Map(entries.filter((entry): entry is [string, HTMLImageElement] => entry[1] !== null)));
    });
    return () => {
      active = false;
    };
  }, [sourceKey]);

  const assets = useMemo<RenderAssets | null>(
    () => (fontFamily ? { fontFamily, logo: logo ?? undefined, images, noiseTile } : null),
    [fontFamily, logo, images, noiseTile],
  );
  return { assets, hasLogo: logo !== null };
}

function drawExport(design: Design, assets: RenderAssets): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const { width, height } = exportDimensions(design.size);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.scale(EXPORT_SCALE, EXPORT_SCALE);
  renderDesign(context, design, assets);
  return canvas;
}

function fileName(design: Design): string {
  const heading = design.blocks.find((block) => block.type === 'heading');
  return heading?.type === 'heading' ? `forever ${heading.text}`.slice(0, 80) : 'forever';
}

export function ImageStudio({
  brandName,
  defaultLogoUrl,
  darkLogoUrl = defaultLogoUrl,
  onClose,
  onUse,
}: {
  brandName: string;
  defaultLogoUrl: string;
  darkLogoUrl?: string;
  onClose: () => void;
  onUse: (url: string) => void;
}) {
  const t = useTranslations('foreverStudio');
  const [saved] = useState(readSavedDesign);
  const [design, setDesign] = useState<Design>(() => saved ?? createDesign('timeline', brandName));
  // Có nội dung tự soạn thì phải hỏi trước khi thay bằng mẫu khác.
  const [edited, setEdited] = useState(saved !== null);
  const [pendingPreset, setPendingPreset] = useState<PresetId | null>(null);
  const [tab, setTab] = useState(0);
  const [result, setResult] = useState<RenderResult>({ contentScale: 1, overflow: false });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [confirmPlaceholders, setConfirmPlaceholders] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { assets, hasLogo } = useStudioAssets(
    design,
    design.style === 'bold' ? darkLogoUrl : defaultLogoUrl,
  );
  const { width, height } = SIZES[design.size];
  const placeholders = useMemo(() => findPlaceholders(design), [design]);
  const emptyShowcase = design.blocks.some(
    (block) => block.type === 'images' && !block.images.length,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !assets) return;
    const frame = requestAnimationFrame(() => {
      const context = canvas.getContext('2d');
      if (context) setResult(renderDesign(context, design, assets));
    });
    return () => cancelAnimationFrame(frame);
    // `tab` không đổi hình vẽ nhưng modal có thể gắn lại canvas khi bố cục thay đổi.
  }, [design, assets, tab]);

  useEffect(() => {
    const timer = setTimeout(() => saveDesign(design), 400);
    return () => clearTimeout(timer);
  }, [design]);

  function change(next: Design) {
    setDesign(next);
    setEdited(true);
    setError('');
    setConfirmPlaceholders(false);
  }

  function applyPreset(id: PresetId) {
    setDesign(createDesign(id, brandName, design));
    setEdited(false);
    setPendingPreset(null);
    setConfirmPlaceholders(false);
    setTab(TABS.indexOf('content'));
  }

  function download() {
    if (!assets) return;
    drawExport(design, assets).toBlob((blob) => {
      if (!blob) {
        setError(t('exportError'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `forever-${Date.now()}.png`;
      link.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  }

  async function publishImage(ignorePlaceholders = false) {
    if (!assets) return;
    if (placeholders.length && !ignorePlaceholders) {
      setConfirmPlaceholders(true);
      return;
    }
    setConfirmPlaceholders(false);
    setUploading(true);
    setError('');
    try {
      const canvas = drawExport(design, assets);
      // Giảm dần chất lượng cho tới khi đủ nhẹ để mạng xã hội nhận.
      const dataUri = [0.94, 0.9, 0.85, 0.78]
        .map((quality) => () => canvas.toDataURL('image/jpeg', quality))
        .reduce<string>(
          (chosen, encode) =>
            chosen && (chosen.length * 3) / 4 <= MAX_UPLOAD_BYTES ? chosen : encode(),
          '',
        );
      const response = await fetch('/api/forever/studio/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUri, name: fileName(design) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || t('uploadError'));
        return;
      }
      onUse(data.url);
    } catch {
      setError(t('uploadError'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <Modal
      open
      size="fullScreen"
      onClose={onClose}
      title={t('title')}
      primaryAction={{
        content: t('use'),
        onAction: () => void publishImage(),
        loading: uploading,
        disabled: !assets,
      }}
      secondaryActions={[
        { content: t('download'), onAction: download, disabled: !assets },
        { content: t('close'), onAction: onClose },
      ]}
    >
      <Modal.Section>
        <InlineGrid columns={{ xs: 1, md: 2 }} gap="400" alignItems="start">
          <div className="forever-studio-preview">
            <BlockStack gap="200">
              {error ? <Banner tone="critical">{error}</Banner> : null}
              {confirmPlaceholders ? (
                <Banner
                  tone="warning"
                  action={{ content: t('useAnyway'), onAction: () => void publishImage(true) }}
                >
                  {t('placeholderConfirm')}
                </Banner>
              ) : null}
              <canvas
                ref={canvasRef}
                className="forever-studio-canvas"
                width={width}
                height={height}
                role="img"
                aria-label={t('previewLabel')}
              />
              {!assets ? (
                <Text as="p" tone="subdued" alignment="center">
                  {t('loading')}
                </Text>
              ) : null}
              {result.overflow ? <Banner tone="critical">{t('overflow')}</Banner> : null}
              {!result.overflow && result.contentScale < 0.82 ? (
                <Banner tone="warning">{t('shrunk')}</Banner>
              ) : null}
              {placeholders.length ? (
                <Banner tone="warning">
                  {t('placeholders', { list: placeholders.join(', ') })}
                </Banner>
              ) : null}
              {design.brand.showLogo && !hasLogo ? (
                <Banner tone="info">{t('noLogo')}</Banner>
              ) : null}
              {emptyShowcase ? <Banner tone="info">{t('noImages')}</Banner> : null}
            </BlockStack>
          </div>

          <BlockStack gap="300">
            {/* Dùng nhóm nút thay Tabs: Tabs tự gom tab vào menu phụ khi cột hẹp. */}
            <ButtonGroup variant="segmented" fullWidth>
              {TABS.map((id, index) => (
                <Button key={id} pressed={tab === index} onClick={() => setTab(index)}>
                  {t(`tabs.${id}`)}
                </Button>
              ))}
            </ButtonGroup>
            {TABS[tab] === 'presets' ? (
              <BlockStack gap="200">
                {pendingPreset ? (
                  <Banner
                    tone="warning"
                    action={{ content: t('replace'), onAction: () => applyPreset(pendingPreset) }}
                    secondaryAction={{ content: t('keep'), onAction: () => setPendingPreset(null) }}
                  >
                    {t('replaceConfirm', { name: t(`presets.${pendingPreset}.name`) })}
                  </Banner>
                ) : (
                  <Text as="p" tone="subdued">
                    {t('presetHint')}
                  </Text>
                )}
                <InlineGrid columns={{ xs: 1, sm: 2 }} gap="200">
                  {PRESET_IDS.map((id) => (
                    <BlockStack key={id} gap="100">
                      <Button
                        fullWidth
                        size="large"
                        textAlign="left"
                        onClick={() => (edited ? setPendingPreset(id) : applyPreset(id))}
                      >
                        {t(`presets.${id}.name`)}
                      </Button>
                      <Text as="p" variant="bodySm" tone="subdued">
                        {t(`presets.${id}.description`)}
                      </Text>
                    </BlockStack>
                  ))}
                </InlineGrid>
              </BlockStack>
            ) : null}
            {TABS[tab] === 'content' ? (
              <BlockEditor
                blocks={design.blocks}
                onChange={(blocks) => change({ ...design, blocks })}
              />
            ) : null}
            {TABS[tab] === 'frame' ? <FrameSettings design={design} onChange={change} /> : null}
            <InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                {t('draftHint')}
              </Text>
            </InlineStack>
          </BlockStack>
        </InlineGrid>
      </Modal.Section>
    </Modal>
  );
}
