import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/ai/image-store', () => ({ saveGeneratedImage: vi.fn() }));
vi.mock('../src/lib/base-url', () => ({
  requestBaseUrl: () => 'https://app.example.com',
  isLocalRequest: () => false,
}));
vi.mock('../src/lib/security/safe-fetch', () => ({ safeFetchBuffer: vi.fn() }));

import { saveGeneratedImage } from '../src/lib/ai/image-store';
import { safeFetchBuffer } from '../src/lib/security/safe-fetch';
import {
  SOCIAL_IMAGE_TEXT_BAND_RATIO,
  SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO,
  SOCIAL_IMAGE_TEXT_MAX_OUTPUT_ASPECT_RATIO,
  SOCIAL_IMAGE_TEXT_MAX_LENGTH,
  SOCIAL_IMAGE_TEXT_MAX_LINES,
  SOCIAL_IMAGE_TEXT_MIN_OUTPUT_ASPECT_RATIO,
  normalizeSocialImageText,
  pickSocialImageTextFit,
  socialImageTextLineOptions,
  socialImageTextLines,
  validateSocialImageTextInput,
} from '../src/lib/social-publishing/image-overlay';
import {
  getSocialImageOutputDimensions,
  getSocialImageRenderScale,
  getSocialImageTextOutputDimensions,
  processSocialImageUrl,
  renderSocialImageTextLayer,
} from '../src/lib/social-publishing/image-processing';

const mockSaveGeneratedImage = vi.mocked(saveGeneratedImage);
const mockSafeFetchBuffer = vi.mocked(safeFetchBuffer);

beforeEach(() => {
  mockSaveGeneratedImage.mockReset();
  mockSafeFetchBuffer.mockReset();
  mockSaveGeneratedImage.mockResolvedValue('/generated/social-image.webp');
});

describe('social image output dimensions', () => {
  it('cắt ảnh vuông theo mặc định', () => {
    expect(getSocialImageOutputDimensions(1600, 900, 10)).toEqual({
      innerWidth: 1060,
      innerHeight: 1060,
      outputWidth: 1080,
      outputHeight: 1080,
    });
  });

  it('giữ tỷ lệ ảnh ngang khi tắt cắt vuông', () => {
    expect(getSocialImageOutputDimensions(1600, 900, 10, false)).toEqual({
      innerWidth: 1060,
      innerHeight: 596,
      outputWidth: 1080,
      outputHeight: 616,
    });
  });

  it('giữ tỷ lệ ảnh dọc khi tắt cắt vuông', () => {
    expect(getSocialImageOutputDimensions(900, 1600, 10, false)).toEqual({
      innerWidth: 596,
      innerHeight: 1060,
      outputWidth: 616,
      outputHeight: 1080,
    });
  });

  it('tạo file đầu ra theo tỷ lệ gốc khi cropSquare là false', async () => {
    const metadata = await runProcessing(1600, 900, {
      cropSquare: false,
      scale: 1,
      barHeight: 10,
      showLogo: false,
    });
    // Ảnh gốc 1600x900 đủ pixel để render lớn hơn khung 1080 → giữ chi tiết, không hạ mẫu vô ích.
    expect(metadata.width).toBe(1630);
    expect(metadata.height).toBe(930);
    expect(metadata.width! / metadata.height!).toBeCloseTo(1080 / 616, 2);
  });
});

describe('social image frame', () => {
  it('giữ nền khung trắng của bố cục ảnh', async () => {
    const buffer = await runProcessingBuffer(500, 500, {
      barHeight: 10,
      scale: 1,
      showLogo: false,
    });
    const { data, info } = await sharp(buffer)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const offset = (2 * info.width + 2) * info.channels;
    expect(data[offset]).toBeGreaterThan(245);
    expect(data[offset + 1]).toBeGreaterThan(245);
    expect(data[offset + 2]).toBeGreaterThan(245);
  });
});

describe('social image render scale', () => {
  it('không phóng to khi ảnh gốc nhỏ hơn khung', () => {
    expect(getSocialImageRenderScale(800, 600, 1166, 1166)).toBe(1);
  });

  it('render lớn hơn khi ảnh gốc còn dư pixel', () => {
    expect(getSocialImageRenderScale(1800, 1800, 1166, 1166)).toBeCloseTo(1800 / 1166, 5);
  });

  it('chặn ở trần 2048px với ảnh gốc rất lớn', () => {
    expect(getSocialImageRenderScale(6000, 6000, 1166, 1166)).toBeCloseTo(2048 / 1080, 5);
  });
});

