-- Khách hàng của Forever và các trang theme (landing page) họ đang dùng.
CREATE TABLE `ForeverCustomer` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NOT NULL DEFAULT '',
    `email` VARCHAR(191) NOT NULL DEFAULT '',
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ForeverSite` (
    `id` VARCHAR(191) NOT NULL,
    `themeKey` VARCHAR(64) NOT NULL,
    `slug` VARCHAR(80) NOT NULL,
    `customerId` VARCHAR(191) NULL,
    `title` TEXT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
    `publicUrl` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ForeverSite_themeKey_slug_key`(`themeKey`, `slug`),
    INDEX `ForeverSite_customerId_idx`(`customerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
