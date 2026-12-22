-- The earliest start date that search and matching may rely on, kept up to date by notice saves and the freshness sweep
-- (like searchColour). Empty until the sweep next runs, and empty for anyone whose date is unknown.
ALTER TABLE "Contractor" ADD COLUMN "searchEarliestStart" DATE;
