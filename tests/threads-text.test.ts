import { describe, expect, it } from 'vitest';
import {
  splitThreadsText,
  threadReplyIssues,
  threadsTextLength,
} from '../src/lib/social-publishing/threads-text';

describe('threadsTextLength', () => {
  it('chữ tiếng Việt tính 1 ký tự, emoji tính theo byte UTF-8', () => {
    expect(threadsTextLength('Kiểm chứng')).toBe(10);
    expect(threadsTextLength('😀')).toBe(4);
    expect(threadsTextLength('❤️')).toBe(6); // U+2764 (3 byte) + VS16 (3 byte)
  });
});

describe('splitThreadsText', () => {
  it('giữ nguyên nội dung ngắn, bỏ nội dung rỗng', () => {
    expect(splitThreadsText('  Xin chào  ')).toEqual(['Xin chào']);
    expect(splitThreadsText('   ')).toEqual([]);
  });

  it('ưu tiên cắt theo đoạn văn', () => {
    const a = 'A'.repeat(300);
    const b = 'B'.repeat(300);
    expect(splitThreadsText(`${a}\n\n${b}`)).toEqual([a, b]);
  });

  it('cắt theo câu khi một đoạn quá dài, không cắt giữa câu', () => {
    const sentence = `${'x'.repeat(95)} kết.`; // 100 ký tự
    const text = Array.from({ length: 8 }, () => sentence).join(' ');
    const parts = splitThreadsText(text);
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      expect(threadsTextLength(part)).toBeLessThanOrEqual(500);
      expect(part.endsWith('kết.')).toBe(true);
    }
    expect(parts.join(' ')).toBe(text);
  });

  it('cắt theo từ khi không có dấu câu và cắt cứng khi một từ quá dài', () => {
    const words = Array.from({ length: 200 }, (_, i) => `tu${i}`).join(' ');
    for (const part of splitThreadsText(words)) expect(threadsTextLength(part)).toBeLessThanOrEqual(500);
    const long = 'z'.repeat(1200);
    expect(splitThreadsText(long).map((p) => p.length)).toEqual([500, 500, 200]);
  });

  it('không vượt giới hạn khi có emoji', () => {
    const text = '😀'.repeat(300);
    const parts = splitThreadsText(text);
    for (const part of parts) expect(threadsTextLength(part)).toBeLessThanOrEqual(500);
    expect(parts.join('')).toBe(text);
  });
});

describe('threadReplyIssues', () => {
  it('chỉ gom lỗi câu trả lời của kênh đã đăng thành công', () => {
    expect(
      threadReplyIssues([
        { ok: true, label: 'Threads', result: { threadReplies: { errors: ['Phần 2 lỗi: x'] } } },
        { ok: true, label: 'Facebook', result: {} },
        { ok: false, label: 'Instagram' },
      ]),
    ).toEqual(['Threads: Phần 2 lỗi: x']);
  });
});
