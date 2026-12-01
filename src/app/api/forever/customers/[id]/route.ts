import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth/current';
import { CustomerSchema } from '@/lib/forever/customer-schema';
import { apiError, foreverErrorResponse } from '@/lib/forever/server';
import { deleteForeverCustomer, updateForeverCustomer } from '@/lib/store/forever';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Context) {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  const parsed = CustomerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError('Cần nhập tên khách; email (nếu có) phải đúng định dạng', 400);
  try {
    const customer = await updateForeverCustomer((await params).id, parsed.data);
    return customer ? NextResponse.json({ customer }) : apiError('Không tìm thấy khách hàng', 404);
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

// Xóa khách khỏi CRM; các trang của khách vẫn còn trên website và trở về "chưa gán".
export async function DELETE(_req: Request, { params }: Context) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  try {
    await deleteForeverCustomer((await params).id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
