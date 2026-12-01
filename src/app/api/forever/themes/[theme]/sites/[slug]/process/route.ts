import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import { apiError, foreverErrorResponse, readBack, weddingContext } from '@/lib/forever/server';
import { WEDDING_ASSET_NAMES } from '@/lib/forever/wedding/content';

export const dynamic = 'force-dynamic';
// API thiệp cho mỗi lần xử lý tối đa 60 giây.
export const maxDuration = 90;

type Context = { params: Promise<{ theme: string; slug: string }> };

const Schema = z.object({
  names: z.array(z.enum(WEDDING_ASSET_NAMES)).min(1).optional(),
  keepBackgroundColor: z.boolean().optional(),
});

export async function POST(req: Request, { params }: Context) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError('Tham số không hợp lệ', 400, 'invalid_data');
  try {
    const { theme, slug } = await params;
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    const result = await context.client.process(slug, parsed.data);
    return NextResponse.json({ ...result, wedding: await readBack(context.theme, context.client, slug) });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
