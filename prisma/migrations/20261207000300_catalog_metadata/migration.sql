ALTER TABLE "Instrument"
    ADD COLUMN "source" TEXT NOT NULL DEFAULT 'BUILTIN',
    ADD COLUMN "ticker" TEXT,
    ADD COLUMN "catalogNames" JSONB,
    ADD COLUMN "isin" TEXT,
    ADD COLUMN "currency" TEXT,
    ADD COLUMN "catalogCouponBps" INTEGER,
    ADD COLUMN "catalogMaturity" TEXT,
    ADD COLUMN "sourceUrl" TEXT,
    ADD COLUMN "lastSyncedAt" TIMESTAMP(3);

UPDATE "Instrument" SET "source" = 'KASE', "ticker" = UPPER("name")
WHERE sector = 'KASE simulation' AND name ~* '^[a-z0-9_.-]{2,24}$';

CREATE UNIQUE INDEX "Instrument_ticker_key" ON "Instrument"("ticker");

ALTER TABLE "SimOrder" ADD COLUMN "realizedPnl" BIGINT;
