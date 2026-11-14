// Lưu video tải lên Thư viện media vào cùng thư mục với ảnh (/generated/<file>) để dùng chung
// URL công khai — mạng xã hội (TikTok, Reels, YouTube...) cần tải video từ URL này.
// Server-only. Ghi dạng STREAM xuống đĩa: video tới hàng trăm MB, không đọc hết vào RAM và KHÔNG
// sao lưu base64 vào store như ảnh (sẽ phình file JSON).
import { randomBytes } from 'node:crypto';
import { createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { generatedImageDir } from '../generated-dir';
import { registerImage } from '../store/image-library';
import { slugifyName } from '../ai/image-store';
import { VIDEO_MAX_BYTES, VIDEO_UPLOAD_TYPES } from './limits';

export class VideoUploadError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'VideoUploadError';
  }
}

// Nhận diện định dạng thật từ byte đầu file (không tin Content-Type do client gửi).
// MP4/MOV: hộp "ftyp" ở byte 4–7 (một số MOV cũ bắt đầu bằng moov/mdat/wide/free).
// WebM (Matroska/EBML): 1A 45 DF A3.
export function sniffVideoType(head: Uint8Array): 'mp4' | 'mov' | 'webm' | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  if (head.length < 12) return null;
  const box = String.fromCharCode(head[4], head[5], head[6], head[7]);
  if (box === 'ftyp') {
    const brand = String.fromCharCode(head[8], head[9], head[10], head[11]);
    return brand === 'qt  ' ? 'mov' : 'mp4';
  }
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(box)) return 'mov';
  return null;
}

// Đếm byte khi stream đi qua; vượt giới hạn → dừng ngay, không ghi tiếp.
function byteLimit(max: number): Transform {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      if (total > max) callback(new VideoUploadError(`Video vượt quá ${Math.round(max / 1024 / 1024)} MB`, 413));
      else callback(null, chunk);
    },
  });
}

export async function saveUploadedVideo(
  body: ReadableStream<Uint8Array> | null,
  contentType: string,
  displayName?: string,
): Promise<{ file: string; url: string; size: number }> {
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const declared = VIDEO_UPLOAD_TYPES[mime];
  if (!declared) throw new VideoUploadError('Chỉ nhận video MP4, MOV hoặc WebM');
  if (!body) throw new VideoUploadError('Không có dữ liệu video');

  const dir = generatedImageDir();
  await fs.mkdir(dir, { recursive: true });
  const slug = slugifyName(displayName ?? '') || 'video';
  const tmp = path.join(dir, `.upload-${randomBytes(6).toString('hex')}.part`);
  try {
    await pipeline(
      Readable.fromWeb(body as WebReadableStream<Uint8Array>),
      byteLimit(VIDEO_MAX_BYTES),
      createWriteStream(tmp),
    );
    const handle = await fs.open(tmp, 'r');
    const head = new Uint8Array(12);
    let size = 0;
    try {
      await handle.read(head, 0, 12, 0);
      size = (await handle.stat()).size;
    } finally {
      await handle.close();
    }
    if (!size) throw new VideoUploadError('File video rỗng');
    const actual = sniffVideoType(head);
    if (!actual) throw new VideoUploadError('File không phải video MP4, MOV hoặc WebM hợp lệ');
    // MP4 và MOV cùng cấu trúc ISO BMFF → giữ đuôi theo MIME khai báo; WebM phải khớp hẳn.
    const ext = actual === 'webm' || declared === 'webm' ? actual : declared;
    const file = `${slug}-${randomBytes(3).toString('hex')}.${ext}`;
    await fs.rename(tmp, path.join(dir, file));
    await registerImage(file, 'upload', displayName);
    return { file, url: `/generated/${file}`, size };
  } catch (error) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw error;
  }
}
