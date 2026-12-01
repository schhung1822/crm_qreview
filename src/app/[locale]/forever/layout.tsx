import type { ReactNode } from 'react';
import { BrandProvider } from '@/components/BrandProvider';

// Khu riêng của thương hiệu Forever: mọi trang bên trong chỉ thấy dữ liệu Forever.
export default function ForeverLayout({ children }: { children: ReactNode }) {
  return <BrandProvider brand="forever">{children}</BrandProvider>;
}
