// Chia nội dung dài thành nhiều phần để đăng Threads: phần 1 là bài chính, các phần sau đăng
// thành câu trả lời nối tiếp (chuỗi thread) — Threads giới hạn 500 ký tự mỗi bài.

export const THREADS_TEXT_MAX_LENGTH = 500;

// Threads tính emoji theo số byte UTF-8 (không phải 1 ký tự) → đếm như vậy để không bị từ chối.
// Chữ tiếng Việt dựng sẵn (NFC) vẫn tính 1 ký tự.
const EMOJI_CODE_POINT = /[\p{Extended_Pictographic}\p{Regional_Indicator}‍️⃣\u{1F3FB}-\u{1F3FF}]/u;

// TextEncoder (không dùng Buffer) để module chạy được cả ở client — giao diện dùng để báo trước số phần.
const encoder = new TextEncoder();

export function threadsTextLength(text: string): number {
  let length = 0;
  for (const char of text) length += EMOJI_CODE_POINT.test(char) ? encoder.encode(char).length : 1;
  return length;
}

// Ưu tiên cắt ở ranh giới tự nhiên: đoạn văn → dòng → câu → từ; cuối cùng mới cắt cứng.
const SEPARATORS: RegExp[] = [/(\n{2,})/, /(\n)/, /((?<=[.!?…;:])\s+)/, /(\s+)/];

function hardSplit(text: string, limit: number): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const char of text) {
    if (current && threadsTextLength(current + char) > limit) {
      chunks.push(current);
      current = '';
    }
    current += char;
  }
  if (current) chunks.push(current);
  return chunks;
}

function pack(text: string, limit: number, level: number): string[] {
  if (threadsTextLength(text) <= limit) return [text];
  if (level >= SEPARATORS.length) return hardSplit(text, limit);
  // split với nhóm bắt giữ → [đoạn, dấu tách, đoạn, dấu tách, ...]
  const tokens = text.split(SEPARATORS[level]);
  const chunks: string[] = [];
  let current = '';
  for (let i = 0; i < tokens.length; i += 2) {
    const unit = tokens[i];
    if (!unit) continue;
    const candidate = current ? current + (tokens[i - 1] ?? '') + unit : unit;
    if (threadsTextLength(candidate) <= limit) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    if (threadsTextLength(unit) <= limit) {
      current = unit;
    } else {
      const parts = pack(unit, limit, level + 1);
      chunks.push(...parts.slice(0, -1));
      current = parts[parts.length - 1] ?? '';
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// Gom lỗi đăng câu trả lời Threads từ kết quả /api/social-publish để giao diện báo cho người dùng
// (bài chính vẫn tính là đã đăng, nên nếu chỉ đếm số kênh lỗi thì lỗi này bị ẩn mất).
export function threadReplyIssues(
  results: Array<{ ok?: boolean; label?: string; result?: { threadReplies?: { errors?: string[] } } }>,
): string[] {
  return results.flatMap((item) => {
    const errors = item.ok ? (item.result?.threadReplies?.errors ?? []) : [];
    return errors.length ? [`${item.label ?? 'Threads'}: ${errors.join(' · ')}`] : [];
  });
}

// Trả về danh sách phần, mỗi phần ≤ limit. Nội dung rỗng → [] (bài chỉ có ảnh/video).
export function splitThreadsText(text: string, limit = THREADS_TEXT_MAX_LENGTH): string[] {
  const clean = text.normalize('NFC').trim();
  if (!clean) return [];
  return pack(clean, limit, 0)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}
