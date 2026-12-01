// Cấu hình kết nối API cho từng theme Forever. API key lưu mã hóa AES-256-GCM, chỉ server đọc;
// KHÔNG bao giờ trả key thô ra trình duyệt (ai có key đều sửa/xóa được mọi trang, kể cả mã QR
// nhận tiền).
import { decrypt, encrypt } from '../crypto';
import { mutateBizConfig, readBizConfig } from '../data/config-store';
import type { ForeverTheme } from './themes';

interface StoredThemeConfig {
  baseUrl?: string;
  apiKey?: string; // đã mã hóa
}

type Store = Record<string, StoredThemeConfig>;
const NAME = 'forever-themes.json';

export interface ThemeApiConfig {
  baseUrl: string;
  apiKey: string;
}

export interface ThemeConfigStatus {
  baseUrl: string;
  hasKey: boolean;
  source: 'store' | 'env' | 'none';
  maskedKey?: string;
}

function mask(key: string): string {
  return key.length <= 8 ? '••••' : `••••${key.slice(-4)}`;
}

async function resolve(theme: ForeverTheme) {
  const stored = (await readBizConfig<Store>(NAME, {}))[theme.key] ?? {};
  const baseUrl = (stored.baseUrl || process.env[theme.envBaseUrl] || theme.defaultApiBaseUrl).replace(
    /\/+$/,
    '',
  );
  if (stored.apiKey) {
    try {
      return { baseUrl, apiKey: decrypt(stored.apiKey), source: 'store' as const };
    } catch {
      // ENCRYPTION_KEY đã đổi so với lúc lưu → thử biến môi trường, người dùng cần nhập lại.
      console.error(`[forever] Không giải mã được API key của theme "${theme.key}".`);
    }
  }
  const envKey = process.env[theme.envApiKey];
  if (envKey) return { baseUrl, apiKey: envKey, source: 'env' as const };
  return { baseUrl, apiKey: '', source: 'none' as const };
}

export async function getThemeApiConfig(theme: ForeverTheme): Promise<ThemeApiConfig | null> {
  const { baseUrl, apiKey } = await resolve(theme);
  return apiKey ? { baseUrl, apiKey } : null;
}

export async function getThemeConfigStatus(theme: ForeverTheme): Promise<ThemeConfigStatus> {
  const { baseUrl, apiKey, source } = await resolve(theme);
  return { baseUrl, hasKey: Boolean(apiKey), source, maskedKey: apiKey ? mask(apiKey) : undefined };
}

// apiKey bỏ trống = giữ key đang lưu (chỉ đổi địa chỉ).
export async function saveThemeConfig(
  theme: ForeverTheme,
  input: { baseUrl: string; apiKey?: string },
): Promise<void> {
  await mutateBizConfig<Store, void>(NAME, {}, (current) => {
    const entry = current[theme.key] ?? {};
    return [
      {
        ...current,
        [theme.key]: {
          baseUrl: input.baseUrl.trim().replace(/\/+$/, ''),
          apiKey: input.apiKey?.trim() ? encrypt(input.apiKey.trim()) : entry.apiKey,
        },
      },
      undefined,
    ];
  });
}
