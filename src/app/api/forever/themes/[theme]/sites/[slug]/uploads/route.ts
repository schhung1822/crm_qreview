import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import { apiError, foreverErrorResponse, weddingContext } from '@/lib/forever/server';
import { checkAssetFile, WEDDING_ASSET_NAMES } from '@/lib/forever/wedding/content';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ theme: string; slug: string }> };

const Schema = z.object({
  files: z
    .array(
      z.object({
        name: z.enum(WEDDING_ASSET_NAMES),
        contentType: z.string().max(80),
        size: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(WEDDING_ASSET_NAMES.length),
});

// Chỉ xin link tải lên; trình duyệt PUT thẳng file lên R2 bằng link tạm thời này.
export async function POST(req: Request, { params }: Context) {
  const g = await guard('content:publish');
  if ('response' in g) return g.response;
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError('Danh sách file không hợp lệ', 400, 'invalid_data');
  const invalid = parsed.data.files.find((file) =>
    checkAssetFile(file.name, file.contentType, file.size),
  );
  if (invalid) {
    return apiError(`File "${invalid.name}" sai định dạng hoặc quá lớn`, 400, 'invalid_file_type');
  }
  try {
    const { theme, slug } = await params;
    const context = await weddingContext(theme, slug);
    if ('response' in context) return context.response;
    return NextResponse.json(await context.client.requestUploads(slug, parsed.data.files));
  } catch (error) {
    return foreverErrorResponse(error);
  }
}
