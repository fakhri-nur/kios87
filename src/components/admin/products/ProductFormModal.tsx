"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { COMMON_BASE_UNITS, PRODUCT_TYPE_LABELS } from "@/lib/product-helpers";
import type { Category, Product, ProductType } from "@/types/database";

interface ProductFormModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}

export function ProductFormModal({
  isOpen,
  editingProduct,
  categories,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [type, setType] = useState<ProductType>("ready");
  const [baseUnit, setBaseUnit] = useState("pcs");
  const [stockQty, setStockQty] = useState("0");
  const [minStockQty, setMinStockQty] = useState("0");
  const [avgCost, setAvgCost] = useState("0");
  const [sellPrice, setSellPrice] = useState("0");
  const [recipeYieldQty, setRecipeYieldQty] = useState("1");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [isForSale, setIsForSale] = useState(true);
  const [isAvailableOnline, setIsAvailableOnline] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    if (editingProduct) {
      setName(editingProduct.name);
      setSku(editingProduct.sku ?? "");
      setCategoryId(editingProduct.category_id ?? "");
      setType(editingProduct.type);
      setBaseUnit(editingProduct.base_unit);
      setStockQty(String(editingProduct.stock_qty));
      setMinStockQty(String(editingProduct.min_stock_qty));
      setAvgCost(String(editingProduct.avg_cost));
      setSellPrice(String(editingProduct.sell_price));
      setRecipeYieldQty(String(editingProduct.recipe_yield_qty));
      setDescription(editingProduct.description ?? "");
      setImageUrl(editingProduct.image_url ?? "");
      setIsForSale(editingProduct.is_for_sale);
      setIsAvailableOnline(editingProduct.is_available_online);
      setIsActive(editingProduct.is_active);
    } else {
      setName("");
      setSku("");
      setCategoryId("");
      setType("ready");
      setBaseUnit("pcs");
      setStockQty("0");
      setMinStockQty("5");
      setAvgCost("0");
      setSellPrice("0");
      setRecipeYieldQty("1");
      setDescription("");
      setImageUrl("");
      setIsForSale(true);
      setIsAvailableOnline(false);
      setIsActive(true);
    }
  }, [isOpen, editingProduct]);

  if (!isOpen) return null;

  function handleTypeChange(nextType: ProductType) {
    setType(nextType);
    if (nextType === "raw" && !editingProduct) {
      setIsForSale(false);
      setIsAvailableOnline(false);
    } else if (nextType === "crafted" && !editingProduct) {
      setBaseUnit("porsi");
      setIsForSale(true);
    }
  }

  function handleForSaleChange(checked: boolean) {
    setIsForSale(checked);
    if (!checked) {
      setIsAvailableOnline(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedUnit = baseUnit.trim();
    const parsedStock = Number(stockQty);
    const parsedMinStock = Number(minStockQty);
    const parsedAvgCost = Number(avgCost);
    const parsedSellPrice = Number(sellPrice);
    const parsedYield = Number(recipeYieldQty);

    if (!trimmedName) {
      setErrorMessage("Nama produk wajib diisi.");
      return;
    }
    if (!trimmedUnit) {
      setErrorMessage("Satuan dasar (base unit) wajib diisi.");
      return;
    }
    if (!Number.isFinite(parsedStock) || parsedStock < 0) {
      setErrorMessage("Stok tidak boleh negatif.");
      return;
    }
    if (!Number.isFinite(parsedMinStock) || parsedMinStock < 0) {
      setErrorMessage("Batas stok menipis tidak boleh negatif.");
      return;
    }
    if (!Number.isFinite(parsedAvgCost) || parsedAvgCost < 0) {
      setErrorMessage("HPP rata-rata tidak boleh negatif.");
      return;
    }
    if (!Number.isFinite(parsedSellPrice) || parsedSellPrice < 0) {
      setErrorMessage("Harga jual tidak boleh negatif.");
      return;
    }
    if (type === "crafted" && (!Number.isFinite(parsedYield) || parsedYield <= 0)) {
      setErrorMessage("Hasil porsi per batch resep harus lebih besar dari 0.");
      return;
    }

    const payload = {
      name: trimmedName,
      sku: sku.trim() || null,
      category_id: categoryId || null,
      type,
      base_unit: trimmedUnit,
      stock_qty: parsedStock,
      min_stock_qty: parsedMinStock,
      avg_cost: parsedAvgCost,
      sell_price: parsedSellPrice,
      recipe_yield_qty: type === "crafted" ? parsedYield : 1,
      description: description.trim() || null,
      image_url: imageUrl.trim() || null,
      is_for_sale: isForSale,
      is_available_online: isForSale ? isAvailableOnline : false,
      is_active: isActive,
    };

    setIsSaving(true);
    try {
      const supabase = createClient();
      const productsTable = supabase.from("products") as unknown as {
        insert: (values: typeof payload) => Promise<{
          error: { message: string; code?: string } | null;
        }>;
        update: (values: typeof payload) => {
          eq: (
            col: string,
            val: string,
          ) => Promise<{ error: { message: string; code?: string } | null }>;
        };
      };

      const { error } = editingProduct
        ? await productsTable.update(payload).eq("id", editingProduct.id)
        : await productsTable.insert(payload);

      if (error) {
        if (error.code === "23505") {
          setErrorMessage("SKU tersebut sudah digunakan produk lain.");
        } else {
          setErrorMessage(`Gagal menyimpan produk: ${error.message}`);
        }
        return;
      }

      onSaved();
      onClose();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menyimpan produk.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2
            id="product-modal-title"
            className="text-base font-bold text-slate-900"
          >
            {editingProduct ? "Edit Produk" : "Tambah Produk Baru"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form produk"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5">
          <div className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Nama & SKU */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Produk <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Indomie Goreng / Basreng Goreng"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  SKU (Opsional)
                </label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="MIE-01"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
            </div>

            {/* Tipe & Kategori */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tipe Produk <span className="text-red-500">*</span>
                </label>
                <select
                  value={type}
                  onChange={(e) => handleTypeChange(e.target.value as ProductType)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                >
                  {(["ready", "raw", "crafted"] as ProductType[]).map((t) => (
                    <option key={t} value={t}>
                      {PRODUCT_TYPE_LABELS[t]} ({t})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Kategori
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                >
                  <option value="">Tanpa kategori</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Satuan Dasar, Stok & Min Stok */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Satuan Dasar <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  list="base-unit-suggestions"
                  value={baseUnit}
                  onChange={(e) => setBaseUnit(e.target.value)}
                  placeholder="pcs"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
                <datalist id="base-unit-suggestions">
                  {COMMON_BASE_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Stok ({baseUnit || "unit"})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Batas Menipis
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={minStockQty}
                  onChange={(e) => setMinStockQty(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
            </div>

            {/* HPP & Harga Jual */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  HPP Rata-rata (Rp / {baseUnit || "unit"})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={avgCost}
                  onChange={(e) => setAvgCost(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Harga Jual (Rp / {baseUnit || "unit"})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
            </div>

            {/* Yield Resep khusus produk crafted */}
            {type === "crafted" && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                <label className="mb-1 block text-xs font-medium text-teal-900">
                  Hasil Porsi per 1 Batch Resep
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={recipeYieldQty}
                  onChange={(e) => setRecipeYieldQty(e.target.value)}
                  className="w-full rounded-xl border border-teal-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-teal-800">
                  Setelah produk disimpan, atur bahan baku &amp; biaya overhead
                  di halaman <strong>Resep &amp; HPP</strong>.
                </p>
              </div>
            )}

            {/* URL Foto & Deskripsi */}
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  URL Foto Produk (Opsional)
                </label>
                <input
                  type="url"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Keterangan singkat yang tampil di katalog online..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                />
              </div>
            </div>

            {/* Flag Visibilitas */}
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isForSale}
                  onChange={(e) => handleForSaleChange(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Dijual di Kasir
              </label>
              <label
                className={`flex items-center gap-2 text-xs font-medium ${
                  isForSale
                    ? "cursor-pointer text-slate-700"
                    : "cursor-not-allowed text-slate-400"
                }`}
              >
                <input
                  type="checkbox"
                  checked={isAvailableOnline}
                  disabled={!isForSale}
                  onChange={(e) => setIsAvailableOnline(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 disabled:opacity-50"
                />
                Tampil Online
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Produk Aktif
              </label>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingProduct ? "Simpan Perubahan" : "Simpan Produk"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
