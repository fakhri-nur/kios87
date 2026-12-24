import { isSupabaseConfigured } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PosClient } from "@/components/admin/pos/PosClient";
import type { Category, Product, Transaction } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminPosPage() {
  const supabaseConfigured = isSupabaseConfigured();
  let products: Product[] = [];
  let categories: Category[] = [];
  let recentTransactions: Transaction[] = [];
  let errorMessage: string | null = null;

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const [productsRes, categoriesRes, txRes] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("is_for_sale", true)
          .eq("is_active", true)
          .order("name", { ascending: true }),
        supabase
          .from("categories")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        supabase
          .from("transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(15),
      ]);

      if (productsRes.error) {
        errorMessage = `Gagal memuat produk kasir: ${productsRes.error.message}`;
      } else {
        products = (productsRes.data ?? []) as Product[];
      }

      if (!categoriesRes.error) {
        categories = (categoriesRes.data ?? []) as Category[];
      }

      if (!txRes.error) {
        recentTransactions = (txRes.data ?? []) as Transaction[];
      }
    } catch {
      errorMessage = "Tidak dapat terhubung ke database Supabase saat ini.";
    }
  }

  return (
    <PosClient
      products={products}
      categories={categories}
      recentTransactions={recentTransactions}
      errorMessage={errorMessage}
      supabaseConfigured={supabaseConfigured}
    />
  );
}
