// Phần dùng chung của các route /api/forever. Server-only.
import { NextResponse } from 'next/server';
import { saveRevision } from '../store/revisions';
import { getForeverSite, saveForeverSite, type ForeverSiteSnapshot } from '../store/forever';
import { getThemeApiConfig } from './config';
import { findTheme, type ForeverTheme } from './themes';
import { createWeddingClient, WeddingApiError } from './wedding/client';
import { getPath, isValidSlug, type Wedding } from './wedding/content';

export function apiError(message: string, status: number, code?: string, details?: unknown) {
  return NextResponse.json({ error: message, code, details }, { status });
}

export function foreverErrorResponse(error: unknown) {
  if (error instanceof WeddingApiError) {
    // 401 của API theme KHÔNG phải hết phiên đăng nhập CRM → không trả 401 cho trình duyệt.
    if (error.status === 401) {
      return apiError('API key của theme không đúng. Hãy kiểm tra lại cấu hình API.', 502, error.code);
    }
    return apiError(error.message, error.status, error.code, error.details);
  }
  console.error('[forever]', error instanceof Error ? error.message : error);
  return apiError('Lỗi máy chủ khi xử lý dữ liệu Forever', 500, 'internal_error');
}

export async function weddingContext(themeKey: string, slug?: string) {
  const theme = findTheme(themeKey);
  if (!theme || theme.type !== 'wedding') {
    return { response: apiError('Không có theme này', 404, 'unknown_theme') };
  }
  if (slug !== undefined && !isValidSlug(slug)) {
    return { response: apiError('Slug không hợp lệ', 400, 'invalid_slug') };
  }
  const config = await getThemeApiConfig(theme);
  if (!config) {
    return { response: apiError('Theme này chưa được cấu hình API key', 409, 'not_configured') };
  }
  return { theme, client: createWeddingClient(config) };
}

export function weddingSnapshot(wedding: Wedding): ForeverSiteSnapshot {
  const metaTitle = getPath(wedding.content, 'meta.title');
  const couple = ['groom.shortName', 'bride.shortName']
    .map((path) => getPath(wedding.content, path))
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .join(' & ');
  return {
    title: (typeof metaTitle === 'string' && metaTitle) || couple || undefined,
    status: wedding.status,
    publicUrl: wedding.urls.home,
  };
}

// Cập nhật bản lưu tạm của trang ĐÃ có trong CRM. Lỗi ở đây không được làm hỏng thao tác
// đã thành công trên API theme.
export async function syncKnownSite(theme: ForeverTheme, wedding: Wedding) {
  try {
    if (await getForeverSite(theme.key, wedding.slug)) {
      await saveForeverSite(theme.key, wedding.slug, weddingSnapshot(wedding));
    }
  } catch (error) {
    console.error('[forever] Không cập nhật được bản lưu tạm:', error instanceof Error ? error.message : error);
  }
}

// Lưu nội dung trước khi sửa/xóa để có thể khôi phục thủ công.
export async function snapshotWedding(themeKey: string, wedding: Wedding, reason: string) {
  await saveRevision({
    connectionId: `forever:${themeKey}`,
    cmsPostId: wedding.slug,
    title: weddingSnapshot(wedding).title ?? wedding.slug,
    contentHtml: JSON.stringify(wedding.content),
    snapshotOk: true,
    reason,
  });
}

// Đọc lại trạng thái mới nhất sau một thao tác ghi. Đọc lỗi thì trả null (thao tác vẫn
// thành công), giao diện sẽ tự tải lại.
export async function readBack(
  theme: ForeverTheme,
  client: ReturnType<typeof createWeddingClient>,
  slug: string,
): Promise<Wedding | null> {
  try {
    const wedding = await client.get(slug);
    await syncKnownSite(theme, wedding);
    return wedding;
  } catch {
    return null;
  }
}
