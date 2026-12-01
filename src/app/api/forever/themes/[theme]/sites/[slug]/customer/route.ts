import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import {
  apiError,
  foreverErrorResponse,
  weddingContext,
  weddingSnapshot,
} from '@/lib/forever/server';
import { getForeverCustomer, saveForeverSite } from '@/lib/store/forever';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ theme: string; slug: string }> };

const Schema = z.object({ customerId: z.string().min(1).max(80).nullable() });

// Gán / bỏ gán khách cho một trang. Chỉ ghi trong CRM, không đổi gì trên website.
export async function PUT(req: Request, { params }: Context) {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError('Tham số không hợp lệ', 400);
  try {
    const { theme, slug } = await params;
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    const { customerId } = parsed.data;
    if (customerId && !(await getForeverCustomer(customerId))) {
      return apiError('Không tìm thấy khách hàng', 404);
    }
    // Chỉ lưu trang có thật trên website (cũng là cách nhận trang được tạo ngoài CRM).
    const wedding = await context.client.get(slug);
    await saveForeverSite(context.theme.key, slug, weddingSnapshot(wedding), customerId);
    return NextResponse.json({ customerId });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
