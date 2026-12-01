import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth/current';
import { CustomerSchema } from '@/lib/forever/customer-schema';
import { apiError, foreverErrorResponse } from '@/lib/forever/server';
import { createForeverCustomer, listForeverCustomers, listForeverSites } from '@/lib/store/forever';

export const dynamic = 'force-dynamic';

// Danh sách khách kèm các trang theme mỗi khách đang dùng.
export async function GET() {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  try {
    const [customers, sites] = await Promise.all([listForeverCustomers(), listForeverSites()]);
    return NextResponse.json({
      customers: customers.map((customer) => ({
        ...customer,
        sites: sites.filter((site) => site.customerId === customer.id),
      })),
    });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

export async function POST(req: Request) {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  const parsed = CustomerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError('Cần nhập tên khách; email (nếu có) phải đúng định dạng', 400);
  try {
    return NextResponse.json({ customer: await createForeverCustomer(parsed.data) }, { status: 201 });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
