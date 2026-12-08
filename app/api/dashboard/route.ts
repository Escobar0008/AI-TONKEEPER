import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/auth";
import { prisma } from "@/lib/prisma";

const INITIAL_DEMO_BTC = "1.00333333";

export async function GET() {
  try {
    // 1. Vérifier la session
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Not authenticated.",
        },
        {
          status: 401,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    // 2. Récupérer l'utilisateur
    const user = await prisma.user.findUnique({
      where: {
        id: session.user.id,
      },
      include: {
        wallet: true,
        balances: {
          orderBy: {
            coin: "asc",
          },
        },
        transactions: {
          orderBy: {
            createdAt: "desc",
          },
          take: 10,
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "User not found.",
        },
        {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    // 3. Créer le solde BTC DEMO de chaque utilisateur
    // Ne jamais écraser un solde déjà existant.
    const demoBalance = await prisma.demoBtcBalance.upsert({
      where: {
        userId: user.id,
      },
      create: {
        userId: user.id,
        balance: INITIAL_DEMO_BTC,
      },
      update: {},
    });

    // 4. Retourner les données du dashboard
    return NextResponse.json(
      {
        success: true,

        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },

        balances: user.balances,

        demoBtcBalance: demoBalance.balance.toString(),

        demoBalanceType: "DEMO_ONLY",

        transactions: user.transactions,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("DASHBOARD API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to load dashboard.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}