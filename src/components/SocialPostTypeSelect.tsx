'use client';

import { Select } from '@shopify/polaris';
import { useTranslations } from 'next-intl';
import {
  SOCIAL_POST_TYPE_KEY,
  SOCIAL_POST_TYPES,
  socialPostTypeOf,
  type SocialPostType,
} from '@/lib/social-publishing/post-type';

// Chọn chuyên mục bài đăng (tin công nghệ / tin kinh tế, chính trị) — quyết định bài nằm ở tab nào
// của trang Bài đăng mạng xã hội.
export function SocialPostTypeSelect({
  value,
  onChange,
}: {
  value: SocialPostType;
  onChange: (value: SocialPostType) => void;
}) {
  const t = useTranslations('socialPosts');
  return (
    <Select
      label={t('typeLabel')}
      helpText={t('typeHelp')}
      value={String(value)}
      onChange={(next) => onChange(socialPostTypeOf(next))}
      options={SOCIAL_POST_TYPES.map((type) => ({
        label: t(`types.${SOCIAL_POST_TYPE_KEY[type]}`),
        value: String(type),
      }))}
    />
  );
}
