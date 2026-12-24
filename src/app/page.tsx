import Link from "next/link";
import { Lock, Store } from "lucide-react";
import {
  PublicCatalogClient,
  type CatalogCategoryOption,
} from "@/components/catalog/PublicCatalogClient";
import { isSupabaseConfigured } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Category, PublicCatalogProduct } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function PublicCatalogPage() {
  const supabaseConfigured = isSupabaseConfigured();
  let products: PublicCatalogProduct[] = [];
  let categories: CatalogCategoryOption[] = [];
  let errorMessage: string | null = null;

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();

      const [productsResult, categoriesResult] = await Promise.all([
        supabase
          .from("public_catalog_products")
          .select(
            "id, category_id, category_name, category_slug, sku, name, type, description, image_url, base_unit, sell_price, availability_status, updated_at",
          )
          .order("name", { ascending: true }),
        supabase
          .from("categories")
          .select("id, name, slug, sort_order")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
      ]);

      if (productsResult.error) {
        errorMessage =
          "Gagal memuat daftar produk dari server. Pastikan schema.sql sudah dijalankan di Supabase.";
      } else {
        products = (productsResult.data ?? []) as PublicCatalogProduct[];
      }

      if (!categoriesResult.error) {
        const categoryRows = (categoriesResult.data ?? []) as Array<
          Pick<Category, "id" | "name" | "slug" | "sort_order">
        >;
        categories = categoryRows.map((cat) => ({
          id: cat.id,
          name: cat.name,
          slug: cat.slug,
        }));
      }
    } catch {
      errorMessage =
        "Tidak dapat terhubung ke katalog Supabase saat ini. Coba muat ulang halaman.";
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header Publik */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight text-slate-900">
                Kios87
              </h1>
              <p className="text-xs text-slate-500">Katalog Warung Rumahan</p>
            </div>
          </div>

          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            Admin
          </Link>
        </div>
      </header>

      <PublicCatalogClient
        products={products}
        categories={categories}
        errorMessage={errorMessage}
        supabaseConfigured={supabaseConfigured}
      />
    </div>
  );
}
