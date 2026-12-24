"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  History,
  Loader2,
  Truck,
} from "lucide-react";
import {
  calculateRestockAverageCost,
  formatRupiah,
} from "@/lib/calculations";
import {
  formatQty,
  PRODUCT_TYPE_BADGE_CLASSES,
  PRODUCT_TYPE_LABELS,
} from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/client";
import type { Product, RestockLog, UnitConversion } from "@/types/database";

interface RestockClientProps {
  products: Product[];
  conversions: UnitConversion[];
  logs: RestockLog[];
  errorMessage?: string | null;
  supabaseConfigured: boolean;
  restockLogsAvailable: boolean;
}

const BASE_UNIT_OPTION = "__base__";

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function RestockClient({
  products,
  conversions,
  logs,
  errorMessage,
  supabaseConfigured,
  restockLogsAvailable,
}: RestockClientProps) {
  const router = useRouter();
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [selectedUnitKey, setSelectedUnitKey] =
    useState<string>(BASE_UNIT_OPTION);
  const [purchaseQty, setPurchaseQty] = useState("1");
  const [totalPrice, setTotalPrice] = useState("");
  const [notes, setNotes] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const selectedProduct = selectedProductId
    ? productById.get(selectedProductId)
    : undefined;

  const productConversions = useMemo(() => {
    if (!selectedProductId) return [];
    return conversions.filter((c) => c.product_id === selectedProductId);
  }, [conversions, selectedProductId]);

  const activeConversion = useMemo(() => {
    if (selectedUnitKey === BASE_UNIT_OPTION) return null;
    return productConversions.find((c) => c.id === selectedUnitKey) ?? null;
  }, [productConversions, selectedUnitKey]);

  const unitName = activeConversion
    ? activeConversion.unit_name
    : selectedProduct?.base_unit ?? "unit";
  const conversionFactor = activeConversion
    ? activeConversion.conversion_factor
    : 1;

  function handleSelectProduct(nextProductId: string) {
    setSelectedProductId(nextProductId);
    setFormError(null);
    setSuccessMessage(null);

    const defaultConv = conversions.find(
      (c) => c.product_id === nextProductId && c.is_default_purchase,
    );
    setSelectedUnitKey(defaultConv ? defaultConv.id : BASE_UNIT_OPTION);
    setPurchaseQty("1");
    setTotalPrice(
      defaultConv?.last_buy_price != null
        ? String(defaultConv.last_buy_price)
        : "",
    );
  }

  function handleSelectUnit(nextKey: string) {
    setSelectedUnitKey(nextKey);
    if (nextKey !== BASE_UNIT_OPTION) {
      const conv = productConversions.find((c) => c.id === nextKey);
      const qtyNum = Number(purchaseQty);
      if (conv?.last_buy_price != null && Number.isFinite(qtyNum) && qtyNum > 0) {
        setTotalPrice(String(Math.round(conv.last_buy_price * qtyNum)));
      }
    }
  }

  const parsedQty = Number(purchaseQty);
  const parsedTotalPrice = Number(totalPrice);

  const preview = useMemo(() => {
    if (!selectedProduct) return null;
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) return null;
    if (
      totalPrice.trim() === "" ||
      !Number.isFinite(parsedTotalPrice) ||
      parsedTotalPrice < 0
    ) {
      return null;
    }

    try {
      return calculateRestockAverageCost({
        currentStockQty: selectedProduct.stock_qty,
        currentAvgCost: selectedProduct.avg_cost,
        purchaseQty: parsedQty,
        conversionFactor,
        purchaseTotalPrice: parsedTotalPrice,
      });
    } catch {
      return null;
    }
  }, [
    selectedProduct,
    parsedQty,
    parsedTotalPrice,
    totalPrice,
    conversionFactor,
  ]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    if (!supabaseConfigured) {
      setFormError("Supabase belum dikonfigurasi di file .env.local.");
      return;
    }
    if (!selectedProduct) {
      setFormError("Pilih produk yang ingin dikulak terlebih dahulu.");
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setFormError("Jumlah unit beli harus lebih besar dari 0.");
      return;
    }
    if (
      totalPrice.trim() === "" ||
      !Number.isFinite(parsedTotalPrice) ||
      parsedTotalPrice < 0
    ) {
      setFormError("Total harga nota wajib diisi dan tidak boleh negatif.");
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createClient();
      const { error } = await (
        supabase.rpc as unknown as (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{ error: { message: string } | null }>
      )("process_restock", {
        p_product_id: selectedProduct.id,
        p_unit_conversion_id: activeConversion?.id ?? null,
        p_unit_name: unitName,
        p_purchase_qty: parsedQty,
        p_conversion_factor: conversionFactor,
        p_purchase_total_price: parsedTotalPrice,
        p_notes: notes.trim() || null,
      });

      if (error) {
        setFormError(
          `Gagal menyimpan kulakan: ${error.message} (Pastikan schema_fase3.sql sudah dijalankan di Supabase.)`,
        );
        return;
      }

      const resultPreview = preview;
      setSuccessMessage(
        resultPreview
          ? `Kulakan ${selectedProduct.name} berhasil! Stok bertambah +${formatQty(resultPreview.addedBaseQty)} ${selectedProduct.base_unit}, HPP baru ${formatRupiah(resultPreview.newAvgCost)} / ${selectedProduct.base_unit}.`
          : `Kulakan ${selectedProduct.name} berhasil disimpan.`,
      );
      setPurchaseQty("1");
      setTotalPrice("");
      setNotes("");
      router.refresh();
    } catch {
      setFormError("Terjadi gangguan koneksi saat menyimpan kulakan.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
          Kulakan (Restock)
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Input belanja stok dalam satuan besar maupun satuan dasar. Stok dan
          HPP rata-rata (average cost) diperbarui otomatis.
        </p>
      </div>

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
          di <code>.env.local</code>.
        </div>
      )}

      {supabaseConfigured && !restockLogsAvailable && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Tabel <code>restock_logs</code> / RPC <code>process_restock</code>{" "}
          belum ditemukan. Jalankan file{" "}
          <strong className="font-semibold">schema_fase3.sql</strong> di
          Supabase SQL Editor agar kulakan atomik dan riwayat aktif.
        </div>
      )}

      {(errorMessage || formError) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError ?? errorMessage}</span>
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

      {/* Grid Form + Live Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Form Input Kulakan
              </h2>
              <p className="text-xs text-slate-500">
                Pilih produk dan satuan beli sesuai nota supplier/agen.
              </p>
            </div>
          </div>

          {/* Pilih Produk */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Produk <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => handleSelectProduct(e.target.value)}
              disabled={!supabaseConfigured || isSaving}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none disabled:bg-slate-50"
            >
              <option value="">-- Pilih produk --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({PRODUCT_TYPE_LABELS[p.type]}) — Stok:{" "}
                  {formatQty(p.stock_qty)} {p.base_unit}
                </option>
              ))}
            </select>
          </div>

          {selectedProduct && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  PRODUCT_TYPE_BADGE_CLASSES[selectedProduct.type]
                }`}
              >
                {PRODUCT_TYPE_LABELS[selectedProduct.type]}
              </span>
              <span>
                Stok saat ini:{" "}
                <strong className="text-slate-900">
                  {formatQty(selectedProduct.stock_qty)}{" "}
                  {selectedProduct.base_unit}
                </strong>
              </span>
              <span>•</span>
              <span>
                HPP lama:{" "}
                <strong className="text-slate-900">
                  {formatRupiah(selectedProduct.avg_cost)}
                </strong>{" "}
                / {selectedProduct.base_unit}
              </span>
            </div>
          )}

          {/* Satuan & Jumlah Beli */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Satuan Kulakan
              </label>
              <select
                value={selectedUnitKey}
                onChange={(e) => handleSelectUnit(e.target.value)}
                disabled={!selectedProduct || isSaving}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none disabled:bg-slate-50"
              >
                <option value={BASE_UNIT_OPTION}>
                  {selectedProduct?.base_unit ?? "base_unit"} (× 1)
                </option>
                {productConversions.map((conv) => (
                  <option key={conv.id} value={conv.id}>
                    {conv.unit_name} (1 {conv.unit_name} ={" "}
                    {formatQty(conv.conversion_factor)}{" "}
                    {selectedProduct?.base_unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Jumlah Unit Beli ({unitName})
              </label>
              <input
                type="number"
                min="0.0001"
                step="any"
                value={purchaseQty}
                onChange={(e) => setPurchaseQty(e.target.value)}
                disabled={!selectedProduct || isSaving}
                placeholder="Contoh: 2"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* Total Harga Nota */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Total Harga Nota (Rp) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={totalPrice}
              onChange={(e) => setTotalPrice(e.target.value)}
              disabled={!selectedProduct || isSaving}
              placeholder="Contoh: 224000 (total untuk seluruh unit beli)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          {/* Catatan */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!selectedProduct || isSaving}
              placeholder="Contoh: Belanja di Agen Berkah"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <button
            type="submit"
            disabled={!selectedProduct || !preview || isSaving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Menyimpan Kulakan...
              </>
            ) : (
              <>
                <Truck className="h-4 w-4" />
                Simpan Kulakan &amp; Perbarui HPP
              </>
            )}
          </button>
        </form>

        {/* Preview Panel */}
        <aside className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5 lg:col-span-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-teal-950">
                Preview Stok &amp; HPP Baru
              </h2>
              <p className="text-xs text-teal-800">
                Metode rata-rata tertimbang (average cost)
              </p>
            </div>
          </div>

          {!selectedProduct || !preview ? (
            <div className="rounded-xl border border-dashed border-teal-300 bg-white/70 p-6 text-center text-xs text-teal-900/70">
              Pilih produk, jumlah beli, dan total harga nota untuk melihat
              simulasi stok masuk dan HPP rata-rata baru.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-white p-3.5">
                <p className="text-[11px] text-slate-500">Tambahan Stok</p>
                <p className="mt-0.5 text-base font-bold text-teal-800">
                  +{formatQty(preview.addedBaseQty)} {selectedProduct.base_unit}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  <span>{formatQty(selectedProduct.stock_qty)}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <strong className="text-slate-900">
                    {formatQty(preview.newStockQty)} {selectedProduct.base_unit}
                  </strong>
                </p>
              </div>

              <div className="rounded-xl bg-white p-3.5">
                <p className="text-[11px] text-slate-500">
                  Harga Modal Barang Masuk / {selectedProduct.base_unit}
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {formatRupiah(preview.incomingUnitCost)}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3.5">
                <p className="text-[11px] text-slate-500">
                  HPP Rata-Rata Baru / {selectedProduct.base_unit}
                </p>
                <p className="mt-0.5 text-xl font-extrabold text-teal-800">
                  {formatRupiah(preview.newAvgCost)}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  <span>Lama: {formatRupiah(selectedProduct.avg_cost)}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <strong
                    className={
                      preview.newAvgCost > selectedProduct.avg_cost
                        ? "text-red-600"
                        : preview.newAvgCost < selectedProduct.avg_cost
                          ? "text-emerald-700"
                          : "text-slate-700"
                    }
                  >
                    {preview.newAvgCost > selectedProduct.avg_cost
                      ? `Naik +${formatRupiah(preview.newAvgCost - selectedProduct.avg_cost)}`
                      : preview.newAvgCost < selectedProduct.avg_cost
                        ? `Turun ${formatRupiah(preview.newAvgCost - selectedProduct.avg_cost)}`
                        : "Tetap"}
                  </strong>
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Riwayat Kulakan Terbaru */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Riwayat Kulakan Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              20 pencatatan belanja stok terakhir.
            </p>
          </div>
        </div>

        {logs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
            Belum ada riwayat kulakan.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Waktu</th>
                  <th className="px-3 py-2.5">Produk</th>
                  <th className="px-3 py-2.5">Kulakan</th>
                  <th className="px-3 py-2.5 text-right">Total Nota</th>
                  <th className="px-3 py-2.5 text-right">HPP Lama → Baru</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const product = productById.get(log.product_id);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">
                          {product?.name ?? "Produk"}
                        </p>
                        {log.notes && (
                          <p className="text-[11px] text-slate-400">
                            {log.notes}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                        {formatQty(log.purchase_qty)} {log.unit_name}{" "}
                        <span className="text-slate-400">
                          (+{formatQty(log.added_base_qty)}{" "}
                          {product?.base_unit ?? ""})
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-slate-900">
                        {formatRupiah(log.purchase_total_price)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right text-slate-600">
                        {formatRupiah(log.old_avg_cost)} →{" "}
                        <strong className="text-teal-800">
                          {formatRupiah(log.new_avg_cost)}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
