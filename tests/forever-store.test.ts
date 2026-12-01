import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createForeverCustomer,
  deleteForeverCustomer,
  listForeverCustomers,
  listForeverSites,
  removeForeverSite,
  saveForeverSite,
} from '@/lib/store/forever';

let dir: string;
const prevData = process.env.DATA_DIR;
const prevDriver = process.env.STORAGE_DRIVER;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'forever-'));
  process.env.DATA_DIR = dir;
  process.env.STORAGE_DRIVER = 'file';
});
afterEach(async () => {
  process.env.DATA_DIR = prevData;
  process.env.STORAGE_DRIVER = prevDriver;
  await fs.rm(dir, { recursive: true, force: true });
});

const customer = () =>
  createForeverCustomer({ name: 'Khách A', phone: '', email: '', note: '' });

describe('khách hàng và trang theme của Forever', () => {
  it('mỗi (theme, slug) chỉ một bản ghi; cập nhật trạng thái không làm mất khách đã gán', async () => {
    const owner = await customer();
    await saveForeverSite('wedding', 'an-binh', { status: 'draft' }, owner.id);
    await saveForeverSite('wedding', 'an-binh', { status: 'published', title: 'An Bình' });
    const sites = await listForeverSites();
    expect(sites).toHaveLength(1);
    expect(sites[0]).toMatchObject({ customerId: owner.id, status: 'published', title: 'An Bình' });
  });

  it('cùng slug ở theme khác là trang khác', async () => {
    await saveForeverSite('wedding', 'an-binh', { status: 'draft' });
    await saveForeverSite('theme-khac', 'an-binh', { status: 'draft' });
    expect(await listForeverSites()).toHaveLength(2);
    await removeForeverSite('wedding', 'an-binh');
    expect((await listForeverSites()).map((site) => site.themeKey)).toEqual(['theme-khac']);
  });

  it('bỏ gán bằng null', async () => {
    const owner = await customer();
    await saveForeverSite('wedding', 'a', { status: 'draft' }, owner.id);
    await saveForeverSite('wedding', 'a', { status: 'draft' }, null);
    expect((await listForeverSites())[0].customerId).toBeUndefined();
  });

  it('xóa khách không xóa trang, chỉ bỏ gán', async () => {
    const owner = await customer();
    await saveForeverSite('wedding', 'a', { status: 'published' }, owner.id);
    await deleteForeverCustomer(owner.id);
    expect(await listForeverCustomers()).toEqual([]);
    const sites = await listForeverSites();
    expect(sites).toHaveLength(1);
    expect(sites[0].customerId).toBeUndefined();
  });
});
