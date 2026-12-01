// Dữ liệu một thiết kế ảnh. Schema dùng để kiểm bản nháp đọc từ trình duyệt (có thể là định
// dạng cũ hoặc hỏng); kiểu TypeScript suy ra từ schema.
import { z } from 'zod';

const text = z.string().max(5000);
const id = z.string().min(1).max(40);
const item = z.object({ title: text, desc: text });
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const colorPair = z.tuple([color, color]);

export const MAX_ITEMS = 8;
export const MAX_SHOWCASE_IMAGES = 3;
export const MAX_BLOCKS = 12;

export const BlockSchema = z.discriminatedUnion('type', [
  z.object({
    id,
    type: z.literal('heading'),
    text,
    highlight: text, // Phần tô màu nhấn.
    newline: z.boolean(), // Phần nhấn xuống dòng riêng.
    size: z.enum(['large', 'medium']),
  }),
  z.object({ id, type: z.literal('text'), text }),
  z.object({ id, type: z.literal('cards'), items: z.array(item).max(MAX_ITEMS) }),
  z.object({
    id,
    type: z.literal('list'),
    marker: z.enum(['letter', 'number']),
    items: z.array(item).max(MAX_ITEMS),
  }),
  z.object({ id, type: z.literal('callout'), text }), // **chữ** = in đậm
  z.object({ id, type: z.literal('stat'), value: text, label: text }),
  z.object({ id, type: z.literal('grid'), items: z.array(item).max(MAX_ITEMS) }),
  z.object({ id, type: z.literal('coupon'), label: text, code: text, note: text }),
  // data URL; không lưu vào bản nháp vì quá nặng.
  z.object({ id, type: z.literal('images'), images: z.array(z.string()).max(MAX_SHOWCASE_IMAGES) }),
]);

export type Block = z.infer<typeof BlockSchema>;
export type BlockType = Block['type'];
export const BLOCK_TYPES: BlockType[] = [
  'heading',
  'text',
  'cards',
  'list',
  'grid',
  'callout',
  'stat',
  'coupon',
  'images',
];

export const DesignSchema = z.object({
  size: z.enum(['portrait', 'square']),
  style: z.enum(['soft', 'bold']), // soft: nền sáng loang 2 màu; bold: nền chuyển 2 màu đậm
  direction: z.enum(['tl', 'tr', 'bl', 'br']), // góc đặt màu thứ nhất
  noise: z.number().min(0).max(100),
  palette: z.object({ soft: colorPair, bold: colorPair, accent: colorPair }),
  brand: z.object({
    showLogo: z.boolean(),
    showName: z.boolean(),
    name: text,
    // Logo tự tải lên (data URL, tối đa 480px). Giới hạn phải đủ cho PNG nhiều chi tiết ở cỡ
    // đó, nếu không bản nháp đã lưu sẽ bị coi là hỏng.
    logo: z.string().max(1_500_000).optional(),
  }),
  tag: z.object({ show: z.boolean(), text }),
  footer: z.object({
    type: z.enum(['link', 'cta', 'none']),
    showCaption: z.boolean(),
    caption: text,
    showWebsite: z.boolean(),
    website: text,
    showCta: z.boolean(),
    ctaText: text,
    showContact: z.boolean(),
    contactLabel: text,
    contactValue: text,
  }),
  blocks: z.array(BlockSchema).max(MAX_BLOCKS),
});

export type Design = z.infer<typeof DesignSchema>;
export type FooterType = Design['footer']['type'];

export const SIZES = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
} as const;

// Ảnh xuất rộng 1440px (mức lớn nhất Instagram giữ nguyên).
export const EXPORT_SCALE = 4 / 3;

export function exportDimensions(size: Design['size']) {
  const { width, height } = SIZES[size];
  return { width: Math.round(width * EXPORT_SCALE), height: Math.round(height * EXPORT_SCALE) };
}
