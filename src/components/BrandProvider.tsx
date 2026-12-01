'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_BRAND, type Brand } from '@/lib/brands';

// Trang nào không nằm trong layout thương hiệu riêng thì là của Qreview.
const BrandContext = createContext<Brand>(DEFAULT_BRAND);

export function BrandProvider({ brand, children }: { brand: Brand; children: ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): Brand {
  return useContext(BrandContext);
}
