-- Reviewed baseline of existing ORM tables. Existing tables and data are retained.
CREATE TABLE IF NOT EXISTS "teams" (
  "fifa_code" character varying NOT NULL,
  "name" character varying NOT NULL,
  "name_normalised" character varying,
  "continent" character varying NOT NULL,
  "flag_icon" character varying NOT NULL,
  "flag_unicode" character varying NOT NULL,
  "group" character varying,
  "confed" character varying NOT NULL,
  "image_url" character varying,
  "sportsdb_team_id" character varying NOT NULL,
  PRIMARY KEY ("fifa_code"),
  CONSTRAINT "UQ_af72f7957628b550180369867c4" UNIQUE ("sportsdb_team_id")
);
CREATE TABLE IF NOT EXISTS "matches" (
  "id" character varying NOT NULL,
  "matchNumber" integer,
  "stage" character varying,
  "group" character varying,
  "matchday" integer,
  "date" character varying,
  "time" character varying,
  "timezone" character varying,
  "homeTeam" character varying,
  "awayTeam" character varying,
  "homeTeamSlot" character varying,
  "awayTeamSlot" character varying,
  "venue" jsonb,
  "status" character varying,
  "season" character varying,
  "league" jsonb,
  "eventName" character varying,
  "eventAlternateName" character varying,
  "sportsDbEventId" character varying,
  "sportsDbHomeTeamId" character varying,
  "sportsDbAwayTeamId" character varying,
  "homeTeamBadgeUrl" character varying,
  "awayTeamBadgeUrl" character varying,
  "score" jsonb,
  "goals" jsonb,
  "timestampUtc" character varying,
  "dateUtc" character varying,
  "timeUtc" character varying,
  "statusCode" character varying,
  "isPostponed" boolean,
  "thumbnailUrl" character varying,
  "posterUrl" character varying,
  "videoUrl" character varying,
  "sourceFilename" character varying,
  "referees" jsonb,
  "footballDataorgHomeTeamId" integer,
  "footballDataorgAwayTeamId" integer,
  "isNotified" boolean NOT NULL DEFAULT false,
  "lastScoreNotified" character varying,
  "lastScoreNotifiedAt" timestamp with time zone,
  PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "historical_matches" (
  "id" serial NOT NULL,
  "num" integer,
  "round" character varying NOT NULL,
  "date" character varying NOT NULL,
  "time" character varying,
  "team1" character varying NOT NULL,
  "team2" character varying NOT NULL,
  "score" jsonb,
  "goals1" jsonb,
  "goals2" jsonb,
  "group" character varying,
  "ground" character varying NOT NULL,
  "tournamentName" character varying,
  PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "tournaments" (
  "name" character varying NOT NULL,
  PRIMARY KEY ("name")
);
CREATE TABLE IF NOT EXISTS "qualified_teams" (
  "id" character varying NOT NULL,
  "competitionCode" character varying NOT NULL,
  "season" character varying NOT NULL,
  "teamKey" character varying NOT NULL,
  "footballDataTeamId" integer,
  "sportsdbTeamId" character varying,
  "teamName" character varying NOT NULL,
  "shortName" character varying,
  "tla" character varying,
  "crest" character varying,
  "stage" character varying NOT NULL,
  "group" character varying,
  "position" integer,
  "points" integer,
  "source" character varying,
  "qualifiedAt" timestamp with time zone NOT NULL,
  "lastSyncedAt" timestamp with time zone NOT NULL,
  "metadata" jsonb,
  PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "subscribedTokens" (
  "id" character varying NOT NULL,
  "token" character varying NOT NULL,
  "preferences" jsonb,
  PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "tournament_seasons" (
  "competitionId" character varying NOT NULL,
  "season" integer NOT NULL,
  "competition" jsonb NOT NULL,
  "teams" jsonb NOT NULL,
  "lastSyncedAt" timestamp with time zone NOT NULL,
  PRIMARY KEY ("competitionId","season")
);
CREATE TABLE IF NOT EXISTS "tournament_fixtures" (
  "id" integer NOT NULL,
  "competitionId" character varying NOT NULL,
  "season" integer NOT NULL,
  "kickoff" timestamp with time zone NOT NULL,
  "status" character varying NOT NULL,
  "score" jsonb NOT NULL,
  "payload" jsonb NOT NULL,
  "observedAt" timestamp with time zone NOT NULL,
  PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "IDX_0de84239ee119de8ea1fa2266b" ON "tournament_fixtures" ("competitionId","season","kickoff");
CREATE TABLE IF NOT EXISTS "tournament_resource_cache" (
  "key" character varying NOT NULL,
  "payload" jsonb NOT NULL,
  "fetchedAt" timestamp with time zone NOT NULL,
  "expiresAt" timestamp with time zone NOT NULL,
  PRIMARY KEY ("key")
);
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='FK_9b790d999b9412273dba5c247e4') THEN ALTER TABLE "historical_matches" ADD CONSTRAINT "FK_9b790d999b9412273dba5c247e4" FOREIGN KEY ("tournamentName") REFERENCES "tournaments" ("name"); END IF; END $$;
