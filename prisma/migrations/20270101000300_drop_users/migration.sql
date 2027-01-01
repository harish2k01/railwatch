-- Removes what was kept so the previous version could still run: people, their email addresses and passwords,
-- sign-in links, the activity log, mailboxes, and the user columns. This can't be undone by going back a version.
DO $$
BEGIN
  IF (SELECT count(DISTINCT "userId") FROM "RailJourney") > 1 THEN
    RAISE EXCEPTION 'More than one person has trips in this database. Go back to the previous version, export each person''s data, then start a separate RailWatch for each.';
  END IF;
END $$;

ALTER TABLE "AccountToken" DROP CONSTRAINT "AccountToken_userId_fkey";
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_actorId_fkey";
ALTER TABLE "RailFile" DROP CONSTRAINT "RailFile_userId_fkey";
ALTER TABLE "RailGoogle" DROP CONSTRAINT "RailGoogle_userId_fkey";
ALTER TABLE "RailJob" DROP CONSTRAINT "RailJob_userId_fkey";
ALTER TABLE "RailJourney" DROP CONSTRAINT "RailJourney_userId_fkey";
ALTER TABLE "RailMailbox" DROP CONSTRAINT "RailMailbox_userId_fkey";
ALTER TABLE "RailNotification" DROP CONSTRAINT "RailNotification_userId_fkey";
ALTER TABLE "RailPush" DROP CONSTRAINT "RailPush_userId_fkey";
ALTER TABLE "RailReminderPause" DROP CONSTRAINT "RailReminderPause_userId_fkey";
ALTER TABLE "RailTelegram" DROP CONSTRAINT "RailTelegram_userId_fkey";
ALTER TABLE "RailWorkspace" DROP CONSTRAINT "RailWorkspace_userId_fkey";
DROP INDEX "RailFile_userId_createdAt_idx";
DROP INDEX "RailFile_userId_id_old_key";
DROP INDEX "RailGoogle_userId_old_key";
DROP INDEX "RailJob_userId_createdAt_id_idx";
DROP INDEX "RailJob_userId_key_key";
DROP INDEX "RailJourney_userId_archived_status_date_id_idx";
DROP INDEX "RailJourney_userId_bookingAt_id_idx";
DROP INDEX "RailJourney_userId_id_old_key";
DROP INDEX "RailNotification_userId_dismissedAt_createdAt_idx";
DROP INDEX "RailNotification_userId_key_key";
DROP INDEX "RailPush_userId_idx";
DROP INDEX "RailReminderPause_userId_journeyId_old_key";
DROP INDEX "RailTelegram_userId_old_key";
DROP INDEX "RailWorkspace_userId_old_key";
ALTER TABLE "AppSettings" DROP COLUMN "allowSignups",
DROP COLUMN "emailFrom",
DROP COLUMN "smtpUrl",
DROP COLUMN "whatsappEnabled";
ALTER TABLE "RailFile" DROP COLUMN "userId";
ALTER TABLE "RailGoogle" DROP COLUMN "userId";
ALTER TABLE "RailJob" DROP COLUMN "userId";
ALTER TABLE "RailJourney" DROP COLUMN "userId";
ALTER TABLE "RailNotification" DROP COLUMN "userId";
ALTER TABLE "RailOperations" DROP COLUMN "accountCursor";
ALTER TABLE "RailPush" DROP COLUMN "userId";
ALTER TABLE "RailReminderPause" DROP COLUMN "userId";
ALTER TABLE "RailTelegram" DROP COLUMN "userId";
ALTER TABLE "RailWorkspace" DROP COLUMN "userId";
DROP TABLE "AccountToken";
DROP TABLE "AuditLog";
DROP TABLE "RailMailbox";
DROP TABLE "User";
DROP TYPE "AccountTokenType";
DROP TYPE "UserRole";
