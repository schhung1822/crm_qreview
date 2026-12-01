import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NO_SOURCE_KEY } from '@/lib/data/repos/types';
import {
  addSocialPosts,
  deleteSocialPost,
  getSocialPostBatch,
  listSocialPostPage,
  listSocialPostSources,
  listSocialPostsSince,
  countSocialPosts,
  findDuplicateSocialPost,
  vnDayRange,
  type SocialPostInput,
} from '@/lib/store/social-posts';
import { parseSocialPostType, socialPostTypeOf } from '@/lib/social-publishing/post-type';

let dir: string;
const prevData = process.env.DATA_DIR;
const prevDriver = process.env.STORAGE_DRIVER;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'social-posts-'));
  process.env.DATA_DIR = dir;
  process.env.STORAGE_DRIVER = 'file';
});
afterEach(async () => {
  process.env.DATA_DIR = prevData;
  process.env.STORAGE_DRIVER = prevDriver;
  await fs.rm(dir, { recursive: true, force: true });
});

const post = (over: Partial<SocialPostInput> = {}): SocialPostInput => ({
  connectionId: 'conn_1',
  provider: 'facebook',
  connectionLabel: 'Fanpage',
  text: 'Noi dung',
  mediaType: 'text',
  status: 'published',
  ...over,
});

