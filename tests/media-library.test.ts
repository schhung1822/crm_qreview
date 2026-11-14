import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/store/image-library', () => ({ registerImage: vi.fn(async () => {}) }));

import { parseByteRange } from '../src/lib/media/byte-range';
import { saveUploadedVideo, sniffVideoType, VideoUploadError } from '../src/lib/media/video-store';
import { registerImage } from '../src/lib/store/image-library';

const mp4Head = () => {
  const buf = Buffer.alloc(64, 0);
  buf.write('ftypisom', 4, 'ascii');
  return buf;
};

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

describe('sniffVideoType', () => {
  it('nhận diện MP4, MOV, WebM từ byte đầu', () => {
    expect(sniffVideoType(mp4Head())).toBe('mp4');
    const mov = Buffer.alloc(16, 0);
    mov.write('ftypqt  ', 4, 'ascii');
    expect(sniffVideoType(mov)).toBe('mov');
    expect(sniffVideoType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('webm');
  });

  it('từ chối file không phải video', () => {
    expect(sniffVideoType(Buffer.from('<html><body>hi</body>'))).toBeNull();
    expect(sniffVideoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
  });
});

describe('parseByteRange', () => {
  it('xử lý khoảng đầy đủ, mở và hậu tố', () => {
    expect(parseByteRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(parseByteRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseByteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseByteRange('bytes=0-5000', 1000)).toEqual({ start: 0, end: 999 });
  });

  it('trả toàn bộ file khi không có/không hiểu Range, 416 khi vượt kích thước', () => {
    expect(parseByteRange(null, 1000)).toBeNull();
    expect(parseByteRange('bytes=0-1,5-9', 1000)).toBeNull();
    expect(parseByteRange('bytes=1000-', 1000)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=50-10', 1000)).toBe('unsatisfiable');
  });
});

describe('saveUploadedVideo', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'media-lib-'));
    vi.stubEnv('GENERATED_IMAGE_DIR', dir);
    vi.mocked(registerImage).mockClear();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('ghi video xuống thư mục generated và ghi nhận vào thư viện', async () => {
    const saved = await saveUploadedVideo(streamOf(mp4Head(), Buffer.alloc(1000, 7)), 'video/mp4', 'Tinh dầu 1');
    expect(saved.file).toMatch(/^tinh-dau-1-[0-9a-f]{6}\.mp4$/);
    expect(saved.url).toBe(`/generated/${saved.file}`);
    expect(saved.size).toBe(1064);
    expect((await fs.stat(path.join(dir, saved.file))).size).toBe(1064);
    expect(registerImage).toHaveBeenCalledWith(saved.file, 'upload', 'Tinh dầu 1');
  });

  it('từ chối MIME không hỗ trợ và nội dung giả mạo, không để lại file rác', async () => {
    await expect(saveUploadedVideo(streamOf(mp4Head()), 'video/x-msvideo')).rejects.toBeInstanceOf(VideoUploadError);
    await expect(saveUploadedVideo(streamOf(Buffer.from('<?php echo 1; ?>'.padEnd(64))), 'video/mp4')).rejects.toThrow(
      /không phải video/,
    );
    expect(await fs.readdir(dir)).toEqual([]);
    expect(registerImage).not.toHaveBeenCalled();
  });
});
