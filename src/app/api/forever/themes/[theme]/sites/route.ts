import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import {
  apiError,
  foreverErrorResponse,
  readBack,
  syncKnownSite,
  weddingContext,
  weddingSnapshot,
} from '@/lib/forever/server';
import {
  isValidSlug,
  pruneContent,
  WeddingContentSchema,
  type JsonObject,
} from '@/lib/forever/wedding/content';
import {
  getForeverCustomer,
  getForeverSite,
  listForeverCustomers,
  listForeverSites,
  saveForeverSite,
} from '@/lib/store/forever';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ theme: string }> };

export async function GET(req: Request, { params }: Context) {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  try {
    const context = await weddingContext((await params).theme);
    if ('response' in context) return context.response;
    const cursor = new URL(req.url).searchParams.get('cursor')?.slice(0, 500) || undefined;
    const { weddings, nextCursor } = await context.client.list({ cursor });
    await Promise.all(weddings.map((wedding) => syncKnownSite(context.theme, wedding)));
    const [sites, customers] = await Promise.all([listForeverSites(), listForeverCustomers()]);
    const customerById = new Map(customers.map((customer) => [customer.id, customer]));
    const customerBySlug = new Map(
      sites
        .filter((site) => site.themeKey === context.theme.key && site.customerId)
        .map((site) => [site.slug, customerById.get(site.customerId!)]),
    );
    return NextResponse.json({
      sites: weddings.map((wedding) => {
        const customer = customerBySlug.get(wedding.slug);
        return {
          slug: wedding.slug,
          ...weddingSnapshot(wedding),
          updatedAt: wedding.updatedAt,
          customer: customer ? { id: customer.id, name: customer.name } : null,
        };
      }),
      nextCursor,
    });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

const CreateSchema = z.object({
  slug: z.string().trim().refine(isValidSlug),
  customerId: z.string().max(80).optional(),
  content: WeddingContentSchema.optional(),
});

// Tạo thiệp ở trạng thái nháp (khách chưa xem được).
export async function POST(req: Request, { params }: Context) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const parsed = CreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError('Slug chỉ gồm chữ thường không dấu, số và dấu -, tối đa 60 ký tự', 400, 'invalid_slug');
  }
  try {
    const context = await weddingContext((await params).theme);
    if ('response' in context) return context.response;
    const { slug, customerId } = parsed.data;
    // Đọc DB TRƯỚC khi tạo trên website: DB lỗi (vd thiếu bảng) thì không để lại thiệp mồ côi.
    await getForeverSite(context.theme.key, slug);
    if (customerId && !(await getForeverCustomer(customerId))) {
      return apiError('Không tìm thấy khách hàng', 404);
    }
    await context.client.create(slug, pruneContent((parsed.data.content ?? {}) as JsonObject));
    await saveForeverSite(context.theme.key, slug, { status: 'draft' }, customerId ?? null);
    await readBack(context.theme, context.client, slug);
    return NextResponse.json({ slug }, { status: 201 });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
