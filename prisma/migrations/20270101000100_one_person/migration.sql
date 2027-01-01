-- RailWatch keeps one person's plans: nothing is stored per user any more.
-- The old user columns and tables stay for now, filled in by default, so the previous version keeps working
-- during the update and can be restored. A later migration removes them.
DO $$
DECLARE owner text; people int; t text;
BEGIN
  SELECT count(*), min(p.id) INTO people, owner FROM "User" p
    WHERE EXISTS (SELECT 1 FROM "RailJourney" j WHERE j."userId" = p.id)
       OR EXISTS (SELECT 1 FROM "RailFile" f WHERE f."userId" = p.id)
       OR EXISTS (SELECT 1 FROM "RailWorkspace" w WHERE w."userId" = p.id AND w."storageVersion" = 1);
  IF people > 1 THEN
    RAISE EXCEPTION 'More than one person has plans in this database. RailWatch now keeps one person''s plans. Go back to the previous version, download each person''s data, then start a separate RailWatch for each.';
  END IF;
  IF owner IS NULL THEN SELECT p.id INTO owner FROM "User" p ORDER BY p."isActive" DESC, p.role, p."createdAt" LIMIT 1; END IF;

  -- People without plans may still have left devices and reminder history behind.
  FOREACH t IN ARRAY ARRAY['RailWorkspace','RailGoogle','RailTelegram','RailPush','RailJob','RailNotification','RailReminderPause'] LOOP
    EXECUTE format('DELETE FROM %I WHERE "userId" <> %L', t, owner);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['RailWorkspace','RailGoogle','RailTelegram'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN "id" TEXT NOT NULL DEFAULT ''workspace''', t);
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I, ADD CONSTRAINT %I PRIMARY KEY ("id")', t, t || '_pkey', t || '_pkey');
    EXECUTE format('CREATE UNIQUE INDEX %I ON %I ("userId")', t || '_userId_old_key', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['RailFile','RailJourney'] LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I, ADD CONSTRAINT %I PRIMARY KEY ("id")', t, t || '_pkey', t || '_pkey');
    EXECUTE format('CREATE UNIQUE INDEX %I ON %I ("userId", "id")', t || '_userId_id_old_key', t);
  END LOOP;
  ALTER TABLE "RailReminderPause" DROP CONSTRAINT "RailReminderPause_pkey", ADD CONSTRAINT "RailReminderPause_pkey" PRIMARY KEY ("journeyId");
  CREATE UNIQUE INDEX "RailReminderPause_userId_journeyId_old_key" ON "RailReminderPause" ("userId", "journeyId");

  FOREACH t IN ARRAY ARRAY['RailWorkspace','RailGoogle','RailTelegram','RailFile','RailJourney','RailPush','RailJob','RailNotification','RailReminderPause'] LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN "userId" DROP NOT NULL', t);
    IF owner IS NOT NULL THEN EXECUTE format('ALTER TABLE %I ALTER COLUMN "userId" SET DEFAULT %L', t, owner); END IF;
  END LOOP;

  -- The calendar subscription link keeps working.
  ALTER TABLE "AppSettings" ADD COLUMN "calendarTokenHash" TEXT;
  INSERT INTO "AppSettings" ("id", "updatedAt") VALUES ('global', now()) ON CONFLICT ("id") DO NOTHING;
  UPDATE "AppSettings" SET "calendarTokenHash" = (SELECT a."tokenHash" FROM "AccountToken" a WHERE a."userId" = owner AND a.type = 'CALENDAR_FEED' ORDER BY a."createdAt" DESC LIMIT 1) WHERE "id" = 'global';
END $$;

CREATE UNIQUE INDEX "AppSettings_calendarTokenHash_key" ON "AppSettings" ("calendarTokenHash");
CREATE UNIQUE INDEX "RailJob_key_key" ON "RailJob" ("key");
CREATE UNIQUE INDEX "RailNotification_key_key" ON "RailNotification" ("key");
CREATE INDEX "RailFile_createdAt_idx" ON "RailFile" ("createdAt");
CREATE INDEX "RailJob_createdAt_id_idx" ON "RailJob" ("createdAt", "id");
CREATE INDEX "RailNotification_dismissedAt_createdAt_idx" ON "RailNotification" ("dismissedAt", "createdAt");
CREATE INDEX "RailJourney_archived_status_date_id_idx" ON "RailJourney" ("archived", "status", "date", "id");
CREATE INDEX "RailJourney_bookingAt_id_idx" ON "RailJourney" ("bookingAt", "id");
