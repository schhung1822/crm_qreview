import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/security/safe-fetch', () => ({ safeFetch: vi.fn(), safeFetchBuffer: vi.fn() }));

import { safeFetch, safeFetchBuffer } from '../src/lib/security/safe-fetch';
import { publishSocial, testSocialConnection, tiktokChunkPlan } from '../src/lib/social-publishing';

const mockFetch = safeFetch as unknown as ReturnType<typeof vi.fn>;
const mockBuffer = safeFetchBuffer as unknown as ReturnType<typeof vi.fn>;

function response(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => data,
    text: async () => JSON.stringify(data),
  } as Response;
}

// publishFacebook/testSocialConnection luôn hỏi /me/accounts trước để lấy Page Access Token,
// nên mọi kịch bản Facebook phải mock lần gọi này ở vị trí đầu tiên.
const pageAccounts = response({ data: [{ id: 'page_1', access_token: 'page-secret' }] });

beforeEach(() => {
  mockFetch.mockReset();
  mockBuffer.mockReset();
});

describe('social connections', () => {
  it('kiểm tra Facebook Page bằng Page ID và access token', async () => {
    mockFetch
      .mockResolvedValueOnce(pageAccounts)
      .mockResolvedValueOnce(response({ id: 'page_1', name: 'Trang' }));
    await expect(testSocialConnection('facebook', { pageId: 'page_1', accessToken: 'secret' })).resolves.toEqual({ ok: true });
    expect(mockFetch.mock.calls[0][0]).toContain('/me/accounts');
    expect(mockFetch.mock.calls[1][0]).toContain('/page_1?fields=id,name&access_token=page-secret');
  });

  it('đăng ảnh Facebook qua endpoint photos', async () => {
    mockFetch
      .mockResolvedValueOnce(pageAccounts)
      .mockResolvedValueOnce(response({ post_id: 'page_1_99' }));
    const result = await publishSocial(
      'facebook',
      { pageId: 'page_1', accessToken: 'secret' },
      { mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', text: 'Chú thích' },
    );
    expect(mockFetch.mock.calls[1][0]).toContain('/page_1/photos');
    expect(String(mockFetch.mock.calls[1][1].body)).toContain('url=https%3A%2F%2Fcdn.example.com%2Fa.jpg');
    expect(result.status).toBe('published');
  });

  it('Instagram tạo container rồi publish', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ id: 'container_1' }))
      .mockResolvedValueOnce(response({ status_code: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'media_1' }))
      .mockResolvedValueOnce(response({ permalink: 'https://instagram.com/p/1' }));
    const result = await publishSocial(
      'instagram',
      { instagramUserId: 'ig_1', accessToken: 'secret' },
      { mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', text: 'Ảnh mới' },
    );
    expect(mockFetch.mock.calls[0][0]).toContain('/ig_1/media');
    expect(mockFetch.mock.calls[2][0]).toContain('/ig_1/media_publish');
    expect(result.url).toBe('https://instagram.com/p/1');
  });

  it('TikTok truy vấn creator trước khi gửi video', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ data: { privacy_level_options: ['SELF_ONLY'] } }))
      .mockResolvedValueOnce(response({ data: { publish_id: 'pub_1' }, error: { code: 'ok' } }));
    const result = await publishSocial(
      'tiktok',
      { accessToken: 'secret' },
      { mediaType: 'video', mediaUrl: 'https://cdn.example.com/v.mp4', text: 'Video mới', privacy: 'SELF_ONLY' },
    );
    expect(mockFetch.mock.calls[0][0]).toContain('/creator_info/query/');
    expect(mockFetch.mock.calls[1][0]).toContain('/video/init/');
    expect(result).toMatchObject({ id: 'pub_1', status: 'processing' });
  });

  it('TikTok tự chuyển sang FILE_UPLOAD khi tên miền video chưa được xác minh', async () => {
    mockBuffer.mockResolvedValue({ buffer: Buffer.alloc(1234, 1), contentType: 'video/mp4' });
    mockFetch
      .mockResolvedValueOnce(response({ data: { privacy_level_options: ['SELF_ONLY'] } }))
      .mockResolvedValueOnce(
        response({ error: { code: 'url_ownership_unverified', message: 'Please review our URL ownership verification rules' } }, 403),
      )
      .mockResolvedValueOnce(response({ data: { publish_id: 'pub_2', upload_url: 'https://open-upload.tiktokapis.com/upload/1' } }))
      .mockResolvedValueOnce(response({}, 201));
    const result = await publishSocial(
      'tiktok',
      { accessToken: 'secret' },
      { mediaType: 'video', mediaUrl: 'https://rinosneaker.com/v.mp4', text: 'Video', privacy: 'SELF_ONLY' },
    );
    const init = JSON.parse(String(mockFetch.mock.calls[2][1].body));
    expect(init.source_info).toEqual({ source: 'FILE_UPLOAD', video_size: 1234, chunk_size: 1234, total_chunk_count: 1 });
    expect(init.post_info.privacy_level).toBe('SELF_ONLY');
    expect(mockFetch.mock.calls[3][0]).toBe('https://open-upload.tiktokapis.com/upload/1');
    expect(mockFetch.mock.calls[3][1]).toMatchObject({
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-1233/1234' },
    });
    expect(result).toMatchObject({ id: 'pub_2', status: 'processing' });
  });

  it('TikTok ảnh chưa xác minh tên miền báo hướng dẫn xác minh', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ data: { privacy_level_options: ['SELF_ONLY'] } }))
      .mockResolvedValueOnce(response({ error: { code: 'url_ownership_unverified', message: 'Unverified' } }, 403));
    await expect(
      publishSocial('tiktok', { accessToken: 'secret' }, { mediaType: 'image', mediaUrl: 'https://rinosneaker.com/a.jpg', text: 'Ảnh' }),
    ).rejects.toThrow(/xác minh tên miền rinosneaker\.com/);
  });

  it('TikTok giải thích lỗi app chưa audit chỉ đăng được tài khoản riêng tư', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ data: { privacy_level_options: ['SELF_ONLY'] } }))
      .mockResolvedValueOnce(
        response({ error: { code: 'unaudited_client_can_only_post_to_private_accounts', message: 'Please review' } }, 403),
      );
    await expect(
      publishSocial('tiktok', { accessToken: 'secret' }, { mediaType: 'video', mediaUrl: 'https://cdn.example.com/v.mp4', text: 'Video' }),
    ).rejects.toThrow(/Tài khoản riêng tư.*unaudited_client_can_only_post_to_private_accounts/);
  });

  it('chia phần video TikTok đúng quy tắc 5–64 MB, phần cuối gánh phần dư', () => {
    const MB = 1024 * 1024;
    expect(tiktokChunkPlan(3 * MB)).toEqual({ chunkSize: 3 * MB, totalChunks: 1 });
    expect(tiktokChunkPlan(64 * MB)).toEqual({ chunkSize: 64 * MB, totalChunks: 1 });
    expect(tiktokChunkPlan(105 * MB)).toEqual({ chunkSize: 10 * MB, totalChunks: 10 });
  });

  it('YouTube làm mới token và upload video resumable', async () => {
    mockBuffer.mockResolvedValue({ buffer: Buffer.from('video'), contentType: 'video/mp4' });
    mockFetch
      .mockResolvedValueOnce(response({ access_token: 'fresh-token' }))
      .mockResolvedValueOnce(response({}, 200, { location: 'https://upload.youtube.com/session/1' }))
      .mockResolvedValueOnce(response({ id: 'yt_1' }));
    const result = await publishSocial(
      'youtube',
      { clientId: 'client', clientSecret: 'secret', refreshToken: 'refresh' },
      { mediaType: 'video', mediaUrl: 'https://cdn.example.com/v.mp4', text: 'Mô tả', title: 'Video' },
    );
    expect(mockFetch.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/token');
    expect(mockFetch.mock.calls[1][0]).toContain('uploadType=resumable');
    expect(mockFetch.mock.calls[2][0]).toBe('https://upload.youtube.com/session/1');
    expect(result.url).toBe('https://www.youtube.com/watch?v=yt_1');
  });

  it('đăng nhiều ảnh Facebook bằng attached_media', async () => {
    mockFetch
      .mockResolvedValueOnce(pageAccounts)
      .mockResolvedValueOnce(response({ id: 'photo_1' }))
      .mockResolvedValueOnce(response({ id: 'photo_2' }))
      .mockResolvedValueOnce(response({ id: 'page_1_99' }));
    const result = await publishSocial(
      'facebook',
      { pageId: 'page_1', accessToken: 'secret' },
      {
        mediaType: 'image',
        mediaUrls: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
        text: 'Album',
      },
    );
    expect(mockFetch.mock.calls[1][0]).toContain('/page_1/photos');
    expect(String(mockFetch.mock.calls[1][1].body)).toContain('published=false');
    expect(mockFetch.mock.calls[3][0]).toContain('/page_1/feed');
    expect(String(mockFetch.mock.calls[3][1].body)).toContain('attached_media%5B0%5D=');
    expect(result.status).toBe('published');
  });

  it('đăng mỗi link affiliate thành một comment Facebook riêng', async () => {
    mockFetch
      .mockResolvedValueOnce(pageAccounts)
      .mockResolvedValueOnce(response({ post_id: 'page_1_99' }))
      .mockResolvedValueOnce(response({ id: 'comment_1' }))
      .mockResolvedValueOnce(response({ id: 'comment_2' }));
    const result = await publishSocial(
      'facebook',
      { pageId: 'page_1', accessToken: 'secret' },
      {
        mediaType: 'text',
        text: 'Bài viết',
        affiliateLinks: ['https://shopee.vn/a', 'https://tiki.vn/b'],
      },
    );
    expect(mockFetch.mock.calls[2][0]).toContain('/page_1_99/comments');
    expect(String(mockFetch.mock.calls[2][1].body)).toContain('message=https%3A%2F%2Fshopee.vn%2Fa');
    expect(mockFetch.mock.calls[3][0]).toContain('/page_1_99/comments');
    expect(String(mockFetch.mock.calls[3][1].body)).toContain('message=https%3A%2F%2Ftiki.vn%2Fb');
    expect(result.affiliateComments).toEqual({ total: 2, posted: 2, errors: [] });
  });

  it('giữ bài đã đăng khi comment affiliate lỗi', async () => {
    mockFetch
      .mockResolvedValueOnce(pageAccounts)
      .mockResolvedValueOnce(response({ post_id: 'page_1_99' }))
      .mockResolvedValueOnce(response({ error: { message: 'Thiếu quyền pages_manage_engagement' } }, 403));
    const result = await publishSocial(
      'facebook',
      { pageId: 'page_1', accessToken: 'secret' },
      { mediaType: 'text', text: 'Bài viết', affiliateLinks: ['https://shopee.vn/a'] },
    );
    expect(result.status).toBe('published');
    expect(result.affiliateComments).toMatchObject({ total: 1, posted: 0 });
    expect(result.affiliateComments?.errors[0]).toContain('pages_manage_engagement');
  });

  it('không gọi comment khi không có link affiliate', async () => {
    mockFetch
      .mockResolvedValueOnce(pageAccounts)
      .mockResolvedValueOnce(response({ post_id: 'page_1_99' }));
    const result = await publishSocial(
      'facebook',
      { pageId: 'page_1', accessToken: 'secret' },
      { mediaType: 'text', text: 'Bài viết' },
    );
    expect(mockFetch.mock.calls).toHaveLength(2);
    expect(result.affiliateComments).toBeUndefined();
  });

  it('Threads lấy User ID từ token rồi tạo container và publish', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ id: 'th_user_1', username: 'qreview' }))
      .mockResolvedValueOnce(response({ id: 'container_1' }))
      .mockResolvedValueOnce(response({ status: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'thread_1' }))
      .mockResolvedValueOnce(response({ permalink: 'https://www.threads.net/@qreview/post/1' }));
    const result = await publishSocial(
      'threads',
      { accessToken: 'secret' },
      { mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', text: 'Ảnh mới' },
    );
    expect(mockFetch.mock.calls[0][0]).toContain('graph.threads.net/v1.0/me?fields=id,username');
    expect(mockFetch.mock.calls[1][0]).toContain('/th_user_1/threads');
    expect(mockFetch.mock.calls[2][0]).toContain('/container_1?fields=status,error_message');
    expect(String(mockFetch.mock.calls[1][1].body)).toContain('media_type=IMAGE');
    expect(mockFetch.mock.calls[3][0]).toContain('/th_user_1/threads_publish');
    expect(result.url).toBe('https://www.threads.net/@qreview/post/1');
  });

  it('Threads báo rõ khi User ID nhập tay không khớp token', async () => {
    mockFetch.mockResolvedValueOnce(response({ id: 'th_user_1', username: 'qreview' }));
    await expect(
      publishSocial('threads', { accessToken: 'secret', threadsUserId: '1003245002535443' }, { mediaType: 'text', text: 'Xin chào' }),
    ).rejects.toThrow(/không khớp.*th_user_1/);
    expect(mockFetch.mock.calls).toHaveLength(1);

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(response({ id: 'th_user_1', username: 'qreview' }));
    const test = await testSocialConnection('threads', { accessToken: 'secret', threadsUserId: '1003245002535443' });
    expect(test.ok).toBe(false);
    expect(test.error).toContain('th_user_1');
  });

  it('Threads thử lại publish khi Meta trả "An unknown error occurred"', async () => {
    vi.useFakeTimers();
    try {
      mockFetch
        .mockResolvedValueOnce(response({ id: 'th_user_1' }))
        .mockResolvedValueOnce(response({ id: 'container_1' }))
        .mockResolvedValueOnce(response({ status: 'FINISHED' }))
        .mockResolvedValueOnce(response({ error: { message: 'An unknown error occurred', code: 1, fbtrace_id: 'abc' } }, 500))
        .mockResolvedValueOnce(response({ id: 'thread_1' }))
        .mockResolvedValueOnce(response({ permalink: 'https://www.threads.net/@qreview/post/1' }));
      const pending = publishSocial('threads', { accessToken: 'secret' }, { mediaType: 'text', text: 'Xin chào' });
      await vi.runAllTimersAsync();
      const result = await pending;
      expect(mockFetch.mock.calls[3][0]).toContain('/threads_publish');
      expect(mockFetch.mock.calls[4][0]).toContain('/threads_publish');
      expect(result.id).toBe('thread_1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('Threads báo lỗi kèm bước, mã lỗi và URL ảnh', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ id: 'th_user_1' }))
      .mockResolvedValueOnce(response({ error: { message: 'An unknown error occurred', code: 1, error_subcode: 2207052 } }, 400));
    await expect(
      publishSocial('threads', { accessToken: 'secret' }, { mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', text: 'Ảnh' }),
    ).rejects.toThrow(/bước tạo container.*code 1, subcode 2207052.*cdn\.example\.com\/a\.jpg/);
  });

  it('Threads đăng phần vượt 500 ký tự thành chuỗi câu trả lời nối tiếp', async () => {
    const part1 = 'A'.repeat(400);
    const part2 = 'B'.repeat(400);
    const part3 = 'C'.repeat(100);
    mockFetch
      .mockResolvedValueOnce(response({ id: 'th_user_1' }))
      // bài chính (kèm ảnh)
      .mockResolvedValueOnce(response({ id: 'container_1' }))
      .mockResolvedValueOnce(response({ status: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'thread_1' }))
      // trả lời 1 → vào bài chính
      .mockResolvedValueOnce(response({ id: 'container_2' }))
      .mockResolvedValueOnce(response({ status: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'reply_1' }))
      // trả lời 2 → vào trả lời 1
      .mockResolvedValueOnce(response({ id: 'container_3' }))
      .mockResolvedValueOnce(response({ status: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'reply_2' }))
      .mockResolvedValueOnce(response({ permalink: 'https://www.threads.net/@qreview/post/1' }));
    const result = await publishSocial(
      'threads',
      { accessToken: 'secret' },
      { mediaType: 'image', mediaUrl: 'https://cdn.example.com/a.jpg', text: `${part1}\n\n${part2}\n\n${part3}` },
    );
    const mainBody = String(mockFetch.mock.calls[1][1].body);
    expect(mainBody).toContain('media_type=IMAGE');
    expect(mainBody).toContain(`text=${part1}&`);
    const reply1 = new URLSearchParams(String(mockFetch.mock.calls[4][1].body));
    expect(reply1.get('media_type')).toBe('TEXT');
    expect(reply1.get('reply_to_id')).toBe('thread_1');
    expect(reply1.get('text')).toBe(part2);
    expect(reply1.get('image_url')).toBeNull();
    const reply2 = new URLSearchParams(String(mockFetch.mock.calls[7][1].body));
    expect(reply2.get('reply_to_id')).toBe('reply_1');
    expect(reply2.get('text')).toBe(part3);
    expect(result).toMatchObject({ id: 'thread_1', status: 'published', threadReplies: { total: 2, posted: 2, errors: [] } });
  });

  it('Threads giữ bài chính và báo lỗi khi một câu trả lời không đăng được', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ id: 'th_user_1' }))
      .mockResolvedValueOnce(response({ id: 'container_1' }))
      .mockResolvedValueOnce(response({ status: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'thread_1' }))
      .mockResolvedValueOnce(response({ error: { message: 'Permission denied', code: 10 } }, 403))
      .mockResolvedValueOnce(response({ permalink: 'https://www.threads.net/@qreview/post/1' }));
    const result = await publishSocial(
      'threads',
      { accessToken: 'secret' },
      { mediaType: 'text', text: `${'A'.repeat(400)}\n\n${'B'.repeat(400)}\n\n${'C'.repeat(400)}` },
    );
    expect(result.status).toBe('published');
    expect(result.threadReplies).toMatchObject({ total: 2, posted: 0 });
    expect(result.threadReplies?.errors[0]).toContain('Phần 2 lỗi');
    expect(result.message).toContain('0/2');
  });

  it('Instagram đăng carousel nhiều ảnh', async () => {
    mockFetch
      .mockResolvedValueOnce(response({ id: 'child_1' }))
      .mockResolvedValueOnce(response({ status_code: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'child_2' }))
      .mockResolvedValueOnce(response({ status_code: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'container_1' }))
      .mockResolvedValueOnce(response({ status_code: 'FINISHED' }))
      .mockResolvedValueOnce(response({ id: 'media_1' }))
      .mockResolvedValueOnce(response({ permalink: 'https://instagram.com/p/carousel' }));
    const result = await publishSocial(
      'instagram',
      { instagramUserId: 'ig_1', accessToken: 'secret' },
      {
        mediaType: 'image',
        mediaUrls: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
        text: 'Carousel',
      },
    );
    expect(String(mockFetch.mock.calls[0][1].body)).toContain('is_carousel_item=true');
    expect(String(mockFetch.mock.calls[4][1].body)).toContain('media_type=CAROUSEL');
    expect(String(mockFetch.mock.calls[4][1].body)).toContain('children=child_1%2Cchild_2');
    expect(result.url).toBe('https://instagram.com/p/carousel');
  });
});
