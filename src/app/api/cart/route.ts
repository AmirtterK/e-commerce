import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ensureUserIndexes } from "@/lib/ensure-indexes";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { CartItem } from "@/types/CartItem";
import { User } from "@/types/User";

function parseCartItem(value: unknown): CartItem | null {
  if (typeof value !== "object" || value === null) return null;
  const item = value as { id?: unknown; quantity?: unknown };
  if (typeof item.id !== "string" || item.id.trim().length === 0) return null;
  if (
    typeof item.quantity !== "number" ||
    !Number.isInteger(item.quantity) ||
    item.quantity < 1 ||
    item.quantity > 99
  ) {
    return null;
  }
  return { id: item.id, quantity: item.quantity };
}

function rateLimited(request: Request, action: string) {
  const ip = getClientIp(request);
  const limit = rateLimit(`cart:${action}:${ip}`, action === "GET" ? 120 : 60, 60_000);
  if (limit.ok) return null;
  return NextResponse.json(
    { error: "Too many requests" },
    { status: 429, headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) } }
  );
}

export async function POST(req: Request) {
  try {
    const limited = rateLimited(req, "POST");
    if (limited) return limited;

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    await ensureUserIndexes();
    const body = await req.json().catch(() => null);
    const item = parseCartItem((body as { item?: unknown } | null)?.item);
    if (!item) {
      return NextResponse.json({ error: "Invalid cart item" }, { status: 400 });
    }

    const db = (await clientPromise).db("Handla");

    const result = await db
      .collection<User>("users")
      .updateOne(
        { clerkId: userId, "cart.id": item.id },
        { $set: { "cart.$.quantity": item.quantity } }
      );

    if (result.matchedCount === 0) {
      await db
        .collection<User>("users")
        .updateOne({ clerkId: userId }, { $push: { cart: item } });
    }

    return NextResponse.json({ success: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("POST /api/cart failed:", error);
    return NextResponse.json({ error: "Failed to update cart" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const limited = rateLimited(req, "GET");
    if (limited) return limited;

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    await ensureUserIndexes();
    const db = (await clientPromise).db("Handla");
    const user = await db
      .collection<User>("users")
      .findOne({ clerkId: userId }, { projection: { cart: 1, _id: 0 } });

    return NextResponse.json(user?.cart ?? [], { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET /api/cart failed:", error);
    return NextResponse.json({ error: "Failed to load cart" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const limited = rateLimited(req, "DELETE");
    if (limited) return limited;

    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    await ensureUserIndexes();
    const body = await req.json().catch(() => null);
    const productId = (body as { productId?: unknown } | null)?.productId;

    if (typeof productId !== "string" || productId.trim().length === 0) {
      return NextResponse.json({ error: "productId required" }, { status: 400 });
    }

    const db = (await clientPromise).db("Handla");

    const result = await db.collection<User>("users").updateOne(
      { clerkId: userId },
      { $pull: { cart: { id: productId } } }
    );

    if (result.modifiedCount === 0) {
      return NextResponse.json({ error: "Item not found in cart" }, { status: 404 });
    }

    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("DELETE /api/cart failed:", error);
    return NextResponse.json({ error: "Failed to remove cart item" }, { status: 500 });
  }
}
