// Đổi giá trị màu của thiệp (#rrggbb, #rgb hoặc tên màu CSS) về #rrggbb cho bảng chọn màu.
export function parseHexColor(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(text)) return text;
  if (/^#[0-9a-f]{3}$/.test(text)) {
    return `#${Array.from(text.slice(1), (digit) => digit + digit).join('')}`;
  }
  // Hai tên màu thiệp mẫu dùng; các tên khác nhờ trình duyệt đổi.
  if (text === 'white') return '#ffffff';
  if (text === 'black') return '#000000';
  return null;
}

// Chỉ dùng ở trình duyệt. Trả null nếu không phải màu hợp lệ.
export function resolveCssColor(value: string): string | null {
  const direct = parseHexColor(value);
  if (direct || typeof document === 'undefined') return direct;
  const text = value.trim();
  if (!text || !CSS.supports('color', text)) return null;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return null;
  context.fillStyle = text;
  return parseHexColor(String(context.fillStyle));
}
