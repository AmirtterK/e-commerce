import clientPromise, { DB_NAME } from "./mongodb";

declare global {
  var _userIndexesPromise: Promise<void> | undefined;
}

export async function ensureUserIndexes() {
  if (!global._userIndexesPromise) {
    global._userIndexesPromise = (async () => {
      const client = await clientPromise;
      const db = client.db(DB_NAME);
      const users = db.collection("users");
      await Promise.all([
        users.createIndex({ clerkId: 1 }, { unique: true }),
        users.createIndex({ "cart.id": 1 }),
      ]);
    })().catch((error) => {
      global._userIndexesPromise = undefined;
      console.error("Failed to ensure user indexes:", error);
    });
  }

  return global._userIndexesPromise;
}
