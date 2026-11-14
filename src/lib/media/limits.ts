// Giới hạn tải lên Thư viện media — dùng chung server (API) và client (kiểm tra trước khi gửi).
// Không import module Node ở đây.

// Khớp giới hạn tải video khi đăng TikTok/YouTube (safeFetchBuffer 200 MB).
export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;

// API ảnh nhận data URI tối đa ~12 MB ký tự base64 ≈ 9 MB file gốc; chừa biên an toàn.
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

// MIME video được nhận → phần mở rộng lưu trên đĩa.
export const VIDEO_UPLOAD_TYPES: Record<string, 'mp4' | 'mov' | 'webm'> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};