describe('kho bài đăng mạng xã hội', () => {
  it('một lần gọi = một batchId dùng chung cho mọi kênh', async () => {
    const records = await addSocialPosts([
      post({ provider: 'facebook', connectionId: 'c1' }),
      post({ provider: 'instagram', connectionId: 'c2' }),
    ]);
    expect(records[0].batchId).toBe(records[1].batchId);
    expect(records[0].id).not.toBe(records[1].id);
  });

  it('hai lần gọi khác nhau sinh hai batchId khác nhau', async () => {
    const first = await addSocialPosts([post()]);
    const second = await addSocialPosts([post()]);
    expect(first[0].batchId).not.toBe(second[0].batchId);
  });

  it('KHÔNG cắt bớt khi vượt 1000 bản ghi (trần MAX_ROWS cũ đã bỏ)', async () => {
    for (let i = 0; i < 12; i++) {
      await addSocialPosts(Array.from({ length: 100 }, () => post()));
    }
    expect(await countSocialPosts()).toBe(1200);
  });

  it('phân trang theo LẦN ĐĂNG, không xé đôi nhóm nhiều kênh', async () => {
    for (let i = 0; i < 5; i++) {
      await addSocialPosts([
        post({ provider: 'facebook', connectionId: 'c1', text: `bai ${i}` }),
        post({ provider: 'instagram', connectionId: 'c2', text: `bai ${i}` }),
        post({ provider: 'threads', connectionId: 'c3', text: `bai ${i}` }),
      ]);
    }
    const page = await listSocialPostPage({}, 2, 0);
    expect(page.totalBatches).toBe(5);
    // 2 lần đăng × 3 kênh = 6 hàng, và mỗi nhóm về đủ 3 hàng.
    expect(page.posts).toHaveLength(6);
    const byBatch = new Map<string, number>();
    for (const row of page.posts) byBatch.set(row.batchId, (byBatch.get(row.batchId) ?? 0) + 1);
    expect([...byBatch.values()]).toEqual([3, 3]);
  });

  it('trang sau không lặp lại lần đăng của trang trước', async () => {
    for (let i = 0; i < 4; i++) await addSocialPosts([post({ text: `bai ${i}` })]);
    const first = await listSocialPostPage({}, 2, 0);
    const second = await listSocialPostPage({}, 2, 2);
    const firstIds = new Set(first.posts.map((row) => row.id));
    expect(second.posts.some((row) => firstIds.has(row.id))).toBe(false);
    expect(second.totalBatches).toBe(4);
  });

  it('lọc theo nền tảng, trạng thái và từ khóa', async () => {
    await addSocialPosts([
      post({ provider: 'facebook', text: 'khuyen mai thang 8', status: 'published' }),
      post({ provider: 'instagram', text: 'noi dung khac', status: 'failed' }),
    ]);
    expect((await listSocialPostPage({ provider: 'instagram' })).posts).toHaveLength(1);
    expect((await listSocialPostPage({ status: 'failed' })).posts[0].provider).toBe('instagram');
    expect((await listSocialPostPage({ search: 'KHUYEN MAI' })).posts[0].provider).toBe('facebook');
  });

  it('lọc theo nguồn gom nhiều URL cùng domain vào một khóa', async () => {
    await addSocialPosts([post({ articleSource: 'https://vnexpress.net/bai-1' })]);
    await addSocialPosts([post({ articleSource: 'https://www.vnexpress.net/bai-2?utm=x' })]);
    await addSocialPosts([post({ articleSource: 'Báo Tuổi Trẻ' })]);
    await addSocialPosts([post()]);

    const { sources, missing } = await listSocialPostSources();
    expect(missing).toBe(1);
    expect(sources.map((row) => `${row.key}:${row.count}`)).toEqual(['báo tuổi trẻ:1', 'vnexpress.net:2']);

    expect((await listSocialPostPage({ sourceKey: 'vnexpress.net' })).totalBatches).toBe(2);
    expect((await listSocialPostPage({ sourceKey: NO_SOURCE_KEY })).totalBatches).toBe(1);
  });

  it('lấy trọn nhóm theo id của một bản ghi bất kỳ trong nhóm', async () => {
    const records = await addSocialPosts([
      post({ provider: 'facebook', connectionId: 'c1' }),
      post({ provider: 'instagram', connectionId: 'c2' }),
    ]);
    const batch = await getSocialPostBatch(records[1].id);
    expect(batch).toHaveLength(2);
    expect(new Set(batch.map((row) => row.provider))).toEqual(new Set(['facebook', 'instagram']));
  });

  it('since chỉ trả bài từ mốc thời gian trở lại đây', async () => {
    await addSocialPosts([post()]);
    const future = new Date(Date.now() + 60_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(await listSocialPostsSince(future)).toHaveLength(0);
    expect(await listSocialPostsSince(past)).toHaveLength(1);
  });

  it('xóa theo id', async () => {
    const records = await addSocialPosts([post(), post({ connectionId: 'c2' })]);
    await deleteSocialPost(records[0].id);
    expect(await countSocialPosts()).toBe(1);
  });

  it('type mặc định là 1 (tin công nghệ) và lọc được theo chuyên mục', async () => {
    const [tech] = await addSocialPosts([post({ articleSource: 'https://vnexpress.net/a' })]);
    expect(tech.type).toBe(1);
    await addSocialPosts([post({ type: 2, articleSource: 'Báo Tuổi Trẻ' })]);
    await addSocialPosts([post({ type: 2, articleSource: 'Báo Tuổi Trẻ' })]);

    expect((await listSocialPostPage({ type: 1 })).totalBatches).toBe(1);
    expect((await listSocialPostPage({ type: 2 })).totalBatches).toBe(2);
    expect((await listSocialPostPage({})).totalBatches).toBe(3);

    const economy = await listSocialPostSources(2);
    expect(economy.sources.map((row) => `${row.key}:${row.count}`)).toEqual(['báo tuổi trẻ:2']);
  });
});

describe('chuyên mục bài đăng (type)', () => {
  it('chỉ nhận 1 hoặc 2, dạng số hoặc chuỗi', () => {
    expect(parseSocialPostType(1)).toBe(1);
    expect(parseSocialPostType('2')).toBe(2);
    expect(parseSocialPostType(' 2 ')).toBe(2);
    expect(parseSocialPostType(3)).toBeUndefined();
    expect(parseSocialPostType('abc')).toBeUndefined();
    expect(parseSocialPostType(undefined)).toBeUndefined();
    expect(socialPostTypeOf(null)).toBe(1);
  });
});

describe('chống tin trùng (ngày + nguồn + tiêu đề)', () => {
  it('ngày tính theo giờ Việt Nam (UTC+7)', () => {
    // 18:30 UTC ngày 9/10 = 01:30 ngày 10/10 giờ VN.
    const { start, end } = vnDayRange(new Date('2026-10-09T18:30:00Z'));
    expect(start.toISOString()).toBe('2026-10-09T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-10-10T17:00:00.000Z');
  });

  it('trùng khi cùng ngày, cùng nguồn và cùng tiêu đề', async () => {
    const [existing] = await addSocialPosts([
      post({ title: 'Apple ra mắt iPhone mới', articleSource: 'https://vnexpress.net/a' }),
    ]);
    const found = await findDuplicateSocialPost({
      title: '  apple  ra mắt IPHONE mới ',
      // Nguồn URL gom theo domain → link khác nhưng cùng site vẫn là cùng nguồn.
      articleSource: 'https://www.vnexpress.net/b',
    });
    expect(found?.id).toBe(existing.id);
  });

  it('không trùng khi khác nguồn, khác tiêu đề, khác ngày hoặc không có tiêu đề', async () => {
    await addSocialPosts([post({ title: 'Tin A', articleSource: 'Tinh Te' })]);
    expect(await findDuplicateSocialPost({ title: 'Tin A', articleSource: 'Genk' })).toBeNull();
    expect(await findDuplicateSocialPost({ title: 'Tin B', articleSource: 'Tinh Te' })).toBeNull();
    expect(
      await findDuplicateSocialPost({
        title: 'Tin A',
        articleSource: 'Tinh Te',
        at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      }),
    ).toBeNull();
    await addSocialPosts([post({ articleSource: 'Tinh Te' })]);
    expect(await findDuplicateSocialPost({ title: '', articleSource: 'Tinh Te' })).toBeNull();
  });

  it('bài không ghi nguồn chỉ trùng với bài cũng không ghi nguồn', async () => {
    await addSocialPosts([post({ title: 'Tin C' })]);
    expect(await findDuplicateSocialPost({ title: 'Tin C' })).not.toBeNull();
    expect(await findDuplicateSocialPost({ title: 'Tin C', articleSource: 'Genk' })).toBeNull();
  });
});

describe('tách bài theo thương hiệu', () => {
  it('lọc danh sách và nguồn theo brand; bài không ghi brand thuộc Qreview', async () => {
    await addSocialPosts([post({ text: 'qr', articleSource: 'Nguon A' })]);
    await addSocialPosts([post({ text: 'fv', brand: 'forever', articleSource: 'Nguon B' })]);

    const forever = await listSocialPostPage({ brand: 'forever' });
    expect(forever.totalBatches).toBe(1);
    expect(forever.posts.map((row) => row.text)).toEqual(['fv']);

    const qreview = await listSocialPostPage({ brand: 'qreview' });
    expect(qreview.posts.map((row) => row.text)).toEqual(['qr']);

    const sources = await listSocialPostSources(undefined, 'forever');
    expect(sources.sources.map((row) => row.label)).toEqual(['Nguon B']);
  });

  it('tin trùng chỉ so trong cùng thương hiệu', async () => {
    await addSocialPosts([post({ title: 'Cung mot tin', brand: 'forever' })]);
    expect(await findDuplicateSocialPost({ title: 'Cung mot tin' })).toBeNull();
    expect(await findDuplicateSocialPost({ title: 'Cung mot tin', brand: 'forever' })).not.toBeNull();
  });
});
