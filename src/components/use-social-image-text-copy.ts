'use client';

import { useMessages } from 'next-intl';

export interface SocialImageTextCopy {
  label: string;
  designTitle: string;
  imageUrlLabel: string;
  oneImageError: string;
  oneImageHelp: string;
  postCaptionLabel: string;
  postCaptionHelp: string;
  overlayLabel: string;
  overlayHelp: string;
  overlayRequired: string;
  logoLabel: string;
  logoPlaceholder: string;
  logoHelp: string;
  layoutHelp: string;
  previewTitle: string;
  previewAria: string;
  previewPlaceholder: string;
}

// Fallback bắt buộc: trang vẫn dùng được nếu tiến trình next dev còn giữ bộ message cũ.
const VI_FALLBACK: SocialImageTextCopy = {
  label: 'Ảnh chèn chữ',
  designTitle: 'Tạo ảnh chèn chữ',
  imageUrlLabel: 'URL ảnh gốc (chỉ 1 ảnh)',
  oneImageError: 'Chỉ được dùng 1 ảnh. Hãy xóa các URL còn lại.',
  oneImageHelp: 'Dán URL HTTPS công khai của 1 ảnh.',
  postCaptionLabel: 'Nội dung bài đăng',
  postCaptionHelp:
    'Phần này đi kèm bài đăng trên mạng xã hội và không được chèn lên ảnh. Nội dung cần chèn vào ảnh được nhập ở mục bên dưới.',
  overlayLabel: 'Nội dung chèn lên ảnh',
  overlayHelp:
    'Tối đa {max} ký tự và 4 dòng. Hệ thống tự ngắt dòng, căn giữa và điều chỉnh cỡ chữ.',
  overlayRequired: 'Nhập nội dung cần chèn lên ảnh.',
  logoLabel: 'URL logo (không bắt buộc)',
  logoPlaceholder: 'Để trống để dùng logo Qreview',
  logoHelp:
    'Dán URL logo nếu muốn thay logo Qreview. Logo nằm ở góc trên bên phải và rộng tối đa 12% ảnh.',
  layoutHelp:
    'Ảnh gốc được giữ trọn vẹn và không bị cắt. Bên dưới ảnh có thêm dải đen cao bằng 30% chiều cao ảnh gốc; lớp chuyển mờ chỉ phủ nhẹ mép dưới để nối liền. Chữ màu cam {color} tự co vừa vùng hiển thị.',
  previewTitle: 'Xem trước ảnh',
  previewAria: 'Bản xem trước ảnh chèn chữ',
  previewPlaceholder: 'Nội dung sẽ hiển thị ở đây',
};

type MessagesWithImageText = {
  socialPublish?: {
    imageText?: Partial<Record<keyof SocialImageTextCopy, unknown>>;
  };
};

export function useSocialImageTextCopy(): SocialImageTextCopy {
  const messages = useMessages() as MessagesWithImageText;
  const localized = messages.socialPublish?.imageText;
  if (!localized) return VI_FALLBACK;

  const copy = { ...VI_FALLBACK };
  for (const key of Object.keys(copy) as Array<keyof SocialImageTextCopy>) {
    if (typeof localized[key] === 'string') copy[key] = localized[key];
  }
  return copy;
}

export function formatSocialImageTextCopy(
  message: string,
  values: Record<string, string | number>,
): string {
  return message.replace(/\{([a-zA-Z0-9_]+)\}/g, (placeholder, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : placeholder,
  );
}
