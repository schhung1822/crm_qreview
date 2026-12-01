// Khách hàng của Forever và các trang theme họ đang dùng. API theme không có khái niệm khách
// hàng nên quan hệ này CHỈ nằm trong database của CRM. Server-only.
import { randomBytes } from 'node:crypto';
import { getRepos } from '../data/repos';

export interface ForeverCustomerRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

// Một trang theme (vd một thiệp cưới). title/status/publicUrl là BẢN LƯU TẠM từ API theme để
// trang khách hàng hiển thị được mà không phải gọi API cho từng dòng.
export interface ForeverSiteRecord {
  id: string;
  themeKey: string;
  slug: string;
  customerId?: string;
  title?: string;
  status: 'draft' | 'published';
  publicUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type ForeverCustomerInput = Pick<ForeverCustomerRecord, 'name' | 'phone' | 'email' | 'note'>;

const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('hex')}`;

export async function listForeverCustomers(): Promise<ForeverCustomerRecord[]> {
  const rows = await (await getRepos()).forever.customers();
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function getForeverCustomer(id: string): Promise<ForeverCustomerRecord | null> {
  return (await getRepos()).forever.customer(id);
}

export async function createForeverCustomer(
  input: ForeverCustomerInput,
): Promise<ForeverCustomerRecord> {
  const now = new Date().toISOString();
  const record = { ...input, id: newId('fvc'), createdAt: now, updatedAt: now };
  await (await getRepos()).forever.saveCustomer(record);
  return record;
}

export async function updateForeverCustomer(
  id: string,
  input: ForeverCustomerInput,
): Promise<ForeverCustomerRecord | null> {
  const repo = (await getRepos()).forever;
  const current = await repo.customer(id);
  if (!current) return null;
  const record = { ...current, ...input, updatedAt: new Date().toISOString() };
  await repo.saveCustomer(record);
  return record;
}

// Xóa khách KHÔNG xóa trang trên website: các trang chỉ trở về "chưa gán khách".
export async function deleteForeverCustomer(id: string): Promise<void> {
  await (await getRepos()).forever.removeCustomer(id);
}

export async function listForeverSites(): Promise<ForeverSiteRecord[]> {
  const rows = await (await getRepos()).forever.sites();
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function getForeverSite(
  themeKey: string,
  slug: string,
): Promise<ForeverSiteRecord | null> {
  return (await getRepos()).forever.site(themeKey, slug);
}

export type ForeverSiteSnapshot = Pick<ForeverSiteRecord, 'title' | 'status' | 'publicUrl'>;

// Tạo hoặc cập nhật. customerId: undefined = giữ nguyên, null = bỏ gán.
export async function saveForeverSite(
  themeKey: string,
  slug: string,
  snapshot: ForeverSiteSnapshot,
  customerId?: string | null,
): Promise<ForeverSiteRecord> {
  const repo = (await getRepos()).forever;
  const current = await repo.site(themeKey, slug);
  const now = new Date().toISOString();
  const record: ForeverSiteRecord = {
    id: current?.id ?? newId('fvs'),
    themeKey,
    slug,
    customerId: customerId === undefined ? current?.customerId : (customerId ?? undefined),
    title: snapshot.title,
    status: snapshot.status,
    publicUrl: snapshot.publicUrl,
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
  };
  await repo.saveSite(record);
  return record;
}

export async function removeForeverSite(themeKey: string, slug: string): Promise<void> {
  await (await getRepos()).forever.removeSite(themeKey, slug);
}
