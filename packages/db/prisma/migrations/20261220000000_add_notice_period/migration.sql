-- Structured notice period for permanently employed contractors. Both columns stay empty for existing rows: the
-- earlier free text ("noticePeriodText") is read by the API, which converts it only where it means exactly one option.
-- noticeGiven is unknown for everyone until they answer, so nobody's date starts to roll by itself.
ALTER TABLE "ContractorJoinProfile" ADD COLUMN "noticePeriod" TEXT;
ALTER TABLE "ContractorJoinProfile" ADD COLUMN "noticeGiven" BOOLEAN;
