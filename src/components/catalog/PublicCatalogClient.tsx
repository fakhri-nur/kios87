"use client";

import { useMemo, useState } from "react";
import { PackageOpen, Search, UtensilsCrossed, X } from "lucide-react";
import { formatRupiah } from "@/lib/calculations";
import type { PublicCatalogProduct } from "@/types/database";

export interface CatalogCategoryOption {
  id: string;
  name: string;
  slug: string;
}

interface PublicCatalogClientProps {
  products: PublicCatalogProduct[];
  categories: CatalogCategoryOption[];
  errorMessage?: string | null;
  supabaseConfigured: boolean;
}

export function PublicCatalogClient({
  products,
  categories,
  errorMessage,
  supabaseConfigured,
}: PublicCatalogClientProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchCategory =
        selectedCategoryId === "all" ||
        product.category_id === selectedCategoryId;
      const matchQuery =
        !query ||
        product.name.toLowerCase().includes(query) ||
        (product.category_name?.toLowerCase().includes(query) ?? false) ||
        (product.description?.toLowerCase().includes(query) ?? false);
      return matchCategory && matchQuery;
    });
  }, [products, searchQuery, selectedCategoryId]);

  const hasActiveFilter =
    searchQuery.trim().length > 0 || selectedCategoryId !== "all";

  function handleResetFilter() {
    setSearchQuery("");
    setSelectedCategoryId("all");
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-5 md:py-6">
      {/* Banner bila Supabase belum dikonfigurasi */}
      {!supabaseConfigured && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Koneksi Supabase belum dikonfigurasi. Isi{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5">
            NEXT_PUBLIC_SUPABASE_URL
          </code>{" "}
          dan{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5">
            NEXT_PUBLIC_SUPABASE_ANON_KEY
          </code>{" "}
          di file <code className="rounded bg-amber-100 px-1 py-0.5">.env.local</code>{" "}
          untuk menampilkan katalog live.
        </div>
      )}

      {/* Banner error bila query gagal */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {/* Search */}
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari mie instan, telur, basreng, es cekek..."
          aria-label="Cari produk"
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            aria-label="Hapus pencarian"
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Filter Kategori */}
      <div
        className="mb-5 flex gap-2 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Filter kategori produk"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategoryId === "all"}
          onClick={() => setSelectedCategoryId("all")}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
            selectedCategoryId === "all"
              ? "bg-teal-700 text-white"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
          }`}
        >
          Semua
        </button>
        {categories.map((category) => {
          const active = selectedCategoryId === category.id;
          return (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategoryId(category.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-teal-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {category.name}
            </button>
          );
        })}
      </div>

      {/* Jumlah Produk */}
      {products.length > 0 && (
        <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
          <span>
            Menampilkan{" "}
            <strong className="font-semibold text-slate-700">
              {filteredProducts.length}
            </strong>{" "}
            produk tersedia
          </span>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilter}
              className="font-medium text-teal-700 hover:text-teal-800"
            >
              Reset filter
            </button>
          )}
        </div>
      )}

      {/* Grid Produk / Empty State */}
      {filteredProducts.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <PackageOpen className="h-6 w-6" />
          </div>
          {products.length === 0 ? (
            <>
              <h2 className="text-base font-semibold text-slate-900">
                Belum ada produk di katalog online
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Produk akan muncul otomatis di sini jika ditandai dijual,
                tersedia online, dan stok masih ada.
              </p>
            </>
          ) : (
            <>
              <h2 className="text-base font-semibold text-slate-900">
                Produk tidak ditemukan
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Coba kata kunci lain atau pilih kategori berbeda.
              </p>
              <button
                type="button"
                onClick={handleResetFilter}
                className="mt-4 inline-flex items-center rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
              >
                Tampilkan Semua Produk
              </button>
            </>
          )}
        </section>
      ) : (
        <section
          aria-label="Daftar produk katalog"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4"
        >
          {filteredProducts.map((product) => {
            const isLowStock = product.availability_status === "sisa_sedikit";
            return (
              <article
                key={product.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-sm"
              >
                {/* Gambar Produk */}
                <div className="relative aspect-square w-full bg-slate-100">
                  {product.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.image_url}
                      alt={product.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <PackageOpen className="h-10 w-10" />
                    </div>
                  )}

                  {/* Badge Status Ketersediaan (tanpa angka stok eksak) */}
                  <span
                    className={`absolute top-2 left-2 rounded-full px-2.5 py-0.5 text-[10px] font-semibold shadow-sm ${
                      isLowStock
                        ? "bg-amber-100 text-amber-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {isLowStock ? "Sisa sedikit" : "Tersedia"}
                  </span>

                  {product.type === "crafted" && (
                    <span
                      title="Produk Olahan"
                      className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-medium text-teal-800 shadow-sm backdrop-blur"
                    >
                      <UtensilsCrossed className="h-3 w-3" />
                      Olahan
                    </span>
                  )}
                </div>

                {/* Info Produk (tanpa HPP / avg_cost) */}
                <div className="flex flex-1 flex-col p-3">
                  {product.category_name && (
                    <p className="truncate text-[11px] font-medium text-slate-400">
                      {product.category_name}
                    </p>
                  )}
                  <h2 className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-slate-900">
                    {product.name}
                  </h2>
                  {product.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                      {product.description}
                    </p>
                  )}

                  <div className="mt-auto pt-3">
                    <p className="text-sm font-bold text-teal-800">
                      {formatRupiah(product.sell_price)}
                      <span className="ml-1 text-[11px] font-normal text-slate-500">
                        / {product.base_unit}
                      </span>
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
