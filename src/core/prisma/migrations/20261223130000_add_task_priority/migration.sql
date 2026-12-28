-- AlterTable
ALTER TABLE "Task" ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'none';

-- AlterTable
ALTER TABLE "Recurrence" ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'none';
