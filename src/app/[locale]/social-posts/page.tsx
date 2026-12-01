'use client';

import {
  ActionList,
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  EmptyState,
  Icon,
  InlineGrid,
  InlineStack,
  Modal,
  Page,
  Pagination,
  Popover,
  Select,
  Tabs,
  Text,
  TextField,
  Tooltip,
} from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useBrand } from '@/components/BrandProvider';
import { ProviderLogo } from '@/components/provider-logos';
import { SocialPostEditModal } from '@/components/SocialPostEditModal';
import { useSocialImageTextCopy } from '@/components/use-social-image-text-copy';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  DeleteIcon,
  ExternalIcon,
  FilterIcon,
  MenuHorizontalIcon,
  PlayCircleIcon,
  RefreshIcon,
  SearchIcon,
} from '@/components/icons';
import { BRAND_CONFIG, DEFAULT_BRAND } from '@/lib/brands';
import type { SocialProvider } from '@/lib/connection-providers';
import { SOCIAL_IMAGE_TEXT_MODE } from '@/lib/social-publishing/image-overlay';
import {
  DEFAULT_SOCIAL_POST_TYPE,
  SOCIAL_POST_TYPE_KEY,
  SOCIAL_POST_TYPES,
  type SocialPostType,
} from '@/lib/social-publishing/post-type';
import { isSourceUrl, sourceLabel } from '@/lib/social-publishing/source';
import { threadReplyIssues } from '@/lib/social-publishing/threads-text';
import type { SocialPostRecord } from '@/lib/store/social-posts';

type StatusFilter = 'all' | SocialPostRecord['status'];
type ProviderFilter = 'all' | SocialProvider;
// '' = tất cả nguồn, NO_SOURCE = bài chưa ghi nguồn, còn lại là khóa nguồn (xem sourceKey).
type SourceFilter = string;

// Phải khớp NO_SOURCE_KEY ở lib/data/repos/types.ts (giá trị API hiểu là "bài chưa có nguồn").
const NO_SOURCE = '__none__';
// Số LẦN ĐĂNG mỗi trang (không phải số hàng — một lần đăng nhiều kênh vẫn hiện trọn nhóm).
const PAGE_SIZE = 20;
// Giữ dải thumbnail trong phần mở rộng ngắn và dễ quét.
const MAX_GALLERY = 8;

const STATUSES: SocialPostRecord['status'][] = ['pending_review', 'published', 'processing', 'failed'];

interface SocialPostGroup {
  key: string;
  posts: SocialPostRecord[];
  primary: SocialPostRecord;
  status: SocialPostRecord['status'];
  providers: SocialProvider[];
  publishedUrls: Array<{ provider: SocialProvider; url: string }>;
  errors: Array<{ provider: SocialProvider; error: string }>;
}

// Tên thương hiệu — giữ nguyên, không dịch.
const PROVIDER_LABEL: Record<SocialProvider, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  threads: 'Threads',
  youtube: 'YouTube',
};

const STATUS_TONE: Record<
  SocialPostRecord['status'],
  'success' | 'info' | 'critical' | 'warning'
