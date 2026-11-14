import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp, { type OverlayOptions, type Sharp } from 'sharp';
import { saveGeneratedImage } from '../ai/image-store';
import { isLocalRequest, requestBaseUrl } from '../base-url';
import { safeFetchBuffer } from '../security/safe-fetch';
import {
  SOCIAL_IMAGE_TEXT_COLOR,
  SOCIAL_IMAGE_TEXT_FADE_RATIO,
  SOCIAL_IMAGE_TEXT_LOGO_MAX_HEIGHT_RATIO,
  SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO,
  SOCIAL_IMAGE_TEXT_MODE,
  SOCIAL_IMAGE_TEXT_TEXT_HEIGHT_RATIO,
  SOCIAL_IMAGE_TEXT_TEXT_WIDTH_RATIO,
  getSocialImageTextLayout,
  getSocialImageTextMaxFontSize,
  normalizeSocialImageText,
  pickSocialImageTextFit,
  socialImageTextLineOptions,
  socialImageTextLines,
  type SocialImageProcessingMode,
} from './image-overlay';

// Kích thước "thiết kế" (design units) — mọi thông số bố cục (khung, logo, inset) tính theo khung
// 1080 này. Ảnh THẬT được render ở bội số của khung (renderScale) tuỳ độ phân giải ảnh gốc, để
// không phải hạ ảnh 4000px xuống 1080px một cách vô ích. Xem getSocialImageRenderScale.
const OUTPUT_SIZE = 1080;
// Trần pixel thật. 2048 là mức Facebook lưu ảnh "chất lượng cao"; Instagram/Threads tự hạ xuống
// 1080 bằng bộ nén của họ — đưa ảnh lớn hơn vào luôn cho kết quả nét hơn là tự hạ trước.
const MAX_OUTPUT_SIZE = 2048;
const MAX_RENDER_SCALE = MAX_OUTPUT_SIZE / OUTPUT_SIZE;
const ZOOM = 1.1;
const FRAME_THICKNESS = 10;
const LOGO_MAX_WIDTH = 150;
const LOGO_MAX_HEIGHT = 150;
const LOGO_INSET = 24;
// JPEG là định dạng DUY NHẤT cả Facebook, Instagram, Threads và TikTok đều nhận (Instagram chỉ
// nhận JPEG). Nén một lần duy nhất ở chất lượng cao, chroma 4:4:4 để không mất chi tiết màu/viền
// chữ trước khi mạng xã hội nén lại lần của họ.
const JPEG_QUALITY_STEPS = [95, 92, 88, 84];
// Ngân sách dung lượng: Facebook/Instagram từ chối ảnh quá lớn (~4MB/8MB). Giữ dưới ngưỡng an toàn.
const MAX_OUTPUT_BYTES = 3.8 * 1024 * 1024;

export interface SocialImageProcessingOptions {
  mode?: SocialImageProcessingMode;
  overlayText?: string;
  scale?: number;
  barHeight?: number;
  cropSquare?: boolean;
  showLogo?: boolean;
  logoUrl?: string;
}

function clampNumber(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Number(value)));
}

