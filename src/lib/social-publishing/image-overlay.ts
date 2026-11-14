export const SOCIAL_IMAGE_TEXT_MODE = 'text-overlay' as const;
export const SOCIAL_IMAGE_TEXT_COMPOSER_TYPE = 'image-text' as const;
export const SOCIAL_IMAGE_TEXT_MAX_LENGTH = 150;
/** Khoảng 40 ký tự mỗi dòng: 150 ký tự vẫn đủ chỗ mà không phải ép chữ quá nhỏ. */
export const SOCIAL_IMAGE_TEXT_MAX_LINES = 4;
/** Chiều cao dải đen so với chiều cao phần ảnh gốc. */
export const SOCIAL_IMAGE_TEXT_BAND_RATIO = 0.3;
/** Phần mép dưới ảnh gốc được dùng để chuyển mờ sang dải đen. */
export const SOCIAL_IMAGE_TEXT_FADE_RATIO = 0.08;
export const SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO = 0.12;
export const SOCIAL_IMAGE_TEXT_LOGO_MAX_HEIGHT_RATIO = 0.12;
export const SOCIAL_IMAGE_TEXT_TEXT_WIDTH_RATIO = 0.9;
export const SOCIAL_IMAGE_TEXT_TEXT_HEIGHT_RATIO = 0.76;
export const SOCIAL_IMAGE_TEXT_COLOR = '#c9500a';
/** Khoang ty le anh ma luong dang Instagram chap nhan. */
export const SOCIAL_IMAGE_TEXT_MIN_OUTPUT_ASPECT_RATIO = 4 / 5;
export const SOCIAL_IMAGE_TEXT_MAX_OUTPUT_ASPECT_RATIO = 1.91;

export interface SocialImageTextLayout {
  photoWidth: number;
  photoHeight: number;
  photoLeft: number;
  photoTop: number;
  bandHeight: number;
  bandTop: number;
  outputWidth: number;
  outputHeight: number;
}

function socialImageTextLayoutAtSize(
  photoWidth: number,
  photoHeight: number,
): SocialImageTextLayout {
  const safeWidth = Math.max(1, Math.round(photoWidth));
  const safeHeight = Math.max(1, Math.round(photoHeight));
  const bandHeight = Math.max(1, Math.round(safeHeight * SOCIAL_IMAGE_TEXT_BAND_RATIO));
  const contentHeight = safeHeight + bandHeight;
  const outputWidth = Math.max(
    safeWidth,
    Math.ceil(contentHeight * SOCIAL_IMAGE_TEXT_MIN_OUTPUT_ASPECT_RATIO),
  );
  const outputHeight = Math.max(
    contentHeight,
    Math.ceil(outputWidth / SOCIAL_IMAGE_TEXT_MAX_OUTPUT_ASPECT_RATIO),
  );
  const bandTop = outputHeight - bandHeight;

  return {
    photoWidth: safeWidth,
    photoHeight: safeHeight,
    photoLeft: Math.floor((outputWidth - safeWidth) / 2),
    // Padding cho anh qua ngang nam phia tren de day anh van cham truc tiep dai den.
    photoTop: bandTop - safeHeight,
    bandHeight,
    bandTop,
    outputWidth,
    outputHeight,
  };
}

/**
 * Giu tron anh goc va dai den 30%, sau do chi them padding den neu can de anh
 * dau ra nam trong khoang ty le dang mang xa hoi. Padding khong cat, zoom hay
 * lam bien dang phan anh that.
 */
export function getSocialImageTextLayout(
  sourceWidth: number,
  sourceHeight: number,
  maxOutputSize = Number.POSITIVE_INFINITY,
): SocialImageTextLayout {
  const safeWidth = Number.isFinite(sourceWidth) && sourceWidth > 0 ? sourceWidth : 1;
  const safeHeight = Number.isFinite(sourceHeight) && sourceHeight > 0 ? sourceHeight : 1;
  const safeMax =
    Number.isFinite(maxOutputSize) && maxOutputSize > 0
      ? Math.max(1, Math.floor(maxOutputSize))
      : Number.POSITIVE_INFINITY;
  const initial = socialImageTextLayoutAtSize(safeWidth, safeHeight);
  const scale = Math.min(
    1,
    safeMax / Math.max(initial.outputWidth, initial.outputHeight),
  );
  let layout = socialImageTextLayoutAtSize(safeWidth * scale, safeHeight * scale);

  // Sai so ceil/round co the lam vuot tran dung mot pixel, nen co lai toi da hai lan.
  for (let attempt = 0; attempt < 2; attempt++) {
    const largestSide = Math.max(layout.outputWidth, layout.outputHeight);
    if (largestSide <= safeMax) break;
    const correction = safeMax / largestSide;
    layout = socialImageTextLayoutAtSize(
      Math.max(1, Math.floor(layout.photoWidth * correction)),
      Math.max(1, Math.floor(layout.photoHeight * correction)),
    );
  }

  return layout;
}

export type SocialImageProcessingMode = 'standard' | typeof SOCIAL_IMAGE_TEXT_MODE;
export type SocialImageTextValidationError =
  'media-type' | 'image-count' | 'text-required' | 'processing-disabled';

export function validateSocialImageTextInput(input: {
  mediaType: string;
  mediaUrls: string[];
  imageProcessing?: {
    mode?: string;
    overlayText?: string;
    enabled?: boolean;
  };
}): SocialImageTextValidationError | null {
  if (input.imageProcessing?.mode !== SOCIAL_IMAGE_TEXT_MODE) return null;
  if (input.mediaType !== 'image') return 'media-type';
  if (input.mediaUrls.length !== 1) return 'image-count';
  if (!input.imageProcessing.overlayText?.trim()) return 'text-required';
  if (input.imageProcessing.enabled === false) return 'processing-disabled';
  return null;
}

