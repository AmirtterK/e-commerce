"use client";

import CartCard from "@/components/CartCard";
import OrderCard from "@/components/OrderCard";
import { QuantityButton } from "@/components/QuantityButton";
import { Button } from "@/components/ui/button";
import { deleteFromCart } from "@/lib/deleteFromCart";
import { ember } from "@/lib/fonts";
import { getProductById } from "@/lib/getProductById";
import { CartItem } from "@/types/CartItem";
import { ExtendedCart } from "@/types/Extendedcart";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductCardSkeleton } from "@/components/ProductCardSkeleton";
import { useAuthDialog } from "@/components/AuthDialogProvider";

export default function Home() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unauthorized, setUnauthorized] = useState(false);
  const [cart, setCart] = useState<ExtendedCart[] | null>(null);
  const { openSignIn } = useAuthDialog();

  const [selecetdItems, setSelectedItems] = useState<{
    [key: string]: {
      isSelected: boolean;
      price: number;
      quantity: number;
      discountPrice?: number;
    };
  }>({});

  const handleSelectionChange = (
    id: string,
    isSelected: boolean,
    price: number,
    quantity: number,
    discountPrice?: number
  ) => {
    setSelectedItems((prev) => ({
      ...prev,
      [id]: { isSelected, price, quantity, discountPrice },
    }));
  };

  const totalPrice = Object.values(selecetdItems)
    .filter((item) => item.isSelected)
    .reduce(
      (sum, item) => sum + (item.discountPrice || item.price) * item.quantity,
      0
    );
  const totalQuantity = Object.values(selecetdItems)
    .filter((item) => item.isSelected)
    .reduce((sum, item) => sum + item.quantity, 0);

  const getCart = async (): Promise<{ items: CartItem[] | null; unauthorized: boolean }> => {
    try {
      const response = await fetch("/api/cart");
      if (response.status === 401) return { items: null, unauthorized: true };
      if (!response.ok) return { items: null, unauthorized: false };
      return { items: await response.json(), unauthorized: false };
    } catch (error) {
      console.error(error);
      return { items: null, unauthorized: false };
    }
  };

  async function handleQuantityChange(id: string, quantity: number) {
    setCart(
      (prev) =>
        prev?.map((item) => (item.id === id ? { ...item, quantity } : item)) ||
        null
    );
    setSelectedItems((prev) => {
      if (prev[id]) {
        return {
          ...prev,
          [id]: { ...prev[id], quantity },
        };
      }
      return prev;
    });
    try {
      await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: { id, quantity } }),
      });
    } catch (error) {
      console.error("Failed to update:", error);
    }
  }

  async function handleDelete(id: string) {
    try {
      setCart((prev) => prev?.filter((item) => item.id !== id) || null);
      setSelectedItems((prev) => {
        const newSelected = { ...prev };
        delete newSelected[id];
        return newSelected;
      });
      await deleteFromCart(id);
    } catch (error) {
      console.error("Failed to delete item:", error);
      const { items: cartList, unauthorized: isUnauthorized } = await getCart();
      if (isUnauthorized) {
        setUnauthorized(true);
        setCart([]);
        return;
      }
      if (cartList) {
        const extendedCart: ExtendedCart[] = await Promise.all(
          cartList.map(async (item) => {
            const product = await getProductById(item.id);
            return {
              id: item.id,
              product: product || {
                id: item.id,
                name: "Unknown",
                brand: "",
                description: "",
                color: "",
                price: 0,
                discountPrice: 0,
                image: "",
                category: "",
                stock: 0,
                inStock: false,
                rating: 0,
                reviewsCount: 0,
              },
              quantity: item.quantity,
            };
          })
        );
        setCart(extendedCart);
      }
    }
  }

  useEffect(() => {
    const fetchCartWithProducts = async () => {
      setLoading(true);
      setError("");
      setUnauthorized(false);
      try {
        const { items: cartList, unauthorized: isUnauthorized } = await getCart();

        if (isUnauthorized) {
          setUnauthorized(true);
          setCart([]);
          return;
        }

        if (!cartList) {
          setError("Failed to load cart");
          return;
        }

        const extendedCart: ExtendedCart[] = await Promise.all(
          cartList.map(async (item) => {
            const product = await getProductById(item.id);
            return {
              id: item.id,
              product: product || {
                id: item.id,
                name: "Unknown",
                brand: "",
                description: "",
                color: "",
                price: 0,
                discountPrice: 0,
                image: "",
                category: "",
                stock: 0,
                inStock: false,
                rating: 0,
                reviewsCount: 0,
              },
              quantity: item.quantity,
            };
          })
        );

        setCart(extendedCart);
      } catch (err) {
        console.error(err);
        setError("Failed to load cart");
      } finally {
        setLoading(false);
      }
    };

    fetchCartWithProducts();
  }, []);

  if (loading) {
    return (
      <ProductCardSkeleton/>
    );
  }

  if (unauthorized) {
    return (
      <div className="mx-auto py-50 flex flex-col justify-center items-center gap-4">
        <p className="text-lg font-medium">Sign in to view your cart</p>
        <p className="text-sm text-muted-foreground">Your cart is saved to your account.</p>
        <div className="flex gap-3">
          <Button onClick={openSignIn}>Sign In</Button>
          <Button variant="outline" asChild>
            <Link href="/">Home</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto py-50 flex flex-col justify-center items-center gap-8">
        <p>{error}</p>
        <Button variant={"outline"}>
          <Link href="/">Home</Link>
        </Button>
      </div>
    );
  }

  return (
    <section className="py-32 px-5 max-w-6xl mx-auto">
      <h1
        className={`${ember.className} col-span-1 md:col-span-3 font-medium text-4xl pb-8`}
      >
        Cart
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-y-6 md:gap-x-6">
        <OrderCard total={totalPrice} />
        <div className="col-span-2 order-2 md:order-1">
          {!cart || cart.length === 0 ? (
            <div className="flex items-center justify-center min-h-[400px]">
              <p className="text-gray-400 text-lg">Empty</p>
            </div>
          ) : (
            cart.map((item, id) => (
              <CartCard
                key={id}
                item={item}
                product={item.product}
                onSelectionChange={handleSelectionChange}
                onDelete={() => handleDelete(item.id)}
                quantityControl={
                  <QuantityButton
                    initialQuantity={item.quantity}
                    max={item.product.stock}
                    min={1}
                    onQuantityChange={(quantity) =>
                      handleQuantityChange(item.id, quantity)
                    }
                  />
                }
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}