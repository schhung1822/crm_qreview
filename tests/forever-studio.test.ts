import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_CONFIG } from '@/lib/brands';
import {
  BLOCK_TYPES,
  DesignSchema,
  exportDimensions,
  type Design,
} from '@/lib/forever/studio/design';
import {
  createBlock,
  createDesign,
  findPlaceholders,
  PRESET_IDS,
  upgradeOldDraft,
} from '@/lib/forever/studio/presets';
import { parseBold, renderDesign, wrapText, type RenderAssets } from '@/lib/forever/studio/render';

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/auth/current', () => ({
  guard: async () => ({ user: { id: 'u1' }, bizId: 'global' }),
}));
vi.mock('@/lib/ai/image-store', () => ({ saveGeneratedImage: mocks.save }));

import { POST as uploadImage } from '@/app/api/forever/studio/upload/route';

// Canvas giả: mỗi ký tự rộng nửa cỡ chữ; ghi lại chữ đã vẽ và ảnh đã vẽ.
function fakeCanvas() {
  const texts: string[] = [];
  const images: unknown[] = [];
  const state: Record<string, unknown> = { font: '400 10px x' };
  const gradient = { addColorStop: () => {} };
  const special: Record<string, unknown> = {
    measureText: (value: string) => ({
      width: value.length * Number(String(state.font).match(/(\d+(\.\d+)?)px/)![1]) * 0.5,
    }),
    fillText: (value: string) => texts.push(value),
    drawImage: (image: unknown) => images.push(image),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => ({}),
  };
  const ctx = new Proxy(state, {
    get: (target, key: string) => special[key] ?? (key in target ? target[key] : () => {}),
    set: (target, key: string, value) => {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, images, drawn: () => texts.join('') };
}

const assets = (): RenderAssets => ({ fontFamily: 'x', images: new Map() });

describe('mẫu dựng sẵn', () => {
  it.each(PRESET_IDS)('mẫu %s đúng định dạng, vừa khung và vẽ ra nội dung', (id) => {
    const design = createDesign(id, 'Forever');
    expect(DesignSchema.safeParse(design).success).toBe(true);
    const canvas = fakeCanvas();
    const logo = { width: 670, height: 168 } as never;
    const result = renderDesign(canvas.ctx, design, { ...assets(), logo });
    expect(result.overflow).toBe(false);
    expect(canvas.images).toContain(logo);
    // Logo đã có chữ nên không ghi thêm tên.
    expect(canvas.texts).not.toContain('Forever');
    expect(canvas.texts).toContain(design.tag.text);
  });

  it('không dùng thương hiệu hay thông tin liên hệ của ảnh tham khảo', () => {
    const all = JSON.stringify(PRESET_IDS.map((id) => createDesign(id, 'Forever'))).toLowerCase();
    expect(all).not.toContain('zenlove');
    expect(all).not.toContain('0823');
    expect(all).not.toContain('blackfriday');
  });

  it('điền sẵn website forever.io.vn và dùng đúng file logo có thật', () => {
    const { footer } = createDesign('coupon', 'Forever');
    expect(footer.website).toBe('forever.io.vn');
    expect(footer.ctaText).toBe('Xem mẫu tại forever.io.vn');
    const { defaultLogoUrl, darkLogoUrl } = BRAND_CONFIG.forever;
    for (const url of [defaultLogoUrl, darkLogoUrl!]) {
      expect(existsSync(`public${url}`)).toBe(true);
    }
  });

  it('nâng cấp bản nháp cũ nhưng không ghi đè nội dung đã sửa', () => {
    const old = createDesign('coupon', 'Forever');
    old.brand.showName = true;
    old.footer.website = '[website của bạn]';
    old.footer.ctaText = 'Xem mẫu tại [website của bạn]';
    const upgraded = upgradeOldDraft(old);
    expect(upgraded.brand.showName).toBe(false);
    expect(upgraded.footer.website).toBe('forever.io.vn');
    expect(upgraded.footer.ctaText).toBe('Xem mẫu tại forever.io.vn');

    old.brand.logo = 'data:image/png;base64,AAAA';
    old.footer.website = 'trang-rieng.test';
    const custom = upgradeOldDraft(old);
    expect(custom.brand.showName).toBe(true);
    expect(custom.footer.website).toBe('trang-rieng.test');
  });

  it('đổi mẫu vẫn giữ logo, màu, website và liên hệ đã chỉnh', () => {
    const first = createDesign('timeline', 'Forever');
    first.footer.website = 'forever.test';
    first.footer.contactValue = '0900';
    first.palette.accent = ['#112233', '#445566'];
    first.brand.logo = 'data:image/png;base64,AAAA';
    const next = createDesign('coupon', 'Forever', first);
    expect(next.footer).toMatchObject({ website: 'forever.test', contactValue: '0900', type: 'cta' });
    expect(next.palette.accent).toEqual(['#112233', '#445566']);
    expect(next.brand.logo).toBe(first.brand.logo);
  });

  it('thành phần mới của mọi loại đều đúng định dạng và có id riêng', () => {
    const blocks = BLOCK_TYPES.map(createBlock);
    const design: Design = { ...createDesign('timeline', 'Forever'), blocks };
    expect(DesignSchema.safeParse(design).success).toBe(true);
    expect(new Set(blocks.map((block) => block.id)).size).toBe(blocks.length);
  });
});

describe('bật tắt phần khung', () => {
  const draw = (change: (design: Design) => void) => {
    const design = createDesign('timeline', 'Forever');
    design.tag.text = 'THẺ';
    design.footer.website = 'site.test';
    design.footer.caption = 'CHÚTHÍCH';
    design.brand.showName = true;
    change(design);
    const canvas = fakeCanvas();
    renderDesign(canvas.ctx, design, assets());
    return canvas.drawn();
  };

  it('hiện đủ khi bật', () => {
    const text = draw(() => {});
    for (const part of ['Forever', 'THẺ', 'site.test', 'CHÚTHÍCH']) expect(text).toContain(part);
  });

  it('ẩn đúng phần bị tắt', () => {
    expect(draw((d) => (d.footer.showWebsite = false))).not.toContain('site.test');
    expect(draw((d) => (d.footer.showCaption = false))).not.toContain('CHÚTHÍCH');
    expect(draw((d) => (d.tag.show = false))).not.toContain('THẺ');
    expect(draw((d) => (d.brand.showName = false))).not.toContain('Forever');
    expect(draw((d) => (d.footer.type = 'none'))).not.toContain('site.test');
  });
});

describe('dàn trang', () => {
  it('ngắt dòng theo bề rộng, tôn trọng xuống dòng và cắt từ quá dài', () => {
    const { ctx } = fakeCanvas();
    const font = { size: 10, weight: 400 };
    const lines = (text: string, width: number) =>
      wrapText(ctx, 'x', [{ text, font }], width).map((line) =>
        line.runs.map((run) => run.text).join(''),
      );
    expect(lines('aaaa bbbb cccc', 50)).toEqual(['aaaa bbbb', 'cccc']);
    expect(lines('a\nb', 500)).toEqual(['a', 'b']);
    expect(lines('abcdefghij', 25)).toEqual(['abcde', 'fghij']);
    expect(lines('   ', 100)).toEqual([]);
  });

  it('tách chữ đậm giữa hai dấu sao', () => {
    expect(parseBold('a **b** c')).toEqual([
      { text: 'a ', bold: false },
      { text: 'b', bold: true },
      { text: ' c', bold: false },
    ]);
    expect(parseBold('giá 2 ** 3')).toEqual([{ text: 'giá 2 ** 3', bold: false }]);
  });

  it('nội dung nhiều thì thu nhỏ; quá nhiều thì báo tràn', () => {
    const design = createDesign('timeline', 'Forever');
    const cards = (count: number) => ({
      id: `c${count}`,
      type: 'cards' as const,
      items: Array.from({ length: count }, () => ({ title: 'Tiêu đề', desc: 'Mô tả' })),
    });
    design.blocks = [cards(7)];
    const shrunk = renderDesign(fakeCanvas().ctx, design, assets());
    expect(shrunk.contentScale).toBeLessThan(1);
    expect(shrunk.overflow).toBe(false);
    design.blocks = [cards(8), { ...cards(8), id: 'x' }, { ...cards(8), id: 'y' }];
    expect(renderDesign(fakeCanvas().ctx, design, assets()).overflow).toBe(true);
  });

  it('vẽ đủ 3 ảnh trưng bày', () => {
    const design = createDesign('showcase', 'Forever');
    const images = new Map(
      ['a', 'b', 'c'].map((key) => [key, { width: 400, height: 780 } as never]),
    );
    design.blocks = design.blocks.map((block) =>
      block.type === 'images' ? { ...block, images: ['a', 'b', 'c'] } : block,
    );
    const canvas = fakeCanvas();
    renderDesign(canvas.ctx, design, { ...assets(), images });
    expect(canvas.images).toHaveLength(3);
  });
});

describe('nhắc thay chữ mẫu', () => {
  it('chỉ tính phần đang hiển thị', () => {
    const design = createDesign('coupon', 'Forever');
    expect(findPlaceholders(design)).toContain('[MÃ GIẢM GIÁ]');
    expect(findPlaceholders(design)).toContain('[số điện thoại]');
    design.footer.showContact = false;
    expect(findPlaceholders(design)).not.toContain('[số điện thoại]');
    design.blocks = [];
    design.footer.type = 'none';
    expect(findPlaceholders(design)).toEqual([]);
  });
});

describe('API lưu ảnh thiết kế', () => {
  const previousAppUrl = process.env.APP_URL;
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.save.mockResolvedValue('/generated/forever-abc.jpg');
    return () => {
      process.env.APP_URL = previousAppUrl;
    };
  });

  async function dataUri(width: number, height: number, format: 'jpeg' | 'png' = 'jpeg') {
    const buffer = await sharp({ create: { width, height, channels: 3, background: '#e54252' } })
      [format]()
      .toBuffer();
    return `data:image/jpeg;base64,${buffer.toString('base64')}`;
  }
  const post = (body: unknown, url = 'https://crm.example.com/api/forever/studio/upload') =>
    uploadImage(
      new Request(url, {
        method: 'POST',
        headers: { 'x-forwarded-host': new URL(url).host },
        body: JSON.stringify(body),
      }),
    );

  it('chỉ nhận JPEG đúng kích thước xưởng ảnh xuất ra', async () => {
    const wrongSize = await post({ dataUri: await dataUri(800, 800) });
    expect(wrongSize.status).toBe(400);
    const { width, height } = exportDimensions('portrait');
    const fakeJpeg = await post({ dataUri: await dataUri(width, height, 'png') });
    expect(fakeJpeg.status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('không có địa chỉ công khai thì báo lỗi và không lưu', async () => {
    const { env } = await import('@/lib/env');
    if (env.appUrl && !/localhost/.test(env.appUrl)) return; // máy đã đặt APP_URL công khai
    const { width, height } = exportDimensions('square');
    const res = await post(
      { dataUri: await dataUri(width, height) },
      'http://localhost:3000/api/forever/studio/upload',
    );
    expect(res.status).toBe(409);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
