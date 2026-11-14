import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import { runWithBiz } from '@/lib/biz/context';
import { DEFAULT_KIE_MODEL, KIE_MODELS, isKieModelId } from '@/lib/ai/kie-models';
import { BudgetError, KieError, PlanError, kieReady } from '@/lib/ai/providers';
import { clientIp, rateLimit } from '@/lib/security/rate-limit';
import { SummarizeError, summarizeSourceArticle } from '@/lib/social-publishing/summarize';

export const dynamic = 'force-dynamic';

// GET → modal chỉnh sửa biết đã có key kie.ai chưa + danh sách model chọn được.
export async function GET() {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const configured = await runWithBiz({ userId: g.user.id, bizId: g.bizId }, () => kieReady());
  return NextResponse.json({
    configured,
    defaultModel: DEFAULT_KIE_MODEL,
    models: KIE_MODELS.map((model) => ({ id: model.id, label: model.label })),
  });
}

const BodySchema = z.object({
  url: z.string().trim().min(1).max(4000),
  model: z.string().refine(isKieModelId),
  title: z.string().max(300).optional(),
});

// POST → tải bài nguồn, tóm tắt bằng model đã chọn, trả nội dung để điền vào ô "Nội dung".
// KHÔNG lưu và KHÔNG đăng gì — người dùng tự xem lại rồi bấm duyệt như bình thường.
export async function POST(req: Request) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const rl = rateLimit(`social-summarize:${g.user.id}:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu tóm tắt. Thử lại sau ${rl.retryAfter}s.` },
      { status: 429 },
    );
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Tham số không hợp lệ' }, { status: 400 });
  }
  const { url, title } = parsed.data;
  const model = isKieModelId(parsed.data.model) ? parsed.data.model : DEFAULT_KIE_MODEL;

  try {
    const result = await runWithBiz({ userId: g.user.id, bizId: g.bizId }, () =>
      summarizeSourceArticle({ url, model, title }),
    );
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SummarizeError || error instanceof KieError) {
      // 401 của kie.ai là lỗi KEY tích hợp, không phải phiên đăng nhập app → trả 400 để client
      // không hiểu nhầm là bị đăng xuất. Mã ngoài dải chuẩn của kie.ai (455, 501, 505…) → 502.
      const status =
        error.status === 401 ? 400 : error.status >= 400 && error.status < 600 ? error.status : 502;
      return NextResponse.json({ error: error.message }, { status });
    }
    if (error instanceof BudgetError || error instanceof PlanError) {
      return NextResponse.json({ error: error.message }, { status: 402 });
    }
    console.error(
      '[social-summarize] failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Không thể tóm tắt bài viết' },
      { status: 502 },
    );
  }
}
