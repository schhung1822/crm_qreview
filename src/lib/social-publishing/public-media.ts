// Ảnh do app sinh ra được phục vụ ở {APP_URL}/generated/...; mạng xã hội phải tải được URL đó.
import { isLocalRequest, requestBaseUrl } from '../base-url';

export function publicMediaBaseUrl(req: Request): string {
  const baseUrl = requestBaseUrl(req).replace(/\/+$/, '');
  const publicBase = new URL(baseUrl);
  if (
    publicBase.protocol !== 'https:' ||
    ['localhost', '127.0.0.1', '0.0.0.0'].includes(publicBase.hostname)
  ) {
    throw new Error(
      'Để đăng ảnh đã xử lý, APP_URL phải là URL HTTPS công khai để mạng xã hội tải được ảnh từ /generated.',
    );
  }
  // Chạy local + APP_URL trỏ server thật: ảnh ghi ra đĩa máy local nhưng URL gửi cho mạng xã hội
  // lại trỏ tới server → server trả 404, Meta báo "Không tải được file phương tiện" (subcode 2207052).
  if (isLocalRequest(req)) {
    throw new Error(
      `Bạn đang chạy app ở máy local nhưng APP_URL trỏ tới ${publicBase.origin}. Ảnh đã xử lý chỉ được lưu trên máy này nên mạng xã hội không tải được. Hãy đăng từ server thật (${publicBase.origin}), hoặc dùng tunnel HTTPS (cloudflared/ngrok) trỏ về máy local và đặt APP_URL bằng URL tunnel đó.`,
    );
  }
  return baseUrl;
}
