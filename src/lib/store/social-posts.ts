// Kho bài đăng mạng xã hội. Từ nay đi qua lớp repo (bảng SocialPost với driver prisma,
// .data/social-posts.json với driver file) thay vì nhét cả danh sách vào một blob JSON.
// KHÔNG còn trần MAX_ROWS — trước đây bài cũ nhất bị cắt âm thầm khi vượt 1000 bản ghi.
import { randomBytes } from 'node:crypto';
import { brandOf, DEFAULT_BRAND, type Brand } from '../brands';
import type { SocialProvider } from '../connection-providers';
import { getRepos } from '../data/repos';
import { NO_SOURCE_KEY, type SocialPostFilter, type SocialPostSource } from '../data/repos/types';
import type { SocialMediaType } from '../social-publishing';
import type { SocialImageProcessingOptions } from '../social-publishing/image-processing';
import { DEFAULT_SOCIAL_POST_TYPE, type SocialPostType } from '../social-publishing/post-type';
import { sourceKey } from '../social-publishing/source';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export { NO_SOURCE_KEY };
export type { SocialPostFilter, SocialPostSource };

export interface SocialPostImageProcessing extends SocialImageProcessingOptions {
  enabled?: boolean;
}

export interface SocialPostRecord {
  id: string;
  // Một lần đăng (có thể nhiều kênh) = một batchId. Bắt buộc: dùng để gom nhóm và phân trang.
  batchId: string;
  connectionId: string;
  provider: SocialProvider;
  connectionLabel: string;
  title?: string;
  text: string;
  mediaType: SocialMediaType;
  mediaUrls: string[];
  originalMediaUrls?: string[];
  imageProcessing?: SocialPostImageProcessing;
  linkUrl?: string;
  // Nguồn bài viết (tùy chọn): bài này lấy từ đâu. Chỉ hiển thị trong trang quản trị nội bộ,
  // KHÔNG gửi lên mạng xã hội.
  articleSource?: string;
  // Link bài viết nguồn tham khảo (tùy chọn). Chỉ để tra cứu nội bộ, KHÔNG gửi lên mạng xã hội.
  urlSource?: string;
  // Chuyên mục: 1 = tin công nghệ, 2 = tin kinh tế, chính trị.
  type: SocialPostType;
  // Thương hiệu sở hữu bài (xem lib/brands.ts).
  brand: Brand;
  // Mỗi link affiliate sẽ thành MỘT comment riêng dưới bài Facebook đã đăng.
  affiliateLinks?: string[];
  providerPostId?: string;
  publishedUrl?: string;
  status: 'pending_review' | 'published' | 'processing' | 'failed';
  error?: string;
  createdBy?: string;
  source?: 'app' | 'external_api';
  createdAt: string;
}

export interface SocialPostInput
  extends Omit<SocialPostRecord, 'id' | 'batchId' | 'createdAt' | 'mediaUrls' | 'type' | 'brand'> {
  // Bỏ trống = Qreview.
  brand?: Brand;
  batchId?: string;
  mediaUrls?: string[];
  // Bỏ trống = DEFAULT_SOCIAL_POST_TYPE (tin công nghệ).
  type?: SocialPostType;
}

function genId(): string {
  return `sp_${randomBytes(9).toString('hex')}`;
}

export function genSocialPostBatchId(): string {
  return `spb_${randomBytes(9).toString('hex')}`;
}

export async function listSocialPostPage(
  filter: SocialPostFilter = {},
  limit = DEFAULT_PAGE_SIZE,
  offset = 0,
): Promise<{ posts: SocialPostRecord[]; totalBatches: number }> {
  const repos = await getRepos();
  const safeLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limit) || DEFAULT_PAGE_SIZE));
  const safeOffset = Math.max(0, Math.floor(offset) || 0);
  const page = await repos.socialPosts.page(filter, safeLimit, safeOffset);
  return { posts: page.rows, totalBatches: page.totalBatches };
}

