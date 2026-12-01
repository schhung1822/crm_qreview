import { AppProvider } from '@shopify/polaris';
import polarisVi from '@shopify/polaris/locales/en.json';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ContentForm } from '@/components/forever/wedding/ContentForm';
import { parseHexColor } from '@/lib/forever/wedding/colors';
import {
  buildPatch,
  findContentIssues,
  getPath,
  normalizeDraft,
  setPath,
  WeddingContentSchema,
  type JsonObject,
} from '@/lib/forever/wedding/content';
import {
  fillMissingFromSample,
  WEDDING_SAMPLE_CONTENT,
  WEDDING_SAMPLE_EVENT_LABELS as LABELS,
  withSampleEventLabels,
} from '@/lib/forever/wedding/sample';
import messages from '@/messages/vi.json';

describe('nội dung mẫu', () => {
  it('đúng khung API nhận và tự nó không có lỗi', () => {
    expect(WeddingContentSchema.safeParse(WEDDING_SAMPLE_CONTENT).success).toBe(true);
    expect(findContentIssues(WEDDING_SAMPLE_CONTENT, LABELS)).toEqual([]);
  });

  it('không mang theo thông tin riêng của cặp đôi trong trang mẫu', () => {
    for (const side of ['groom', 'bride']) {
      expect(Object.keys(getPath(WEDDING_SAMPLE_CONTENT, side) as JsonObject)).toEqual([
        'nameColor',
      ]);
    }
    expect(getPath(WEDDING_SAMPLE_CONTENT, 'events')).toBeUndefined();
  });

  it('chỉ điền mục còn trống, không ghi đè và không trộn mảng', () => {
    const filled = fillMissingFromSample({
      home: { heroTitle: 'Của khách' },
      theme: { colors: ['#111111'] },
      groom: { fullName: 'An' },
    });
    expect(getPath(filled, 'home.heroTitle')).toBe('Của khách');
    expect(getPath(filled, 'home.viewMore')).toBe('xem thêm');
    expect(getPath(filled, 'theme.colors')).toEqual(['#111111']);
    expect(filled.groom).toEqual({ fullName: 'An', nameColor: 'white' });
  });

  it('sửa bản đã điền không làm đổi nội dung mẫu gốc', () => {
    const filled = fillMissingFromSample({});
    (getPath(filled, 'theme.colors') as string[]).push('#000000');
    expect(getPath(WEDDING_SAMPLE_CONTENT, 'theme.colors')).toHaveLength(3);
  });
});

describe('mốc thời gian có sẵn chữ gợi ý', () => {
  it('nhập giờ lần đầu thì ghi luôn chữ của cả 2 mốc', () => {
    const draft = setPath(withSampleEventLabels({}), 'events.0.time', '17h');
    expect(getPath(draft, 'events.0.label')).toBe(LABELS[0]);
    expect(getPath(draft, 'events.1.label')).toBe(LABELS[1]);
  });

  it('không ghi đè chữ người dùng đã sửa', () => {
    const draft = withSampleEventLabels(setPath({}, 'events.0.label', 'Báo hỷ'));
    expect(getPath(draft, 'events.0.label')).toBe('Báo hỷ');
  });

  it('xóa hết giờ, chữ còn nguyên gợi ý: không báo lỗi và không sinh thay đổi', () => {
    const draft = setPath(withSampleEventLabels({}), 'events.0.time', '');
    expect(findContentIssues(draft, LABELS)).toEqual([]);
    expect(buildPatch({}, normalizeDraft(draft, LABELS))).toEqual({});
  });

  it('mới nhập 1 giờ hoặc đã tự sửa chữ thì vẫn nhắc nhập đủ', () => {
    expect(
      findContentIssues(setPath(withSampleEventLabels({}), 'events.0.time', '17h'), LABELS),
    ).toHaveLength(1);
    expect(findContentIssues(setPath({}, 'events.0.label', 'Báo hỷ'), LABELS)).toHaveLength(1);
  });
});

describe('màu', () => {
  it('đổi được các dạng màu thiệp mẫu dùng', () => {
    expect(parseHexColor('#EEA2B8')).toBe('#eea2b8');
    expect(parseHexColor('#abc')).toBe('#aabbcc');
    expect(parseHexColor('white')).toBe('#ffffff');
    expect(parseHexColor('khong-phai-mau')).toBeNull();
  });
});

describe('form nội dung thiệp', () => {
  function render(draft: JsonObject) {
    const onError = vi.fn();
    const html = renderToStaticMarkup(
      createElement(
        AppProvider,
        { i18n: polarisVi },
        createElement(
          NextIntlClientProvider,
          {
            locale: 'vi',
            timeZone: 'Asia/Ho_Chi_Minh',
            messages: messages as AbstractIntlMessages,
            onError,
          },
          createElement(ContentForm, { draft, disabled: false, onChange: () => {} }),
        ),
      ),
    );
    return { html, onError };
  }

  it('hiển thị được, đủ chuỗi, màu là nút chọn thay vì ô nhập mã', () => {
    const { html, onError } = render(fillMissingFromSample({}));
    expect(onError).not.toHaveBeenCalled();
    expect(html).toContain('HÀNH TRÌNH BẮT ĐẦU');
    expect(html).toContain(LABELS[0]);
    // 2 màu tên + 5 màu thiệp + 3 màu nền trang chủ.
    expect(html.match(/aria-label="Chọn màu: /g)).toHaveLength(10);
    expect(html).not.toContain('value="#');
  });

  it('thiệp chưa có màu vẫn hiện nút theo màu mẫu', () => {
    const { html, onError } = render({});
    expect(onError).not.toHaveBeenCalled();
    expect(html.match(/aria-label="Chọn màu: /g)).toHaveLength(10);
    expect(html).toContain('background:#eea2b8');
  });
});
