import { describe, expect, it } from 'vitest';
import {
  buildPatch,
  checkAssetFile,
  describeChanges,
  findContentIssues,
  mergePatch,
  setPath,
  type JsonObject,
} from '@/lib/forever/wedding/content';

const original: JsonObject = {
  meta: { title: 'Lễ cưới' },
  home: { message: 'Xin chào', viewMore: 'Xem' },
  groom: { fullName: 'Lê Văn An', gift: { accountName: 'An' }, invitation: { custom: [1, 2] } },
  events: [
    { label: 'Tiệc', time: '17h' },
    { label: 'Lễ', time: '11h' },
  ],
  music: { volume: 0 },
};

describe('phần thay đổi gửi bằng PATCH', () => {
  it('không đổi gì thì patch rỗng, kể cả mục form không hiển thị', () => {
    expect(buildPatch(original, structuredClone(original))).toEqual({});
  });

  it('chỉ gửi mục đã đổi', () => {
    expect(buildPatch(original, setPath(original, 'groom.fullName', 'Lê An'))).toEqual({
      groom: { fullName: 'Lê An' },
    });
  });

  it('xóa trắng một mục thì gửi null để quay về mặc định', () => {
    expect(buildPatch(original, setPath(original, 'home.message', ''))).toEqual({
      home: { message: null },
    });
    expect(buildPatch(original, setPath(original, 'groom.gift.accountName', '  '))).toEqual({
      groom: { gift: null },
    });
  });

  it('mảng bị thay cả', () => {
    expect(buildPatch(original, setPath(original, 'events.1.time', '12h'))).toEqual({
      events: [
        { label: 'Tiệc', time: '17h' },
        { label: 'Lễ', time: '12h' },
      ],
    });
  });

  it('gõ rồi xóa ở mục chưa có thì không sinh thay đổi', () => {
    const typed = setPath(setPath(original, 'bride.events.0.label', 'x'), 'bride.events.0.label', '');
    expect(buildPatch(original, typed)).toEqual({});
  });

  it('mergePatch áp lại đúng phần đang sửa dở lên bản mới', () => {
    const draft = setPath(setPath(original, 'meta.title', 'Mới'), 'home.message', '');
    const merged = mergePatch(original, buildPatch(original, draft));
    expect(buildPatch(merged, draft)).toEqual({});
  });

  it('danh sách xem trước ghi rõ giá trị cũ và mục bị xóa', () => {
    const patch = buildPatch(original, setPath(original, 'home.message', ''));
    expect(describeChanges(original, patch)).toEqual([
      { path: 'home.message', before: 'Xin chào', after: undefined },
    ]);
  });
});

describe('kiểm tra trước khi gửi', () => {
  it('events phải đủ 2 mốc hoặc để trống hết', () => {
    expect(findContentIssues(original)).toEqual([]);
    expect(findContentIssues(setPath(original, 'events.1.time', ''))).toEqual([
      { path: 'events', kind: 'events' },
    ]);
  });

  it('âm lượng nhập dạng chữ phải nằm trong 0..1', () => {
    expect(findContentIssues(setPath(original, 'music.volume', '0,5'))).toEqual([]);
    expect(findContentIssues(setPath(original, 'music.volume', '2'))).toHaveLength(1);
  });

  it('kiểm định dạng và dung lượng file theo từng loại', () => {
    expect(checkAssetFile('photo-1', 'image/jpeg', 10)).toBe('type');
    expect(checkAssetFile('photo-1', 'image/png', 10)).toBeNull();
    expect(checkAssetFile('music', 'audio/mpeg', 13 * 1024 * 1024)).toBe('size');
    expect(checkAssetFile('khac', 'image/png', 10)).toBe('unknown');
  });
});
