"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ChefHat,
  Flame,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { calculateCraftedUnitCost, formatRupiah } from "@/lib/calculations";
import { formatQty, PRODUCT_TYPE_LABELS } from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/client";
import type { Product, Recipe, RecipeOverhead } from "@/types/database";

interface CraftedRecipePanelProps {
  product: Product;
  allProducts: Product[];
  recipes: Recipe[];
  overheads: RecipeOverhead[];
}

export function CraftedRecipePanel({
  product,
  allProducts,
  recipes,
  overheads,
}: CraftedRecipePanelProps) {
  const router = useRouter();
  const [yieldQty, setYieldQty] = useState(String(product.recipe_yield_qty || 1));
  const [selectedIngredientId, setSelectedIngredientId] = useState("");
  const [ingredientQty, setIngredientQty] = useState("");
  const [overheadName, setOverheadName] = useState("");
  const [overheadAmount, setOverheadAmount] = useState("");

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const ingredientCandidates = useMemo(
    () =>
      allProducts
        .filter((p) => p.id !== product.id && p.is_active)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allProducts, product.id],
  );

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of allProducts) {
      map.set(p.id, p);
    }
    return map;
  }, [allProducts]);

  const parsedYield = Number(yieldQty);
  const safeYield = Number.isFinite(parsedYield) && parsedYield > 0 ? parsedYield : 1;

  const costPreview = useMemo(() => {
    return calculateCraftedUnitCost({
      ingredients: recipes.map((r) => {
        const ing = productById.get(r.ingredient_product_id);
        return {
          qtyUsed: r.qty_used,
          unitCost: ing?.avg_cost ?? 0,
        };
      }),
      overheads: overheads.map((o) => ({
        costAmount: o.cost_amount,
      })),
      yieldQty: safeYield,
    });
  }, [recipes, overheads, productById, safeYield]);

  const grossMarginAmount = product.sell_price - costPreview.unitCost;
  const grossMarginPercent =
    product.sell_price > 0
      ? Math.round((grossMarginAmount / product.sell_price) * 100)
      : 0;

  async function handleSaveYield() {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!Number.isFinite(parsedYield) || parsedYield <= 0) {
      setErrorMessage("Jumlah hasil porsi per batch harus lebih besar dari 0.");
      return;
    }

    setBusyKey("yield");
    try {
      const supabase = createClient();
      const { error } = await (supabase.from("products") as unknown as {
        update: (values: { recipe_yield_qty: number }) => {
          eq: (
            col: string,
            val: string,
          ) => Promise<{ error: { message: string } | null }>;
        };
      })
        .update({ recipe_yield_qty: parsedYield })
        .eq("id", product.id);

      if (error) {
        setErrorMessage(`Gagal memperbarui hasil porsi: ${error.message}`);
        return;
      }

      setSuccessMessage("Jumlah hasil porsi per batch berhasil disimpan.");
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menyimpan hasil porsi.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const qty = Number(ingredientQty);
    if (!selectedIngredientId) {
      setErrorMessage("Pilih bahan baku terlebih dahulu.");
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMessage("Takaran bahan harus lebih besar dari 0.");
      return;
    }

    setBusyKey("add-ingredient");
    try {
      const supabase = createClient();
      const { error } = await (supabase.from("recipes") as unknown as {
        insert: (values: {
          product_id: string;
          ingredient_product_id: string;
          qty_used: number;
        }) => Promise<{ error: { message: string; code?: string } | null }>;
      }).insert({
        product_id: product.id,
        ingredient_product_id: selectedIngredientId,
        qty_used: qty,
      });

      if (error) {
        if (error.code === "23505") {
          setErrorMessage("Bahan baku tersebut sudah ada di dalam resep.");
        } else {
          setErrorMessage(`Gagal menambah bahan: ${error.message}`);
        }
        return;
      }

      setSelectedIngredientId("");
      setIngredientQty("");
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menambah bahan baku.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteIngredient(id: string) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyKey(`del-ing-${id}`);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("recipes").delete().eq("id", id);
      if (error) {
        setErrorMessage(`Gagal menghapus bahan: ${error.message}`);
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menghapus bahan.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddOverhead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedName = overheadName.trim();
    const amount = Number(overheadAmount);

    if (!trimmedName) {
      setErrorMessage("Nama biaya overhead wajib diisi (misal: Gas LPG).");
      return;
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setErrorMessage("Nominal overhead tidak boleh negatif.");
      return;
    }

    setBusyKey("add-overhead");
    try {
      const supabase = createClient();
      const { error } = await (
        supabase.from("recipe_overheads") as unknown as {
          insert: (values: {
            product_id: string;
            name: string;
            cost_amount: number;
          }) => Promise<{ error: { message: string } | null }>;
        }
      ).insert({
        product_id: product.id,
        name: trimmedName,
        cost_amount: amount,
      });

      if (error) {
        setErrorMessage(`Gagal menambah overhead: ${error.message}`);
        return;
      }

      setOverheadName("");
      setOverheadAmount("");
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menambah overhead.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteOverhead(id: string) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyKey(`del-ov-${id}`);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("recipe_overheads")
        .delete()
        .eq("id", id);
      if (error) {
        setErrorMessage(`Gagal menghapus overhead: ${error.message}`);
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menghapus overhead.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleApplyHpp() {
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyKey("apply-hpp");
    try {
      const supabase = createClient();
      const { error } = await (supabase.from("products") as unknown as {
        update: (values: { avg_cost: number; recipe_yield_qty: number }) => {
          eq: (
            col: string,
            val: string,
          ) => Promise<{ error: { message: string } | null }>;
        };
      })
        .update({
          avg_cost: costPreview.unitCost,
          recipe_yield_qty: safeYield,
        })
        .eq("id", product.id);

      if (error) {
        setErrorMessage(`Gagal menerapkan HPP: ${error.message}`);
        return;
      }

      setSuccessMessage(
        `HPP produk berhasil diperbarui menjadi ${formatRupiah(costPreview.unitCost)} / ${product.base_unit}.`,
      );
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat memperbarui HPP.");
    } finally {
      setBusyKey(null);
    }
  }

  const selectedIngredient = selectedIngredientId
    ? productById.get(selectedIngredientId)
    : undefined;

  return (
    <div className="space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Preview Kalkulasi HPP (Live dari calculateCraftedUnitCost) */}
      <section className="rounded-2xl border border-teal-200 bg-teal-50/70 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-teal-950">
                Preview HPP per {product.base_unit}
              </h2>
              <p className="text-[11px] text-teal-800">
                Rumus: (Total Bahan + Total Overhead) ÷ Hasil Porsi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleApplyHpp}
            disabled={busyKey === "apply-hpp"}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {busyKey === "apply-hpp" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            Terapkan sebagai HPP Produk
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">Total Bahan</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {formatRupiah(costPreview.totalIngredientCost)}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">Total Overhead</p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              {formatRupiah(costPreview.totalOverheadCost)}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">
              HPP / {product.base_unit}
            </p>
            <p className="mt-0.5 text-base font-extrabold text-teal-800">
              {formatRupiah(costPreview.unitCost)}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3">
            <p className="text-[11px] text-slate-500">Est. Laba Kotor</p>
            <p
              className={`mt-0.5 text-sm font-bold ${
                grossMarginAmount >= 0 ? "text-emerald-700" : "text-red-600"
              }`}
            >
              {formatRupiah(grossMarginAmount)}{" "}
              <span className="text-[11px] font-medium">
                ({grossMarginPercent}%)
              </span>
            </p>
          </div>
        </div>

        {/* Input Yield Porsi per Batch */}
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-teal-200/70 pt-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-teal-900">
              Jumlah Hasil ({product.base_unit}) per 1 Batch Resep
            </label>
            <input
              type="number"
              min="0.01"
              step="any"
              value={yieldQty}
              onChange={(e) => setYieldQty(e.target.value)}
              className="w-40 rounded-xl border border-teal-200 bg-white px-3 py-1.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleSaveYield}
            disabled={busyKey === "yield"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
          >
            {busyKey === "yield" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            Simpan Porsi
          </button>
        </div>
      </section>

      {/* Bahan Baku (recipes) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Bahan Baku Resep
            </h2>
            <p className="text-xs text-slate-500">
              Pilih bahan dari daftar produk dan takaran pemakaian per 1 batch.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddIngredient}
          className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-12"
        >
          <div className="sm:col-span-6">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Bahan Baku
            </label>
            <select
              value={selectedIngredientId}
              onChange={(e) => setSelectedIngredientId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            >
              <option value="">-- Pilih bahan baku --</option>
              {ingredientCandidates.map((cand) => (
                <option key={cand.id} value={cand.id}>
                  {cand.name} ({PRODUCT_TYPE_LABELS[cand.type]}) •{" "}
                  {formatRupiah(cand.avg_cost)}/{cand.base_unit}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Takaran ({selectedIngredient?.base_unit ?? "unit"})
            </label>
            <input
              type="number"
              min="0.0001"
              step="any"
              value={ingredientQty}
              onChange={(e) => setIngredientQty(e.target.value)}
              placeholder="Contoh: 250"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
          </div>

          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={busyKey === "add-ingredient"}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {busyKey === "add-ingredient" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Tambah
            </button>
          </div>
        </form>

        {recipes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
            Belum ada bahan baku pada resep ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {recipes.map((recipe) => {
              const ing = productById.get(recipe.ingredient_product_id);
              const lineCost = (ing?.avg_cost ?? 0) * recipe.qty_used;
              return (
                <div
                  key={recipe.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {ing?.name ?? "Bahan tidak ditemukan"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatQty(recipe.qty_used)} {ing?.base_unit ?? "unit"} ×{" "}
                      {formatRupiah(ing?.avg_cost ?? 0)} ={" "}
                      <strong className="text-slate-700">
                        {formatRupiah(lineCost)}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteIngredient(recipe.id)}
                    disabled={busyKey === `del-ing-${recipe.id}`}
                    aria-label="Hapus bahan baku"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    {busyKey === `del-ing-${recipe.id}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Biaya Overhead (recipe_overheads) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
            <Flame className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Biaya Overhead per Batch
            </h2>
            <p className="text-xs text-slate-500">
              Contoh: gas LPG, minyak goreng, plastik kemasan, bumbu pelengkap.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddOverhead}
          className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-12"
        >
          <div className="sm:col-span-6">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nama Biaya
            </label>
            <input
              type="text"
              value={overheadName}
              onChange={(e) => setOverheadName(e.target.value)}
              placeholder="Contoh: Gas LPG & Minyak Goreng"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Biaya (Rp)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={overheadAmount}
              onChange={(e) => setOverheadAmount(e.target.value)}
              placeholder="Contoh: 2500"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
          </div>

          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={busyKey === "add-overhead"}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {busyKey === "add-overhead" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Tambah
            </button>
          </div>
        </form>

        {overheads.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
            Belum ada biaya overhead untuk resep ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {overheads.map((ov) => (
              <div
                key={ov.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {ov.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatRupiah(ov.cost_amount)} per batch
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteOverhead(ov.id)}
                  disabled={busyKey === `del-ov-${ov.id}`}
                  aria-label={`Hapus biaya ${ov.name}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  {busyKey === `del-ov-${ov.id}` ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
