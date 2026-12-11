import { db } from "../db";
import type { Product } from "../types";

export async function searchProducts(storeId: string, query: string): Promise<Product[]> {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  const products = await db.products.where("storeId").equals(storeId).toArray();
  return products.filter((product) => !product.archivedAt && `${product.name} ${product.tamilName ?? ""} ${product.category}`.toLocaleLowerCase().includes(needle));
}
