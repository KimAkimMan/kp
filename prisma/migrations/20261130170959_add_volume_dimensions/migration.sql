-- AlterTable
ALTER TABLE `FieldSurvey` ADD COLUMN `tinggi` DECIMAL(15, 3) NULL;

-- AlterTable
ALTER TABLE `Program` ADD COLUMN `panjang` DECIMAL(15, 3) NULL,
    ADD COLUMN `tinggi` DECIMAL(15, 3) NULL;
