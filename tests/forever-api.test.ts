import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  safeFetch: vi.fn(),
  saveRevision: vi.fn(),
  getForeverSite: vi.fn(),
  saveForeverSite: vi.fn(),
  removeForeverSite: vi.fn(),
  getThemeApiConfig: vi.fn(),
  getThemeConfigStatus: vi.fn(),
  saveThemeConfig: vi.fn(),
}));

vi.mock('@/lib/security/safe-fetch', () => ({ safeFetch: mocks.safeFetch }));
vi.mock('@/lib/auth/current', () => ({
  guard: async () => ({ user: { id: 'u1' }, bizId: 'global' }),
}));
vi.mock('@/lib/store/revisions', () => ({ saveRevision: mocks.saveRevision }));
vi.mock('@/lib/store/forever', () => ({
  getForeverSite: mocks.getForeverSite,
  saveForeverSite: mocks.saveForeverSite,
  removeForeverSite: mocks.removeForeverSite,
}));
vi.mock('@/lib/forever/config', () => ({
  getThemeApiConfig: mocks.getThemeApiConfig,
  getThemeConfigStatus: mocks.getThemeConfigStatus,
  saveThemeConfig: mocks.saveThemeConfig,
}));

import { PUT as saveConfig } from '@/app/api/forever/themes/[theme]/config/route';
import { DELETE as deleteSite, PATCH as patchSite } from '@/app/api/forever/themes/[theme]/sites/[slug]/route';
import { createWeddingClient } from '@/lib/forever/wedding/client';

