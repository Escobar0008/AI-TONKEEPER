import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: "Not authenticated." },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        balances: {
          select: {
            coin: true,
            balance: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: "User not found." },
        { status: 404 }
      );
    }

    const balances = {
      TON: 0,
      BTC: 0,
      ETH: 0,
      USDT: 0,
      BNB: 0,
    };

    for (const item of user.balances) {
      if (item.coin in balances) {
        balances[item.coin as keyof typeof balances] =
          item.balance;
      }
    }

    return NextResponse.json({
      success: true,
      role: user.role,
      balances,
    });
  } catch (error) {
    console.error("SEND BALANCES ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve balances.",
      },
      { status: 500 }
    );
  }
}