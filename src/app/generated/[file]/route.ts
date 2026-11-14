// Phục vụ media tự sinh/tải lên (thư mục generated/<file>) qua ROUTE ĐỘNG - đọc đĩa mỗi request.
// Lý do: ở chế độ production (next start), thư mục public chỉ được "chụp" lúc build → file sinh
// SAU khi server chạy sẽ 404 nếu dựa vào static. Route động đọc file lúc request nên chạy đúng
// cả dev lẫn production. URL giữ nguyên "/generated/<file>" (không phá reference đã lưu trong bài).
// File được STREAM (không đọc hết vào RAM) và hỗ trợ Range để trình duyệt tua video, bot mạng xã
// hội tải video theo đoạn.
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { bundledGeneratedImageDir, generatedImageDir } from '@/lib/generated-dir';
import { parseByteRange } from '@/lib/media/byte-range';
import { getGeneratedImageBlob } from '@/lib/store/generated-images';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
};

const CACHE = 'public, max-age=31536000, immutable';

async function locate(name: string): Promise<{ file: string; size: number } | null> {
  for (const dir of new Set([generatedImageDir(), bundledGeneratedImageDir()])) {
    const file = path.join(dir, name);
    const stat = await fs.stat(file).catch(() => null);
    if (stat?.isFile()) return { file, size: stat.size };
  }
  return null;
}

function stream(file: string, start?: number, end?: number): ReadableStream<Uint8Array> {
  return Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>;
}

async function serve(req: Request, props: { params: Promise<{ file: string }> }, headOnly: boolean) {
  const params = await props.params;
  const raw = params.file;
  const name = path.basename(raw); // chặn path traversal (../, đường dẫn tuyệt đối)
  // Chỉ nhận tên file 1 đoạn, ký tự an toàn, có phần mở rộng hợp lệ.
  if (!name || name !== raw || !/^[A-Za-z0-9._-]+$/.test(name)) {
    return new NextResponse('Not found', { status: 404 });
  }
  const type = TYPES[path.extname(name).toLowerCase()];
  if (!type) return new NextResponse('Not found', { status: 404 });

  const found = await locate(name);
  if (!found) {
    // Ảnh có bản sao base64 trong store (video thì không) — dùng khi đĩa mất file.
    const stored = await getGeneratedImageBlob(name).catch(() => null);
    if (!stored) return new NextResponse('Not found', { status: 404 });
    const buf = Buffer.from(stored.dataBase64, 'base64');
    return new NextResponse(headOnly ? null : buf, {
      headers: { 'Content-Type': stored.contentType || type, 'Content-Length': String(buf.length), 'Cache-Control': CACHE },
    });
  }

  const baseHeaders = { 'Content-Type': type, 'Cache-Control': CACHE, 'Accept-Ranges': 'bytes' };
  const range = parseByteRange(req.headers.get('range'), found.size);
  if (range === 'unsatisfiable') {
    return new NextResponse(null, { status: 416, headers: { ...baseHeaders, 'Content-Range': `bytes */${found.size}` } });
  }
  if (range) {
    return new NextResponse(headOnly ? null : stream(found.file, range.start, range.end), {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Length': String(range.end - range.start + 1),
        'Content-Range': `bytes ${range.start}-${range.end}/${found.size}`,
      },
    });
  }
  return new NextResponse(headOnly ? null : stream(found.file), {
    headers: { ...baseHeaders, 'Content-Length': String(found.size) },
  });
}

export function GET(req: Request, props: { params: Promise<{ file: string }> }) {
  return serve(req, props, false);
}

export function HEAD(req: Request, props: { params: Promise<{ file: string }> }) {
  return serve(req, props, true);
}