function internalAssetPath(url: string): string | null {
  if (!url.startsWith('/')) return null;
  const clean = url.split(/[?#]/)[0].replace(/^\/+/, '');
  return path.join(process.cwd(), 'public', clean);
}

function dataUriBuffer(value: string): Buffer | null {
  const m = value.match(/^data:image\/[a-z0-9.+-]+;base64,(.+)$/i);
  return m ? Buffer.from(m[1], 'base64') : null;
}

async function readAsset(value: string): Promise<Buffer | null> {
  if (!value) return null;
  const data = dataUriBuffer(value);
  if (data) return data;
  const local = internalAssetPath(value);
  if (local) return fs.readFile(local).catch(() => null);
  if (/^https?:\/\//i.test(value)) {
    return safeFetchBuffer(value, { timeoutMs: 30_000 }, 4 * 1024 * 1024)
      .then((r) => r.buffer)
      .catch(() => null);
  }
  return null;
}

interface LogoOverlayLayout {
  placement?: 'top-right' | 'bottom-right';
  maxWidthRatio?: number;
  maxHeightRatio?: number;
  insetRatio?: number;
}

async function logoOverlay(
  frameThickness: number,
  canvasWidth: number,
  canvasHeight: number,
  renderScale: number,
  logoUrl?: string,
  layout: LogoOverlayLayout = {},
): Promise<OverlayOptions | null> {
  const defaultLogoUrl = '/images/qreview_toke.webp';
  const requestedLogoUrl = logoUrl?.trim() || defaultLogoUrl;
  const logo =
    (await readAsset(requestedLogoUrl)) ??
    (requestedLogoUrl === defaultLogoUrl ? null : await readAsset(defaultLogoUrl));
  if (!logo) return null;

  const placement = layout.placement ?? 'bottom-right';
  const inset = Math.max(
    0,
    Math.round(
      layout.insetRatio === undefined
        ? LOGO_INSET * renderScale
        : canvasWidth * layout.insetRatio,
    ),
  );
  const maxLogoWidth = Math.min(
    Math.round(
      layout.maxWidthRatio === undefined
        ? LOGO_MAX_WIDTH * renderScale
        : canvasWidth * layout.maxWidthRatio,
    ),
    canvasWidth - frameThickness * 2 - inset * 2,
  );
  const maxLogoHeight = Math.min(
    Math.round(
      layout.maxHeightRatio === undefined
        ? LOGO_MAX_HEIGHT * renderScale
        : canvasHeight * layout.maxHeightRatio,
    ),
    canvasHeight - frameThickness * 2 - inset * 2,
  );
  if (maxLogoWidth < 8 || maxLogoHeight < 8) return null;

  // PNG = lossless, logo giữ nguyên viền/alpha khi ghép lên canvas.
  const renderedLogo = await sharp(logo, { failOn: 'none' })
    .resize({
      width: maxLogoWidth,
      height: maxLogoHeight,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });
  const logoWidth = renderedLogo.info.width;
  const logoHeight = renderedLogo.info.height;

  return {
    input: renderedLogo.data,
    left: canvasWidth - frameThickness - inset - logoWidth,
    top:
      placement === 'top-right'
        ? frameThickness + inset
        : canvasHeight - frameThickness - inset - logoHeight,
  };
}

export function getSocialImageOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  frameThickness: number,
  cropSquare = true,
) {
  const safeFrameThickness = Math.max(0, Math.round(frameThickness));
  const maxInnerSize = Math.max(1, OUTPUT_SIZE - safeFrameThickness * 2);

  if (cropSquare) {
    return {
      innerWidth: maxInnerSize,
      innerHeight: maxInnerSize,
      outputWidth: OUTPUT_SIZE,
      outputHeight: OUTPUT_SIZE,
    };
  }

  const safeWidth = Number.isFinite(sourceWidth) && sourceWidth > 0 ? sourceWidth : 1;
  const safeHeight = Number.isFinite(sourceHeight) && sourceHeight > 0 ? sourceHeight : 1;
  let innerWidth = maxInnerSize;
  let innerHeight = maxInnerSize;

  if (safeWidth >= safeHeight) {
    innerHeight = Math.max(1, Math.round(maxInnerSize * (safeHeight / safeWidth)));
  } else {
    innerWidth = Math.max(1, Math.round(maxInnerSize * (safeWidth / safeHeight)));
  }

  return {
    innerWidth,
    innerHeight,
    outputWidth: innerWidth + safeFrameThickness * 2,
    outputHeight: innerHeight + safeFrameThickness * 2,
  };
}

/**
 * Ảnh chèn chữ giữ nguyên toàn bộ khung hình và tỷ lệ phần ảnh gốc, sau đó nối
 * thêm dải đen cao 30% chiều cao ảnh. Chỉ hạ kích thước khi thành phẩm vượt giới hạn.
 */
export function getSocialImageTextOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
) {
  return getSocialImageTextLayout(sourceWidth, sourceHeight, MAX_OUTPUT_SIZE);
}