const BASE = 'https://wedding.example.com/api/v1';
const wedding = {
  slug: 'an-binh',
  status: 'published',
  content: { meta: { title: 'Cũ' } },
  assets: {},
  missing: [],
  urls: {},
  updatedAt: 't1',
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const site = { params: Promise.resolve({ theme: 'wedding', slug: 'an-binh' }) };
const request = (method: string, body?: unknown, query = '') =>
  new Request(`https://crm.example.com/api${query}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const calledMethods = () => mocks.safeFetch.mock.calls.map((call) => call[1].method);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getThemeApiConfig.mockResolvedValue({ baseUrl: BASE, apiKey: 'secret' });
  mocks.getThemeConfigStatus.mockResolvedValue({ baseUrl: BASE, hasKey: true, source: 'store' });
  mocks.getForeverSite.mockResolvedValue(null);
  mocks.safeFetch.mockImplementation(async () => reply(wedding));
});

describe('client API thiệp', () => {
  const client = () => createWeddingClient({ baseUrl: BASE, apiKey: 'secret' });

  it('gửi Bearer key và đọc được thiệp dạng trực tiếp lẫn bọc trong wedding', async () => {
    await expect(client().get('an-binh')).resolves.toMatchObject({ slug: 'an-binh' });
    expect(mocks.safeFetch.mock.calls[0][0]).toBe(`${BASE}/weddings/an-binh`);
    expect(mocks.safeFetch.mock.calls[0][1].headers.Authorization).toBe('Bearer secret');
    mocks.safeFetch.mockResolvedValue(reply({ wedding }));
    await expect(client().get('an-binh')).resolves.toMatchObject({ slug: 'an-binh' });
  });

  it.each(['weddings', 'items', 'data'])('đọc danh sách nằm ở khóa %s', async (key) => {
    mocks.safeFetch.mockResolvedValue(reply({ [key]: [wedding], nextCursor: 'abc' }));
    await expect(client().list()).resolves.toMatchObject({
      weddings: [{ slug: 'an-binh' }],
      nextCursor: 'abc',
    });
  });

  it('báo lỗi rõ khi không nhận ra danh sách', async () => {
    mocks.safeFetch.mockResolvedValue(reply({ khac: [] }));
    await expect(client().list()).rejects.toMatchObject({ code: 'bad_response' });
  });

  it('giữ mã lỗi và chi tiết của API', async () => {
    mocks.safeFetch.mockResolvedValue(
      reply({ error: { code: 'not_ready', message: 'Chưa đủ', details: { missing: ['assets.music'] } } }, 422),
    );
    await expect(client().publish('an-binh')).rejects.toMatchObject({
      status: 422,
      code: 'not_ready',
      details: { missing: ['assets.music'] },
    });
  });
});

describe('route sửa và xóa thiệp', () => {
  it('lưu bản cũ TRƯỚC khi gửi PATCH', async () => {
    const res = await patchSite(
      request('PATCH', { patch: { meta: { title: 'Mới' } }, expectedUpdatedAt: 't1' }),
      site,
    );
    expect(res.status).toBe(200);
    expect(mocks.saveRevision.mock.calls[0][0]).toMatchObject({
      connectionId: 'forever:wedding',
      cmsPostId: 'an-binh',
      contentHtml: JSON.stringify(wedding.content),
    });
    const patchIndex = calledMethods().indexOf('PATCH');
    expect(mocks.saveRevision.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.safeFetch.mock.invocationCallOrder[patchIndex],
    );
  });

  it('không lưu được bản cũ thì không sửa trang', async () => {
    mocks.saveRevision.mockRejectedValueOnce(new Error('db down'));
    const res = await patchSite(request('PATCH', { patch: { meta: { title: 'Mới' } } }), site);
    expect(res.status).toBe(500);
    expect(calledMethods()).not.toContain('PATCH');
  });

  it('từ chối khi thiệp đã đổi sau lúc người dùng xem thay đổi', async () => {
    const res = await patchSite(
      request('PATCH', { patch: { meta: { title: 'Mới' } }, expectedUpdatedAt: 't0' }),
      site,
    );
    expect(res.status).toBe(409);
    expect(calledMethods()).not.toContain('PATCH');
  });

  it('xóa phải có xác nhận đúng slug', async () => {
    const res = await deleteSite(request('DELETE', undefined, '?confirm=khac'), site);
    expect(res.status).toBe(400);
    expect(mocks.safeFetch).not.toHaveBeenCalled();
  });

  it('thiệp đã mất trên website thì chỉ gỡ liên kết trong CRM', async () => {
    mocks.safeFetch.mockResolvedValue(reply({ error: { code: 'not_found', message: 'x' } }, 404));
    const res = await deleteSite(request('DELETE', undefined, '?confirm=an-binh'), site);
    expect(res.status).toBe(200);
    expect(mocks.removeForeverSite).toHaveBeenCalledWith('wedding', 'an-binh');
    expect(calledMethods()).not.toContain('DELETE');
  });

  it('API key sai không bị trả về như hết phiên đăng nhập CRM', async () => {
    mocks.safeFetch.mockResolvedValue(reply({ error: { code: 'unauthorized', message: 'x' } }, 401));
    const res = await patchSite(request('PATCH', { patch: { meta: { title: 'Mới' } } }), site);
    expect(res.status).toBe(502);
  });
});

describe('cấu hình API', () => {
  const theme = { params: Promise.resolve({ theme: 'wedding' }) };

  it('đổi địa chỉ mà không nhập lại key thì từ chối, tránh gửi key tới máy chủ khác', async () => {
    const res = await saveConfig(request('PUT', { baseUrl: 'https://khac.example.com/api/v1' }), theme);
    expect(res.status).toBe(400);
    expect(mocks.saveThemeConfig).not.toHaveBeenCalled();
  });

  it('giữ địa chỉ cũ thì được để trống key', async () => {
    const res = await saveConfig(request('PUT', { baseUrl: `${BASE}/` }), theme);
    expect(res.status).toBe(200);
    expect(mocks.saveThemeConfig).toHaveBeenCalled();
  });

  it('bắt buộc https', async () => {
    const res = await saveConfig(
      request('PUT', { baseUrl: 'http://wedding.example.com/api/v1', apiKey: 'k' }),
      theme,
    );
    expect(res.status).toBe(400);
  });
});
