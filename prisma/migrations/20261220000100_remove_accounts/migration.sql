-- RailWatch serves one person with no sign-in: sessions and passwords are no longer used.
DROP TABLE IF EXISTS "Session";
ALTER TABLE "User" DROP COLUMN IF EXISTS "passwordHash";
ALTER TABLE "User" DROP COLUMN IF EXISTS "mustResetPassword";