// Ảnh gốc thường lớn hơn khung 1080 rất nhiều. Thay vì luôn ép về 1080 (mất chi tiết vĩnh viễn),
// render ở bội số lớn nhất mà ảnh gốc còn ĐỦ pixel để không phải phóng to — tối đa MAX_RENDER_SCALE.
// Trả 1 khi ảnh gốc nhỏ (không phóng to ảnh mờ cho to ra, chỉ tốn dung lượng).
export function getSocialImageRenderScale(
  sourceWidth: number,
  sourceHeight: number,
  zoomWidth: number,
  zoomHeight: number,
): number {
  const available = Math.min(sourceWidth / zoomWidth, sourceHeight / zoomHeight);
  if (!Number.isFinite(available)) return 1;
  return Math.min(MAX_RENDER_SCALE, Math.max(1, available));
}

function getOrientedSourceDimensions(metadata: {
  width?: number;
  height?: number;
  orientation?: number;
}) {
  const width = metadata.width ?? 1;
  const height = metadata.height ?? 1;
  const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 1);

  return swapsDimensions ? { width: height, height: width } : { width, height };
}

async function saveSocialImage(
  canvas: Sharp,
  baseUrl: string,
  hint?: string,
): Promise<string> {
  const processed = await encodeWithinBudget(canvas);
  const rel = await saveGeneratedImage(
    processed.toString('base64'),
    hint || 'social-image',
    {
      format: 'jpeg',
      reencode: false,
    },
  );
  return `${baseUrl}${rel}`;
}

function escapePangoMarkup(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Font chữ trên ảnh PHẢI là TTF/OTF. Pango dựng glyph qua HarfBuzz — thư viện này không đọc được
// WOFF/WOFF2, nên nếu dùng InterVariable.woff2 của giao diện thì mọi ký tự thành ô vuông trên
// server không có font hệ thống (Docker Alpine). Bản TTF này là instance tĩnh của chính
// InterVariable (wght 800, opsz 32), đặt tên family riêng để Pango luôn chọn đúng file này.
export const SOCIAL_IMAGE_TEXT_FONT_FILE = path.join('public', 'fonts', 'InterOverlay-ExtraBold.ttf');
export const SOCIAL_IMAGE_TEXT_FONT_FAMILY = 'Inter Overlay';

async function socialTextFontPath(): Promise<string> {
  const candidate = path.join(process.cwd(), SOCIAL_IMAGE_TEXT_FONT_FILE);
  try {
    await fs.access(candidate);
    return candidate;
  } catch {
    throw new Error('Không tìm thấy font Inter để chèn chữ tiếng Việt lên ảnh.');
  }
}

export interface RenderedSocialImageTextLayer {
  data: Buffer;
  width: number;
  height: number;
  fontSize: number;
  lines: string[];
  textWidth: number;
  textHeight: number;
}

/**
 * Render chữ ở cỡ lớn nhất còn nằm trọn trong vùng an toàn. Thử mọi cách chia 1 → 4 dòng,
 * mỗi cách tìm cỡ chữ lớn nhất, rồi chọn bằng pickSocialImageTextFit: chữ to nhất, và khi
 * gần ngang nhau thì ít dòng hơn để chữ trải kín bề ngang (không chừa trống hai bên).
 */
export async function renderSocialImageTextLayer(
  text: string,
  canvasWidth: number,
  bandHeight: number,
): Promise<RenderedSocialImageTextLayer> {
  const normalized = normalizeSocialImageText(text);
  if (!normalized) throw new Error('Vui lòng nhập chữ hiển thị trên ảnh.');

  const textWidth = Math.max(
    1,
    Math.round(canvasWidth * SOCIAL_IMAGE_TEXT_TEXT_WIDTH_RATIO),
  );
  const textHeight = Math.max(
    1,
    Math.round(bandHeight * SOCIAL_IMAGE_TEXT_TEXT_HEIGHT_RATIO),
  );
  const fontfile = await socialTextFontPath();
  const maximumFontSize = getSocialImageTextMaxFontSize(canvasWidth, bandHeight);

  const renderAtFontSize = (lines: string[], fontSize: number) =>
    sharp({
      text: {
        text: `<span foreground="${SOCIAL_IMAGE_TEXT_COLOR}" weight="800">${lines
          .map(escapePangoMarkup)
          .join('\n')}</span>`,
        font: `${SOCIAL_IMAGE_TEXT_FONT_FAMILY} ${fontSize}`,
        fontfile,
        align: 'centre',
        rgba: true,
        spacing: Math.max(0, Math.round(fontSize * 0.08)),
        wrap: 'none',
      },
    })
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true });

  const fitLines = async (lines: string[]) => {
    const minimumFontSize = 6;
    let lowerBound = minimumFontSize;
    let upperBound = maximumFontSize;
    let fontSize = minimumFontSize;
    let rendered = await renderAtFontSize(lines, minimumFontSize);

    while (lowerBound <= upperBound) {
      const candidateFontSize = Math.floor((lowerBound + upperBound) / 2);
      const candidate = await renderAtFontSize(lines, candidateFontSize);
      if (candidate.info.width <= textWidth && candidate.info.height <= textHeight) {
        rendered = candidate;
        fontSize = candidateFontSize;
        lowerBound = candidateFontSize + 1;
      } else {
        upperBound = candidateFontSize - 1;
      }
    }
    return { lines, fontSize, rendered };
  };

  const fits = [];
  for (const lines of socialImageTextLineOptions(normalized)) fits.push(await fitLines(lines));
  const selected = pickSocialImageTextFit(fits) ?? (await fitLines(socialImageTextLines(normalized)));

  return {
    data: selected.rendered.data,
    width: selected.rendered.info.width,
    height: selected.rendered.info.height,
    fontSize: selected.fontSize,
    lines: selected.lines,
    textWidth,
    textHeight,
  };
}

