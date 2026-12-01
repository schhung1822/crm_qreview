// Nội dung và màu của thiệp mẫu, lấy từ https://wedding-bay-two-42.vercel.app/ (ngày 2026-12-01).
// Đây là NỘI DUNG THIỆP (dữ liệu gửi cho khách), không phải chuỗi giao diện nên không nằm trong
// messages.
//
// CỐ Ý không lấy: họ tên, địa chỉ, link bản đồ, ngày giờ, tên chủ tài khoản, ảnh và QR. Đó là
// thông tin riêng của cặp đôi trong trang mẫu; điền sẵn dễ làm đăng nhầm lên thiệp của khách.
import { getPath, isPlainObject, setPath, type JsonObject } from './content';

export const WEDDING_SAMPLE_CONTENT: JsonObject = {
  meta: {
    title: 'Lễ cưới của tụi mình',
    description:
      'Tụi mình rất vui được chia sẻ ngày trọng đại nhất trong cuộc đời. Hãy cùng tụi mình tạo nên những kỷ niệm đẹp nhất!',
  },
  theme: { colors: ['#eea2b8', '#69594a', '#272727'] },
  music: { volume: 0.5 },
  home: {
    heroTitle: 'Xin chào, Tụi mình sắp cưới rồi !',
    heroSubtitle: '(Bạn vui lòng kéo xuống nhé)',
    windowText: 'HÀNH TRÌNH BẮT ĐẦU',
    sectionTitle: 'HAPPY WEDDING',
    message: 'Mong rằng bạn sẽ là một phần trong ngày vui của tụi mình',
    viewMore: 'xem thêm',
  },
  invitation: {
    title: 'Happy Wedding',
    giftMessage: ['Chạm vào bông hoa', 'để mừng cưới cho tụi mình nha.'],
    thankYou: 'Thank Youu!',
    scrollHint: 'Lướt xuống nha',
    colors: {
      card: '#fcf8ef',
      giftCard: '#343434',
      accent: '#53484e',
      flowerOuter: '#6b8e23',
      flowerInner: '#9eb46c',
    },
  },
  groom: { nameColor: 'white' },
  bride: { nameColor: 'black' },
};

// Thời gian là của từng đám cưới nên chỉ gợi ý phần chữ của 2 mốc.
export const WEDDING_SAMPLE_EVENT_LABELS = ['Tiệc thân mật vào hồi', 'Tổ chức hôn lễ vào hồi'];

// Màu có trong trang mẫu, dùng làm ô chọn nhanh trong bảng chọn màu.
export const WEDDING_SAMPLE_SWATCHES = [
  '#eea2b8',
  '#69594a',
  '#272727',
  '#fcf8ef',
  '#343434',
  '#53484e',
  '#6b8e23',
  '#9eb46c',
  '#ffffff',
  '#000000',
];

// Điền nội dung mẫu vào những mục CHƯA CÓ; mục đã có giữ nguyên, mảng không bị trộn.
export function fillMissingFromSample(
  content: JsonObject,
  sample: JsonObject = WEDDING_SAMPLE_CONTENT,
): JsonObject {
  const result: JsonObject = { ...content };
  for (const [key, value] of Object.entries(sample)) {
    const current = result[key];
    if (current === undefined || current === null) result[key] = structuredClone(value);
    else if (isPlainObject(current) && isPlainObject(value)) {
      result[key] = fillMissingFromSample(current, value);
    }
  }
  return result;
}

// Khi người dùng nhập giờ lần đầu, ghi luôn phần chữ gợi ý đang hiển thị ở cả 2 mốc.
export function withSampleEventLabels(draft: JsonObject): JsonObject {
  return WEDDING_SAMPLE_EVENT_LABELS.reduce(
    (next, label, index) =>
      getPath(next, `events.${index}.label`) === undefined
        ? setPath(next, `events.${index}.label`, label)
        : next,
    draft,
  );
}
