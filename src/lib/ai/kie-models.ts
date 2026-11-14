// Danh mục model chat của kie.ai (https://docs.kie.ai) dùng cho tác vụ ngắn như tóm tắt bài nguồn
// thành nội dung bài đăng mạng xã hội. Hàm/hằng thuần — import được từ cả client component.
//
// Chỉ giữ các model CHI PHÍ TỐI ƯU, cùng schema OpenAI chat/completions nên dùng chung 1 client:
//   • Gemini 3.8 Flash — rẻ nhất, mặc định.
//   • GPT 5.2 — phương án thay thế khi muốn văn phong GPT.
// GPT 5.5 KHÔNG đưa vào: đắt hơn nhiều và dùng API khác (/codex/v1/responses), không cần cho tóm tắt.
// Giá (USD / 1M token) lấy từ trang sản phẩm kie.ai tháng 10/2026, đang khuyến mãi — CÓ THỂ ĐỔI,
// chỉ dùng để ước tính chi phí ở bảng usage.

export const KIE_API_BASE = 'https://api.kie.ai';

export interface KieModel {
  id: string;
  label: string;
  // Đường dẫn endpoint chat/completions (tương thích OpenAI) của model trên kie.ai.
  path: string;
  price: { in: number; out: number };
}

export const KIE_MODELS = [
  {
    id: 'gemini-3-8-flash',
    label: 'Gemini 3.8 Flash',
    path: '/gemini-3-8-flash-openai/v1/chat/completions',
    price: { in: 0.225, out: 1.125 },
  },
  {
    id: 'gpt-5-2',
    label: 'GPT 5.2',
    path: '/gpt-5-2/v1/chat/completions',
    price: { in: 0.44, out: 3.5 },
  },
] as const satisfies readonly KieModel[];

export type KieModelId = (typeof KIE_MODELS)[number]['id'];

export const DEFAULT_KIE_MODEL: KieModelId = 'gemini-3-8-flash';

export function isKieModelId(value: unknown): value is KieModelId {
  return KIE_MODELS.some((model) => model.id === value);
}

export function kieModel(id: KieModelId): KieModel {
  return KIE_MODELS.find((model) => model.id === id) ?? KIE_MODELS[0];
}