describe('social image encoding', () => {
  it('giữ ảnh nhỏ ở đúng khung 1080 (không phóng to)', async () => {
    const metadata = await runProcessing(500, 500, {
      scale: 1.1,
      barHeight: 10,
      showLogo: false,
    });
    expect(metadata.width).toBe(1080);
    expect(metadata.height).toBe(1080);
  });

  it('render tới trần 2048px khi ảnh gốc đủ lớn', async () => {
    const metadata = await runProcessing(4000, 4000, {
      scale: 1.1,
      barHeight: 10,
      showLogo: false,
    });
    expect(metadata.width).toBe(2048);
    expect(metadata.height).toBe(2048);
  });

  it('xuất JPEG và không cho image-store nén lại lần hai', async () => {
    const metadata = await runProcessing(2400, 2400, {
      scale: 1.1,
      barHeight: 10,
      showLogo: false,
    });
    expect(metadata.format).toBe('jpeg');
    expect(mockSaveGeneratedImage.mock.calls[0][2]).toEqual({
      format: 'jpeg',
      reencode: false,
    });
  });
});

describe('social image text layout', () => {
  it('chỉ chấp nhận đúng một ảnh và không cho bỏ qua xử lý', () => {
    const imageProcessing = {
      mode: 'text-overlay',
      overlayText: 'Tiêu đề trên ảnh',
    } as const;

    expect(
      validateSocialImageTextInput({
        mediaType: 'image',
        mediaUrls: [],
        imageProcessing,
      }),
    ).toBe('image-count');
    expect(
      validateSocialImageTextInput({
        mediaType: 'image',
        mediaUrls: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
        imageProcessing,
      }),
    ).toBe('image-count');
    expect(
      validateSocialImageTextInput({
        mediaType: 'image',
        mediaUrls: ['https://example.com/1.jpg'],
        imageProcessing: { ...imageProcessing, enabled: false },
      }),
    ).toBe('processing-disabled');
    expect(
      validateSocialImageTextInput({
        mediaType: 'image',
        mediaUrls: ['https://example.com/1.jpg'],
        imageProcessing,
      }),
    ).toBeNull();
  });

  it('chuẩn hóa, giới hạn 150 ký tự và chia tối đa bốn dòng', () => {
    const source = `  Đây   là tiêu đề tiếng Việt 😀 ${'nội dung '.repeat(30)}  `;
    const normalized = normalizeSocialImageText(source);
    const lines = socialImageTextLines(source);

    expect(SOCIAL_IMAGE_TEXT_MAX_LENGTH).toBe(150);
    expect(Array.from(normalized)).toHaveLength(SOCIAL_IMAGE_TEXT_MAX_LENGTH);
    expect(normalized).not.toMatch(/\s{2,}/);
    expect(lines).toHaveLength(SOCIAL_IMAGE_TEXT_MAX_LINES);
    expect(lines.join(' ')).toBe(normalized);
  });

  it('ngắt từ hoặc URL quá dài để không tràn khỏi bốn dòng', () => {
    const source = 'a'.repeat(SOCIAL_IMAGE_TEXT_MAX_LENGTH);
    const lines = socialImageTextLines(source);

    expect(lines).toHaveLength(SOCIAL_IMAGE_TEXT_MAX_LINES);
    expect(lines.every((line) => Array.from(line).length <= 40)).toBe(true);
    expect(lines.join('')).toBe(source);
  });

  it('giữ trọn ảnh gốc rồi nối thêm dải đen cao 30% bên dưới', async () => {
    expect(getSocialImageTextOutputDimensions(800, 450)).toEqual({
      photoWidth: 800,
      photoHeight: 450,
      photoLeft: 0,
      photoTop: 0,
      bandHeight: 135,
      bandTop: 450,
      outputWidth: 800,
      outputHeight: 585,
    });
    expect(getSocialImageTextOutputDimensions(4000, 2250)).toEqual({
      photoWidth: 2048,
      photoHeight: 1152,
      photoLeft: 0,
      photoTop: 0,
      bandHeight: 346,
      bandTop: 1152,
      outputWidth: 2048,
      outputHeight: 1498,
    });

    const source = await edgeMarkerImage(800, 450);
    const buffer = await runProcessingSource(source, {
      mode: 'text-overlay',
      overlayText: 'Ảnh được giữ nguyên, không cắt mất các mép',
      logoUrl: await transparentLogoUrl(),
      cropSquare: true,
      scale: 1.5,
    });
    const { data, info } = await sharp(buffer)
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.width).toBe(800);
    expect(info.height).toBe(585);
    expect(info.height - 450).toBe(Math.round(450 * SOCIAL_IMAGE_TEXT_BAND_RATIO));

    const leftEdge = pixelAt(data, info, 6, 180);
    expect(leftEdge[0]).toBeGreaterThan(180);
    expect(leftEdge[1]).toBeLessThan(90);

    const rightEdge = pixelAt(data, info, info.width - 7, 180);
    expect(rightEdge[1]).toBeGreaterThan(150);
    expect(rightEdge[0]).toBeLessThan(110);

    const topEdge = pixelAt(data, info, Math.round(info.width / 2), 6);
    expect(topEdge[2]).toBeGreaterThan(170);
    expect(topEdge[0]).toBeLessThan(100);

    const blackBand = pixelAt(data, info, 8, 560);
    expect(luminance(blackBand)).toBeLessThan(15);
  });

  it('thêm padding đen để ảnh vuông, dọc và siêu ngang hợp lệ với mạng xã hội', () => {
    expect(getSocialImageTextOutputDimensions(1000, 1000)).toEqual({
      photoWidth: 1000,
      photoHeight: 1000,
      photoLeft: 20,
      photoTop: 0,
      bandHeight: 300,
      bandTop: 1000,
      outputWidth: 1040,
      outputHeight: 1300,
    });
    expect(getSocialImageTextOutputDimensions(800, 1200)).toEqual({
      photoWidth: 800,
      photoHeight: 1200,
      photoLeft: 224,
      photoTop: 0,
      bandHeight: 360,
      bandTop: 1200,
      outputWidth: 1248,
      outputHeight: 1560,
    });

    const wide = getSocialImageTextOutputDimensions(3000, 1000);
    expect(wide).toEqual({
      photoWidth: 2048,
      photoHeight: 683,
      photoLeft: 0,
      photoTop: 185,
      bandHeight: 205,
      bandTop: 868,
      outputWidth: 2048,
      outputHeight: 1073,
    });

    for (const [width, height] of [
      [1000, 1000],
      [800, 1200],
      [3000, 1000],
      [1600, 900],
    ]) {
      const layout = getSocialImageTextOutputDimensions(width, height);
      const aspectRatio = layout.outputWidth / layout.outputHeight;
      expect(aspectRatio).toBeGreaterThanOrEqual(
        SOCIAL_IMAGE_TEXT_MIN_OUTPUT_ASPECT_RATIO,
      );
      expect(aspectRatio).toBeLessThanOrEqual(SOCIAL_IMAGE_TEXT_MAX_OUTPUT_ASPECT_RATIO);
      expect(layout.bandHeight).toBe(
        Math.round(layout.photoHeight * SOCIAL_IMAGE_TEXT_BAND_RATIO),
      );
      expect(layout.bandTop).toBe(layout.photoTop + layout.photoHeight);
      expect(Math.max(layout.outputWidth, layout.outputHeight)).toBeLessThanOrEqual(2048);
    }
  });

  it('tự giảm cỡ chữ để nội dung luôn nằm trong vùng an toàn tối đa bốn dòng', async () => {
    const shortText = await renderSocialImageTextLayer('Tiêu đề ngắn', 1080, 324);
    const longText = await renderSocialImageTextLayer(
      'W'.repeat(SOCIAL_IMAGE_TEXT_MAX_LENGTH),
      1080,
      324,
    );

    expect(shortText.lines).toHaveLength(1);
    expect(longText.lines).toHaveLength(SOCIAL_IMAGE_TEXT_MAX_LINES);
    expect(longText.fontSize).toBeLessThan(shortText.fontSize);
    for (const layer of [shortText, longText]) {
      expect(layer.width).toBeLessThanOrEqual(layer.textWidth);
      expect(layer.height).toBeLessThanOrEqual(layer.textHeight);
    }
  });

  it('liệt kê các cách chia 1 → 4 dòng, bỏ cách không đủ chữ để chia', () => {
    const long = 'Bỏ việc, bán nhà, nợ hơn 12 tỷ đồng: Bi kịch của triệu phú đi tìm người ngoài';
    expect(socialImageTextLineOptions(long).map((lines) => lines.length)).toEqual([1, 2, 3, 4]);
    for (const lines of socialImageTextLineOptions(long)) {
      expect(lines.join(' ')).toBe(normalizeSocialImageText(long));
    }
    expect(socialImageTextLineOptions('AI')).toEqual([['AI']]);
    expect(socialImageTextLineOptions('   ')).toEqual([]);
  });

  it('chọn cỡ chữ lớn nhất; gần ngang nhau (<5%) thì ưu tiên ít dòng hơn', () => {
    const two = { lines: ['a', 'b'], fontSize: 64 };
    const three = { lines: ['a', 'b', 'c'], fontSize: 66 };
    const four = { lines: ['a', 'b', 'c', 'd'], fontSize: 40 };
    expect(pickSocialImageTextFit([two, three, four])).toBe(two);
    expect(pickSocialImageTextFit([{ ...two, fontSize: 38 }, three])).toBe(three);
    expect(pickSocialImageTextFit([])).toBeUndefined();
  });

  it('ảnh ngang: nội dung dài trải 2 dòng kín bề ngang thay vì 3 dòng hở hai bên', async () => {
    const text =
      'Bỏ việc, bán nhà, nợ hơn 12 tỷ đồng: Bi kịch của triệu phú đi tìm người ngoài hành tinh giữa sa mạc vì tin vào AI';
    const layer = await renderSocialImageTextLayer(text, 1920, 324);

    expect(layer.lines).toHaveLength(2);
    expect(layer.width / layer.textWidth).toBeGreaterThan(0.9);
    expect(layer.height).toBeLessThanOrEqual(layer.textHeight);
  });

  it('chỉ phủ gradient nhẹ ở mép ảnh và đặt chữ trong dải đen nối thêm', async () => {
    const source = await sharp({
      create: { width: 600, height: 600, channels: 3, background: '#f0f0f0' },
    })
      .png()
      .toBuffer();
    const buffer = await runProcessingSource(source, {
      mode: 'text-overlay',
      overlayText: 'Nội dung <đặc biệt> & tiếng Việt tự căn chỉnh vừa vùng hiển thị',
      logoUrl: await transparentLogoUrl(),
    });
    const { data, info } = await sharp(buffer)
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.width).toBe(624);
    expect(info.height).toBe(780);
    const photoHeight = 600;
    const photoLeft = 12;
    const samples = [0.9, 0.94, 0.97, 0.995].map((ratio) =>
      luminance(pixelAt(data, info, photoLeft + 8, Math.round(photoHeight * ratio))),
    );
    expect(samples[0]).toBeGreaterThan(210);
    expect(samples[1]).toBeGreaterThan(190);
    expect(samples[2]).toBeLessThan(samples[1] - 35);
    expect(samples[3]).toBeLessThan(samples[2] - 70);
    expect(samples[3]).toBeLessThan(30);
    expect(luminance(pixelAt(data, info, 8, photoHeight + 20))).toBeLessThan(15);

    let orangePixels = 0;
    let orangePixelsOnPhoto = 0;
    for (let y = 0; y < info.height; y += 2) {
      for (let x = 20; x < info.width - 20; x += 2) {
        const [red, green, blue] = pixelAt(data, info, x, y);
        if (red > 145 && green > 35 && green < 135 && blue < 70) {
          if (y >= photoHeight) orangePixels += 1;
          else orangePixelsOnPhoto += 1;
        }
      }
    }
    expect(orangePixels).toBeGreaterThan(50);
    expect(orangePixelsOnPhoto).toBe(0);
  });

  it('giới hạn logo ở góc trên bên phải không quá 12% chiều rộng ảnh', async () => {
    const logo = await sharp({
      create: { width: 500, height: 100, channels: 4, background: '#00ff00' },
    })
      .png()
      .toBuffer();
    const source = await sharp({
      create: { width: 1000, height: 600, channels: 3, background: '#b0b0b0' },
    })
      .png()
      .toBuffer();
    const buffer = await runProcessingSource(source, {
      mode: 'text-overlay',
      overlayText: 'Kiểm tra kích thước logo',
      logoUrl: `data:image/png;base64,${logo.toString('base64')}`,
    });
    const { data, info } = await sharp(buffer)
      .raw()
      .toBuffer({ resolveWithObject: true });

    let minX = info.width;
    let maxX = -1;
    let minY = info.height;
    for (let y = 0; y < Math.round(info.height * 0.2); y++) {
      for (let x = Math.round(info.width * 0.7); x < info.width; x++) {
        const [red, green, blue] = pixelAt(data, info, x, y);
        if (green > 140 && red < 100 && blue < 100) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
        }
      }
    }

    const renderedLogoWidth = maxX - minX + 1;
    expect(renderedLogoWidth).toBeGreaterThan(info.width * 0.1);
    expect(renderedLogoWidth).toBeLessThanOrEqual(
      Math.ceil(info.width * SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO) + 4,
    );
    expect(maxX).toBeGreaterThan(info.width * 0.95);
    expect(minY).toBeLessThan(info.height * 0.08);
  });
});