> = {
  pending_review: 'warning',
  published: 'success',
  processing: 'info',
  failed: 'critical',
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function groupStatus(posts: SocialPostRecord[]): SocialPostRecord['status'] {
  if (posts.some((post) => post.status === 'failed')) return 'failed';
  if (posts.some((post) => post.status === 'pending_review')) return 'pending_review';
  if (posts.some((post) => post.status === 'processing')) return 'processing';
  return 'published';
}

// Gom theo batchId: một lần bấm đăng (dù nhiều kênh) là một nhóm. Server đã trả về trọn nhóm
// nên không có chuyện nhóm bị cắt đôi giữa hai trang.
function makeGroups(posts: SocialPostRecord[]): SocialPostGroup[] {
  const map = new Map<string, SocialPostRecord[]>();
  for (const post of posts) {
    map.set(post.batchId, [...(map.get(post.batchId) ?? []), post]);
  }
  return Array.from(map.entries())
    .map(([key, rows]) => {
      const sorted = [...rows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const primary = sorted[0];
      return {
        key,
        posts: sorted,
        primary,
        status: groupStatus(sorted),
        providers: Array.from(new Set(sorted.map((post) => post.provider))),
        publishedUrls: sorted
          .filter((post): post is SocialPostRecord & { publishedUrl: string } =>
            Boolean(post.publishedUrl),
          )
          .map((post) => ({ provider: post.provider, url: post.publishedUrl })),
        errors: sorted
          .filter((post): post is SocialPostRecord & { error: string } =>
            Boolean(post.error),
          )
          .map((post) => ({ provider: post.provider, error: post.error })),
      };
    })
    .sort((a, b) => (a.primary.createdAt < b.primary.createdAt ? 1 : -1));
}

// Link trong phần chi tiết: chỉ render <a> khi là http(s) — chặn javascript: URI.
function SafeLink({ value }: { value: string }) {
  return isSourceUrl(value) ? (
    <a href={value} target="_blank" rel="noreferrer">
      {value}
    </a>
  ) : (
    <>{value}</>
  );
}

export default function SocialPostsPage() {
  const t = useTranslations('socialPosts');
  const tBrand = useTranslations('brandPages');
  const brand = useBrand();
  const brandConfig = BRAND_CONFIG[brand];
  const imageTextCopy = useSocialImageTextCopy();
  // Tab chuyên mục: 1 = tin công nghệ, 2 = tin kinh tế, chính trị (cột type của SocialPost).
  const [postType, setPostType] = useState<SocialPostType>(DEFAULT_SOCIAL_POST_TYPE);
  const [posts, setPosts] = useState<SocialPostRecord[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  // Ô tìm kiếm gọi server → trì hoãn để không bắn request theo từng phím gõ.
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [provider, setProvider] = useState<ProviderFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [source, setSource] = useState<SourceFilter>('');
  // Mobile: các ô lọc gập sau nút "Bộ lọc"; desktop luôn hiện (xem .sp-filters ở globals.css).
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [totalBatches, setTotalBatches] = useState(0);
  const [sourceRows, setSourceRows] = useState<
    Array<{ key: string; label: string; count: number }>
  >([]);
  const [missingSource, setMissingSource] = useState(0);
  const [deletingKey, setDeletingKey] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<SocialPostGroup | null>(null);
  const [approvingKey, setApprovingKey] = useState('');
  const [menuKey, setMenuKey] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [editingGroup, setEditingGroup] = useState<SocialPostGroup | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    tone: 'success' | 'warning';
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Đổi bộ lọc → về trang đầu, tránh đứng ở trang 5 của một tập kết quả đã khác.
  useEffect(() => {
    setOffset(0);
  }, [debouncedQuery, postType, provider, source, status]);

  const load = useCallback(async () => {
    setError('');
    const params = new URLSearchParams({
      brand,
      type: String(postType),
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    if (provider !== 'all') params.set('provider', provider);
    if (status !== 'all') params.set('status', status);
    if (source) params.set('source', source);
    if (debouncedQuery) params.set('q', debouncedQuery);
    const response = await fetch(`/api/social-posts?${params.toString()}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data.error || t('errors.load'));
      setPosts([]);
      return;
    }
    setPosts(data.posts ?? []);
    setTotalBatches(data.totalBatches ?? 0);
    setSourceRows(data.sources ?? []);
    setMissingSource(data.missingSource ?? 0);
  }, [brand, debouncedQuery, offset, postType, provider, source, status, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refreshPosts() {
    setRefreshing(true);
    try {
      await load();
    } catch {
      setError(t('errors.network'));
    } finally {
      setRefreshing(false);
    }
  }

  // Danh sách nguồn do server dựng theo chuyên mục đang xem (không theo các bộ lọc khác).
  const sourceOptions = useMemo(
    () => [
      { label: t('allSources'), value: '' },
      ...sourceRows.map((row) => ({
        label: `${row.label} (${row.count})`,
        value: row.key,
      })),
      ...(missingSource
        ? [{ label: t('noSourceOption', { n: missingSource }), value: NO_SOURCE }]
        : []),
    ],
    [missingSource, sourceRows, t],
  );

  // Nguồn đang lọc có thể biến mất sau khi xóa bài — trả bộ lọc về "Tất cả nguồn".
  useEffect(() => {
    if (
      source &&
      sourceRows.length &&
      !sourceOptions.some((option) => option.value === source)
    )
      setSource('');
  }, [source, sourceOptions, sourceRows]);

  const groupedPosts = useMemo(() => makeGroups(posts ?? []), [posts]);

  const activeFilterCount =
    (provider !== 'all' ? 1 : 0) + (status !== 'all' ? 1 : 0) + (source ? 1 : 0);
  const filterLabel = activeFilterCount
    ? t('filtersActive', { n: activeFilterCount })
    : t('filters');

  const typeTabs = SOCIAL_POST_TYPES.map((type) => ({
    id: `social-posts-type-${type}`,
    content: t(`types.${SOCIAL_POST_TYPE_KEY[type]}`),
    panelID: 'social-posts-type-panel',
  }));

  function changeType(index: number) {
    const next = SOCIAL_POST_TYPES[index];
    if (!next || next === postType) return;
    // Danh sách nguồn mỗi chuyên mục một khác → bỏ lọc nguồn và hiện trạng thái tải.
    setSource('');
    setPosts(null);
    setPostType(next);
  }

  function mediaSummary(post: SocialPostRecord): string {
    if (post.mediaType === 'image') {
      const label =
        post.imageProcessing?.mode === SOCIAL_IMAGE_TEXT_MODE
          ? imageTextCopy.label
          : t('media.image');
      return t('mediaImages', { label, n: post.mediaUrls.length });
    }
    return t(`media.${post.mediaType}`);
  }

  async function deleteGroup(group: SocialPostGroup) {
    setDeletingKey(group.key);
    setError('');
    try {
      for (const post of group.posts) {
        const response = await fetch(
          `/api/social-posts?id=${encodeURIComponent(post.id)}`,
          { method: 'DELETE' },
        );
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          setError(data.error || t('errors.delete'));
          return;
        }
      }
      await load();
    } catch {
      setError(t('errors.network'));
    } finally {
      setDeletingKey('');
      setConfirmDelete(null);
    }
  }

  function toggleExpanded(key: string) {
    setExpandedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function approveGroup(group: SocialPostGroup) {
    const post = group.primary;
    const mediaUrls = post.originalMediaUrls?.length
      ? post.originalMediaUrls
      : post.mediaUrls;
    setApprovingKey(group.key);
    setError('');
    setNotice(null);
    try {
      const response = await fetch('/api/social-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionIds: group.posts.map((item) => item.connectionId),
          reviewPostIds: group.posts.map((item) => item.id),
          title: post.title || undefined,
          text: post.text,
          mediaType: post.mediaType,
          mediaUrl: post.mediaType === 'text' ? undefined : mediaUrls[0],
          mediaUrls: post.mediaType === 'image' ? mediaUrls : undefined,
          // Giữ link bài gốc cho MỌI loại nội dung: với bài ảnh/video nền tảng không dùng tới,
          // nhưng đây là link tra cứu nội bộ nên không được rơi mất khi duyệt.
          linkUrl: post.linkUrl || undefined,
          articleSource: post.articleSource || undefined,
          urlSource: post.urlSource || undefined,
          type: post.type ?? postType,
          affiliateLinks: post.affiliateLinks?.length ? post.affiliateLinks : undefined,
          privacy: group.providers.includes('tiktok') ? 'SELF_ONLY' : undefined,
          imageProcessing:
            post.mediaType === 'image'
              ? (post.imageProcessing ?? {
                  enabled: true,
                  cropSquare: true,
                  scale: 1.1,
                  barHeight: 10,
                  showLogo: true,
                })
              : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || t('errors.approve'));
        return;
      }
      const results = Array.isArray(data.results) ? data.results : [];
      const failed = results.filter((item: { ok?: boolean }) => item.ok === false).length;
      const replyIssues = threadReplyIssues(results);
      const summary = failed
        ? t('approvedPartial', { ok: results.length - failed, total: results.length })
        : t('approvedAll');
      setNotice({
        tone: failed || replyIssues.length ? 'warning' : 'success',
        message: replyIssues.length
          ? t('threadsIssues', { summary, issues: replyIssues.join(' | ') })
          : summary,
      });
      await load();
    } catch {
      setError(t('errors.network'));
    } finally {
      setApprovingKey('');
    }
  }

  const loading = posts === null;
  const busy = Boolean(approvingKey || deletingKey);

  function renderDetails(group: SocialPostGroup) {
    const post = group.primary;
    const media = post.mediaUrls.slice(0, MAX_GALLERY);
    const infoRows: Array<{ label: string; value: ReactNode; help?: string }> = [
      {
        label: t('channelsLabel'),
        value: group.posts
          .map((item) => `${item.connectionLabel} - ${PROVIDER_LABEL[item.provider]}`)
          .join(', '),
      },
      {
        label: t('mediaTypeLabel'),
        value: `${mediaSummary(post)} · ${t('providerCount', { n: group.providers.length })}`,
      },
    ];
    if (post.articleSource)
      infoRows.push({ label: t('articleSourceLabel'), value: <SafeLink value={post.articleSource} /> });
    if (post.urlSource)
      infoRows.push({ label: t('urlSourceLabel'), value: <SafeLink value={post.urlSource} /> });
    if (post.linkUrl)
      infoRows.push({ label: t('linkUrlLabel'), value: <SafeLink value={post.linkUrl} /> });
    if (post.affiliateLinks?.length)
      infoRows.push({
        label: t('affiliateLabel'),
        help: t('affiliateHelp'),
        value: (
          <span className="sp-info__list">
            {post.affiliateLinks.map((link, index) => (
              <span key={`${group.key}-aff-${index}`}>
                <SafeLink value={link} />
              </span>
            ))}
          </span>
        ),
      });
    if (post.originalMediaUrls?.length)
      infoRows.push({
        label: t('originalMediaLabel'),
        value: t('originalMediaValue', { n: post.originalMediaUrls.length }),
      });

    return (
      <div className="sp-details">
        {group.errors.length ? (
          <Banner tone="critical" title={t('detailErrors')}>
            <BlockStack gap="100">
              {group.errors.map((item, index) => (
                <Text key={`${group.key}-error-${index}`} as="p" breakWord>
                  {PROVIDER_LABEL[item.provider]}: {item.error}
                </Text>
              ))}
            </BlockStack>
          </Banner>
        ) : null}

        {post.text ? (
          <section className="sp-details__section">
            <Text as="h3" variant="headingSm">
              {t('detailContent')}
            </Text>
            <div className="sp-details__text">
              <Text as="p" breakWord>
                {post.text}
              </Text>
            </div>
          </section>
        ) : null}

        {media.length ? (
          <section className="sp-details__section">
            <Text as="h3" variant="headingSm">
              {t('detailMedia', { n: post.mediaUrls.length })}
            </Text>
            <div className="sp-gallery">
              {media.map((url, index) => (
                <a
                  key={`${group.key}-${url}`}
                  className="sp-gallery__item"
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t('openMedia', { n: index + 1 })}
                >
                  {post.mediaType === 'video' ? (
                    <span className="sp-gallery__video">
                      <Icon source={PlayCircleIcon} tone="subdued" />
                    </span>
                  ) : (
                    // Ảnh từ URL ngoài tùy ý → dùng <img> thường, không qua next/image.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={url} alt={t('imageAlt', { n: index + 1 })} loading="lazy" />
                  )}
                </a>
              ))}
              {post.mediaUrls.length > MAX_GALLERY ? (
                <span className="sp-gallery__more">
                  {t('moreMedia', { n: post.mediaUrls.length - MAX_GALLERY })}
                </span>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="sp-details__section">
          <Text as="h3" variant="headingSm">
            {t('detailInfo')}
          </Text>
          <dl className="sp-info">
            {infoRows.map((row) => (
              <div key={row.label} className="sp-info__row">
                <dt>
                  <Text as="span" variant="bodySm" tone="subdued">
                    {row.label}
                  </Text>
                  {row.help ? (
                    <Text as="span" variant="bodyXs" tone="subdued">
                      {row.help}
                    </Text>
                  ) : null}
                </dt>
                <dd>
                  <Text as="span" variant="bodySm" breakWord>
                    {row.value}
                  </Text>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    );
  }

  function renderGroup(group: SocialPostGroup) {
    const post = group.primary;
    const expanded = expandedKeys.has(group.key);
    const pending = group.status === 'pending_review';
    const sourceUrl = post.urlSource && isSourceUrl(post.urlSource) ? post.urlSource : '';
    // Thao tác phụ gom vào menu "..." cho gọn hàng nút.
    const menuItems = [
      ...group.publishedUrls.slice(1).map((item) => ({
        content: `${t('viewPost')} · ${PROVIDER_LABEL[item.provider]}`,
        icon: ExternalIcon,
        url: item.url,
        external: true,
      })),
      ...(post.linkUrl && isSourceUrl(post.linkUrl)
        ? [{ content: t('openLink'), icon: ExternalIcon, url: post.linkUrl, external: true }]
        : []),
      {
        content: t('delete'),
        icon: DeleteIcon,
        destructive: true,
        disabled: busy,
        onAction: () => {
          setMenuKey('');
          setConfirmDelete(group);
        },
      },
    ];

    return (
      <Card key={group.key} padding="300">
        <BlockStack gap="200">
          {/* Mobile: nội dung trên, hàng nút dưới. PC: hàng nút dồn về góc phải. */}
          <div className="sp-card__top">
            <div className="sp-card__main">
              <BlockStack gap="150">
                <div className="sp-clamp-2">
                  <Text as="h2" variant="headingSm" breakWord>
                    {post.title || t('untitled')}
                  </Text>
                </div>
                <InlineStack gap="150" blockAlign="center">
                  <Badge tone={STATUS_TONE[group.status]}>{t(`status.${group.status}`)}</Badge>
                  <InlineStack gap="050" wrap={false}>
                    {group.providers.map((item) => (
                      <ProviderLogo key={item} id={item} size={18} />
                    ))}
                  </InlineStack>
                  <Text as="span" variant="bodySm" tone="subdued">
                    {formatDate(post.createdAt)}
                  </Text>
                  {post.articleSource ? (
                    <Badge tone="info" size="small">
                      {t('sourceBadge', { source: sourceLabel(post.articleSource) })}
                    </Badge>
                  ) : null}
                </InlineStack>
              </BlockStack>
            </div>

            <div className="sp-card__actions">
              <div className="sp-card__buttons">
                {pending ? (
                  <Button
                    variant="primary"
                    loading={approvingKey === group.key}
                    disabled={busy}
                    onClick={() => void approveGroup(group)}
                  >
                    {t('approve')}
                  </Button>
                ) : null}
                {pending ? (
                  <Button disabled={busy} onClick={() => setEditingGroup(group)}>
                    {t('edit')}
                  </Button>
                ) : null}
                {sourceUrl ? (
                  <Button url={sourceUrl} target="_blank" icon={ExternalIcon}>
                    {t('openSource')}
                  </Button>
                ) : null}
                {group.publishedUrls[0] ? (
                  <Button url={group.publishedUrls[0].url} target="_blank" icon={ExternalIcon}>
                    {t('viewPost')}
                  </Button>
                ) : null}
              </div>
              <div className="sp-card__icons">
                <Popover
                  active={menuKey === group.key}
                  onClose={() => setMenuKey('')}
                  preferredAlignment="right"
                  activator={
                    <Button
                      icon={MenuHorizontalIcon}
                      accessibilityLabel={t('moreActions')}
                      loading={deletingKey === group.key}
                      onClick={() =>
                        setMenuKey((current) => (current === group.key ? '' : group.key))
                      }
                    />
                  }
                >
                  <ActionList actionRole="menuitem" items={menuItems} />
                </Popover>
                <Button
                  variant="tertiary"
                  icon={expanded ? ChevronUpIcon : ChevronDownIcon}
                  ariaExpanded={expanded}
                  accessibilityLabel={expanded ? t('collapse') : t('expand')}
                  onClick={() => toggleExpanded(group.key)}
                />
              </div>
            </div>
          </div>

          {expanded ? renderDetails(group) : null}
        </BlockStack>
      </Card>
    );
  }

  return (
    <Page
      title={
        brand === DEFAULT_BRAND
          ? t('title')
          : tBrand('pageTitle', { title: t('title'), brand: brandConfig.name })
      }
      subtitle={t('subtitle')}
      primaryAction={{ content: t('newPost'), url: brandConfig.publishPath }}
    >
      <BlockStack gap="300">
        {error ? <Banner tone="critical">{error}</Banner> : null}
        {notice ? (
          <Banner tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.message}
          </Banner>
        ) : null}

        <Card padding="0">
          <Tabs
            tabs={typeTabs}
            selected={SOCIAL_POST_TYPES.indexOf(postType)}
            onSelect={changeType}
            fitted
          />
        </Card>

        <Card padding={{ xs: '300', sm: '400' }}>
          <BlockStack gap="300">
            <div className="sp-search">
              <div className="sp-search__field">
                <TextField
                  label={t('searchLabel')}
                  labelHidden
                  prefix={<Icon source={SearchIcon} tone="subdued" />}
                  value={query}
                  onChange={setQuery}
                  autoComplete="off"
                  placeholder={t('searchPlaceholder')}
                  clearButton
                  onClearButtonClick={() => setQuery('')}
                />
              </div>
              {/* Nút chỉ có biểu tượng cho gọn; nhãn nằm ở tooltip + accessibilityLabel. */}
              <div className="sp-search__actions">
                <Tooltip content={t('refresh')}>
                  <Button
                    icon={RefreshIcon}
                    loading={refreshing}
                    disabled={loading}
                    onClick={() => void refreshPosts()}
                    accessibilityLabel={t('refresh')}
                  />
                </Tooltip>
                {/* Nút bộ lọc chỉ cần trên mobile — desktop luôn hiện các ô lọc (.sp-filter-toggle). */}
                <div className="sp-filter-toggle">
                  <Tooltip content={filterLabel}>
                    <Button
                      icon={FilterIcon}
                      pressed={filtersOpen || activeFilterCount > 0}
                      onClick={() => setFiltersOpen((open) => !open)}
                      ariaExpanded={filtersOpen}
                      ariaControls="social-posts-filters"
                      accessibilityLabel={filterLabel}
                    />
                  </Tooltip>
                </div>
              </div>
            </div>
            <div
              id="social-posts-filters"
              className="sp-filters"
              data-open={filtersOpen ? 'true' : 'false'}
            >
              <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                <Select
                  label={t('providerLabel')}
                  value={provider}
                  onChange={(value) => setProvider(value as ProviderFilter)}
                  options={[
                    { label: t('allProviders'), value: 'all' },
                    ...brandConfig.socialProviders.map((item) => ({
                      label: PROVIDER_LABEL[item],
                      value: item,
                    })),
                  ]}
                />
                <Select
                  label={t('statusLabel')}
                  value={status}
                  onChange={(value) => setStatus(value as StatusFilter)}
                  options={[
                    { label: t('allStatuses'), value: 'all' },
                    ...STATUSES.map((item) => ({ label: t(`status.${item}`), value: item })),
                  ]}
                />
                <Select
                  label={t('sourceLabel')}
                  value={source}
                  onChange={setSource}
                  options={sourceOptions}
                  disabled={sourceOptions.length <= 1}
                  helpText={sourceOptions.length <= 1 ? t('noSourceHelp') : undefined}
                />
              </InlineGrid>
            </div>
          </BlockStack>
        </Card>

        {loading ? (
          <Card>
            <Text as="p" tone="subdued">
              {t('loading')}
            </Text>
          </Card>
        ) : groupedPosts.length === 0 ? (
          <Card>
            <EmptyState
              heading={t('emptyHeading')}
              action={{ content: t('newPost'), url: brandConfig.publishPath }}
              image="/images/logo_duongban.webp"
            >
              <p>{t('emptyBody')}</p>
            </EmptyState>
          </Card>
        ) : (
          <BlockStack gap="200">{groupedPosts.map(renderGroup)}</BlockStack>
        )}

        {totalBatches > PAGE_SIZE ? (
          <InlineStack align="center">
            <Pagination
              hasPrevious={offset > 0}
              onPrevious={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              hasNext={offset + PAGE_SIZE < totalBatches}
              onNext={() => setOffset(offset + PAGE_SIZE)}
              label={t('pagination', {
                from: offset + 1,
                to: Math.min(offset + PAGE_SIZE, totalBatches),
                total: totalBatches,
              })}
            />
          </InlineStack>
        ) : null}
      </BlockStack>

      {confirmDelete ? (
        <Modal
          open
          onClose={() => setConfirmDelete(null)}
          title={t('deleteTitle')}
          primaryAction={{
            content: t('delete'),
            destructive: true,
            loading: deletingKey === confirmDelete.key,
            onAction: () => void deleteGroup(confirmDelete),
          }}
          secondaryActions={[{ content: t('cancel'), onAction: () => setConfirmDelete(null) }]}
        >
          <Modal.Section>
            <BlockStack gap="200">
              <Text as="p" fontWeight="semibold" breakWord>
                {confirmDelete.primary.title || t('untitled')}
              </Text>
              <Text as="p" tone="subdued">
                {t('deleteBody', { n: confirmDelete.posts.length })}
              </Text>
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}

      {editingGroup ? (
        <SocialPostEditModal
          key={editingGroup.key}
          posts={editingGroup.posts}
          onClose={() => setEditingGroup(null)}
          onPublished={async (message, partial) => {
            setEditingGroup(null);
            setNotice({
              tone: partial ? 'warning' : 'success',
              message: message || t('editSaved'),
            });
            await load();
          }}
        />
      ) : null}
    </Page>
  );
}
