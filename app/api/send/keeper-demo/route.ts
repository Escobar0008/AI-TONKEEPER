import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { authOptions } from "@/auth";
import { prisma } from "@/lib/prisma";

const BTC_FEE = new Prisma.Decimal("0.00001");
const MAX_AMOUNT = new Prisma.Decimal("100");
const DEMO_WALLET_LABEL = "AI-TONKEEPER DEMO WALLET";

export async function POST(request: NextRequest) {
  try {
    // 1. Authentification
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: "Not authenticated." },
        { status: 401 }
      );
    }

    // 2. Vérification ADMIN
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true },
    });

    if (!user || user.role !== "ADMIN") {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 403 }
      );
    }

    // 3. Validation des données
    const body = await request.json();

    const address = String(body?.address ?? "").trim();
    const amountText = String(body?.amount ?? "").trim();
    const reference = String(body?.reference ?? "").trim();

    const keeperAddress = process.env.KEEPER_DEMO_BTC_ADDRESS;
    const integrationUrl = process.env.KEEPER_INTEGRATION_URL;
    const secret = process.env.AI_TONKEEPER_INTEGRATION_SECRET;

    if (
      !keeperAddress ||
      !integrationUrl ||
      !secret ||
      address !== keeperAddress ||
      !reference ||
      reference.length > 120 ||
      !/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(amountText)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid demo transfer." },
        { status: 400 }
      );
    }

    const amountDecimal = new Prisma.Decimal(amountText);

    if (
      amountDecimal.lte(0) ||
      amountDecimal.gt(MAX_AMOUNT)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid demo transfer amount." },
        { status: 400 }
      );
    }

    const totalDebit = amountDecimal.plus(BTC_FEE);
    const amount = amountDecimal.toNumber();

    // 4. Vérification de la référence
    let transaction = await prisma.transaction.findFirst({
      where: {
        userId: session.user.id,
        type: "TRANSFER",
        txHash: reference,
      },
    });

    if (transaction?.status === "COMPLETED") {
      return NextResponse.json({
        success: true,
        duplicate: true,
        message: "This demo transfer was already completed.",
      });
    }

    if (transaction?.status === "FAILED") {
      return NextResponse.json(
        { success: false, message: "This reference has already failed." },
        { status: 409 }
      );
    }

    // Empêche de reprendre une ancienne transaction créée
    // par la version qui utilisait le portefeuille BTC réel.
    if (
      transaction?.status === "PENDING" &&
      transaction.fromAddress !== DEMO_WALLET_LABEL
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Legacy pending transaction. Use a new reference after reviewing the previous transaction.",
        },
        { status: 409 }
      );
    }

    // 5. Réservation du solde DEMO uniquement
    if (!transaction) {
      transaction = await prisma.$transaction(async (tx) => {
        const debit = await tx.demoBtcBalance.updateMany({
          where: {
            userId: session.user.id,
            balance: {
              gte: totalDebit,
            },
          },
          data: {
            balance: {
              decrement: totalDebit,
            },
          },
        });

        if (debit.count !== 1) {
          throw new Error("INSUFFICIENT_DEMO_BALANCE");
        }

        return tx.transaction.create({
          data: {
            userId: session.user.id,
            coin: "BTC",
            type: "TRANSFER",
            amount,
            fee: BTC_FEE.toNumber(),
            fromAddress: DEMO_WALLET_LABEL,
            toAddress: keeperAddress,
            txHash: reference,
            status: "PENDING",
          },
        });
      });
    }

    // 6. Appel privé vers KEEPER
    let keeperResponse: Response;

    try {
      keeperResponse = await fetch(integrationUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-integration-secret": secret,
        },
        body: JSON.stringify({
          address: keeperAddress,
          amount: amountText,
          reference,
        }),
        cache: "no-store",
      });
    } catch {
      return NextResponse.json(
        {
          success: false,
          pending: true,
          message:
            "Transfer awaiting confirmation. Retry with the same reference.",
        },
        { status: 502 }
      );
    }

    const keeperResult = await keeperResponse
      .json()
      .catch(() => null);
    console.error("KEEPER RESPONSE:", keeperResponse.status, keeperResult);
    if (!keeperResponse.ok || !keeperResult?.success) {
      return NextResponse.json(
        {
          success: false,
          pending: true,
          message: "Keeper has not confirmed the demo transfer.",
        },
        { status: 502 }
      );
    }

    // 7. Confirmation dans AI-TONKEEPER
    await prisma.$transaction(async (tx) => {
      await tx.transaction.update({
        where: { id: transaction!.id },
        data: { status: "COMPLETED" },
      });

      await tx.notification.create({
        data: {
          userId: session.user.id,
          type: "SYSTEM",
          title: "Keeper demo transfer completed",
          message: `${amountText} BTC demo credited to KEEPER. No real cryptocurrency was transferred.`,
        },
      });
    });

    return NextResponse.json({
      success: true,
      reference,
      amount: amountText,
      fee: BTC_FEE.toString(),
      status: "DEMO_COMPLETED",
      message: "Keeper demo transfer completed.",
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "INSUFFICIENT_DEMO_BALANCE"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Insufficient BTC demo balance.",
        },
        { status: 400 }
      );
    }

    console.error("KEEPER DEMO TRANSFER ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to process demo transfer.",
      },
      { status: 500 }
    );
  }
}