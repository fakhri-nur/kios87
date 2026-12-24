import { isSupabaseConfigured } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ProductsManagerClient } from "@/components/admin/products/ProductsManagerClient";
import type { Category, Product } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const supabaseConfigured = isSupabaseConfigured();
  let products: Product[] = [];
  let categories: Category[] = [];
  let errorMessage: string | null = null;

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const [productsResult, categoriesResult] = await Promise.all([
        supabase.from("products").select("*").order("name", { ascending: true }),
        supabase
          .from("categories")
          .select("*")
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
      ]);

      if (productsResult.error) {
        errorMessage = `Gagal memuat daftar produk: ${productsResult.error.message}`;
      } else {
        products = (productsResult.data ?? []) as Product[];
      }

      if (!categoriesResult.error) {
        categories = (categoriesResult.data ?? []) as Category[];
      }
    } catch {
      errorMessage = "Tidak dapat terhubung ke database Supabase saat ini.";
    }
  }

  return (
    <ProductsManagerClient
      products={products}
      categories={categories}
      errorMessage={errorMessage}
      supabaseConfigured={supabaseConfigured}
    />
  );
}
