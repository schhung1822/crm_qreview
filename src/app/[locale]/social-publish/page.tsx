'use client';

import {
  Banner,
  BlockStack,
  Button,
  Card,
  Checkbox,
  InlineGrid,
  InlineStack,
  Page,
  Select,
  Text,
  TextField,
} from '@shopify/polaris';
import { useLocale, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useBrand } from '@/components/BrandProvider';
import { ImageIcon } from '@/components/icons';
import { ProviderLogo } from '@/components/provider-logos';
import { SocialImageProcessingFields } from '@/components/SocialImageProcessingFields';
import { SocialPostTypeSelect } from '@/components/SocialPostTypeSelect';
import { SocialTextOverlayFields } from '@/components/SocialTextOverlayFields';
import { useSocialImageTextCopy } from '@/components/use-social-image-text-copy';
import { BRAND_CONFIG, DEFAULT_BRAND } from '@/lib/brands';
import type { SocialProvider } from '@/lib/connection-providers';
import type { SocialMediaType } from '@/lib/social-publishing';
import {
  DEFAULT_SOCIAL_POST_TYPE,
  socialPostTypeOf,
  type SocialPostType,
} from '@/lib/social-publishing/post-type';
import {
  ALL_SOCIAL_COMPOSER_TYPES,
  composerTypeMediaType,
  storedSocialComposerType,
  type SocialComposerType,
} from '@/lib/social-publishing/composer';
import {
  SOCIAL_IMAGE_TEXT_COMPOSER_TYPE,
  SOCIAL_IMAGE_TEXT_MAX_LENGTH,
  SOCIAL_IMAGE_TEXT_MODE,
  type SocialImageProcessingMode,
} from '@/lib/social-publishing/image-overlay';
import { useSearchParams } from 'next/navigation';

// Chỉ tải xưởng ảnh khi mở (và chỉ chạy ở trình duyệt vì dùng canvas).
const ImageStudio = dynamic(
  () => import('@/components/forever/studio/ImageStudio').then((module) => module.ImageStudio),
  { ssr: false },
);

interface SocialConnection {
  id: string;
  provider: SocialProvider;
  label: string;
  kind: 'social';
  status: 'active' | 'error';
}

interface DraftSummary {
  id: string;
  title: string;
}

interface PublishResultItem {
  connectionId: string;
  provider: SocialProvider;
  label: string;
  ok: boolean;
  result?: {
    id: string;
    url?: string;
    status: 'published' | 'processing';
    message?: string;
    affiliateComments?: { total: number; posted: number; errors: string[] };
  };
  error?: string;
}

const PLATFORM_NAMES: Record<SocialProvider, string> = {
  facebook: 'Facebook Fanpage',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  threads: 'Threads',
  youtube: 'YouTube',
};

const CAPABILITIES: Record<SocialProvider, SocialMediaType[]> = {
  facebook: ['text', 'image', 'video'],
  instagram: ['image', 'video'],
  tiktok: ['image', 'video'],
  threads: ['text', 'image', 'video'],
  youtube: ['video'],
};

const MEDIA_LABEL: Record<SocialMediaType, string> = {
  text: 'Bài viết',
  image: 'Hình ảnh',
  video: 'Short clip / video',
};

function parseMediaUrls(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[\n,]+/)
        .map((url) => url.trim())
        .filter(Boolean),
    ),
  );
}

// Mỗi DÒNG là một link affiliate = một comment. Không tách theo dấu phẩy vì link affiliate
// thường có dấu phẩy trong tham số tracking.
function parseAffiliateLinks(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  );
}

