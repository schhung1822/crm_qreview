'use client';

import {
  Banner,
  BlockStack,
  Checkbox,
  InlineGrid,
  InlineStack,
  Modal,
  Select,
  Text,
  TextField,
} from '@shopify/polaris';
import { useEffect, useMemo, useState } from 'react';
import { ProviderLogo } from '@/components/provider-logos';
import { SocialImageProcessingFields } from '@/components/SocialImageProcessingFields';
import { SocialPostAiSummary } from '@/components/SocialPostAiSummary';
import { SocialPostTypeSelect } from '@/components/SocialPostTypeSelect';
import { SocialTextOverlayFields } from '@/components/SocialTextOverlayFields';
import { useSocialImageTextCopy } from '@/components/use-social-image-text-copy';
import type { SocialProvider } from '@/lib/connection-providers';
import type { SocialMediaType } from '@/lib/social-publishing';
import { socialPostTypeOf } from '@/lib/social-publishing/post-type';
import { threadReplyIssues } from '@/lib/social-publishing/threads-text';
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
} from '@/lib/social-publishing/image-overlay';
import type { SocialPostRecord } from '@/lib/store/social-posts';
import { useBrand } from '@/components/BrandProvider';

interface SocialConnection {
  id: string;
  provider: SocialProvider;
  label: string;
  kind: 'social';
  status: 'active' | 'error';
}

