// Tóm tắt bài viết nguồn thành nội dung bài đăng mạng xã hội bằng model kie.ai.
// Chỉ được gọi khi người dùng bấm "Tóm tắt bằng AI" trong modal chỉnh sửa bài đăng — kết quả
// CHỈ điền vào ô nội dung để người dùng xem/sửa rồi tự duyệt, không tự đăng. Server-only.
import { z } from 'zod';
import { extractJson } from '../ai/json';
import type { KieModelId } from '../ai/kie-models';
import { renderPrompt } from '../ai/prompt-store';
import { completeKie } from '../ai/providers';
import { extractFromUrl } from '../ingest/extract';
import { assertPublicUrl } from '../security/ssrf';

// ~20k ký tự (≈ 6-8k token) đủ cho một bài báo; cắt bớt để chi phí mỗi lần tóm tắt luôn nhỏ.
const MAX_SOURCE_CHARS = 20_000;
// Trang bóc được quá ít chữ thường là trang chặn bot / nội dung tải bằng JavaScript.
const MIN_SOURCE_CHARS = 200;

const SummarySchema = z.object({
  content: z.string().trim().min(20).max(5_000),
});

export class SummarizeError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'SummarizeError';
  }
}

export interface SummarizeInput {
  url: string;
  model: KieModelId;
  title?: string;
}

export interface SummarizeResult {
  content: string;
  model: KieModelId;
  sourceTitle?: string;
  credits?: number;
}

async function readSource(url: string): Promise<{ text: string; title?: string }> {
  if (!/^https?:\/\//i.test(url)) {
    throw new SummarizeError('Link bài viết nguồn phải là URL http(s).');
  }
  try {
    assertPublicUrl(url);
  } catch (error) {
    throw new SummarizeError(error instanceof Error ? error.message : 'URL không hợp lệ');
  }
  let extracted: Awaited<ReturnType<typeof extractFromUrl>>;
  try {
    extracted = await extractFromUrl(url);
  } catch (error) {
    throw new SummarizeError(
      `Không tải được bài viết nguồn: ${error instanceof Error ? error.message : 'lỗi mạng'}`,
      502,
    );
  }
  const text = extracted.text.trim();
  if (text.length < MIN_SOURCE_CHARS) {
    throw new SummarizeError(
      'Không đọc được nội dung bài viết nguồn (trang có thể chặn truy cập tự động hoặc tải nội dung bằng JavaScript).',
      422,
    );
  }
  return { text: text.slice(0, MAX_SOURCE_CHARS), title: extracted.title };
}

export async function summarizeSourceArticle(input: SummarizeInput): Promise<SummarizeResult> {
  const source = await readSource(input.url.trim());
  const prompt = await renderPrompt('social_post_summary', {
    ngon_ngu: 'Tiếng Việt',
    tieu_de_bai_dang: input.title?.trim() ?? '',
    tieu_de_nguon: source.title ?? '',
    noi_dung_nguon: source.text,
  });

  // Không tin output tự do của model: parse JSON + validate Zod, lệch thì thử lại đúng 1 lần.
  let credits = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await completeKie(input.model, {
      system: prompt.system,
      prompt: prompt.user,
      json: true,
    });
    credits += result.credits ?? 0;
    const parsed = SummarySchema.safeParse(extractJson(result.text));
    if (parsed.success) {
      return {
        content: parsed.data.content,
        model: input.model,
        sourceTitle: source.title,
        credits: credits || undefined,
      };
    }
  }
  throw new SummarizeError('AI trả kết quả không đúng định dạng. Thử lại hoặc đổi model.', 502);
}
