-- CreateTable
CREATE TABLE `admin_birthday_digests` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `digest_date` VARCHAR(10) NOT NULL,
    `today_count` INTEGER NOT NULL,
    `tomorrow_count` INTEGER NOT NULL,
    `missed_count` INTEGER NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `admin_birthday_digests_user_id_digest_date_key`(`user_id`, `digest_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `admin_birthday_digests` ADD CONSTRAINT `admin_birthday_digests_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
