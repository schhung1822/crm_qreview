// Chuyên mục của bài đăng mạng xã hội — cột `type` của bảng SocialPost.
//   1 = tin công nghệ, 2 = tin kinh tế, chính trị.
// Hàm thuần, không phụ thuộc server: import được từ cả client component.

export const SOCIAL_POST_TYPES = [1, 2] as const;
export type SocialPostType = (typeof SOCIAL_POST_TYPES)[number];

export const SOCIAL_POST_TYPE_TECH: SocialPostType = 1;
export const SOCIAL_POST_TYPE_ECONOMY_POLITICS: SocialPostType = 2;
// Bài cũ (trước khi có cột type) và bài không khai báo chuyên mục rơi vào tin công nghệ.
export const DEFAULT_SOCIAL_POST_TYPE: SocialPostType = SOCIAL_POST_TYPE_TECH;

// Khóa message i18n (namespace socialPosts.types) cho từng chuyên mục.
export const SOCIAL_POST_TYPE_KEY: Record<SocialPostType, 'tech' | 'economyPolitics'> = {
  1: 'tech',
  2: 'economyPolitics',
};

// Nhận 1/2 dạng số hoặc chuỗi ("1", "2") — n8n/Zapier hay gửi số dưới dạng chuỗi.
export function parseSocialPostType(value: unknown): SocialPostType | undefined {
  const parsed = typeof value === 'string' ? Number(value.trim()) : value;
  return SOCIAL_POST_TYPES.find((type) => type === parsed);
}

export function socialPostTypeOf(value: unknown): SocialPostType {
  return parseSocialPostType(value) ?? DEFAULT_SOCIAL_POST_TYPE;
}