function pixelAt(
  data: Buffer,
  info: { width: number; channels: number },
  x: number,
  y: number,
): [number, number, number] {
  const offset = (y * info.width + x) * info.channels;
  return [data[offset], data[offset + 1], data[offset + 2]];
}

function luminance([red, green, blue]: [number, number, number]): number {
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

async function transparentLogoUrl(): Promise<string> {
  const logo = await sharp({
    create: { width: 1, height: 1, channels: 4, background: '#00000000' },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${logo.toString('base64')}`;
}

async function edgeMarkerImage(width: number, height: number): Promise<Buffer> {
  const markerWidth = Math.max(12, Math.round(width * 0.02));
  const markerHeight = Math.max(12, Math.round(height * 0.03));
  const svg =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#b0b0b0"/>
    <rect x="0" y="0" width="${markerWidth}" height="${height}" fill="#ff0000"/>
    <rect x="${width - markerWidth}" y="0" width="${markerWidth}" height="${height}" fill="#00dd00"/>
    <rect x="0" y="0" width="${width}" height="${markerHeight}" fill="#0000ff"/>
    <rect x="0" y="${height - markerHeight}" width="${width}" height="${markerHeight}" fill="#ff00ff"/>
  </svg>`);
  return sharp(svg).png().toBuffer();
}

async function runProcessing(
  width: number,
  height: number,
  opts: Parameters<typeof processSocialImageUrl>[3],
) {
  const buffer = await runProcessingBuffer(width, height, opts);
  return sharp(buffer).metadata();
}

async function runProcessingBuffer(
  width: number,
  height: number,
  opts: Parameters<typeof processSocialImageUrl>[3],
) {
  const source = await sharp({
    create: { width, height, channels: 3, background: '#dd5500' },
  })
    .png()
    .toBuffer();
  return runProcessingSource(source, opts);
}

async function runProcessingSource(
  source: Buffer,
  opts: Parameters<typeof processSocialImageUrl>[3],
) {
  mockSafeFetchBuffer.mockResolvedValue({ buffer: source, contentType: 'image/png' });

  await processSocialImageUrl(
    'https://cdn.example.com/source.png',
    new Request('https://app.example.com/api/social-publish'),
    'render-test',
    opts,
  );

  const lastCall = mockSaveGeneratedImage.mock.calls.at(-1);
  const savedBase64 = String(lastCall?.[0]);
  return Buffer.from(savedBase64, 'base64');
}

describe('logo theo thương hiệu', () => {
  const missingLogo = '/images/brands/khong-ton-tai/logo.png';

  it('báo lỗi khi thương hiệu khác thiếu file logo, không mượn logo Qreview', async () => {
    await expect(
      runProcessingBuffer(600, 600, { defaultLogoUrl: missingLogo }),
    ).rejects.toThrow(missingLogo);
  });

  it('vẫn xử lý được khi người dùng tắt chèn logo', async () => {
    await expect(
      runProcessingBuffer(600, 600, { defaultLogoUrl: missingLogo, showLogo: false }),
    ).resolves.toBeInstanceOf(Buffer);
  });
});
