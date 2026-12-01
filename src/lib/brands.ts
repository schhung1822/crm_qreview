// Các thương hiệu dùng chung CRM. Kết nối mạng xã hội và bài đăng đều mang trường `brand`
// để dữ liệu, logo và kênh đăng của thương hiệu này không lẫn sang thương hiệu kia.
import { CONNECTION_PROVIDERS, SOCIAL_PROVIDERS, type ConnectionProvider, type SocialProvider } from './connection-providers';

export const BRANDS = ['qreview', 'forever'] as const;
export type Brand = (typeof BRANDS)[number];

// Dữ liệu có từ trước khi tách thương hiệu đều là của Qreview.
export const DEFAULT_BRAND: Brand = 'qreview';

export interface BrandConfig {
  name: string; // Tên thương hiệu, không dịch.
  defaultLogoUrl: string; // Đường dẫn trong thư mục public/.
  darkLogoUrl?: string; // Bản logo cho nền đậm (âm bản). Bỏ trống = dùng defaultLogoUrl.
  website?: string; // Website thương hiệu, điền sẵn trên ảnh tạo ra.
  connectionProviders: readonly ConnectionProvider[];
  socialProviders: readonly SocialProvider[];
  connectionsPath: string;
  publishPath: string;
  postsPath: string;
  imageStudio: boolean; // Có chức năng "Tạo ảnh" ở trang đăng bài.
}

export const BRAND_CONFIG: Record<Brand, BrandConfig> = {
  qreview: {
    name: 'Qreview',
    defaultLogoUrl: '/images/qreview_toke.webp',
    connectionProviders: CONNECTION_PROVIDERS,
    socialProviders: SOCIAL_PROVIDERS,
    connectionsPath: '/settings',
    publishPath: '/social-publish',
    postsPath: '/social-posts',
    imageStudio: false,
  },
  forever: {
    name: 'Forever',
    defaultLogoUrl: '/images/forever_duongban.png',
    darkLogoUrl: '/images/forever_amban.png',
    website: 'forever.io.vn',
    connectionProviders: ['facebook', 'instagram', 'threads'],
    socialProviders: ['facebook', 'instagram', 'threads'],
    connectionsPath: '/forever/connections',
    publishPath: '/forever/social-publish',
    postsPath: '/forever/social-posts',
    imageStudio: true,
  },
};

export function brandOf(value: unknown): Brand {
  return (BRANDS as readonly unknown[]).includes(value) ? (value as Brand) : DEFAULT_BRAND;
}
