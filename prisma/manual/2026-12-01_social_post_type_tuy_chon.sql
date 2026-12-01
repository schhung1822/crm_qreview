-- TÙY CHỌN, chạy thủ công. KHÔNG thuộc phần Forever.
--
-- Hiện trạng trên database crm_qreview (kiểm tra ngày 2026-12-01): cột SocialPost.type đã được
-- thêm tay với kiểu BIGINT NULL, chưa có index. Vì vậy migration
-- 20261010090000_add_social_post_type chưa được ghi nhận, và `prisma migrate deploy` sẽ lỗi
-- "Duplicate column name 'type'" rồi chặn mọi migration về sau.
--
-- File này SỬA cột đang có dữ liệu cho khớp prisma/schema.prisma. Trước khi chạy:
--   1. Sao lưu bảng SocialPost.
--   2. Nếu có công cụ khác (vd n8n) ghi thẳng vào cột này, bảo đảm nó không ghi NULL.

UPDATE `SocialPost` SET `type` = 1 WHERE `type` IS NULL;
ALTER TABLE `SocialPost` MODIFY `type` INTEGER NOT NULL DEFAULT 1;
CREATE INDEX `SocialPost_type_idx` ON `SocialPost`(`type`);

-- Chạy xong 3 lệnh trên, ghi nhận migration là đã áp dụng (chạy trong thư mục dự án):
--   npx prisma migrate resolve --applied 20261010090000_add_social_post_type