/**
 * Chuẩn hóa nội dung trước khi render để giới hạn phía API và renderer luôn giống nhau.
 * Dùng Array.from để không cắt đôi ký tự Unicode có surrogate pair.
 */
export function normalizeSocialImageText(value: string): string {
  const normalized = value.trim().replace(/\s+/g, ' ');
  return Array.from(normalized).slice(0, SOCIAL_IMAGE_TEXT_MAX_LENGTH).join('');
}

/**
 * Giới hạn cỡ chữ lớn nhất theo cả chiều rộng ảnh và chiều cao vùng chữ.
 * Renderer và preview cùng dùng công thức này, sau đó tiếp tục co chữ nếu nội dung dài.
 */
export function getSocialImageTextMaxFontSize(
  canvasWidth: number,
  bandHeight: number,
): number {
  const safeWidth = Math.max(1, canvasWidth);
  const safeBandHeight = Math.max(1, bandHeight);
  return Math.max(6, Math.floor(Math.min(safeWidth * 0.06, safeBandHeight * 0.46)));
}

/**
 * Chia nội dung thành tối đa bốn dòng gần cân bằng. Renderer vẫn tự co chữ theo khung,
 * nên dòng chứa một từ rất dài cũng không vượt ra ngoài ảnh.
 * lineCount bỏ trống = số dòng mặc định theo độ dài (~40 ký tự/dòng).
 */
export function socialImageTextLines(value: string, lineCount?: number): string[] {
  const normalized = normalizeSocialImageText(value);
  if (!normalized) return [];

  const characters = Array.from(normalized);
  const desiredLineCount = Math.min(
    SOCIAL_IMAGE_TEXT_MAX_LINES,
    Math.max(1, Math.floor(lineCount ?? Math.ceil(characters.length / 40))),
  );
  if (desiredLineCount === 1) return [normalized];

  const lines: string[] = [];
  let remaining = normalized;

  for (let lineIndex = 0; lineIndex < desiredLineCount; lineIndex++) {
    if (lineIndex === desiredLineCount - 1) {
      lines.push(remaining);
      break;
    }

    const remainingCharacters = Array.from(remaining);
    const remainingLines = desiredLineCount - lineIndex;
    const targetLength = Math.ceil(remainingCharacters.length / remainingLines);
    let splitAt = targetLength;
    let closestDistance = Math.ceil(targetLength / 2);

    // Ưu tiên ngắt ở khoảng trắng gần điểm cân bằng. Nếu là một từ/URL quá dài thì
    // ngắt theo ký tự để preview và ảnh thật vẫn luôn nằm trong tối đa bốn dòng.
    for (let index = 1; index < remainingCharacters.length - 1; index++) {
      if (remainingCharacters[index] !== ' ') continue;
      const distance = Math.abs(index - targetLength);
      if (distance < closestDistance) {
        splitAt = index;
        closestDistance = distance;
      }
    }

    lines.push(remainingCharacters.slice(0, splitAt).join('').trim());
    remaining = remainingCharacters.slice(splitAt).join('').trim();
  }

  return lines.filter(Boolean).slice(0, SOCIAL_IMAGE_TEXT_MAX_LINES);
}

/**
 * Mọi cách chia dòng ứng viên (1 → 4 dòng, bỏ cách trùng). Renderer và preview đo cỡ chữ
 * lớn nhất cho TỪNG cách rồi chọn bằng pickSocialImageTextFit — thay vì cố định số dòng theo
 * độ dài, vốn để lại khoảng trống lớn hai bên khi dải chữ thấp mà rộng (ảnh ngang).
 */
export function socialImageTextLineOptions(value: string): string[][] {
  const normalized = normalizeSocialImageText(value);
  if (!normalized) return [];
  const options: string[][] = [];
  const seen = new Set<string>();
  const add = (lines: string[]) => {
    const key = lines.join('\n');
    if (!lines.length || seen.has(key)) return;
    seen.add(key);
    options.push(lines);
  };
  for (let count = 1; count <= SOCIAL_IMAGE_TEXT_MAX_LINES; count++) {
    const lines = socialImageTextLines(normalized, count);
    // Chỉ nhận cách chia đủ `count` dòng và ngắt ĐÚNG ở khoảng trắng (không cắt giữa từ).
    if (lines.length === count && lines.join(' ') === normalized) add(lines);
  }
  // Cách chia mặc định luôn có mặt: từ/URL quá dài vẫn được ngắt theo ký tự như trước.
  add(socialImageTextLines(normalized));
  return options;
}

/**
 * Hai cách chia có cỡ chữ chênh nhau dưới 5% coi như ngang nhau → ưu tiên ít dòng hơn để
 * chữ trải kín bề ngang dải đen, không chừa khoảng trống hai bên.
 */
export const SOCIAL_IMAGE_TEXT_FEWER_LINES_TOLERANCE = 0.95;

export function pickSocialImageTextFit<T extends { lines: string[]; fontSize: number }>(
  fits: T[],
): T | undefined {
  if (!fits.length) return undefined;
  const largest = Math.max(...fits.map((fit) => fit.fontSize));
  return fits
    .filter((fit) => fit.fontSize >= largest * SOCIAL_IMAGE_TEXT_FEWER_LINES_TOLERANCE)
    .sort((a, b) => a.lines.length - b.lines.length || b.fontSize - a.fontSize)[0];
}
