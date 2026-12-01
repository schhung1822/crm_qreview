// Client gọi API thiệp cưới (xem API_forever.md). CHỈ chạy ở server vì giữ API key.
import { safeFetch } from '../../security/safe-fetch';
import type { ThemeApiConfig } from '../config';
import { isPlainObject, type JsonObject, type Wedding, type WeddingAssetName } from './content';

const TIMEOUT_MS = 30_000;
// API cho xử lý ảnh tối đa 60 giây mỗi lần gọi.
const PROCESS_TIMEOUT_MS = 75_000;

export class WeddingApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'WeddingApiError';
  }
}

export interface UploadTarget {
  name: string;
  method: string;
  url: string;
  headers: Record<string, string>;
}

export interface ProcessResult {
  processed: string[];
  failed: Array<{ name: string; message?: string }>;
  warnings: string[];
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (isPlainObject(value) && typeof value.message === 'string') {
    return typeof value.name === 'string' ? `${value.name}: ${value.message}` : value.message;
  }
  return JSON.stringify(value);
}

// Chuẩn hóa một thiệp: chấp nhận cả dạng trả trực tiếp lẫn bọc trong { wedding }.
export function toWedding(data: unknown): Wedding {
  const raw = isPlainObject(data) && isPlainObject(data.wedding) ? data.wedding : data;
  if (!isPlainObject(raw) || typeof raw.slug !== 'string') {
    throw new WeddingApiError('API trả về dữ liệu không đúng định dạng thiệp', 502, 'bad_response');
  }
  return {
    slug: raw.slug,
    status: raw.status === 'published' ? 'published' : 'draft',
    content: isPlainObject(raw.content) ? raw.content : {},
    assets: (isPlainObject(raw.assets) ? raw.assets : {}) as Wedding['assets'],
    missing: Array.isArray(raw.missing) ? raw.missing.map(text) : [],
    urls: (isPlainObject(raw.urls) ? raw.urls : {}) as Wedding['urls'],
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export function createWeddingClient(config: ThemeApiConfig) {
  async function call(
    method: string,
    path: string,
    body?: unknown,
    timeoutMs = TIMEOUT_MS,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await safeFetch(`${config.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        timeoutMs,
      });
    } catch (error) {
      throw new WeddingApiError(
        `Không gọi được API thiệp: ${error instanceof Error ? error.message : 'lỗi mạng'}`,
        502,
        'network_error',
      );
    }
    const raw = await response.text();
    let data: unknown = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      // Trang lỗi HTML của hosting.
    }
    if (!response.ok) {
      const error = isPlainObject(data) && isPlainObject(data.error) ? data.error : undefined;
      throw new WeddingApiError(
        typeof error?.message === 'string' ? error.message : `API thiệp trả về lỗi ${response.status}`,
        response.status,
        typeof error?.code === 'string' ? error.code : 'api_error',
        error?.details,
      );
    }
    if (raw && data === null) {
      throw new WeddingApiError('API trả về dữ liệu không phải JSON. Hãy kiểm tra địa chỉ API.', 502, 'bad_response');
    }
    return data;
  }

  const path = (slug: string, suffix = '') => `/weddings/${encodeURIComponent(slug)}${suffix}`;

  return {
    async list(options: { limit?: number; cursor?: string } = {}) {
      const query = new URLSearchParams({ limit: String(options.limit ?? 50) });
      if (options.cursor) query.set('cursor', options.cursor);
      const data = await call('GET', `/weddings?${query.toString()}`);
      // Tài liệu không ghi tên khóa chứa danh sách nên chấp nhận các tên thông dụng.
      const rows = isPlainObject(data)
        ? [data.weddings, data.items, data.data].find((value) => Array.isArray(value))
        : data;
      if (!Array.isArray(rows)) {
        throw new WeddingApiError('Không đọc được danh sách thiệp từ API', 502, 'bad_response');
      }
      return {
        weddings: rows.map(toWedding),
        nextCursor: isPlainObject(data) && typeof data.nextCursor === 'string' ? data.nextCursor : null,
      };
    },
    async get(slug: string) {
      return toWedding(await call('GET', path(slug)));
    },
    async create(slug: string, content: JsonObject) {
      await call('POST', '/weddings', { ...content, slug });
    },
    async update(slug: string, patch: JsonObject) {
      await call('PATCH', path(slug), patch);
    },
    async remove(slug: string) {
      await call('DELETE', path(slug));
    },
    async requestUploads(
      slug: string,
      files: Array<{ name: WeddingAssetName; contentType: string; size: number }>,
    ): Promise<{ uploads: UploadTarget[]; expiresIn?: number }> {
      const data = await call('POST', path(slug, '/uploads'), { files });
      if (!isPlainObject(data) || !Array.isArray(data.uploads)) {
        throw new WeddingApiError('API không trả về link tải lên', 502, 'bad_response');
      }
      return data as unknown as { uploads: UploadTarget[]; expiresIn?: number };
    },
    async process(
      slug: string,
      input: { names?: WeddingAssetName[]; keepBackgroundColor?: boolean },
    ): Promise<ProcessResult> {
      const data = await call('POST', path(slug, '/process'), input, PROCESS_TIMEOUT_MS);
      const result = isPlainObject(data) ? data : {};
      return {
        processed: Array.isArray(result.processed) ? result.processed.map(text) : [],
        failed: Array.isArray(result.failed)
          ? result.failed.map((item) =>
              isPlainObject(item)
                ? {
                    name: String(item.name ?? ''),
                    message: [item.message, item.error, item.reason].find(
                      (value): value is string => typeof value === 'string',
                    ),
                  }
                : { name: text(item) },
            )
          : [],
        warnings: Array.isArray(result.warnings) ? result.warnings.map(text) : [],
      };
    },
    async publish(slug: string) {
      await call('POST', path(slug, '/publish'));
    },
    async unpublish(slug: string) {
      await call('DELETE', path(slug, '/publish'));
    },
  };
}
