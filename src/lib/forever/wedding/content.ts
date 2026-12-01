// Kiểu dữ liệu và xử lý nội dung thiệp cưới (xem API_forever.md). File thuần: dùng ở cả
// client (form soạn thảo) lẫn server (kiểm tra input).
import { z } from 'zod';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const SLUG_MAX_LENGTH = 60;
export const SLUG_PATTERN = /^[a-z0-9-]+$/;

export function isValidSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(slug);
}

// Chỉ kiểm khung ngoài: API thiệp tự kiểm chi tiết và trả lỗi rõ từng trường.
const section = z.record(z.string(), z.unknown()).nullable().optional();
export const WeddingContentSchema = z
  .object({
    meta: section,
    theme: section,
    music: section,
    home: section,
    invitation: section,
    groom: section,
    bride: section,
    events: z.array(z.unknown()).max(2).nullable().optional(),
  })
  .strict();

export type WeddingStatus = 'draft' | 'published';

export interface Wedding {
  slug: string;
  status: WeddingStatus;
  content: JsonObject;
  assets: Record<string, Record<string, string>>;
  missing: string[];
  urls: { home?: string; groom?: string; bride?: string };
  createdAt?: string;
  updatedAt?: string;
}

// ─────────────────────── File tải lên ───────────────────────
const MB = 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const WEDDING_ASSETS = [
  { name: 'background', accept: IMAGE_TYPES, maxBytes: 25 * MB, required: true },
  { name: 'photo-1', accept: ['image/png'], maxBytes: 25 * MB, required: true },
  { name: 'photo-2', accept: ['image/png'], maxBytes: 25 * MB, required: true },
  { name: 'photo-3', accept: ['image/png'], maxBytes: 25 * MB, required: true },
  { name: 'groom', accept: IMAGE_TYPES, maxBytes: 25 * MB, required: true },
  { name: 'bride', accept: IMAGE_TYPES, maxBytes: 25 * MB, required: true },
  { name: 'logo', accept: ['image/png'], maxBytes: 25 * MB, required: true },
  { name: 'qr-groom', accept: IMAGE_TYPES, maxBytes: 25 * MB, required: true },
  { name: 'qr-bride', accept: IMAGE_TYPES, maxBytes: 25 * MB, required: true },
  { name: 'music', accept: ['audio/mpeg'], maxBytes: 12 * MB, required: true },
  { name: 'share', accept: IMAGE_TYPES, maxBytes: 25 * MB, required: false },
] as const;

export type WeddingAssetName = (typeof WEDDING_ASSETS)[number]['name'];
export const WEDDING_ASSET_NAMES = WEDDING_ASSETS.map((asset) => asset.name) as [
  WeddingAssetName,
  ...WeddingAssetName[],
];

export function checkAssetFile(
  name: string,
  contentType: string,
  size: number,
): 'unknown' | 'type' | 'size' | null {
  const asset = WEDDING_ASSETS.find((item) => item.name === name);
  if (!asset) return 'unknown';
  if (!(asset.accept as readonly string[]).includes(contentType)) return 'type';
  if (!Number.isInteger(size) || size <= 0 || size > asset.maxBytes) return 'size';
  return null;
}

// ─────────────────────── Đọc/ghi theo đường dẫn ───────────────────────
export function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getPath(source: JsonObject, path: string): JsonValue | undefined {
  let current: JsonValue | undefined = source;
  for (const key of path.split('.')) {
    if (Array.isArray(current)) current = current[Number(key)];
    else if (isPlainObject(current)) current = current[key];
    else return undefined;
  }
  return current;
}

// Trả bản sao mới (không sửa tại chỗ). Khóa là số thì tạo mảng.
export function setPath(source: JsonObject, path: string, value: JsonValue | undefined): JsonObject {
  const write = (node: JsonValue | undefined, keys: string[]): JsonValue | undefined => {
    if (!keys.length) return value;
    const [key, ...rest] = keys;
    if (/^\d+$/.test(key)) {
      const list: JsonValue[] = Array.isArray(node) ? [...node] : [];
      const index = Number(key);
      while (list.length < index) list.push({});
      list[index] = write(list[index], rest) ?? {};
      return list;
    }
    const object: JsonObject = isPlainObject(node) ? { ...node } : {};
    const next = write(object[key], rest);
    if (next === undefined) delete object[key];
    else object[key] = next;
    return object;
  };
  return write(source, path.split('.')) as JsonObject;
}

