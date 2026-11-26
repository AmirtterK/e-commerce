"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@clerk/nextjs";

export default function SyncUser() {
  const { isSignedIn, user } = useUser();
  const syncedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isSignedIn || !user?.id) return;
    if (syncedUserIdRef.current === user.id) return;

    const controller = new AbortController();

    const sync = async () => {
      try {
        const res = await fetch("/api/user", {
          method: "POST",
          signal: controller.signal,
        });

        if (!res.ok) {
          console.error("User sync failed:", res.status);
          return;
        }

        syncedUserIdRef.current = user.id;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        console.error("User sync error:", error);
      }
    };

    void sync();

    return () => controller.abort();
  }, [isSignedIn, user?.id]);

  return null;
}
