// Nhận ảnh thiết kế (JPEG) từ xưởng ảnh và trả URL công khai để đăng mạng xã hội.
// Không đi qua /api/image-library/upload vì route đó nén WebP chất lượng thấp, còn Instagram
// chỉ nhận JPEG.
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { z } from 'zod';
import { saveGeneratedImage } from '@/lib/ai/image-store';
import { guard } from '@/lib/auth/current';
import { exportDimensions, SIZES, type Design } from '@/lib/forever/studio/design';
import { clientIp, rateLimit } from '@/lib/security/rate-limit';
import { publicMediaBaseUrl } from '@/lib/social-publishing/public-media';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 3.8 * 1024 * 1024; // cùng ngưỡng với ảnh mạng xã hội đã xử lý
const PREFIX = 'data:image/jpeg;base64,';

const Schema = z.object({
  dataUri: z
    .string()
    .startsWith(PREFIX)
    .max(Math.ceil((MAX_BYTES * 4) / 3) + PREFIX.length + 4),
  name: z.string().max(200).optional(),
});

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(req: Request) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const rl = rateLimit(`studio:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) return fail(`Thử lại sau ${rl.retryAfter}s.`, 429);

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Ảnh không hợp lệ hoặc quá lớn', 400);

  // Chỉ nhận đúng kích thước xưởng ảnh xuất ra.
  const base64 = parsed.data.dataUri.slice(PREFIX.length);
  const metadata = await sharp(Buffer.from(base64, 'base64'))
    .metadata()
    .catch(() => null);
  const allowed = (Object.keys(SIZES) as Design['size'][]).map(exportDimensions);
  if (
    metadata?.format !== 'jpeg' ||
    !allowed.some((size) => size.width === metadata.width && size.height === metadata.height)
  ) {
    return fail('Ảnh không đúng định dạng của xưởng ảnh', 400);
  }

  // Kiểm trước khi lưu: không có địa chỉ công khai thì ảnh lưu ra cũng không đăng được.
  let baseUrl: string;
  try {
    baseUrl = publicMediaBaseUrl(req);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'APP_URL không hợp lệ', 409);
  }

  try {
    const path = await saveGeneratedImage(base64, parsed.data.name || 'forever', {
      format: 'jpeg',
      reencode: false,
    });
    return NextResponse.json({ url: `${baseUrl}${path}` });
  } catch (error) {
    console.error('[studio] Lưu ảnh lỗi:', error instanceof Error ? error.message : error);
    return fail('Không lưu được ảnh lên máy chủ', 500);
  }
}
