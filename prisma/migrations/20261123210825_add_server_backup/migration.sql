-- CreateTable
CREATE TABLE "server_backup" (
    "id" SERIAL NOT NULL,
    "guildId" VARCHAR(20) NOT NULL,
    "name" VARCHAR(60),
    "createdBy" VARCHAR(20) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data" JSONB NOT NULL,

    CONSTRAINT "server_backup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "server_backup_guildId_createdAt_idx" ON "server_backup"("guildId", "createdAt" DESC);
