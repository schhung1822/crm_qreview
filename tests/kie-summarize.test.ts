import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/store/integrations', () => ({ getIntegrationKey: vi.fn() }));
vi.mock('../src/lib/store/cost-config', () => ({
  getCostConfig: vi.fn().mockResolvedValue({ monthlyTokenBudget: 0 }),
}));
vi.mock('../src/lib/ai/usage', () => ({
  recordUsage: vi.fn().mockResolvedValue(undefined),
  getMonthlyTokens: vi.fn().mockResolvedValue(0),
}));
vi.mock('../src/lib/ingest/extract', () => ({ extractFromUrl: vi.fn() }));
vi.mock('../src/lib/ai/prompt-store', () => ({
  renderPrompt: vi.fn().mockResolvedValue({ system: 'SYSTEM', user: 'USER' }),
}));

import { recordUsage } from '../src/lib/ai/usage';
import { extractFromUrl } from '../src/lib/ingest/extract';
import { getIntegrationKey } from '../src/lib/store/integrations';
import { DEFAULT_KIE_MODEL, KIE_MODELS, isKieModelId } from '../src/lib/ai/kie-models';
import { priceFor } from '../src/lib/ai/pricing';
import { PROMPT_BY_ID } from '../src/lib/ai/prompt-registry';
import { KieError, completeKie } from '../src/lib/ai/providers';
import { SummarizeError, summarizeSourceArticle } from '../src/lib/social-publishing/summarize';

const mockKey = vi.mocked(getIntegrationKey);
const mockExtract = vi.mocked(extractFromUrl);
const fetchMock = vi.fn();

function chatResponse(content: string, extra: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 1200, completion_tokens: 150 },
      credits_consumed: 0.05,
      ...extra,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

beforeEach(() => {
  mockKey.mockReset();
  mockKey.mockResolvedValue('kie-test-key');
  mockExtract.mockReset();
  fetchMock.mockReset();
  vi.mocked(recordUsage).mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('danh mục model kie.ai', () => {
  it('chỉ gồm model chi phí tối ưu, mặc định là model rẻ nhất', () => {
    expect(KIE_MODELS.map((model) => model.id)).toEqual(['gemini-3-8-flash', 'gpt-5-2']);
    const cheapest = [...KIE_MODELS].sort(
      (a, b) => a.price.in + a.price.out - (b.price.in + b.price.out),
    )[0];
    expect(DEFAULT_KIE_MODEL).toBe(cheapest.id);
    expect(isKieModelId('gpt-5-5')).toBe(false);
  });

  it('bảng ước tính chi phí có giá kie.ai', () => {
    expect(priceFor('kie', 'gemini-3-8-flash')).toEqual({ in: 0.225, out: 1.125 });
    expect(priceFor('kie', 'gpt-5-2')).toEqual({ in: 0.44, out: 3.5 });
  });

  it('prompt tóm tắt có trong registry và nhét đủ văn bản nguồn', () => {
    const entry = PROMPT_BY_ID.social_post_summary;
    const user = entry.build({
      ngon_ngu: 'Tiếng Việt',
      tieu_de_bai_dang: 'Tiêu đề',
      tieu_de_nguon: 'Nguồn',
      noi_dung_nguon: 'NỘI DUNG BÀI NGUỒN',
    });
    expect(user).toContain('NỘI DUNG BÀI NGUỒN');
    expect(entry.system).toMatch(/KHÔNG bịa/);
  });
});

describe('completeKie', () => {
  it('gọi đúng endpoint chat/completions, Bearer key, reasoning thấp và ghi usage', async () => {
    fetchMock.mockResolvedValueOnce(chatResponse('Xin chào'));
    const result = await completeKie('gemini-3-8-flash', { system: 'S', prompt: 'P' });

    expect(result).toEqual({ text: 'Xin chào', model: 'gemini-3-8-flash', credits: 0.05 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.kie.ai/gemini-3-8-flash-openai/v1/chat/completions');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer kie-test-key' });
    const body = JSON.parse(String((init as RequestInit).body));
    expect(body).toMatchObject({ stream: false, reasoning_effort: 'low' });
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user']);
    expect(recordUsage).toHaveBeenCalledWith('kie', 'gemini-3-8-flash', 1200, 150);
  });

  it('báo lỗi kie.ai trả kèm HTTP 200 (body có code ≠ 200)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 402, msg: 'Insufficient credits', data: null }), {
        status: 200,
      }),
    );
    const error = await completeKie('gpt-5-2', { system: 'S', prompt: 'P' }).catch((e) => e);
    expect(error).toBeInstanceOf(KieError);
    expect(error.status).toBe(402);
    expect(error.message).toMatch(/credit/);
  });

  it('chưa có key → lỗi rõ ràng, không gọi mạng', async () => {
    mockKey.mockResolvedValue(undefined);
    await expect(completeKie('gpt-5-2', { system: 'S', prompt: 'P' })).rejects.toThrow(
      /Chưa cấu hình API key kie.ai/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('summarizeSourceArticle', () => {
  const article = { text: 'Nội dung bài báo. '.repeat(40), title: 'Bài gốc' };

  it('trả nội dung đã tóm tắt; output lệch schema thì thử lại đúng 1 lần', async () => {
    mockExtract.mockResolvedValue(article);
    fetchMock
      .mockResolvedValueOnce(chatResponse('không phải JSON'))
      .mockResolvedValueOnce(chatResponse('{"content":"Bản tóm tắt ngắn gọn của bài viết nguồn."}'));

    const result = await summarizeSourceArticle({
      url: 'https://example.com/bai-viet',
      model: 'gemini-3-8-flash',
    });
    expect(result.content).toBe('Bản tóm tắt ngắn gọn của bài viết nguồn.');
    expect(result.sourceTitle).toBe('Bài gốc');
    expect(result.credits).toBeCloseTo(0.1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('trang bóc được quá ít chữ → báo không đọc được, không gọi AI', async () => {
    mockExtract.mockResolvedValue({ text: 'Đăng nhập để xem', title: undefined });
    const error = await summarizeSourceArticle({
      url: 'https://example.com/bai-viet',
      model: 'gpt-5-2',
    }).catch((e) => e);
    expect(error).toBeInstanceOf(SummarizeError);
    expect(error.status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('chặn URL không phải http(s) và địa chỉ nội bộ', async () => {
    await expect(
      summarizeSourceArticle({ url: 'javascript:alert(1)', model: 'gpt-5-2' }),
    ).rejects.toBeInstanceOf(SummarizeError);
    await expect(
      summarizeSourceArticle({ url: 'http://127.0.0.1/admin', model: 'gpt-5-2' }),
    ).rejects.toBeInstanceOf(SummarizeError);
    expect(mockExtract).not.toHaveBeenCalled();
  });
});