interface Props {
  posts: SocialPostRecord[];
  onClose: () => void;
  onPublished: (message?: string, partial?: boolean) => void | Promise<void>;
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

// Mỗi DÒNG là một link affiliate = một comment (link affiliate hay có dấu phẩy trong tracking).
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

export function SocialPostEditModal({ posts, onClose, onPublished }: Props) {
  const imageTextCopy = useSocialImageTextCopy();
  const brand = useBrand();
  const post = posts[0];
  const initialMediaUrls = post.originalMediaUrls?.length
    ? post.originalMediaUrls
    : post.mediaUrls;
  const [connections, setConnections] = useState<SocialConnection[] | null>(null);
  const [selectedConnectionIds, setSelectedConnectionIds] = useState(() =>
    posts.map((item) => item.connectionId),
  );
  const [composerType, setComposerType] = useState<SocialComposerType>(() =>
    storedSocialComposerType(post.mediaType, post.imageProcessing?.mode),
  );
  const [title, setTitle] = useState(post.title || '');
  const [text, setText] = useState(post.text || '');
  const [mediaUrl, setMediaUrl] = useState(initialMediaUrls.join('\n'));
  const [imageOverlayText, setImageOverlayText] = useState(
    post.imageProcessing?.overlayText || '',
  );
  const [linkUrl, setLinkUrl] = useState(post.linkUrl || '');
  const [articleSource, setArticleSource] = useState(post.articleSource || '');
  const [postType, setPostType] = useState(() => socialPostTypeOf(post.type));
  const [urlSource, setUrlSource] = useState(post.urlSource || '');
  const [affiliateLinksText, setAffiliateLinksText] = useState(
    (post.affiliateLinks ?? []).join('\n'),
  );
  const [privacy, setPrivacy] = useState('SELF_ONLY');
  const [imageProcessingEnabled, setImageProcessingEnabled] = useState(
    post.imageProcessing?.enabled !== false,
  );
  const [imageCropSquare, setImageCropSquare] = useState(
    post.imageProcessing?.cropSquare !== false,
  );
  const [imageScale, setImageScale] = useState(post.imageProcessing?.scale ?? 1.1);
  // Bài cũ (kiểu nền màu đã gỡ) lưu barHeight tới 320px — kẹp lại trong khoảng khung trắng
  // hợp lệ, nếu không API sẽ từ chối khi bấm đăng lại.
  const [imageBarHeight, setImageBarHeight] = useState(
    Math.min(80, post.imageProcessing?.barHeight ?? 10),
  );
  const [imageShowLogo, setImageShowLogo] = useState(
    post.imageProcessing?.showLogo !== false,
  );
  const [imageLogoUrl, setImageLogoUrl] = useState(post.imageProcessing?.logoUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [staleNotice, setStaleNotice] = useState('');
  const mediaType = composerTypeMediaType(composerType);
  const isImageText = composerType === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE;

  useEffect(() => {
    fetch(`/api/connections?brand=${brand}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(data.error || 'Không thể tải danh sách kết nối');
        return (data.connections ?? []).filter(
          (connection: SocialConnection) => connection.kind === 'social',
        ) as SocialConnection[];
      })
      .then((rows) => {
        setConnections(rows);
        // Bài chờ duyệt giữ connectionId từ lúc được tạo. Nếu kết nối đó đã bị xóa (ví dụ xóa
        // rồi thêm lại kết nối → id mới), id cũ vẫn nằm trong state nhưng KHÔNG có checkbox nào
        // để bỏ chọn → bấm đăng là API trả 404 "không tìm thấy kết nối". Lọc bỏ ngay và báo rõ.
        setSelectedConnectionIds((current) => {
          const alive = current.filter((id) => rows.some((row) => row.id === id));
          const dropped = current.length - alive.length;
          if (dropped) {
            setStaleNotice(
              `${dropped} kết nối gắn với bài này không còn tồn tại (có thể đã bị xóa và tạo lại). ` +
                'Hãy chọn lại kênh muốn đăng bên dưới.',
            );
          }
          return alive;
        });
      })
      .catch((reason: unknown) => {
        setConnections([]);
        setError(
          reason instanceof Error ? reason.message : 'Không thể tải danh sách kết nối',
        );
      });
  }, [brand]);

  const selectedConnections = useMemo(
    () => (connections ?? []).filter((item) => selectedConnectionIds.includes(item.id)),
    [connections, selectedConnectionIds],
  );
  const mediaUrls = useMemo(() => parseMediaUrls(mediaUrl), [mediaUrl]);
  const affiliateLinks = useMemo(
    () => parseAffiliateLinks(affiliateLinksText),
    [affiliateLinksText],
  );
  const invalidAffiliateLinks = useMemo(
    () => affiliateLinks.filter((link) => !/https?:\/\/\S+/i.test(link)),
    [affiliateLinks],
  );
  const unsupportedConnections = useMemo(
    () =>
      selectedConnections.filter(
        (connection) => !CAPABILITIES[connection.provider].includes(mediaType),
      ),
    [mediaType, selectedConnections],
  );
  const hasTikTok = selectedConnections.some(
    (connection) => connection.provider === 'tiktok',
  );
  const selectedComposerLabel =
    composerType === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE
      ? imageTextCopy.label
      : MEDIA_LABEL[composerType];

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
    setError('');
  }

  const canPublish = useMemo(() => {
    if (connections === null || !selectedConnections.length || !text.trim() || busy)
      return false;
    if (selectedConnections.some((connection) => connection.status !== 'active'))
      return false;
    if (unsupportedConnections.length) return false;
    if (
      mediaType === 'image' &&
      (!mediaUrls.length || mediaUrls.some((url) => !/^https?:\/\//i.test(url)))
    )
      return false;
    if (
      isImageText &&
      (mediaUrls.length !== 1 ||
        !imageOverlayText.trim() ||
        Array.from(imageOverlayText.trim()).length > SOCIAL_IMAGE_TEXT_MAX_LENGTH)
    )
      return false;
    if (mediaType === 'video' && !/^https?:\/\//i.test(mediaUrl.trim())) return false;
    // Link bài gốc nay lưu cho mọi loại nội dung → phải hợp lệ ở mọi loại (API cũng chặn).
    if (linkUrl.trim() && !/^https?:\/\//i.test(linkUrl.trim())) return false;
    if (urlSource.trim() && !/^https?:\/\//i.test(urlSource.trim())) return false;
    if (invalidAffiliateLinks.length) return false;
    return true;
  }, [
    busy,
    connections,
    invalidAffiliateLinks,
    linkUrl,
    mediaType,
    mediaUrl,
    mediaUrls,
    isImageText,
    imageOverlayText,
    selectedConnections,
    text,
    unsupportedConnections,
    urlSource,
  ]);

  function toggleConnection(id: string, checked: boolean) {
    setSelectedConnectionIds((current) =>
      checked
        ? Array.from(new Set([...current, id]))
        : current.filter((item) => item !== id),
    );
    setError('');
  }

  async function submit() {
    if (!canPublish) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/social-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionIds: selectedConnectionIds,
          reviewPostIds: posts.map((item) => item.id),
          title: title.trim() || undefined,
          text: text.trim(),
          mediaType,
          mediaUrl:
            mediaType === 'video'
              ? mediaUrl.trim()
              : mediaType === 'image'
                ? mediaUrls[0]
                : undefined,
          mediaUrls: mediaType === 'image' ? mediaUrls : undefined,
          // Lưu link bài gốc cho mọi loại nội dung (nền tảng chỉ đính kèm với bài chỉ có chữ).
          linkUrl: linkUrl.trim() || undefined,
          articleSource: articleSource.trim() || undefined,
          urlSource: urlSource.trim() || undefined,
          type: postType,
          affiliateLinks: affiliateLinks.length ? affiliateLinks : undefined,
          privacy: hasTikTok ? privacy : undefined,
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
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Không thể đăng nội dung');
        return;
      }
      const results = Array.isArray(data.results) ? data.results : [];
      const failed = results.filter((item: { ok?: boolean }) => item.ok === false).length;
      const replyIssues = threadReplyIssues(results);
      const summary = failed
        ? `Đã đăng ${results.length - failed}/${results.length} kênh. Một số kênh đăng thất bại.`
        : 'Đã lưu chỉnh sửa và đăng bài thành công.';
      await onPublished(
        replyIssues.length
          ? `${summary} Một số phần trả lời Threads chưa đăng được — ${replyIssues.join(' | ')}`
          : summary,
        failed > 0 || replyIssues.length > 0,
      );
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Chỉnh sửa bài chờ duyệt"
      size="large"
      primaryAction={{
        content: 'Lưu chỉnh sửa & đăng',
        onAction: () => void submit(),
        loading: busy,
        disabled: !canPublish,
      }}
      secondaryActions={[{ content: 'Hủy', onAction: onClose, disabled: busy }]}
    >
      <Modal.Section>
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          {staleNotice ? (
            <Banner tone="warning" onDismiss={() => setStaleNotice('')}>
              {staleNotice}
            </Banner>
          ) : null}
          {unsupportedConnections.length ? (
            <Banner tone="warning">
              {selectedComposerLabel} chưa được hỗ trợ bởi:{' '}
              {unsupportedConnections
                .map((connection) => PLATFORM_NAMES[connection.provider])
                .join(', ')}
              .
            </Banner>
          ) : null}

          <InlineGrid columns={{ xs: 1, md: '2fr 1fr' }} gap="400">
            <BlockStack gap="300">
              <TextField
                label="Tiêu đề"
                value={title}
                onChange={setTitle}
                autoComplete="off"
              />
              <SocialPostTypeSelect value={postType} onChange={setPostType} />
              <TextField
                label="Nguồn bài viết (tùy chọn)"
                value={articleSource}
                onChange={setArticleSource}
                autoComplete="off"
                maxLength={300}
                placeholder="Tên nguồn hoặc URL bài gốc"
                helpText="Chỉ ghi nhận nội bộ, không gửi lên mạng xã hội."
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
              <SocialPostAiSummary
                url={urlSource}
                title={title}
                currentText={text}
                onApply={setText}
              />
              <TextField
                label={
                  isImageText ? imageTextCopy.postCaptionLabel : 'Nội dung / chú thích'
                }
                value={text}
                onChange={setText}
                multiline={8}
                autoComplete="off"
                showCharacterCount
                maxLength={10_000}
                helpText={isImageText ? imageTextCopy.postCaptionHelp : undefined}
              />
              {mediaType === 'image' || mediaType === 'video' ? (
                <TextField
                  label={
                    isImageText
                      ? imageTextCopy.imageUrlLabel
                      : mediaType === 'image'
                        ? 'URL hình ảnh công khai'
                        : 'URL video công khai'
                  }
                  value={mediaUrl}
                  onChange={setMediaUrl}
                  type="url"
                  multiline={mediaType === 'image' && !isImageText ? 5 : false}
                  autoComplete="off"
                  error={
                    isImageText && mediaUrls.length > 1
                      ? imageTextCopy.oneImageError
                      : undefined
                  }
                  helpText={
                    mediaType === 'image'
                      ? isImageText
                        ? imageTextCopy.oneImageHelp
                        : 'Có thể nhập nhiều ảnh, mỗi dòng một URL.'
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
                helpText="Mỗi dòng một link — mỗi link sẽ thành một comment riêng dưới bài Facebook. Các nền tảng khác bỏ qua."
              />

              {composerType === 'image' ? (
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
              ) : null}
              {isImageText ? (
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">
                    {imageTextCopy.designTitle}
                  </Text>
                  <SocialTextOverlayFields
                    imageUrl={mediaUrls[0] || ''}
                    overlayText={imageOverlayText}
                    logoUrl={imageLogoUrl}
                    onOverlayTextChange={setImageOverlayText}
                    onLogoUrlChange={setImageLogoUrl}
                  />
                </BlockStack>
              ) : null}
            </BlockStack>

            <BlockStack gap="300">
              <Select
                label="Loại nội dung"
                options={ALL_SOCIAL_COMPOSER_TYPES.map((type) => ({
                  label:
                    type === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE
                      ? imageTextCopy.label
                      : MEDIA_LABEL[type],
                  value: type,
                }))}
                value={composerType}
                onChange={changeComposerType}
              />
              <Text as="h3" variant="headingSm">
                Nơi đăng
              </Text>
              {connections === null ? (
                <Text as="p" tone="subdued">
                  Đang tải kết nối...
                </Text>
              ) : null}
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
              {hasTikTok ? (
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
          </InlineGrid>
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}
