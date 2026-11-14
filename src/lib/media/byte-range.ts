// Phân tích header Range (RFC 9110) cho MỘT khoảng byte — đủ cho trình duyệt tua video và bot
// mạng xã hội tải video theo đoạn. Nhiều khoảng (bytes=0-1,5-9) không hỗ trợ → trả toàn bộ file.
export type ByteRange = { start: number; end: number } | 'unsatisfiable' | null;

export function parseByteRange(header: string | null, size: number): ByteRange {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  if (size <= 0) return 'unsatisfiable';
  if (!rawStart) {
    // bytes=-N → N byte cuối
    const suffix = Number(rawEnd);
    if (suffix <= 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(rawStart);
  if (start >= size) return 'unsatisfiable';
  const end = rawEnd ? Math.min(Number(rawEnd), size - 1) : size - 1;
  if (end < start) return 'unsatisfiable';
  return { start, end };
}
