"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, Scale, Star, Trash2 } from "lucide-react";
import { formatRupiah } from "@/lib/calculations";
import { formatQty } from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/client";
import type { Product, UnitConversion } from "@/types/database";

interface UnitConversionsPanelProps {
  product: Product;
  conversions: UnitConversion[];
}

export function UnitConversionsPanel({
  product,
  conversions,
}: UnitConversionsPanelProps) {
  const router = useRouter();
  const [unitName, setUnitName] = useState("");
  const [conversionFactor, setConversionFactor] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = unitName.trim();
    const factor = Number(conversionFactor);

    if (!trimmedName) {
      setErrorMessage("Nama satuan kulakan wajib diisi (misal: dus, tray, bal).");
      return;
    }
    if (!Number.isFinite(factor) || factor <= 0) {
      setErrorMessage("Faktor konversi harus berupa angka lebih besar dari 0.");
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createClient();
      const { error } = await (
        supabase.from("unit_conversions") as unknown as {
          insert: (values: {
            product_id: string;
            unit_name: string;
            conversion_factor: number;
            is_default_purchase: boolean;
          }) => Promise<{ error: { message: string; code?: string } | null }>;
        }
      ).insert({
        product_id: product.id,
        unit_name: trimmedName,
        conversion_factor: factor,
        is_default_purchase: isDefault,
      });

      if (error) {
        if (error.code === "23505") {
          setErrorMessage(
            `Satuan "${trimmedName}" sudah terdaftar untuk produk ini.`,
          );
        } else {
          setErrorMessage(`Gagal menyimpan satuan: ${error.message}`);
        }
        return;
      }

      setUnitName("");
      setConversionFactor("");
      setIsDefault(false);
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menyimpan satuan.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setErrorMessage(null);
    setDeletingId(id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("unit_conversions")
        .delete()
        .eq("id", id);
      if (error) {
        setErrorMessage(`Gagal menghapus satuan: ${error.message}`);
        return;
      }
      router.refresh();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menghapus satuan.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
          <Scale className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Konversi Satuan Kulakan
          </h2>
          <p className="text-xs text-slate-500">
            Stok selalu disimpan dalam{" "}
            <strong className="text-slate-700">{product.base_unit}</strong>.
            Tambahkan satuan besar (contoh: 1 dus = 40 {product.base_unit}, 1
            tray = 30 {product.base_unit}).
          </p>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Form Tambah Konversi */}
      <form
        onSubmit={handleAdd}
        className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-12"
      >
        <div className="sm:col-span-4">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Nama Satuan Besar
          </label>
          <input
            type="text"
            value={unitName}
            onChange={(e) => setUnitName(e.target.value)}
            placeholder="dus / pack / tray / bal"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Isi per Satuan ({product.base_unit})
          </label>
          <input
            type="number"
            min="0.0001"
            step="any"
            value={conversionFactor}
            onChange={(e) => setConversionFactor(e.target.value)}
            placeholder="Contoh: 40"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
          />
        </div>
        <div className="flex items-end sm:col-span-4">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Tambah Satuan
          </button>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 sm:col-span-12">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          Jadikan satuan default saat kulakan (restock)
        </label>
      </form>

      {/* Daftar Satuan */}
      {conversions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
          Belum ada konversi satuan untuk produk ini. Saat kulakan nanti, Anda
          tetap bisa input langsung dalam{" "}
          <strong>{product.base_unit}</strong>.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {conversions.map((conv) => (
            <div
              key={conv.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    1 {conv.unit_name} = {formatQty(conv.conversion_factor)}{" "}
                    {product.base_unit}
                  </p>
                  {conv.is_default_purchase && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                      <Star className="h-3 w-3" />
                      Default
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Estimasi nilai per {conv.unit_name} (dari HPP rata-rata):{" "}
                  <strong className="text-slate-700">
                    {formatRupiah(product.avg_cost * conv.conversion_factor)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(conv.id)}
                disabled={deletingId === conv.id}
                aria-label={`Hapus satuan ${conv.unit_name}`}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                {deletingId === conv.id ? (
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
  );
}
