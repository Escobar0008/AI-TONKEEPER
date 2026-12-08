CREATE TABLE "DemoBtcBalance" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "balance" DECIMAL(20,8) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DemoBtcBalance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DemoBtcBalance_userId_key" ON "DemoBtcBalance"("userId");

ALTER TABLE "DemoBtcBalance" ADD CONSTRAINT "DemoBtcBalance_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
