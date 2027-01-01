-- IRCTC's booking times, changeable in Settings.
ALTER TABLE "AppSettings"
  ADD COLUMN "bookingOpensAt" TEXT NOT NULL DEFAULT '08:00',
  ADD COLUMN "tatkalDaysBefore" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "tatkalAcAt" TEXT NOT NULL DEFAULT '10:00',
  ADD COLUMN "tatkalNonAcAt" TEXT NOT NULL DEFAULT '11:00';
