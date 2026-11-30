-- Saklar `/setup logging`: kelompok event mana yang dicatat.
-- NULL = semua kelompok (perilaku server yang sudah ada sebelum kolom ini).
ALTER TABLE "guild_config" ADD COLUMN "loggingEvents" JSONB;
