import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/auth";
import { formatRupiah } from "@/lib/calculations";
import {
  formatQty,
  PRODUCT_TYPE_BADGE_CLASSES,
  PRODUCT_TYPE_LABELS,
} from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/server";
import { CraftedRecipePanel } from "@/components/admin/products/CraftedRecipePanel";
import { UnitConversionsPanel } from "@/components/admin/products/UnitConversionsPanel";
import type {
  Product,
  Recipe,
  RecipeOverhead,
  UnitConversion,
} from "@/types/database";

export const dynamic = "force-dynamic";

interface ProductDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { id } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Produk
        </Link>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          Supabase belum dikonfigurasi di file <code>.env.local</code>.
        </div>
      </div>
    );
  }

  const supabase = await createClient();

  const { data: productData, error: productError } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (productError || !productData) {
    notFound();
  }

  const product = productData as Product;

  if (product.type === "crafted") {
    const [allProductsRes, recipesRes, overheadsRes] = await Promise.all([
      supabase.from("products").select("*").order("name", { ascending: true }),
      supabase
        .from("recipes")
        .select("*")
        .eq("product_id", product.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("recipe_overheads")
        .select("*")
        .eq("product_id", product.id)
        .order("created_at", { ascending: true }),
    ]);

    const allProducts = (allProductsRes.data ?? []) as Product[];
    const recipes = (recipesRes.data ?? []) as Recipe[];
    const overheads = (overheadsRes.data ?? []) as RecipeOverhead[];

    return (
      <div className="space-y-5">
        <div>
          <Link
            href="/admin/products"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Daftar Produk
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
              {product.name}
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                PRODUCT_TYPE_BADGE_CLASSES[product.type]
              }`}
            >
              {PRODUCT_TYPE_LABELS[product.type]}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            HPP tersimpan saat ini:{" "}
            <strong className="text-slate-700">
              {formatRupiah(product.avg_cost)}
            </strong>{" "}
            / {product.base_unit} • Harga jual:{" "}
            <strong className="text-teal-800">
              {formatRupiah(product.sell_price)}
            </strong>{" "}
            / {product.base_unit} • Stok: {formatQty(product.stock_qty)}{" "}
            {product.base_unit}
          </p>
        </div>

        <CraftedRecipePanel
          product={product}
          allProducts={allProducts}
          recipes={recipes}
          overheads={overheads}
        />
      </div>
    );
  }

  const { data: conversionsData } = await supabase
    .from("unit_conversions")
    .select("*")
    .eq("product_id", product.id)
    .order("conversion_factor", { ascending: false });

  const conversions = (conversionsData ?? []) as UnitConversion[];

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/products"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Daftar Produk
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
            {product.name}
          </h1>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              PRODUCT_TYPE_BADGE_CLASSES[product.type]
            }`}
          >
            {PRODUCT_TYPE_LABELS[product.type]}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Stok saat ini:{" "}
          <strong className="text-slate-700">
            {formatQty(product.stock_qty)} {product.base_unit}
          </strong>{" "}
          • HPP rata-rata:{" "}
          <strong className="text-slate-700">
            {formatRupiah(product.avg_cost)}
          </strong>{" "}
          / {product.base_unit} • Harga jual:{" "}
          <strong className="text-teal-800">
            {formatRupiah(product.sell_price)}
          </strong>{" "}
          / {product.base_unit}
        </p>
      </div>

      <UnitConversionsPanel product={product} conversions={conversions} />
    </div>
  );
}
