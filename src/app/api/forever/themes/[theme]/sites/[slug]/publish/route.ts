import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth/current';
import { foreverErrorResponse, readBack, weddingContext } from '@/lib/forever/server';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ theme: string; slug: string }> };

async function change(params: Context['params'], action: 'publish' | 'unpublish') {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  try {
    const { theme, slug } = await params;
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    await context.client[action](slug);
    return NextResponse.json({ wedding: await readBack(context.theme, context.client, slug) });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

export async function POST(_req: Request, { params }: Context) {
  return change(params, 'publish');
}

// Gỡ về nháp: trang trả về 404 cho khách.
export async function DELETE(_req: Request, { params }: Context) {
  return change(params, 'unpublish');
}
