import { describe, expect, it } from 'vitest';
import { validateDriveLinkInput } from '@/lib/store/drive-links';

describe('validateDriveLinkInput', () => {
  it('chuẩn hóa tiêu đề và URL hợp lệ', () => {
    expect(
      validateDriveLinkInput({
        title: '  Kế hoạch nội dung  ',
        url: 'https://drive.google.com/drive/folders/example',
      }),
    ).toEqual({
      title: 'Kế hoạch nội dung',
      url: 'https://drive.google.com/drive/folders/example',
    });
  });

  it('từ chối protocol không an toàn', () => {
    expect(() =>
      validateDriveLinkInput({ title: 'Link lạ', url: 'javascript:alert(1)' }),
    ).toThrow('http:// hoặc https://');
  });

  it('giới hạn độ dài tiêu đề theo cột varchar(255)', () => {
    expect(() =>
      validateDriveLinkInput({
        title: 'a'.repeat(256),
        url: 'https://drive.google.com/',
      }),
    ).toThrow('255');
  });
});
