import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import { getThemeApiConfig, getThemeConfigStatus, saveThemeConfig } from '@/lib/forever/config';
import { apiError, foreverErrorResponse } from '@/lib/forever/server';
import { findTheme, type ForeverTheme } from '@/lib/forever/themes';
import { createWeddingClient } from '@/lib/forever/wedding/client';
import { assertPublicUrl } from '@/lib/security/ssrf';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ theme: string }> };

const Schema = z.object({
  baseUrl: z.string().trim().max(500).url(),
  apiKey: z.string().trim().max(500).optional(),
});

async function readInput(req: Request, theme: ForeverTheme) {
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return { response: apiError('Địa chỉ API không hợp lệ', 400) };
  const baseUrl = parsed.data.baseUrl.replace(/\/+$/, '');
  if (!baseUrl.startsWith('https://')) {
    return { response: apiError('Địa chỉ API phải dùng https', 400) };
  }
  try {
    assertPublicUrl(baseUrl);
  } catch (error) {
    return { response: apiError(error instanceof Error ? error.message : 'URL bị chặn', 400) };
  }
  // Đổi địa chỉ thì phải nhập lại key: nếu không, key đã lưu sẽ bị gửi tới máy chủ mới.
  if (!parsed.data.apiKey) {
    const status = await getThemeConfigStatus(theme);
    if (!status.hasKey || status.baseUrl !== baseUrl) {
      return { response: apiError('Vui lòng nhập API key cho địa chỉ này', 400, 'key_required') };
    }
  }
  return { baseUrl, apiKey: parsed.data.apiKey };
}

export async function GET(_req: Request, { params }: Context) {
  const g = await guard('connections:manage');
  if ('response' in g) return g.response;
  const theme = findTheme((await params).theme);
  if (!theme) return apiError('Không có theme này', 404);
  return NextResponse.json({ config: await getThemeConfigStatus(theme) });
}

export async function PUT(req: Request, { params }: Context) {
  const g = await guard('connections:manage');
  if ('response' in g) return g.response;
  const theme = findTheme((await params).theme);
  if (!theme) return apiError('Không có theme này', 404);
  try {
    const input = await readInput(req, theme);
    if ('response' in input) return input.response;
    await saveThemeConfig(theme, input);
    return NextResponse.json({ config: await getThemeConfigStatus(theme) });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}

// Kiểm tra kết nối (chỉ đọc danh sách, không thay đổi gì trên website).
export async function POST(req: Request, { params }: Context) {
  const g = await guard('connections:manage');
  if ('response' in g) return g.response;
  const theme = findTheme((await params).theme);
  if (!theme) return apiError('Không có theme này', 404);
  try {
    const input = await readInput(req, theme);
    if ('response' in input) return input.response;
    const apiKey = input.apiKey || (await getThemeApiConfig(theme))!.apiKey;
    await createWeddingClient({ baseUrl: input.baseUrl, apiKey }).list({ limit: 1 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
