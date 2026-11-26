import clientPromise, { DB_NAME } from "./mongodb";
import { Product } from "@/types/product";
import { Document, WithId } from "mongodb";
import { withCache } from "./cache";

const COLLECTION_NAME = "products";
const PRODUCT_CACHE_TTL_SECONDS = 60;
const SEARCH_CACHE_TTL_SECONDS = 30;
const MAX_SEARCH_RESULTS = 24;
const MAX_PRODUCTS = 100;

interface ProductDocument extends Document {
  id: string;
  brand: string;
  name: string;
  description: string;
  color: string;
  price: number;
  discountPrice: number;
  image: string;
  category: string;
  tags?: string[];
  stock: number;
  inStock: boolean;
  rating: number;
  reviewsCount: number;
}

const productProjection = {
  _id: 0,
  id: 1,
  brand: 1,
  name: 1,
  description: 1,
  color: 1,
  price: 1,
  discountPrice: 1,
  image: 1,
  category: 1,
  tags: 1,
  stock: 1,
  inStock: 1,
  rating: 1,
  reviewsCount: 1,
} as const;

declare global {
  var _productIndexesPromise: Promise<void> | undefined;
}

function mapToProduct(doc: WithId<ProductDocument> | ProductDocument): Product {
  return {
    id: doc.id,
    brand: doc.brand,
    name: doc.name,
    description: doc.description,
    color: doc.color,
    price: doc.price,
    discountPrice: doc.discountPrice,
    image: doc.image,
    category: doc.category,
    tags: doc.tags || [],
    stock: doc.stock,
    inStock: doc.inStock,
    rating: doc.rating,
    reviewsCount: doc.reviewsCount,
  };
}

function escapeRegex(input: string) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function getProductsCollection() {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  return db.collection<ProductDocument>(COLLECTION_NAME);
}

export async function ensureProductIndexes() {
  if (!global._productIndexesPromise) {
    global._productIndexesPromise = (async () => {
      const collection = await getProductsCollection();
      await Promise.all([
        collection.createIndex({ id: 1 }, { unique: true }),
        collection.createIndex({ category: 1 }),
        collection.createIndex({ brand: 1 }),
        collection.createIndex({ name: 1 }),
      ]);
    })().catch((error) => {
      global._productIndexesPromise = undefined;
      console.error("Failed to ensure product indexes:", error);
    });
  }

  return global._productIndexesPromise;
}

async function cacheOrFetch<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
  try {
    return await withCache(key, ttlSeconds, fetcher);
  } catch (error) {
    console.error(`Cache/fetch failed for ${key}:`, error);
    throw error;
  }
}

export async function getProductById(id: string): Promise<Product | null> {
  const normalizedId = id.trim();
  if (!normalizedId) return null;

  try {
    return await cacheOrFetch(`product:${normalizedId}`, PRODUCT_CACHE_TTL_SECONDS, async () => {
      await ensureProductIndexes();
      const collection = await getProductsCollection();
      const product = await collection.findOne({ id: normalizedId }, { projection: productProjection });
      return product ? mapToProduct(product) : null;
    });
  } catch (error) {
    console.error("Error fetching product by id:", error);
    return null;
  }
}

export async function searchProducts(query: string): Promise<Product[]> {
  const normalizedQuery = query.trim().slice(0, 80);
  if (!normalizedQuery) return [];

  const cacheKey = `search:${normalizedQuery.toLowerCase()}`;
  try {
    return await cacheOrFetch(cacheKey, SEARCH_CACHE_TTL_SECONDS, async () => {
      await ensureProductIndexes();
      const collection = await getProductsCollection();
      const searchRegex = new RegExp(escapeRegex(normalizedQuery), "i");

      const products = await collection
        .find(
          {
            $or: [
              { name: { $regex: searchRegex } },
              { brand: { $regex: searchRegex } },
              { category: { $regex: searchRegex } },
              { tags: { $in: [searchRegex] } },
            ],
          },
          { projection: productProjection }
        )
        .limit(MAX_SEARCH_RESULTS)
        .toArray();

      return products.map(mapToProduct);
    });
  } catch (error) {
    console.error("Error searching products:", error);
    return [];
  }
}

export async function getProductsByCategory(category: string): Promise<Product[]> {
  const normalizedCategory = category.trim().slice(0, 80);
  if (!normalizedCategory) return [];

  try {
    return await cacheOrFetch(`category:${normalizedCategory.toLowerCase()}`, PRODUCT_CACHE_TTL_SECONDS, async () => {
      await ensureProductIndexes();
      const collection = await getProductsCollection();
      const products = await collection
        .find(
          { category: { $regex: new RegExp(escapeRegex(normalizedCategory), "i") } },
          { projection: productProjection }
        )
        .limit(MAX_PRODUCTS)
        .toArray();

      return products.map(mapToProduct);
    });
  } catch (error) {
    console.error("Error fetching products by category:", error);
    return [];
  }
}

export async function getAllProducts(): Promise<Product[]> {
  try {
    return await cacheOrFetch("products:all", PRODUCT_CACHE_TTL_SECONDS, async () => {
      await ensureProductIndexes();
      const collection = await getProductsCollection();
      const products = await collection
        .find({}, { projection: productProjection })
        .limit(MAX_PRODUCTS)
        .toArray();
      return products.map(mapToProduct);
    });
  } catch (error) {
    console.error("Error fetching all products:", error);
    return [];
  }
}
