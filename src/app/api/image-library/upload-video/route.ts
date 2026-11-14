// POST /api/image-library/upload-video?name=<tên> → tải video lên Thư viện media.
// Body là NGUYÊN file video (không base64/multipart), Content-Type = MIME của video; server ghi
// dạng stream xuống đĩa nên video lớn không chiếm RAM.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { guard } from '@/lib/auth/current';
import { VIDEO_MAX_BYTES } from '@/lib/media/limits';
import { saveUploadedVideo, VideoUploadError } from '@/lib/media/video-store';
import { clientIp, rateLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const Query = z.object({ name: z.string().trim().max(200).optional() });

export async function POST(req: Request) {
  const g = await guard('content:write');
  if ('response' in g) return g.response;
  const rl = rateLimit(`vidup:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: `Thử lại sau ${rl.retryAfter}s.` }, { status: 429 });

  const parsed = Query.safeParse({ name: new URL(req.url).searchParams.get('name') ?? undefined });
  if (!parsed.success) return NextResponse.json({ error: 'Tên video không hợp lệ.' }, { status: 400 });
  // Chặn sớm theo Content-Length (nếu có); giới hạn thật vẫn được đếm khi stream.
  const declaredSize = Number(req.headers.get('content-length'));
  if (Number.isFinite(declaredSize) && declaredSize > VIDEO_MAX_BYTES) {
    return NextResponse.json(
      { error: `Video vượt quá ${Math.round(VIDEO_MAX_BYTES / 1024 / 1024)} MB.` },
      { status: 413 },
    );
  }

  try {
    const saved = await saveUploadedVideo(
      req.body,
      req.headers.get('content-type') ?? '',
      parsed.data.name || undefined,
    );
    return NextResponse.json(saved);
  } catch (error) {
    if (error instanceof VideoUploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Tải video lên thất bại.' }, { status: 502 });
  }
}