function socialImageTextGradientOverlay(
  photoWidth: number,
  photoHeight: number,
  photoLeft: number,
  photoTop: number,
): OverlayOptions {
  const gradientHeight = Math.max(
    1,
    Math.round(photoHeight * SOCIAL_IMAGE_TEXT_FADE_RATIO),
  );
  const pixels = Buffer.alloc(photoWidth * gradientHeight * 4);

  for (let y = 0; y < gradientHeight; y++) {
    const progress = gradientHeight === 1 ? 1 : y / (gradientHeight - 1);
    const alpha = Math.round(255 * progress * progress);
    for (let x = 0; x < photoWidth; x++) {
      pixels[(y * photoWidth + x) * 4 + 3] = alpha;
    }
  }

  return {
    input: pixels,
    raw: {
      width: photoWidth,
      height: gradientHeight,
      channels: 4,
    },
    left: photoLeft,
    top: photoTop + photoHeight - gradientHeight,
  };
}

async function processSocialTextOverlayImage(
  original: Buffer,
  sourceDimensions: { width: number; height: number },
  baseUrl: string,
  hint: string | undefined,
  opts: SocialImageProcessingOptions,
): Promise<string> {
  const target = getSocialImageTextOutputDimensions(
    sourceDimensions.width,
    sourceDimensions.height,
  );

  const photo = await sharp(original, {
    failOn: 'none',
    limitInputPixels: 50_000_000,
  })
    .rotate()
    .resize({
      width: target.photoWidth,
      height: target.photoHeight,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
      fastShrinkOnLoad: false,
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const layout = getSocialImageTextLayout(
    photo.info.width,
    photo.info.height,
    MAX_OUTPUT_SIZE,
  );
  const canvasWidth = layout.outputWidth;
  const canvasHeight = layout.outputHeight;
  const renderedText = await renderSocialImageTextLayer(
    opts.overlayText ?? '',
    canvasWidth,
    layout.bandHeight,
  );
  const textOverlay: OverlayOptions = {
    input: renderedText.data,
    left: Math.round((canvasWidth - renderedText.width) / 2),
    top: layout.bandTop + Math.round((layout.bandHeight - renderedText.height) / 2),
  };
  const gradient = socialImageTextGradientOverlay(
    photo.info.width,
    photo.info.height,
    layout.photoLeft,
    layout.photoTop,
  );

  // Loại nội dung này luôn có logo. Logo riêng hỏng sẽ tự rơi về logo Qreview mặc định.
  const photoLogo = await logoOverlay(
    0,
    photo.info.width,
    photo.info.height,
    1,
    opts.logoUrl,
    {
      placement: 'top-right',
      maxWidthRatio: SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO,
      maxHeightRatio: SOCIAL_IMAGE_TEXT_LOGO_MAX_HEIGHT_RATIO,
      insetRatio: 0.022,
    },
  );
  if (!photoLogo) throw new Error('Không thể tải logo để chèn lên ảnh.');
  const logo: OverlayOptions = {
    ...photoLogo,
    left: Number(photoLogo.left ?? 0) + layout.photoLeft,
    top: Number(photoLogo.top ?? 0) + layout.photoTop,
  };

  const canvas = sharp({
    create: {
      width: canvasWidth,
      height: canvasHeight,
      channels: 3,
      background: '#000000',
    },
  })
    .composite([
      {
        input: photo.data,
        raw: {
          width: photo.info.width,
          height: photo.info.height,
          channels: photo.info.channels,
        },
        left: layout.photoLeft,
        top: layout.photoTop,
      },
      gradient,
      textOverlay,
      logo,
    ])
    .withIccProfile('srgb');

  return saveSocialImage(canvas, baseUrl, hint || 'social-image-text');
}

export async function processSocialImageUrl(
  url: string,
  req: Request,
  hint?: string,
  opts: SocialImageProcessingOptions = {},
): Promise<string> {
  const baseUrl = requestBaseUrl(req).replace(/\/+$/, '');
  const publicBase = new URL(baseUrl);
  if (
    publicBase.protocol !== 'https:' ||
    ['localhost', '127.0.0.1', '0.0.0.0'].includes(publicBase.hostname)
  ) {
    throw new Error(
      'Để đăng ảnh đã xử lý, APP_URL phải là URL HTTPS công khai để mạng xã hội tải được ảnh từ /generated.',
    );
  }
  // Chạy local + APP_URL trỏ server thật: ảnh ghi ra đĩa máy local nhưng URL gửi cho mạng xã hội
  // lại trỏ tới server → server trả 404, Meta báo "Không tải được file phương tiện" (subcode 2207052).
  if (isLocalRequest(req)) {
    throw new Error(
      `Bạn đang chạy app ở máy local nhưng APP_URL trỏ tới ${publicBase.origin}. Ảnh đã xử lý chỉ được lưu trên máy này nên mạng xã hội không tải được. Hãy đăng từ server thật (${publicBase.origin}), hoặc dùng tunnel HTTPS (cloudflared/ngrok) trỏ về máy local và đặt APP_URL bằng URL tunnel đó.`,
    );
  }
  const original = await safeFetchBuffer(url, { timeoutMs: 60_000 }, 25 * 1024 * 1024);
  const scale = clampNumber(opts.scale, 1, 1.5, ZOOM);
  const frameThickness = Math.round(clampNumber(opts.barHeight, 0, 80, FRAME_THICKNESS));
  const cropSquare = opts.cropSquare !== false;
  const showLogo = opts.showLogo !== false;
  const metadata = await sharp(original.buffer, { failOn: 'none' }).metadata();
  const sourceDimensions = getOrientedSourceDimensions(metadata);

  if (opts.mode === SOCIAL_IMAGE_TEXT_MODE) {
    return processSocialTextOverlayImage(
      original.buffer,
      sourceDimensions,
      baseUrl,
      hint,
      opts,
    );
  }

  const design = getSocialImageOutputDimensions(
    sourceDimensions.width,
    sourceDimensions.height,
    frameThickness,
    cropSquare,
  );
  const renderScale = getSocialImageRenderScale(
    sourceDimensions.width,
    sourceDimensions.height,
    design.innerWidth * scale,
    design.innerHeight * scale,
  );
  const frame =
    frameThickness > 0 ? Math.max(1, Math.round(frameThickness * renderScale)) : 0;
  const innerWidth = Math.max(1, Math.round(design.innerWidth * renderScale));
  const innerHeight = Math.max(1, Math.round(design.innerHeight * renderScale));
  const outputWidth = innerWidth + frame * 2;
  const outputHeight = innerHeight + frame * 2;
  const zoomWidth = Math.max(innerWidth, Math.ceil(innerWidth * scale));
  const zoomHeight = Math.max(innerHeight, Math.ceil(innerHeight * scale));
  // MỘT lần lấy mẫu duy nhất từ ảnh gốc: xoay theo EXIF → resize lanczos3 → cắt.
  // (sharp tự chuyển ảnh có ICC profile — Display-P3/AdobeRGB — về sRGB nên màu không bị bạc.)
  // fastShrinkOnLoad tắt để JPEG không bị giảm mẫu thô ngay lúc giải mã.
  const base = sharp(original.buffer, { failOn: 'none', limitInputPixels: 50_000_000 })
    .rotate()
    .resize({
      width: zoomWidth,
      height: zoomHeight,
      fit: 'cover',
      position: 'center',
      kernel: 'lanczos3',
      fastShrinkOnLoad: false,
    })
    .extract({
      left: Math.floor((zoomWidth - innerWidth) / 2),
      top: Math.floor((zoomHeight - innerHeight) / 2),
      width: innerWidth,
      height: innerHeight,
    });

  // Raw = pixel thô, KHÔNG mã hoá trung gian. Trước đây bước này encode lại theo định dạng gốc
  // (ảnh JPEG bị nén lần 2 ở q80) rồi mới ghép — mất chất lượng mà không ai thấy.
  const baseRaw = await base.raw().toBuffer({ resolveWithObject: true });
  const overlays: OverlayOptions[] = [
    {
      input: baseRaw.data,
      raw: {
        width: baseRaw.info.width,
        height: baseRaw.info.height,
        channels: baseRaw.info.channels,
      },
      left: frame,
      top: frame,
    },
  ];
  const logo = showLogo
    ? await logoOverlay(frame, outputWidth, outputHeight, renderScale, opts.logoUrl)
    : null;
  if (logo) overlays.push(logo);

  const canvas = sharp({
    create: {
      width: outputWidth,
      height: outputHeight,
      channels: 3,
      background: '#ffffff',
    },
  })
    .composite(overlays)
    .withIccProfile('srgb');

  return saveSocialImage(canvas, baseUrl, hint);
}

// Nén JPEG một lần ở chất lượng cao nhất còn nằm trong ngân sách dung lượng của mạng xã hội.
async function encodeWithinBudget(canvas: Sharp): Promise<Buffer> {
  let last: Buffer | null = null;
  for (const quality of JPEG_QUALITY_STEPS) {
    const buffer = await canvas
      .clone()
      .jpeg({
        quality,
        mozjpeg: true,
        progressive: true,
        // 4:4:4 giữ nguyên độ phân giải kênh màu — viền chữ/logo không bị nhoè màu.
        chromaSubsampling: quality >= 92 ? '4:4:4' : '4:2:0',
      })
      .toBuffer();
    last = buffer;
    if (buffer.length <= MAX_OUTPUT_BYTES) return buffer;
  }
  return last!;
}

export async function processSocialImageUrls(
  urls: string[],
  req: Request,
  hint?: string,
  opts: SocialImageProcessingOptions = {},
): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < urls.length; i++) {
    out.push(
      await processSocialImageUrl(
        urls[i],
        req,
        `${hint || 'social-image'}-${i + 1}`,
        opts,
      ),
    );
  }
  return out;
}
