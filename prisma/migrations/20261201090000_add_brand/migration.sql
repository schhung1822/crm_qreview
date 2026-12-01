-- Tách thương hiệu cho kết nối và bài đăng mạng xã hội (qreview | forever).
-- Dữ liệu đã có được xếp vào Qreview (DEFAULT 'qreview').
-- PHẢI chạy migration này TRƯỚC khi chạy bản code mới.
ALTER TABLE `Connection` ADD COLUMN `brand` VARCHAR(191) NOT NULL DEFAULT 'qreview';
ALTER TABLE `SocialPost` ADD COLUMN `brand` VARCHAR(191) NOT NULL DEFAULT 'qreview';

CREATE INDEX `Connection_brand_idx` ON `Connection`(`brand`);
CREATE INDEX `SocialPost_brand_idx` ON `SocialPost`(`brand`);