// Danh sách nguồn + số lượng, dùng dựng bộ lọc nguồn ở giao diện. type = chỉ trong một chuyên mục.
export async function listSocialPostSources(
  type?: SocialPostType,
  brand?: Brand,
): Promise<{ sources: SocialPostSource[]; missing: number }> {
  const repos = await getRepos();
  const { rows, missing } = await repos.socialPosts.sources(type, brand);
  return {
    sources: rows.sort((a, b) => a.label.localeCompare(b.label, 'vi')),
    missing,
  };
}

// Chỉ lấy bài từ mốc thời gian trở lại đây — dùng cho báo cáo, tránh kéo toàn bộ lịch sử.
export async function listSocialPostsSince(createdAtIso: string): Promise<SocialPostRecord[]> {
  const repos = await getRepos();
  return repos.socialPosts.since(createdAtIso);
}

export async function getSocialPostBatch(id: string): Promise<SocialPostRecord[]> {
  const repos = await getRepos();
  return repos.socialPosts.batch(id);
}

export async function countSocialPosts(): Promise<number> {
  const repos = await getRepos();
  return repos.socialPosts.count();
}

// Một lần gọi = MỘT lần đăng: nếu input chưa có batchId thì cả lô dùng chung một batchId mới.
export async function addSocialPosts(inputs: SocialPostInput[]): Promise<SocialPostRecord[]> {
  if (!inputs.length) return [];
  const repos = await getRepos();
  const now = new Date().toISOString();
  const fallbackBatchId = genSocialPostBatchId();
  const records: SocialPostRecord[] = inputs.map((input) => ({
    ...input,
    id: genId(),
    batchId: input.batchId || fallbackBatchId,
    mediaUrls: input.mediaUrls ?? [],
    type: input.type ?? DEFAULT_SOCIAL_POST_TYPE,
    brand: input.brand ?? DEFAULT_BRAND,
    createdAt: now,
  }));
  await repos.socialPosts.insertMany(records);
  return records;
}

// "Ngày" của bài tính theo giờ Việt Nam (UTC+7, không có giờ mùa hè).
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function vnDayRange(at: Date): { start: Date; end: Date } {
  const shifted = at.getTime() + VN_OFFSET_MS;
  const start = shifted - (((shifted % DAY_MS) + DAY_MS) % DAY_MS) - VN_OFFSET_MS;
  return { start: new Date(start), end: new Date(start + DAY_MS) };
}

// So khớp tiêu đề không phân biệt hoa/thường, khoảng trắng thừa, dạng Unicode tổ hợp/dựng sẵn.
function normalizeTitle(value: string | undefined): string {
  return (value || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

// Tin trùng = cùng NGÀY (giờ VN) + cùng NGUỒN (articleSource, gom theo sourceKey) + cùng TIÊU ĐỀ.
// Bài không có tiêu đề thì không đủ căn cứ để coi là trùng → luôn nhận.
export async function findDuplicateSocialPost(input: {
  title?: string;
  articleSource?: string;
  at?: Date;
  // Chỉ so trong cùng một thương hiệu. Bỏ trống = Qreview.
  brand?: Brand;
}): Promise<SocialPostRecord | null> {
  const title = normalizeTitle(input.title);
  if (!title) return null;
  const key = sourceKey(input.articleSource);
  const { start, end } = vnDayRange(input.at ?? new Date());
  const repos = await getRepos();
  const rows = await repos.socialPosts.since(start.toISOString());
  return (
    rows.find(
      (row) =>
        new Date(row.createdAt) < end &&
        brandOf(row.brand) === (input.brand ?? DEFAULT_BRAND) &&
        sourceKey(row.articleSource) === key &&
        normalizeTitle(row.title) === title,
    ) ?? null
  );
}

export async function deleteSocialPost(id: string): Promise<void> {
  const repos = await getRepos();
  await repos.socialPosts.remove(id);
}
