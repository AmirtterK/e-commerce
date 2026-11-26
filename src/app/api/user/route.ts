import { auth, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ensureUserIndexes } from "@/lib/ensure-indexes";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = rateLimit(`user-sync:${ip}`, 30, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) } }
      );
    }

    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const user = await currentUser();
    const email = user?.emailAddresses?.[0]?.emailAddress ?? null;
    const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || null;

    await ensureUserIndexes();
    const client = await clientPromise;
    const db = client.db("Handla");
    const users = db.collection("users");

    await users.updateOne(
      { clerkId: userId },
      {
        $setOnInsert: {
          clerkId: userId,
          role: false,
          email,
          name,
          createdAt: new Date(),
          cart: [],
        },
        $set: {
          ...(email ? { email } : {}),
          ...(name ? { name } : {}),
        },
      },
      { upsert: true }
    );

    return NextResponse.json({ success: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POST /api/user failed:", error);
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 });
  }
}