// ─────────────────────── Dọn dữ liệu & tính phần thay đổi ───────────────────────
// Bỏ chuỗi rỗng, object rỗng. Mảng object (events) giữ đủ số phần tử trừ khi rỗng hết.
export function prune(value: JsonValue | undefined): JsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') return value.trim() || undefined;
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === 'string')) {
      const lines = value.map((item) => (item as string).trim()).filter(Boolean);
      return lines.length ? lines : undefined;
    }
    const items = value.map((item) => prune(item));
    return items.some((item) => item !== undefined) ? items.map((item) => item ?? {}) : undefined;
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
      .map(([key, item]) => [key, prune(item)] as const)
      .filter((entry): entry is readonly [string, JsonValue] => entry[1] !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

export function pruneContent(content: JsonObject): JsonObject {
  return (prune(content) as JsonObject | undefined) ?? {};
}

export function sameValue(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return Array.from(keys).every((key) => sameValue(a[key], b[key]));
  }
  return false;
}

// Body cho PATCH: chỉ phần đã đổi. Object ghép từng mục, mảng thay cả, null = xóa (về mặc định).
export function buildPatch(original: JsonObject, draft: JsonObject): JsonObject {
  const diff = (before: JsonObject, after: JsonObject): JsonObject => {
    const patch: JsonObject = {};
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const a = before[key];
      const b = after[key];
      if (b === undefined) patch[key] = null;
      else if (isPlainObject(a) && isPlainObject(b)) {
        const nested = diff(a, b);
        if (Object.keys(nested).length) patch[key] = nested;
      } else if (!sameValue(a, b)) patch[key] = b;
    }
    return patch;
  };
  return diff(pruneContent(original), pruneContent(draft));
}

export interface ContentChange {
  path: string;
  before: JsonValue | undefined;
  after: JsonValue | undefined; // undefined = xóa
}

// Danh sách thay đổi để người dùng xem trước khi gửi lên trang thật.
export function describeChanges(original: JsonObject, patch: JsonObject, prefix = ''): ContentChange[] {
  return Object.entries(patch).flatMap(([key, value]) => {
    const before = original[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value) && (before === undefined || isPlainObject(before))) {
      return describeChanges(isPlainObject(before) ? before : {}, value, path);
    }
    return [{ path, before, after: value === null ? undefined : value }];
  });
}

// Áp một patch lên nội dung (cùng quy tắc với API). Dùng để giữ phần đang sửa dở khi tải lại.
export function mergePatch(target: JsonObject, patch: JsonObject): JsonObject {
  const result: JsonObject = { ...target };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else if (isPlainObject(value)) {
      const current = result[key];
      result[key] = mergePatch(isPlainObject(current) ? current : {}, value);
    } else result[key] = value;
  }
  return result;
}

export type ContentIssue = { path: string; kind: 'events' | 'volume' | 'themeColors' | 'giftMessage' };

// Chuyển giá trị form về đúng kiểu API cần (âm lượng nhập dạng chữ → số).
// `suggestedLabels`: chữ gợi ý của 2 mốc; nếu đã xóa hết giờ và chữ vẫn nguyên gợi ý thì coi
// như chưa nhập mốc nào.
export function normalizeDraft(input: JsonObject, suggestedLabels: string[] = []): JsonObject {
  let draft = input;
  const events = prune(draft.events);
  if (
    suggestedLabels.length &&
    Array.isArray(events) &&
    events.every(
      (event, index) =>
        isPlainObject(event) &&
        !event.time &&
        (!event.label || event.label === suggestedLabels[index]),
    )
  ) {
    draft = setPath(draft, 'events', undefined);
  }
  const volume = getPath(draft, 'music.volume');
  if (typeof volume !== 'string' || !volume.trim()) return draft;
  const parsed = Number(volume.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? setPath(draft, 'music.volume', parsed) : draft;
}

// Các lỗi bắt được ngay ở CRM; phần còn lại do API thiệp kiểm.
export function findContentIssues(
  draft: JsonObject,
  suggestedLabels: string[] = [],
): ContentIssue[] {
  const content = pruneContent(normalizeDraft(draft, suggestedLabels));
  const issues: ContentIssue[] = [];
  for (const path of ['events', 'groom.events', 'bride.events']) {
    const events = getPath(content, path);
    if (events === undefined) continue;
    const complete =
      Array.isArray(events) &&
      events.length === 2 &&
      events.every((event) => isPlainObject(event) && Boolean(event.label) && Boolean(event.time));
    if (!complete) issues.push({ path, kind: 'events' });
  }
  const volume = getPath(content, 'music.volume');
  if (volume !== undefined && !(typeof volume === 'number' && volume >= 0 && volume <= 1)) {
    issues.push({ path: 'music.volume', kind: 'volume' });
  }
  const colors = getPath(content, 'theme.colors');
  if (Array.isArray(colors) && colors.length > 8) {
    issues.push({ path: 'theme.colors', kind: 'themeColors' });
  }
  const gift = getPath(content, 'invitation.giftMessage');
  if (Array.isArray(gift) && gift.length > 5) {
    issues.push({ path: 'invitation.giftMessage', kind: 'giftMessage' });
  }
  return issues;
}
