"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ChefHat,
  Edit3,
  FolderPlus,
  Loader2,
  Package,
  Plus,
  Scale,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { formatRupiah } from "@/lib/calculations";
import {
  formatQty,
  PRODUCT_TYPE_BADGE_CLASSES,
  PRODUCT_TYPE_LABELS,
} from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/client";
import { CategoryModal } from "@/components/admin/products/CategoryModal";
import { ProductFormModal } from "@/components/admin/products/ProductFormModal";
import type { Category, Product, ProductType } from "@/types/database";

interface ProductsManagerClientProps {
  products: Product[];
  categories: Category[];
  errorMessage?: string | null;
  supabaseConfigured: boolean;
}

export function ProductsManagerClient({
  products,
  categories,
  errorMessage,
  supabaseConfigured,
}: ProductsManagerClientProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<"all" | ProductType>("all");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");

  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, cat.name);
    }
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchType = selectedType === "all" || p.type === selectedType;
      const matchCat =
        selectedCategoryId === "all" || p.category_id === selectedCategoryId;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.sku?.toLowerCase().includes(q) ?? false);
      return matchType && matchCat && matchSearch;
    });
  }, [products, searchQuery, selectedType, selectedCategoryId]);

  function openAddModal() {
    setEditingProduct(null);
    setIsProductModalOpen(true);
  }

  function openEditModal(product: Product) {
    setEditingProduct(product);
    setIsProductModalOpen(true);
  }

  async function handleDeleteProduct(product: Product) {
    const confirmed = window.confirm(
      `Hapus produk "${product.name}"? Produk yang sudah dipakai di resep/transaksi tidak dapat dihapus.`,
    );
    if (!confirmed) return;

    setActionError(null);
    setDeletingId(product.id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", product.id);
      if (error) {
        if (error.code === "23503") {
          setActionError(
            `Produk "${product.name}" tidak dapat dihapus karena masih digunakan di resep atau histori transaksi.`,
          );
        } else {
          setActionError(`Gagal menghapus produk: ${error.message}`);
        }
        return;
      }
      router.refresh();
    } catch {
      setActionError("Terjadi gangguan koneksi saat menghapus produk.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
            Produk &amp; Resep
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Kelola barang jadi, bahan baku, konversi satuan kulakan, dan resep
            produk olahan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCategoryModalOpen(true)}
            disabled={!supabaseConfigured}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <FolderPlus className="h-4 w-4 text-slate-500" />
            Kategori
          </button>
          <button
            type="button"
            onClick={openAddModal}
            disabled={!supabaseConfigured}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Tambah Produk
          </button>
        </div>
      </div>

      {/* Banners */}
      {!supabaseConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Supabase belum dikonfigurasi. Isi{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5">
            NEXT_PUBLIC_SUPABASE_URL
          </code>{" "}
          dan{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5">
            NEXT_PUBLIC_SUPABASE_ANON_KEY
          </code>{" "}
          di file <code className="rounded bg-amber-100 px-1 py-0.5">.env.local</code>.
        </div>
      )}

      {(errorMessage || actionError) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError ?? errorMessage}</span>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama produk atau SKU..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-8 pl-9 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <select
          value={selectedType}
          onChange={(e) =>
            setSelectedType(e.target.value as "all" | ProductType)
          }
          aria-label="Filter tipe produk"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none sm:col-span-3"
        >
          <option value="all">Semua Tipe</option>
          <option value="ready">Barang Jadi (ready)</option>
          <option value="raw">Bahan Baku (raw)</option>
          <option value="crafted">Produk Olahan (crafted)</option>
        </select>

        <select
          value={selectedCategoryId}
          onChange={(e) => setSelectedCategoryId(e.target.value)}
          aria-label="Filter kategori produk"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none sm:col-span-3"
        >
          <option value="all">Semua Kategori</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Empty State */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Package className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            {products.length === 0
              ? "Belum ada produk"
              : "Tidak ada produk yang cocok"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {products.length === 0
              ? "Mulai dengan menambahkan barang jadi, bahan baku, atau produk olahan warung Anda."
              : "Ubah kata kunci pencarian atau filter tipe/kategori di atas."}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {filteredProducts.map((product) => {
              const isLow =
                product.min_stock_qty > 0 &&
                product.stock_qty <= product.min_stock_qty;
              const categoryName = product.category_id
                ? categoryNameById.get(product.category_id)
                : null;

              return (
                <article
                  key={product.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            PRODUCT_TYPE_BADGE_CLASSES[product.type]
                          }`}
                        >
                          {PRODUCT_TYPE_LABELS[product.type]}
                        </span>
                        {!product.is_active && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            Nonaktif
                          </span>
                        )}
                        {product.is_available_online && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                            Online
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1.5 truncate text-sm font-bold text-slate-900">
                        {product.name}
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        {categoryName ?? "Tanpa kategori"}
                        {product.sku ? ` • ${product.sku}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                    <div>
                      <p className="text-[10px] text-slate-500">Stok</p>
                      <p
                        className={`text-xs font-bold ${
                          isLow ? "text-amber-700" : "text-slate-900"
                        }`}
                      >
                        {formatQty(product.stock_qty)} {product.base_unit}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">HPP</p>
                      <p className="text-xs font-bold text-slate-700">
                        {formatRupiah(product.avg_cost)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Harga Jual</p>
                      <p className="text-xs font-bold text-teal-800">
                        {formatRupiah(product.sell_price)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      {product.type === "crafted" ? (
                        <>
                          <ChefHat className="h-3.5 w-3.5" />
                          Resep &amp; HPP
                        </>
                      ) : (
                        <>
                          <Scale className="h-3.5 w-3.5" />
                          Konversi Satuan
                        </>
                      )}
                    </Link>
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProduct(product)}
                      disabled={deletingId === product.id}
                      className="inline-flex items-center justify-center rounded-xl border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      {deletingId === product.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Produk</th>
                    <th className="px-4 py-3">Tipe</th>
                    <th className="px-4 py-3 text-right">Stok</th>
                    <th className="px-4 py-3 text-right">HPP</th>
                    <th className="px-4 py-3 text-right">Harga Jual</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((product) => {
                    const isLow =
                      product.min_stock_qty > 0 &&
                      product.stock_qty <= product.min_stock_qty;
                    const categoryName = product.category_id
                      ? categoryNameById.get(product.category_id)
                      : null;

                    return (
                      <tr key={product.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {product.name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {categoryName ?? "Tanpa kategori"}
                            {product.sku ? ` • ${product.sku}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              PRODUCT_TYPE_BADGE_CLASSES[product.type]
                            }`}
                          >
                            {PRODUCT_TYPE_LABELS[product.type]}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-medium ${
                            isLow ? "text-amber-700" : "text-slate-900"
                          }`}
                        >
                          {formatQty(product.stock_qty)} {product.base_unit}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {formatRupiah(product.avg_cost)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-teal-800">
                          {formatRupiah(product.sell_price)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {product.is_active ? (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                                Aktif
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                                Nonaktif
                              </span>
                            )}
                            {product.is_available_online && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                Online
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <Link
                              href={`/admin/products/${product.id}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                            >
                              {product.type === "crafted" ? (
                                <>
                                  <ChefHat className="h-3.5 w-3.5" />
                                  Resep
                                </>
                              ) : (
                                <>
                                  <Scale className="h-3.5 w-3.5" />
                                  Satuan
                                </>
                              )}
                            </Link>
                            <button
                              type="button"
                              onClick={() => openEditModal(product)}
                              aria-label={`Edit ${product.name}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(product)}
                              disabled={deletingId === product.id}
                              aria-label={`Hapus ${product.name}`}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                            >
                              {deletingId === product.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Modals */}
      <ProductFormModal
        isOpen={isProductModalOpen}
        editingProduct={editingProduct}
        categories={categories}
        onClose={() => setIsProductModalOpen(false)}
        onSaved={() => router.refresh()}
      />

      <CategoryModal
        isOpen={isCategoryModalOpen}
        categories={categories}
        onClose={() => setIsCategoryModalOpen(false)}
        onChanged={() => router.refresh()}
      />
    </div>
  );
}
