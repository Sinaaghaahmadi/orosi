-- CreateEnum
CREATE TYPE "PollVoters" AS ENUM ('OWNERS', 'RESIDENTS');

-- CreateEnum
CREATE TYPE "PollWeight" AS ENUM ('UNIT', 'AREA');

-- CreateTable
CREATE TABLE "Poll" (
    "id" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "options" TEXT[],
    "voters" "PollVoters" NOT NULL DEFAULT 'OWNERS',
    "weight" "PollWeight" NOT NULL DEFAULT 'UNIT',
    "audience" JSONB NOT NULL,
    "quorumPct" INTEGER NOT NULL DEFAULT 0,
    "liveResults" BOOLEAN NOT NULL DEFAULT false,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Poll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollVote" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "voterId" TEXT NOT NULL,
    "choice" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PollVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Poll_buildingId_closesAt_idx" ON "Poll"("buildingId", "closesAt");

-- CreateIndex
CREATE UNIQUE INDEX "Poll_buildingId_number_key" ON "Poll"("buildingId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "PollVote_pollId_unitId_key" ON "PollVote"("pollId", "unitId");

-- AddForeignKey
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollVote" ADD CONSTRAINT "PollVote_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A vote is final: no edit, no delete.
CREATE TRIGGER poll_vote_append_only BEFORE UPDATE OR DELETE ON "PollVote"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();
