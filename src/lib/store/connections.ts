// Kho kết nối CMS - credential mã hóa AES-GCM, lưu file .data/biz/<bizId>/connections.json.
// CÔ LẬP THEO BIZ: mỗi biz chỉ thấy/dùng kết nối của biz đó. Server-only. KHÔNG trả credential ra client.
import { randomBytes } from 'node:crypto';
import { brandOf, DEFAULT_BRAND, type Brand } from '../brands';
import { decrypt, encrypt } from '../crypto';
import { bizFile } from '../data/biz-path';
import { mutateJson, readJson } from '../data/json-store';
import { getRepos, storageDriver } from '../data/repos';
import { getCmsAdapter, type CmsAdapter, type CmsProvider } from '../cms';
import { isCmsProvider, isSocialProvider, type ConnectionProvider } from '../connection-providers';
import { testSocialConnection } from '../social-publishing';

export type { CmsProvider, ConnectionProvider };

export interface ConnectionInput {
  provider: ConnectionProvider;
  label: string;
  baseUrl: string; // WP site URL / Wix site URL / Shopify store domain
  locale: string;
  pathStrategy?: 'subdir' | 'subdomain';
  seoPlugin?: string; // wordpress: yoast | rankmath | none
  credentials: Record<string, string>;
  brand?: Brand; // Bỏ trống = Qreview.
}

export interface ConnectionRecord {
  id: string;
  provider: ConnectionProvider;
  label: string;
  baseUrl: string;
  locale: string;
  pathStrategy: 'subdir' | 'subdomain';
  seoPlugin?: string;
  status: 'active' | 'error';
  createdAt: string;
  encrypted: string;
  brand?: Brand; // Bản ghi file cũ chưa có trường này = Qreview.
}

// Bản an toàn để trả về client (không có credential).
export type ConnectionPublic = Omit<ConnectionRecord, 'encrypted' | 'brand'> & {
  brand: Brand;
  kind: 'cms' | 'social';
};

const NAME = 'connections.json';

async function readAll(): Promise<ConnectionRecord[]> {
  if (storageDriver() === 'prisma') return (await getRepos()).connections.all() as Promise<ConnectionRecord[]>;
  return readJson<ConnectionRecord[]>(bizFile(NAME), []);
}

function toPublic(r: ConnectionRecord): ConnectionPublic {
  const { encrypted: _omit, ...rest } = r;
  void _omit;
  const social = isSocialProvider(r.provider);
  return {
    ...rest,
    brand: brandOf(rest.brand),
    status: social ? 'active' : rest.status,
    kind: social ? 'social' : 'cms',
  };
}

function genId(): string {
  return 'conn_' + randomBytes(9).toString('hex');
}

// Bỏ trống `brand` = mọi thương hiệu.
export async function listConnections(brand?: Brand): Promise<ConnectionPublic[]> {
  const rows = (await readAll()).map(toPublic);
  return brand ? rows.filter((row) => row.brand === brand) : rows;
}

export async function createConnection(input: ConnectionInput): Promise<ConnectionPublic> {
  const record: ConnectionRecord = {
    id: genId(),
    brand: input.brand ?? DEFAULT_BRAND,
    provider: input.provider,
    label: input.label,
    baseUrl: input.baseUrl,
    locale: input.locale,
    pathStrategy: input.pathStrategy ?? 'subdir',
    seoPlugin: input.seoPlugin,
    status: 'active',
    createdAt: new Date().toISOString(),
    encrypted: encrypt(JSON.stringify(input.credentials)),
  };
  if (storageDriver() === 'prisma') {
    await (await getRepos()).connections.insert(record);
    return toPublic(record);
  }
  return mutateJson<ConnectionRecord[], ConnectionPublic>(bizFile(NAME), [], (rows) => [
    [...rows, record],
    toPublic(record),
  ]);
}

export async function deleteConnection(id: string): Promise<void> {
  if (storageDriver() === 'prisma') {
    await (await getRepos()).connections.remove(id);
    return;
  }
  await mutateJson<ConnectionRecord[], void>(bizFile(NAME), [], (rows) => [
    rows.filter((r) => r.id !== id),
    undefined,
  ]);
}

export async function setConnectionStatus(
  id: string,
  status: 'active' | 'error',
): Promise<void> {
  if (storageDriver() === 'prisma') {
    await (await getRepos()).connections.setStatus(id, status);
    return;
  }
  await mutateJson<ConnectionRecord[], void>(bizFile(NAME), [], (rows) => {
    const row = rows.find((r) => r.id === id);
    if (row) row.status = status;
    return [rows, undefined];
  });
}

// Lấy credential đã giải mã (server-only).
export async function getConnectionCreds(
  id: string,
): Promise<{ record: ConnectionRecord; credentials: Record<string, string> } | null> {
  const record = storageDriver() === 'prisma'
    ? ((await (await getRepos()).connections.get(id)) as ConnectionRecord | null) ?? undefined
    : (await readAll()).find((r) => r.id === id);
  if (!record) return null; // thực sự không tồn tại
  try {
    return { record, credentials: JSON.parse(decrypt(record.encrypted)) };
  } catch (e) {
    // Record TỒN TẠI nhưng không giải mã được → nguyên nhân thường gặp: ENCRYPTION_KEY
    // đã đổi/khác so với lúc lưu. KHÔNG nuốt im lặng (trước đây trả null làm người dùng
    // tưởng "không tìm thấy kết nối"): log rõ + đánh dấu kết nối 'error' để UI hiện badge
    // đỏ, gợi ý nhập lại credential.
    console.error(
      `[connections] Không giải mã được credential cho "${id}" - nhiều khả năng ENCRYPTION_KEY ` +
        `đã thay đổi so với lúc lưu. Cần xóa & thêm lại kết nối này.`,
      e instanceof Error ? e.message : e,
    );
    await setConnectionStatus(id, 'error').catch(() => {});
    return null;
  }
}

// Tạo adapter CMS sẵn sàng gọi API từ một connection đã lưu.
export async function adapterFromConnection(id: string): Promise<{
  adapter: CmsAdapter;
  record: ConnectionRecord;
} | null> {
  const loaded = await getConnectionCreds(id);
  if (!loaded) return null;
  if (!isCmsProvider(loaded.record.provider)) return null;
  const adapter = getCmsAdapter(loaded.record.provider, {
    baseUrl: loaded.record.baseUrl,
    locale: loaded.record.locale,
    pathStrategy: loaded.record.pathStrategy,
    seoPlugin: loaded.record.seoPlugin,
    credentials: loaded.credentials,
  });
  return { adapter, record: loaded.record };
}

// Test 1 bộ credential chưa lưu (cho nút "Test kết nối" khi thêm mới).
export async function testConnectionInput(
  input: Pick<ConnectionInput, 'provider' | 'baseUrl' | 'locale' | 'seoPlugin' | 'credentials'>,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (isSocialProvider(input.provider)) {
      return await testSocialConnection(input.provider, input.credentials);
    }
    if (!isCmsProvider(input.provider)) return { ok: false, error: 'Nền tảng không được hỗ trợ' };
    const adapter = getCmsAdapter(input.provider, {
      baseUrl: input.baseUrl,
      locale: input.locale,
      pathStrategy: 'subdir',
      seoPlugin: input.seoPlugin,
      credentials: input.credentials,
    });
    const ok = await adapter.testConnection();
    return { ok };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'unknown' };
  }
}
