import { NextRequest, NextResponse } from "next/server";
import { getProductById } from "@/lib/products";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ip = getClientIp(request);
    const limit = rateLimit(`product:${ip}`, 120, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) } }
      );
    }

    const { id: productId } = await params;
    const normalizedId = productId?.trim();

    if (!normalizedId || normalizedId.length > 128) {
      return NextResponse.json({ error: "Product ID is required" }, { status: 400 });
    }

    const product = await getProductById(normalizedId);

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json(product, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
      },
    });
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
