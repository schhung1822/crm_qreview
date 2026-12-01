// Các mẫu ảnh dựng sẵn. Đây là NỘI DUNG ẢNH (đăng cho khách xem), không phải chuỗi giao diện.
// Không bịa số liệu, khuyến mãi hay thông tin liên hệ: những chỗ đó để trong [ngoặc vuông]
// và xưởng ảnh sẽ nhắc nếu chưa thay.
import { BRAND_CONFIG } from '@/lib/brands';
import type { Block, BlockType, Design } from './design';

const WEBSITE = BRAND_CONFIG.forever.website!;
const OLD_WEBSITE_PLACEHOLDER = '[website của bạn]';

export const PRESET_IDS = [
  'timeline',
  'poll',
  'stat',
  'steps',
  'showcase',
  'coupon',
  'grid',
  'features',
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
type BlockSeed = WithoutId<Block>;

let counter = 0;
export function newBlockId(): string {
  counter += 1;
  return `b${Date.now().toString(36)}${counter.toString(36)}`;
}

const entry = (title: string, desc = '') => ({ title, desc });
const heading = (
  text: string,
  highlight = '',
  newline = false,
  size: 'large' | 'medium' = 'large',
): BlockSeed => ({ type: 'heading', text, highlight, newline, size });

export function createBlock(type: BlockType): Block {
  const seeds: Record<BlockType, BlockSeed> = {
    heading: heading('Tiêu đề của bạn', 'phần nhấn màu', true),
    text: { type: 'text', text: 'Một câu giới thiệu ngắn.' },
    cards: { type: 'cards', items: [entry('Tiêu đề thẻ', 'Mô tả ngắn.')] },
    list: { type: 'list', marker: 'number', items: [entry('Mục thứ nhất'), entry('Mục thứ hai')] },
    grid: { type: 'grid', items: [entry('Ô thứ nhất'), entry('Ô thứ hai')] },
    callout: { type: 'callout', text: 'Ghi chú ngắn, **phần cần nhấn mạnh**.' },
    stat: { type: 'stat', value: '00', label: 'là [điều bạn muốn nói về con số này]' },
    coupon: { type: 'coupon', label: 'Mã ưu đãi', code: '[MÃ GIẢM GIÁ]', note: '[Điều kiện áp dụng]' },
    images: { type: 'images', images: [] },
  };
  return { ...structuredClone(seeds[type]), id: newBlockId() } as Block;
}

interface PresetSpec {
  style: Design['style'];
  direction: Design['direction'];
  tag: string;
  footer: Design['footer']['type'];
  caption?: string;
  blocks: BlockSeed[];
}

const PRESETS: Record<PresetId, PresetSpec> = {
  timeline: {
    style: 'soft',
    direction: 'bl',
    tag: 'Mẹo cưới',
    footer: 'link',
    caption: 'Lịch gửi thiệp cưới online',
    blocks: [
      heading('Sắp cưới rồi?', 'Lên lịch gửi thiệp ngay'),
      {
        type: 'cards',
        items: [
          entry('2–3 tuần trước: gửi link thiệp', 'Khách kịp sắp xếp lịch.'),
          entry('1 tuần trước: rà lại danh sách', 'Chốt số bàn với nhà hàng.'),
          entry('1–2 ngày trước: nhắc lịch', 'Gửi lại link kèm giờ đón khách.'),
        ],
      },
    ],
  },
  poll: {
    style: 'soft',
    direction: 'bl',
    tag: 'Bình chọn',
    footer: 'link',
    caption: 'Chuyện cưới',
    blocks: [
      heading('Nhà bạn mời cưới', 'qua kênh nào?', true),
      {
        type: 'list',
        marker: 'letter',
        items: [entry('Zalo'), entry('Messenger'), entry('Tin nhắn điện thoại'), entry('Gặp trực tiếp')],
      },
      { type: 'callout', text: 'Link thiệp cưới online gửi được qua tin nhắn. **Bạn chọn kênh nào?**' },
    ],
  },
  stat: {
    style: 'soft',
    direction: 'tr',
    tag: 'Chuyện cưới',
    footer: 'link',
    caption: 'Nguồn: [CẦN KIỂM CHỨNG]',
    blocks: [
      { type: 'stat', value: '00,0', label: 'là [điều bạn muốn nói về con số này]' },
      {
        type: 'cards',
        items: [
          entry('[Số liệu so sánh thứ nhất]', '[Giải thích ngắn]'),
          entry('[Số liệu so sánh thứ hai]', '[Giải thích ngắn]'),
        ],
      },
    ],
  },
  steps: {
    style: 'bold',
    direction: 'tl',
    tag: '01 · Bắt đầu',
    footer: 'cta',
    blocks: [
      heading('Làm thiệp cưới online', 'chỉ với 3 bước', true),
      {
        type: 'list',
        marker: 'number',
        items: [
          entry('Gửi thông tin cô dâu chú rể', 'Tên, ngày giờ và địa điểm.'),
          entry('Chọn ảnh bạn thích', 'Ảnh cưới và mã QR mừng cưới.'),
          entry('Nhận link và gửi cho khách', 'Khách bấm link là xem.'),
        ],
      },
    ],
  },
  showcase: {
    style: 'soft',
    direction: 'tl',
    tag: 'Mẹo cưới',
    footer: 'none',
    blocks: [
      heading('Thiệp cưới online:', 'mẫu nào hợp với bạn?', true),
      { type: 'text', text: 'Tải ảnh các mẫu thiệp lên để giới thiệu.' },
      { type: 'images', images: [] },
    ],
  },
  coupon: {
    style: 'bold',
    direction: 'tl',
    tag: 'Ưu đãi',
    footer: 'cta',
    blocks: [
      heading('Chỉ đến hết [ngày]'),
      { type: 'text', text: 'Nhập mã khi đặt thiệp để được ưu đãi.' },
      {
        type: 'coupon',
        label: 'Mã giảm [số]% cho [tên gói]',
        code: '[MÃ GIẢM GIÁ]',
        note: '[Điều kiện áp dụng]',
      },
    ],
  },
  grid: {
    style: 'soft',
    direction: 'tl',
    tag: 'Thiệp online',
    footer: 'link',
    caption: 'Thiệp online cho mọi dịp',
    blocks: [
      heading('Thiệp online', 'không chỉ cho đám cưới', true),
      { type: 'text', text: 'Dịp nào cũng mời được bằng một đường link' },
      {
        type: 'grid',
        items: [
          entry('Thiệp cưới'),
          entry('Thiệp sinh nhật'),
          entry('Thiệp tốt nghiệp'),
          entry('Thiệp Tất Niên'),
          entry('Kỷ niệm'),
          entry('Sự kiện'),
        ],
      },
    ],
  },
  features: {
    style: 'soft',
    direction: 'bl',
    tag: '02 · Tính năng',
    footer: 'link',
    caption: 'Thiệp cưới online',
    blocks: [
      heading('Một đường link', 'đủ mọi thông tin', true),
      {
        type: 'grid',
        items: [
          entry('Thời gian', 'Giờ đón khách và giờ làm lễ.'),
          entry('Địa điểm', 'Bấm để mở bản đồ chỉ đường.'),
          entry('Ảnh cưới', 'Khoảnh khắc của hai bạn.'),
          entry('Mừng cưới', 'Mã QR cho khách ở xa.'),
        ],
      },
      { type: 'callout', text: 'Khách chỉ cần **bấm vào link** là xem được thiệp.' },
    ],
  },
};

const DEFAULT_PALETTE: Design['palette'] = {
  soft: ['#f8d9cc', '#f7cfda'],
  bold: ['#e24357', '#fb9a86'],
  accent: ['#e54252', '#ff7da0'],
};

export function defaultPalette(): Design['palette'] {
  return structuredClone(DEFAULT_PALETTE);
}

// Tạo thiết kế từ mẫu. Có `previous` thì giữ phần thuộc về thương hiệu: logo, tên, màu, kích
// thước, độ nhiễu, website và thông tin liên hệ.
export function createDesign(presetId: PresetId, brandName: string, previous?: Design): Design {
  const spec = PRESETS[presetId];
  const kept = previous?.footer;
  return {
    size: previous?.size ?? 'portrait',
    style: spec.style,
    direction: spec.direction,
    noise: previous?.noise ?? 45,
    palette: structuredClone(previous?.palette ?? DEFAULT_PALETTE),
    // Logo Forever đã có chữ "forever" nên mặc định không ghi thêm tên bên cạnh.
    brand: structuredClone(previous?.brand ?? { showLogo: true, showName: false, name: brandName }),
    tag: { show: true, text: spec.tag },
    footer: {
      type: spec.footer,
      showCaption: true,
      caption: spec.caption ?? '',
      showWebsite: kept?.showWebsite ?? true,
      website: kept?.website ?? WEBSITE,
      showCta: kept?.showCta ?? true,
      ctaText: kept?.ctaText ?? `Xem mẫu tại ${WEBSITE}`,
      showContact: kept?.showContact ?? true,
      contactLabel: kept?.contactLabel ?? 'Tư vấn Zalo',
      contactValue: kept?.contactValue ?? '[số điện thoại]',
    },
    blocks: spec.blocks.map((seed) => ({ ...structuredClone(seed), id: newBlockId() }) as Block),
  };
}

// Bản nháp lưu trước khi có logo và website chính thức: điền website vào chỗ còn để trống,
// và ẩn tên nếu đang dùng logo mặc định (logo đã có chữ).
export function upgradeOldDraft(design: Design): Design {
  const fill = (value: string) => value.replace(OLD_WEBSITE_PLACEHOLDER, WEBSITE);
  return {
    ...design,
    brand: design.brand.logo ? design.brand : { ...design.brand, showName: false },
    footer: {
      ...design.footer,
      website: fill(design.footer.website),
      ctaText: fill(design.footer.ctaText),
    },
  };
}

// Chữ mẫu [trong ngoặc] còn xuất hiện trên ảnh (chỉ tính phần đang hiển thị).
export function findPlaceholders(design: Design): string[] {
  const { footer, tag, brand } = design;
  const visible: string[] = [];
  if (tag.show) visible.push(tag.text);
  if (brand.showName) visible.push(brand.name);
  if (footer.type === 'link') {
    if (footer.showCaption) visible.push(footer.caption);
    if (footer.showWebsite) visible.push(footer.website);
  }
  if (footer.type === 'cta') {
    if (footer.showCta) visible.push(footer.ctaText);
    if (footer.showContact) visible.push(footer.contactLabel, footer.contactValue);
  }
  for (const block of design.blocks) {
    if (block.type === 'images') continue;
    if ('items' in block) visible.push(...block.items.flatMap((item) => [item.title, item.desc]));
    else {
      for (const [key, value] of Object.entries(block)) {
        if (key !== 'id' && key !== 'type' && typeof value === 'string') visible.push(value);
      }
    }
  }
  return Array.from(new Set(visible.flatMap((value) => value.match(/\[[^\]]+\]/g) ?? [])));
}
