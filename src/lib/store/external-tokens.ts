// Token mạng xã hội do hệ thống NGOÀI quản lý, nằm trong bảng ApiToken (MySQL).
// Quy ước của hệ thống làm mới token (chạy mỗi 16 giờ):
//   name   = tên nguồn (vd "tiktok")
//   prefix = access token hiện hành (TikTok: act.…, sống 24 giờ)
//   hash   = refresh token (rft.…) — KHÔNG bao giờ trả ra client.
// Kết nối chỉ lưu `apiTokenName`; access token được đọc lại từ DB ở MỖI lần test/đăng nên luôn mới.
import { storageDriver } from '../data/repos';
import { prisma } from '../prisma';

export interface ExternalTokenOption {
  name: string;
  preview: string; // access token đã che, để nhận diện
  createdAt: string;
}

const isDb = () => storageDriver() === 'prisma';

function mask(token: string): string {
  return token.length <= 12 ? '••••' : `${token.slice(0, 8)}…${token.slice(-4)}`;
}

// Danh sách nguồn token khả dụng (mỗi name lấy bản ghi mới nhất chưa thu hồi).
export async function listExternalTokens(): Promise<ExternalTokenOption[]> {
  if (!isDb()) return [];
  const rows = await prisma.apiToken.findMany({
    where: { revoked: false },
    select: { name: true, prefix: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const seen = new Set<string>();
  const out: ExternalTokenOption[] = [];
  for (const r of rows) {
    const key = r.name.trim().toLowerCase();
    if (!key || !r.prefix || seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: r.name.trim(),
      preview: mask(r.prefix),
      createdAt: r.createdAt.toISOString(),
    });
  }
  return out;
}

// Lấy access token hiện hành theo name. Ném lỗi rõ ràng nếu không có.
export async function resolveExternalAccessToken(name: string): Promise<string> {
  if (!isDb())
    throw new Error('Token từ bảng ApiToken chỉ dùng được khi STORAGE_DRIVER=prisma');
  const row = await prisma.apiToken.findFirst({
    where: { name: name.trim(), revoked: false },
    orderBy: { createdAt: 'desc' },
    select: { id: true, prefix: true },
  });
  const token = row?.prefix?.trim();
  if (!row || !token)
    throw new Error(
      `Không tìm thấy access token "${name}" trong bảng ApiToken (hoặc đã bị thu hồi)`,
    );
  // Best-effort: đánh dấu lần dùng gần nhất, không chặn luồng đăng nếu lỗi.
  await prisma.apiToken
    .updateMany({
      where: { id: row.id, name: name.trim() },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});
  return token;
}
