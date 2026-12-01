import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_CONFIG, brandOf } from '@/lib/brands';

const mocks = vi.hoisted(() => ({
  getConnectionCreds: vi.fn(),
  setConnectionStatus: vi.fn(),
  listConnections: vi.fn(),
  getSocialPostBatch: vi.fn(),
  addSocialPosts: vi.fn(),
  deleteSocialPost: vi.fn(),
  findDuplicateSocialPost: vi.fn(),
  publishSocial: vi.fn(),
  processSocialImageUrls: vi.fn(),
}));

vi.mock('@/lib/auth/current', () => ({
  guard: async () => ({ user: { id: 'u1' }, bizId: 'global' }),
}));
vi.mock('@/lib/auth/bearer', () => ({
  bearerAuth: async () => ({ token: { id: 't1', createdBy: 'u1' } }),
}));
vi.mock('@/lib/store/connections', () => ({
  getConnectionCreds: mocks.getConnectionCreds,
  setConnectionStatus: mocks.setConnectionStatus,
  listConnections: mocks.listConnections,
}));
vi.mock('@/lib/store/social-posts', () => ({
  addSocialPosts: mocks.addSocialPosts,
  deleteSocialPost: mocks.deleteSocialPost,
  findDuplicateSocialPost: mocks.findDuplicateSocialPost,
  getSocialPostBatch: mocks.getSocialPostBatch,
  genSocialPostBatchId: () => 'spb_test',
}));
vi.mock('@/lib/social-publishing', () => ({
  publishSocial: mocks.publishSocial,
  graphPermissionMessage: (_provider: string, message: string) => message,
}));
vi.mock('@/lib/social-publishing/image-processing', () => ({
  processSocialImageUrls: mocks.processSocialImageUrls,
}));
vi.mock('@/lib/tracking/events', () => ({ recordUserEvent: vi.fn() }));
vi.mock('@/lib/tracking/request', () => ({ eventContext: () => ({}) }));

import { POST as publishPost } from '@/app/api/social-publish/route';
import { POST as externalPost } from '@/app/api/v1/social-publish/route';

const connection = (id: string, brand?: string) => ({
  record: { id, provider: 'facebook', label: id, brand },
  credentials: {},
});

function request(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://app.example.com/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getConnectionCreds.mockImplementation(async (id: string) =>
    connection(id, id.startsWith('fv') ? 'forever' : undefined),
  );
  mocks.setConnectionStatus.mockResolvedValue(undefined);
  mocks.getSocialPostBatch.mockResolvedValue([]);
  mocks.addSocialPosts.mockResolvedValue([]);
  mocks.publishSocial.mockResolvedValue({ id: 'p1', status: 'published' });
  mocks.processSocialImageUrls.mockResolvedValue(['https://app.example.com/generated/a.jpg']);
});

describe('đăng bài theo thương hiệu', () => {
  it('từ chối đăng cùng lúc lên kênh Qreview và Forever', async () => {
    const res = await publishPost(
      request({ connectionIds: ['qr_1', 'fv_1'], text: 'tin', mediaType: 'text' }),
    );
    expect(res.status).toBe(400);
    expect(mocks.publishSocial).not.toHaveBeenCalled();
  });

  it('không cho kênh Forever duyệt (và xóa) bài chờ của Qreview', async () => {
    mocks.getSocialPostBatch.mockResolvedValue([{ id: 'sp_1', brand: 'qreview' }]);
    const res = await publishPost(
      request({ connectionIds: ['fv_1'], reviewPostIds: ['sp_1'], text: 'tin', mediaType: 'text' }),
    );
    expect(res.status).toBe(400);
    expect(mocks.publishSocial).not.toHaveBeenCalled();
    expect(mocks.deleteSocialPost).not.toHaveBeenCalled();
  });

  it('kênh Forever dùng logo Forever và lưu bài với brand forever', async () => {
    const res = await publishPost(
      request({
        connectionIds: ['fv_1'],
        text: 'tin',
        mediaType: 'image',
        mediaUrl: 'https://cdn.example.com/a.jpg',
      }),
    );
    expect(res.status).toBe(200);
    expect(mocks.processSocialImageUrls.mock.calls[0][3]).toMatchObject({
      defaultLogoUrl: BRAND_CONFIG.forever.defaultLogoUrl,
    });
    expect(mocks.addSocialPosts.mock.calls[0][0][0].brand).toBe('forever');
  });

  it('client không tự đặt được logo mặc định của thương hiệu', async () => {
    await publishPost(
      request({
        connectionIds: ['qr_1'],
        text: 'tin',
        mediaType: 'image',
        mediaUrl: 'https://cdn.example.com/a.jpg',
        imageProcessing: { defaultLogoUrl: BRAND_CONFIG.forever.defaultLogoUrl },
      }),
    );
    expect(mocks.processSocialImageUrls.mock.calls[0][3]).toMatchObject({
      defaultLogoUrl: BRAND_CONFIG.qreview.defaultLogoUrl,
    });
  });
});

describe('API ngoài (n8n)', () => {
  it('chỉ tra cứu kênh và bài trùng của Qreview', async () => {
    process.env.SOCIAL_PUBLISH_ALLOWED_ORIGINS = 'https://n8n.example.com';
    mocks.listConnections.mockResolvedValue([
      { id: 'qr_1', kind: 'social', provider: 'facebook', label: 'Qreview' },
    ]);
    mocks.findDuplicateSocialPost.mockResolvedValue(null);
    const res = await externalPost(
      request(
        { platforms: 'fb', text: 'tin', mediaType: 'text' },
        { 'x-qreview-origin': 'https://n8n.example.com' },
      ),
    );
    expect(res.status).toBe(202);
    expect(mocks.listConnections).toHaveBeenCalledWith('qreview');
    expect(mocks.findDuplicateSocialPost.mock.calls[0][0].brand).toBe('qreview');
    expect(mocks.addSocialPosts.mock.calls[0][0][0].brand).toBe('qreview');
  });
});

describe('brandOf', () => {
  it('dữ liệu cũ hoặc giá trị lạ đều tính là Qreview', () => {
    expect(brandOf(undefined)).toBe('qreview');
    expect(brandOf('khac')).toBe('qreview');
    expect(brandOf('forever')).toBe('forever');
  });
});
