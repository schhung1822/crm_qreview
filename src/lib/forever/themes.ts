// Danh mục theme landing page của Forever. File thuần, dùng được ở cả client và server.
//
// Thêm theme MỚI:
//   - Cùng kiểu API với theme có sẵn (cùng `type`): thêm một mục vào FOREVER_THEMES và chuỗi
//     `foreverAdmin.themes.<key>` trong messages. Không cần viết thêm trang hay API.
//   - API khác kiểu: thêm giá trị `type`, viết client + màn hình soạn cho kiểu đó.
export type ForeverThemeType = 'wedding';

export interface ForeverTheme {
  key: string; // Lưu trong DB (ForeverSite.themeKey) và nằm trên URL - không đổi sau khi đã dùng.
  type: ForeverThemeType;
  defaultApiBaseUrl: string;
  sampleUrl: string; // Trang mẫu để người dùng đối chiếu.
  // Biến môi trường dự phòng khi chưa nhập cấu hình trên giao diện.
  envBaseUrl: string;
  envApiKey: string;
}

export const FOREVER_THEMES: readonly ForeverTheme[] = [
  {
    key: 'wedding',
    type: 'wedding',
    defaultApiBaseUrl: 'https://wedding-zeta-dun.vercel.app/api/v1',
    sampleUrl: 'https://wedding-bay-two-42.vercel.app/',
    envBaseUrl: 'WEDDING_API_URL',
    envApiKey: 'WEDDING_API_KEY',
  },
];

export function findTheme(key: string): ForeverTheme | undefined {
  return FOREVER_THEMES.find((theme) => theme.key === key);
}
