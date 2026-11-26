import { auth, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";

export async function POST() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const user = await currentUser();
    const email = user?.emailAddresses?.[0]?.emailAddress ?? null;
    const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || null;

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
          // Keep profile fields fresh when Clerk data is available.
          ...(email ? { email } : {}),
          ...(name ? { name } : {}),
        },
      },
      { upsert: true }
    );

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("POST /api/user failed:", error);
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 });
  }
}
