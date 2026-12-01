import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import {
  apiError,
  foreverErrorResponse,
  readBack,
  snapshotWedding,
  syncKnownSite,
  weddingContext,
} from '@/lib/forever/server';
import { WeddingApiError } from '@/lib/forever/wedding/client';
import { WeddingContentSchema, type JsonObject } from '@/lib/forever/wedding/content';
import { getForeverSite, removeForeverSite } from '@/lib/store/forever';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ theme: string; slug: string }> };

export async function GET(_req: Request, { params }: Context) {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  try {
    const { theme, slug } = await params;
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    const wedding = await context.client.get(slug);
    await syncKnownSite(context.theme, wedding);
    const site = await getForeverSite(context.theme.key, slug);
    return NextResponse.json({ wedding, customerId: site?.customerId ?? null });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

const PatchSchema = z.object({
  patch: WeddingContentSchema,
  // updatedAt của bản mà người dùng đã xem khi duyệt thay đổi.
  expectedUpdatedAt: z.string().max(60).optional(),
});

export async function PATCH(req: Request, { params }: Context) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !Object.keys(parsed.data.patch).length) {
    return apiError('Nội dung gửi lên không hợp lệ', 400, 'invalid_data');
  }
  try {
    const { theme, slug } = await params;
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    const current = await context.client.get(slug);
    const expected = parsed.data.expectedUpdatedAt;
    if (expected && current.updatedAt && expected !== current.updatedAt) {
      return apiError(
        'Thiệp vừa được thay đổi ở nơi khác. Hãy tải lại trang rồi sửa tiếp.',
        409,
        'stale',
      );
    }
    await snapshotWedding(context.theme.key, current, 'Trước khi sửa nội dung thiệp từ CRM');
    await context.client.update(slug, parsed.data.patch as JsonObject);
    return NextResponse.json({ wedding: await readBack(context.theme, context.client, slug) });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

// DELETE ?confirm=<slug> → xóa thiệp và toàn bộ ảnh trên website. Không khôi phục được ảnh.
export async function DELETE(req: Request, { params }: Context) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  try {
    const { theme, slug } = await params;
    if (new URL(req.url).searchParams.get('confirm') !== slug) {
      return apiError('Thiếu xác nhận xóa', 400, 'confirm_required');
    }
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    try {
      const current = await context.client.get(slug);
      await snapshotWedding(context.theme.key, current, 'Trước khi xóa thiệp từ CRM');
      await context.client.remove(slug);
    } catch (error) {
      // Thiệp đã bị xóa ở nơi khác: chỉ còn việc dọn liên kết trong CRM.
      if (!(error instanceof WeddingApiError && error.code === 'not_found')) throw error;
    }
    await removeForeverSite(context.theme.key, slug);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
