-- Chuyên mục bài đăng mạng xã hội: 1 = tin công nghệ, 2 = tin kinh tế, chính trị.
-- Bài cũ chưa có chuyên mục được xếp vào tin công nghệ (DEFAULT 1).
--
-- LƯU Ý: nếu cột `type` đã được thêm tay trên DB trước khi có migration này, hãy bảo đảm cột là
-- INT NOT NULL DEFAULT 1 + có index, rồi đánh dấu applied bằng:
--   npx prisma migrate resolve --applied 20261010090000_add_social_post_type
ALTER TABLE `SocialPost` ADD COLUMN `type` INTEGER NOT NULL DEFAULT 1;

CREATE INDEX `SocialPost_type_idx` ON `SocialPost`(`type`);
