-- AlterTable
ALTER TABLE `ProgramProgress` ADD COLUMN `operationId` VARCHAR(128) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `ProgramProgress_programId_reportedById_operationId_key` ON `ProgramProgress`(`programId`, `reportedById`, `operationId`);

-- AlterTable
ALTER TABLE `ProgramProgress` ADD COLUMN `historyId` INTEGER NULL,
    ADD COLUMN `requestedStatus` ENUM('Belum Dikerjakan', 'Sedang Dikerjakan', 'Selesai Dikerjakan') NULL;

-- CreateIndex
CREATE UNIQUE INDEX `ProgramProgress_historyId_key` ON `ProgramProgress`(`historyId`);

-- AddForeignKey
ALTER TABLE `ProgramProgress` ADD CONSTRAINT `ProgramProgress_historyId_fkey` FOREIGN KEY (`historyId`) REFERENCES `ProgramHistory`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

