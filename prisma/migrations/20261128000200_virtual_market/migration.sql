-- CreateEnum
CREATE TYPE "InstrumentKind" AS ENUM ('STOCK', 'BOND');

-- CreateTable
CREATE TABLE "Instrument" (
    "symbol" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "InstrumentKind" NOT NULL,
    "sector" TEXT NOT NULL,
    "basePrice" BIGINT NOT NULL,
    "seed" INTEGER NOT NULL,
    "driftBps" INTEGER NOT NULL,
    "swingBps" INTEGER NOT NULL,
    "couponBps" INTEGER NOT NULL DEFAULT 0,
    "yieldBps" INTEGER NOT NULL DEFAULT 0,
    "maturityMonth" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Instrument_pkey" PRIMARY KEY ("symbol")
);

-- CreateTable
CREATE TABLE "SimAccount" (
    "userId" TEXT NOT NULL,
    "cash" BIGINT NOT NULL,
    "startingCash" BIGINT NOT NULL,

    CONSTRAINT "SimAccount_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "SimPosition" (
    "userId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "cost" BIGINT NOT NULL,
    "settledPeriod" INTEGER NOT NULL,

    CONSTRAINT "SimPosition_pkey" PRIMARY KEY ("userId","symbol")
);

-- CreateTable
CREATE TABLE "SimOrder" (
    "userId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "isBuy" BOOLEAN NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" BIGINT NOT NULL,
    "fee" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimOrder_pkey" PRIMARY KEY ("userId","id")
);

-- CreateTable
CREATE TABLE "SimPayment" (
    "userId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "period" INTEGER NOT NULL,
    "amount" BIGINT NOT NULL,
    "principal" BOOLEAN NOT NULL,

    CONSTRAINT "SimPayment_pkey" PRIMARY KEY ("userId","symbol","period")
);

-- CreateTable
CREATE TABLE "SimSettings" (
    "id" INTEGER NOT NULL,
    "initialCash" BIGINT NOT NULL,
    "feeBps" INTEGER NOT NULL,

    CONSTRAINT "SimSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scenario" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "stockBps" INTEGER NOT NULL,
    "yieldBps" INTEGER NOT NULL,

    CONSTRAINT "Scenario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SimOrder_userId_createdAt_idx" ON "SimOrder"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Scenario_startsAt_endsAt_idx" ON "Scenario"("startsAt", "endsAt");

-- AddForeignKey
ALTER TABLE "SimAccount" ADD CONSTRAINT "SimAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimPosition" ADD CONSTRAINT "SimPosition_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SimAccount"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimPosition" ADD CONSTRAINT "SimPosition_symbol_fkey" FOREIGN KEY ("symbol") REFERENCES "Instrument"("symbol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimOrder" ADD CONSTRAINT "SimOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SimAccount"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimOrder" ADD CONSTRAINT "SimOrder_symbol_fkey" FOREIGN KEY ("symbol") REFERENCES "Instrument"("symbol") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimPayment" ADD CONSTRAINT "SimPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "SimAccount"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimPayment" ADD CONSTRAINT "SimPayment_symbol_fkey" FOREIGN KEY ("symbol") REFERENCES "Instrument"("symbol") ON DELETE RESTRICT ON UPDATE CASCADE;

