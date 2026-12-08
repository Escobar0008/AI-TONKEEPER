CREATE UNIQUE INDEX "Transaction_userId_txHash_key"
ON "Transaction"("userId", "txHash");