function markdownToCaption(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default function SocialPublishPage() {
  const locale = useLocale();
  const t = useTranslations('brandPages');
  const tStudio = useTranslations('foreverStudio.publish');
  const brand = useBrand();
  const brandConfig = BRAND_CONFIG[brand];
  // Kho bài viết đã lưu là nội dung của Qreview nên thương hiệu khác không nạp được.
  const isDefaultBrand = brand === DEFAULT_BRAND;
  const imageTextCopy = useSocialImageTextCopy();
  const searchParams = useSearchParams();
  const [connections, setConnections] = useState<SocialConnection[] | null>(null);
  const [selectedConnectionIds, setSelectedConnectionIds] = useState<string[]>([]);
  const [reviewPostIds, setReviewPostIds] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [draftId, setDraftId] = useState('');
  const [composerType, setComposerType] = useState<SocialComposerType>('text');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [imageOverlayText, setImageOverlayText] = useState('');
  const [imageProcessingEnabled, setImageProcessingEnabled] = useState(true);
  const [imageCropSquare, setImageCropSquare] = useState(true);
  const [imageScale, setImageScale] = useState(1.1);
  const [imageBarHeight, setImageBarHeight] = useState(10);
  const [imageShowLogo, setImageShowLogo] = useState(true);
  const [imageLogoUrl, setImageLogoUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [articleSource, setArticleSource] = useState('');
  const [postType, setPostType] = useState<SocialPostType>(DEFAULT_SOCIAL_POST_TYPE);
  const [urlSource, setUrlSource] = useState('');
  const [affiliateLinksText, setAffiliateLinksText] = useState('');
  const [privacy, setPrivacy] = useState('SELF_ONLY');
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioNotice, setStudioNotice] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [result, setResult] = useState<{
    tone: 'success' | 'warning' | 'critical';
    message: string;
    items: PublishResultItem[];
  } | null>(null);
  const mediaType = composerTypeMediaType(composerType);
  const isImageText = composerType === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE;

  useEffect(() => {
    Promise.all([
      fetch(`/api/connections?brand=${brand}`).then((response) => response.json()),
      isDefaultBrand
        ? fetch('/api/articles/draft').then((response) => response.json())
        : Promise.resolve({ articles: [] }),
    ])
      .then(([connectionData, draftData]) => {
        const social = (connectionData.connections ?? []).filter(
          (connection: SocialConnection) => connection.kind === 'social',
        ) as SocialConnection[];
        setConnections(social);
        setSelectedConnectionIds((current) => {
          const existing = current.filter((id) =>
            social.some((connection) => connection.id === id),
          );
          return existing.length
            ? existing
            : social
                .filter((connection) => connection.status === 'active')
                .slice(0, 1)
                .map((connection) => connection.id);
        });
        setDrafts(draftData.articles ?? []);
      })
      .catch(() => setConnections([]));
  }, [brand, isDefaultBrand]);

  // Bài chờ duyệt giữ connectionId từ lúc được tạo. Nếu kết nối đó đã bị xóa (xóa rồi thêm lại
  // sẽ ra id mới), id cũ vẫn nằm trong state nhưng KHÔNG có checkbox nào để bỏ chọn → bấm đăng
  // là API trả 404 "không tìm thấy kết nối". Lọc bỏ ngay khi đã biết danh sách kết nối thật.
  useEffect(() => {
    if (!connections) return;
    const alive = selectedConnectionIds.filter((id) =>
      connections.some((item) => item.id === id),
    );
    if (alive.length === selectedConnectionIds.length) return;
    setSelectedConnectionIds(alive);
    setResult({
      tone: 'warning',
      message: `${selectedConnectionIds.length - alive.length} kết nối gắn với bài này không còn tồn tại (có thể đã bị xóa và tạo lại). Hãy chọn lại kênh muốn đăng.`,
      items: [],
    });
  }, [connections, selectedConnectionIds]);

  useEffect(() => {
    const reviewId = searchParams.get('review');
    if (!reviewId) return;
    fetch(`/api/social-posts?id=${encodeURIComponent(reviewId)}&brand=${brand}`)
      .then((response) => response.json())
      .then(
        (data: {
          posts?: Array<{
            id: string;
            connectionId: string;
            title?: string;
            text: string;
            mediaType: SocialMediaType;
            mediaUrls?: string[];
            linkUrl?: string;
            articleSource?: string;
            urlSource?: string;
            type?: number;
            affiliateLinks?: string[];
            imageProcessing?: {
              enabled?: boolean;
              mode?: SocialImageProcessingMode;
              overlayText?: string;
              cropSquare?: boolean;
              scale?: number;
              barHeight?: number;
              showLogo?: boolean;
              logoUrl?: string;
            };
          }>;
        }) => {
          const rows = data.posts ?? [];
          const first = rows[0];
          if (!first) return;
          setReviewPostIds(rows.map((row) => row.id));
          setSelectedConnectionIds(rows.map((row) => row.connectionId));
          setTitle(first.title || '');
          setText(first.text || '');
          setComposerType(
            storedSocialComposerType(first.mediaType, first.imageProcessing?.mode),
          );
          setMediaUrl((first.mediaUrls ?? []).join('\n'));
          setImageOverlayText(first.imageProcessing?.overlayText || '');
          setLinkUrl(first.linkUrl || '');
          setArticleSource(first.articleSource || '');
          setPostType(socialPostTypeOf(first.type));
          setUrlSource(first.urlSource || '');
          setAffiliateLinksText((first.affiliateLinks ?? []).join('\n'));
          setImageProcessingEnabled(first.imageProcessing?.enabled !== false);
          setImageCropSquare(first.imageProcessing?.cropSquare !== false);
          setImageScale(first.imageProcessing?.scale ?? 1.1);
          // Bài cũ (kiểu nền màu đã gỡ) lưu barHeight tới 320px — kẹp lại trong khoảng khung
          // trắng hợp lệ, nếu không API sẽ từ chối khi bấm đăng lại.
          setImageBarHeight(Math.min(80, first.imageProcessing?.barHeight ?? 10));
          setImageShowLogo(first.imageProcessing?.showLogo !== false);
          setImageLogoUrl(first.imageProcessing?.logoUrl ?? '');
          setResult({
            tone: 'warning',
            message:
              'Bài này được gửi từ API ngoài và đang chờ duyệt. Bạn có thể chỉnh sửa nội dung rồi bấm đăng.',
            items: [],
          });
        },
      )
      .catch(() => {});
  }, [brand, searchParams]);

  const selectedConnections = useMemo(
    () => (connections ?? []).filter((item) => selectedConnectionIds.includes(item.id)),
    [connections, selectedConnectionIds],
  );
  const activeConnections = useMemo(
    () => (connections ?? []).filter((item) => item.status === 'active'),
    [connections],
  );
  const mediaOptions = useMemo(() => {
    const source = selectedConnections.length ? selectedConnections : activeConnections;
    const supported = new Set<SocialMediaType>();
    source.forEach((connection) =>
      CAPABILITIES[connection.provider].forEach((type) => supported.add(type)),
    );
    return ALL_SOCIAL_COMPOSER_TYPES.filter((type) =>
      supported.has(composerTypeMediaType(type)),
    );
  }, [activeConnections, selectedConnections]);
  const composerOptions = mediaOptions.map((type) => ({
    label:
      type === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE ? imageTextCopy.label : MEDIA_LABEL[type],
    value: type,
  }));
  const unsupportedConnections = useMemo(
    () =>
      selectedConnections.filter(
        (connection) => !CAPABILITIES[connection.provider].includes(mediaType),
      ),
    [mediaType, selectedConnections],
  );
  const imageUrls = useMemo(() => parseMediaUrls(mediaUrl), [mediaUrl]);
  const affiliateLinks = useMemo(
    () => parseAffiliateLinks(affiliateLinksText),
    [affiliateLinksText],
  );
  const invalidAffiliateLinks = useMemo(
    () => affiliateLinks.filter((link) => !/https?:\/\/\S+/i.test(link)),
    [affiliateLinks],
  );
  const hasFacebook = useMemo(
    () => selectedConnections.some((connection) => connection.provider === 'facebook'),
    [selectedConnections],
  );

  useEffect(() => {
    if (mediaOptions.length && !mediaOptions.includes(composerType))
      setComposerType(mediaOptions[0]);
  }, [composerType, mediaOptions]);

  function changeComposerType(value: string) {
    const nextType = value as SocialComposerType;
    setComposerType(nextType);
    if (
      nextType === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE &&
      !imageOverlayText.trim() &&
      title.trim()
    ) {
      setImageOverlayText(
        Array.from(title.trim()).slice(0, SOCIAL_IMAGE_TEXT_MAX_LENGTH).join(''),
      );
    }
    setResult(null);
  }

  const canPublish = useMemo(() => {
    if (!selectedConnections.length || !text.trim() || publishing) return false;
    if (selectedConnections.some((connection) => connection.status !== 'active'))
      return false;
    if (unsupportedConnections.length > 0) return false;
    if (
      mediaType === 'image' &&
      (imageUrls.length === 0 || imageUrls.some((url) => !/^https?:\/\//i.test(url)))
    )
      return false;
    if (
      isImageText &&
      (imageUrls.length !== 1 ||
        !imageOverlayText.trim() ||
        Array.from(imageOverlayText.trim()).length > SOCIAL_IMAGE_TEXT_MAX_LENGTH)
    )
      return false;
    if (mediaType === 'video' && !/^https?:\/\//i.test(mediaUrl.trim())) return false;
    if (linkUrl && !/^https?:\/\//i.test(linkUrl.trim())) return false;
    if (urlSource && !/^https?:\/\//i.test(urlSource.trim())) return false;
    if (invalidAffiliateLinks.length > 0) return false;
    return true;
  }, [
    selectedConnections,
    text,
    publishing,
    unsupportedConnections,
    mediaType,
    imageUrls,
    isImageText,
    imageOverlayText,
    mediaUrl,
    linkUrl,
    urlSource,
    invalidAffiliateLinks,
  ]);

  function toggleConnection(id: string, checked: boolean) {
    setSelectedConnectionIds((current) =>
      checked ? [...current, id] : current.filter((item) => item !== id),
    );
    setResult(null);
  }

  function selectCompatibleConnections() {
    setSelectedConnectionIds(
      activeConnections
        .filter((connection) => CAPABILITIES[connection.provider].includes(mediaType))
        .map((connection) => connection.id),
    );
    setResult(null);
  }

  // Ảnh thiết kế đã đúng bố cục nên phải TẮT bước xử lý ảnh (cắt vuông, phóng, thêm khung).
  function applyStudioImage(url: string) {
    const existing = mediaType === 'image' && !isImageText ? parseMediaUrls(mediaUrl) : [];
    setComposerType('image');
    setMediaUrl([...existing, url].join('\n'));
    setImageProcessingEnabled(false);
    setStudioOpen(false);
    setStudioNotice(true);
    setResult(null);
  }

  async function loadDraft(id: string) {
    setDraftId(id);
    if (!id) return;
    const response = await fetch(`/api/articles/draft?id=${encodeURIComponent(id)}`);
    if (!response.ok) return;
    const article = (await response.json()).article;
    if (!article) return;
    setTitle(article.title || '');
    setText(markdownToCaption(article.markdown || ''));
    if (article.coverImageUrl && /^https?:\/\//i.test(article.coverImageUrl)) {
      setMediaUrl(article.coverImageUrl);
      if (
        composerType !== SOCIAL_IMAGE_TEXT_COMPOSER_TYPE &&
        mediaOptions.includes('image')
      ) {
        setComposerType('image');
      }
    }
  }

  async function publish() {
    if (!canPublish) return;
    setPublishing(true);
    setResult(null);
    try {
      const response = await fetch('/api/social-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionIds: selectedConnectionIds,
          title: title.trim() || undefined,
          text: text.trim(),
          mediaType,
          mediaUrl:
            mediaType === 'video'
              ? mediaUrl.trim()
              : mediaType === 'image'
                ? imageUrls[0]
                : undefined,
          mediaUrls: mediaType === 'image' ? imageUrls : undefined,
          reviewPostIds: reviewPostIds.length ? reviewPostIds : undefined,
          imageProcessing:
            mediaType === 'image'
              ? {
                  enabled: isImageText ? true : imageProcessingEnabled,
                  mode: isImageText ? SOCIAL_IMAGE_TEXT_MODE : 'standard',
                  overlayText: isImageText ? imageOverlayText.trim() : undefined,
                  cropSquare: isImageText ? false : imageCropSquare,
                  scale: isImageText ? undefined : imageScale,
                  barHeight: isImageText ? undefined : imageBarHeight,
                  showLogo: isImageText ? true : imageShowLogo,
                  logoUrl: imageLogoUrl.trim() || undefined,
                }
              : undefined,
          // Lưu link bài gốc cho mọi loại nội dung (nền tảng chỉ đính kèm với bài chỉ có chữ).
          linkUrl: linkUrl.trim() || undefined,
          articleSource: articleSource.trim() || undefined,
          urlSource: urlSource.trim() || undefined,
          type: postType,
          affiliateLinks: affiliateLinks.length ? affiliateLinks : undefined,
          privacy: selectedConnections.some(
            (connection) => connection.provider === 'tiktok',
          )
            ? privacy
            : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      const items = (data.results ?? []) as PublishResultItem[];
      if (!response.ok) {
        setResult({
          tone: 'critical',
          message: data.error || 'Không thể đăng nội dung',
          items,
        });
        return;
      }
      const failed = items.filter((item) => !item.ok).length;
      const processing = items.filter(
        (item) => item.ok && item.result?.status === 'processing',
      ).length;
      setResult({
        tone: failed ? 'warning' : 'success',
        message: failed
          ? `Đã đăng ${items.length - failed}/${items.length} kênh. Kiểm tra lỗi bên dưới.`
          : processing
            ? 'Nội dung đã gửi thành công, một số nền tảng đang xử lý/kiểm duyệt.'
            : 'Đăng nội dung thành công trên các kênh đã chọn.',
        items,
      });
    } finally {
      setPublishing(false);
    }
  }

  const noConnections = connections !== null && connections.length === 0;
  const unsupportedNames = unsupportedConnections
    .map((connection) => PLATFORM_NAMES[connection.provider])
    .join(', ');
  const selectedComposerLabel =
    composerType === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE
      ? imageTextCopy.label
      : MEDIA_LABEL[composerType];

  return (
    <Page
      title={
        isDefaultBrand
          ? 'Đăng mạng xã hội'
          : t('pageTitle', { title: 'Đăng mạng xã hội', brand: brandConfig.name })
      }
      subtitle="Xuất bản bài viết, hình ảnh và short clip tới một hoặc nhiều tài khoản đã kết nối"
    >
      <BlockStack gap="400">
        <Banner tone="info">
          Ảnh và video cần URL HTTPS công khai để nền tảng tải được. YouTube chỉ hỗ trợ
          video; Instagram và TikTok không hỗ trợ bài chỉ có chữ qua API.
        </Banner>

        {noConnections ? (
          <Banner
            tone="warning"
            action={{ content: 'Thêm kết nối', url: `/${locale}${brandConfig.connectionsPath}` }}
          >
            {t('noConnections', {
              brand: brandConfig.name,
              platforms: brandConfig.socialProviders
                .map((provider) => PLATFORM_NAMES[provider])
                .join(', '),
            })}
          </Banner>
        ) : null}
        {unsupportedConnections.length ? (
          <Banner tone="warning">
            Loại nội dung {selectedComposerLabel.toLowerCase()} chưa được hỗ trợ bởi:{' '}
            {unsupportedNames}. Bỏ chọn các kênh này hoặc đổi loại nội dung trước khi
            đăng.
          </Banner>
        ) : null}
        {result ? (
          <Banner tone={result.tone}>
            <BlockStack gap="200">
              <Text as="p">{result.message}</Text>
              {result.items.map((item) => (
                <BlockStack key={item.connectionId} gap="050">
                  <InlineStack gap="200" blockAlign="center">
                    <ProviderLogo id={item.provider} size={22} />
                    <Text as="span" variant="bodySm">
                      {item.label} ·{' '}
                      {item.ok
                        ? item.result?.message ||
                          (item.result?.status === 'processing'
                            ? 'Đang xử lý'
                            : 'Đã đăng')
                        : item.error}
                    </Text>
                    {item.result?.url ? (
                      <a href={item.result.url} target="_blank" rel="noreferrer">
                        Xem bài đăng
                      </a>
                    ) : null}
                  </InlineStack>
                  {item.result?.affiliateComments ? (
                    <Text
                      as="span"
                      variant="bodySm"
                      tone={
                        item.result.affiliateComments.errors.length
                          ? 'critical'
                          : 'subdued'
                      }
                    >
                      {`Comment affiliate: ${item.result.affiliateComments.posted}/${item.result.affiliateComments.total}`}
                      {item.result.affiliateComments.errors.length
                        ? ` · ${item.result.affiliateComments.errors.join(' · ')}`
                        : ''}
                    </Text>
                  ) : null}
                </BlockStack>
              ))}
            </BlockStack>
          </Banner>
        ) : null}

        <InlineGrid columns={{ xs: 1, md: '2fr 1fr' }} gap="400">
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingSm">
                Nội dung
              </Text>
              {isDefaultBrand ? (
                <Select
                  label="Nạp từ bài viết đã lưu"
                  options={[
                    { label: 'Không chọn bài viết', value: '' },
                    ...drafts.map((draft) => ({
                      label: draft.title || '(Không tiêu đề)',
                      value: draft.id,
                    })),
                  ]}
                  value={draftId}
                  onChange={(value) => void loadDraft(value)}
                />
              ) : null}
              <TextField
                label="Tiêu đề"
                value={title}
                onChange={setTitle}
                autoComplete="off"
                helpText="Bắt buộc đối với YouTube; tùy chọn ở nền tảng khác."
              />
              <SocialPostTypeSelect value={postType} onChange={setPostType} />
              <TextField
                label="Nguồn bài viết (tùy chọn)"
                value={articleSource}
                onChange={setArticleSource}
                autoComplete="off"
                maxLength={300}
                placeholder="Tên nguồn hoặc URL bài gốc"
                helpText="Chỉ dùng để ghi nhận nội bộ trong trang Bài đăng mạng xã hội. Không gửi lên mạng xã hội."
              />
              <TextField
                label="Link bài viết nguồn (tùy chọn)"
                value={urlSource}
                onChange={setUrlSource}
                type="url"
                autoComplete="off"
                placeholder="https://example.com/bai-tham-khao"
                helpText="Link bài tham khảo để mở lại khi cần. Chỉ lưu nội bộ, không gửi lên mạng xã hội."
              />
              <TextField
                label={
                  isImageText ? imageTextCopy.postCaptionLabel : 'Nội dung / chú thích'
                }
                value={text}
                onChange={setText}
                multiline={10}
                autoComplete="off"
                showCharacterCount
                maxLength={10_000}
                helpText={isImageText ? imageTextCopy.postCaptionHelp : undefined}
              />
              <TextField
                label="Link affiliate (tùy chọn)"
                value={affiliateLinksText}
                onChange={setAffiliateLinksText}
                multiline={4}
                autoComplete="off"
                placeholder={'https://shopee.vn/abc\nhttps://tiki.vn/xyz'}
                error={
                  invalidAffiliateLinks.length
                    ? `Dòng không chứa URL http(s): ${invalidAffiliateLinks.join(', ')}`
                    : undefined
                }
                helpText={
                  affiliateLinks.length && !hasFacebook
                    ? 'Chưa chọn kênh Facebook nào nên các link này sẽ không được đăng. Mỗi dòng một link — mỗi link thành một comment riêng dưới bài Facebook.'
                    : 'Mỗi dòng một link — mỗi link sẽ được đăng thành một comment riêng dưới bài Facebook. Các nền tảng khác bỏ qua.'
                }
              />
              {brandConfig.imageStudio ? (
                <BlockStack gap="200">
                  <InlineStack gap="200" blockAlign="center">
                    <Button icon={ImageIcon} onClick={() => setStudioOpen(true)}>
                      {tStudio('open')}
                    </Button>
                    <Text as="span" variant="bodySm" tone="subdued">
                      {tStudio('openHint')}
                    </Text>
                  </InlineStack>
                  {studioNotice ? (
                    <Banner tone="success" onDismiss={() => setStudioNotice(false)}>
                      {tStudio('added')}
                    </Banner>
                  ) : null}
                </BlockStack>
              ) : null}
              {mediaType !== 'text' ? (
                <TextField
                  label={
                    isImageText
                      ? imageTextCopy.imageUrlLabel
                      : `URL ${mediaType === 'image' ? 'hình ảnh' : 'short clip / video'} công khai`
                  }
                  value={mediaUrl}
                  onChange={setMediaUrl}
                  type="url"
                  multiline={mediaType === 'image' && !isImageText ? 5 : false}
                  autoComplete="off"
                  placeholder={
                    mediaType === 'image'
                      ? 'https://example.com/image.jpg'
                      : 'https://example.com/video.mp4'
                  }
                  error={
                    isImageText && imageUrls.length > 1
                      ? imageTextCopy.oneImageError
                      : undefined
                  }
                  helpText={
                    mediaType === 'image'
                      ? isImageText
                        ? imageTextCopy.oneImageHelp
                        : 'Có thể nhập nhiều ảnh, mỗi dòng một URL. Nếu tắt xử lý ảnh, hệ thống sẽ dùng nguyên URL đã dán và không lưu ảnh về máy chủ.'
                      : undefined
                  }
                />
              ) : null}
              <TextField
                label="Liên kết đính kèm (tùy chọn)"
                value={linkUrl}
                onChange={setLinkUrl}
                type="url"
                autoComplete="off"
                placeholder="https://example.com/bai-viet"
                helpText={
                  mediaType === 'text'
                    ? 'Facebook và Threads đính kèm link này vào bài chỉ có chữ.'
                    : 'Bài ảnh/video không đính kèm link lên nền tảng; link chỉ được lưu để tra cứu.'
                }
              />
              {composerType === 'image' ? (
                <Card>
                  <BlockStack gap="300">
                    <Text as="h3" variant="headingSm">
                      Xử lý ảnh trước khi đăng
                    </Text>
                    <SocialImageProcessingFields
                      enabled={imageProcessingEnabled}
                      cropSquare={imageCropSquare}
                      scale={imageScale}
                      barHeight={imageBarHeight}
                      showLogo={imageShowLogo}
                      logoUrl={imageLogoUrl}
                      onEnabledChange={setImageProcessingEnabled}
                      onCropSquareChange={setImageCropSquare}
                      onScaleChange={setImageScale}
                      onBarHeightChange={setImageBarHeight}
                      onShowLogoChange={setImageShowLogo}
                      onLogoUrlChange={setImageLogoUrl}
                    />
                  </BlockStack>
                </Card>
              ) : null}
              {isImageText ? (
                <Card>
                  <BlockStack gap="300">
                    <Text as="h3" variant="headingSm">
                      {imageTextCopy.designTitle}
                    </Text>
                    <SocialTextOverlayFields
                      imageUrl={imageUrls[0] || ''}
                      overlayText={imageOverlayText}
                      logoUrl={imageLogoUrl}
                      onOverlayTextChange={setImageOverlayText}
                      onLogoUrlChange={setImageLogoUrl}
                    />
                  </BlockStack>
                </Card>
              ) : null}
            </BlockStack>
          </Card>

          <BlockStack gap="400">
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="h2" variant="headingSm">
                    Nơi đăng
                  </Text>
                  <Button
                    size="slim"
                    onClick={selectCompatibleConnections}
                    disabled={!activeConnections.length}
                  >
                    Chọn kênh phù hợp
                  </Button>
                </InlineStack>
                <Select
                  label="Loại nội dung"
                  options={composerOptions}
                  value={composerType}
                  onChange={changeComposerType}
                  disabled={!activeConnections.length}
                />
                <BlockStack gap="200">
                  {(connections ?? []).map((connection) => (
                    <InlineStack
                      key={connection.id}
                      gap="200"
                      blockAlign="center"
                      wrap={false}
                    >
                      <Checkbox
                        label={`${connection.label} · ${PLATFORM_NAMES[connection.provider]}`}
                        checked={selectedConnectionIds.includes(connection.id)}
                        disabled={connection.status !== 'active'}
                        onChange={(checked) => toggleConnection(connection.id, checked)}
                      />
                      <ProviderLogo id={connection.provider} size={24} />
                    </InlineStack>
                  ))}
                </BlockStack>
                {selectedConnections.some(
                  (connection) => connection.provider === 'tiktok',
                ) ? (
                  <Select
                    label="Quyền riêng tư TikTok"
                    options={[
                      { label: 'Chỉ mình tôi', value: 'SELF_ONLY' },
                      { label: 'Mọi người', value: 'PUBLIC_TO_EVERYONE' },
                      { label: 'Người theo dõi', value: 'FOLLOWER_OF_CREATOR' },
                      { label: 'Bạn bè', value: 'MUTUAL_FOLLOW_FRIENDS' },
                    ]}
                    value={privacy}
                    onChange={setPrivacy}
                  />
                ) : null}
              </BlockStack>
            </Card>
            <Button
              variant="primary"
              size="large"
              fullWidth
              loading={publishing}
              disabled={!canPublish}
              onClick={() => void publish()}
            >
              Đăng ngay{' '}
              {selectedConnections.length ? `(${selectedConnections.length} kênh)` : ''}
            </Button>
          </BlockStack>
        </InlineGrid>
      </BlockStack>
      {studioOpen ? (
        <ImageStudio
          brandName={brandConfig.name}
          defaultLogoUrl={brandConfig.defaultLogoUrl}
          darkLogoUrl={brandConfig.darkLogoUrl}
          onClose={() => setStudioOpen(false)}
          onUse={applyStudioImage}
        />
      ) : null}
    </Page>
  );
}
