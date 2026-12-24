"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { slugifyCategory } from "@/lib/product-helpers";
import type { Category } from "@/types/database";

interface CategoryModalProps {
  isOpen: boolean;
  categories: Category[];
  onClose: () => void;
  onChanged: () => void;
}

export function CategoryModal({
  isOpen,
  categories,
  onClose,
  onChanged,
}: CategoryModalProps) {
  const [name, setName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMessage("Nama kategori wajib diisi.");
      return;
    }

    const slug = slugifyCategory(trimmed);
    if (!slug) {
      setErrorMessage("Nama kategori harus mengandung huruf atau angka.");
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createClient();
      const { error } = await (supabase.from("categories") as unknown as {
        insert: (values: {
          name: string;
          slug: string;
          sort_order: number;
          is_active: boolean;
        }) => Promise<{ error: { message: string; code?: string } | null }>;
      }).insert({
        name: trimmed,
        slug,
        sort_order: categories.length,
        is_active: true,
      });

      if (error) {
        if (error.code === "23505") {
          setErrorMessage("Kategori dengan nama tersebut sudah ada.");
        } else {
          setErrorMessage("Gagal menambah kategori. Coba lagi.");
        }
        return;
      }

      setName("");
      onChanged();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menyimpan kategori.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setErrorMessage(null);
    setDeletingId(id);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("categories").delete().eq("id", id);
      if (error) {
        setErrorMessage("Gagal menghapus kategori. Coba lagi.");
        return;
      }
      onChanged();
    } catch {
      setErrorMessage("Terjadi gangguan koneksi saat menghapus kategori.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 id="category-modal-title" className="text-base font-bold text-slate-900">
            Kelola Kategori
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal kategori"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Sembako, Jajanan, Minuman"
              disabled={isSaving}
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex shrink-0 items-center justify-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Tambah"}
            </button>
          </form>

          <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {categories.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-500">
                Belum ada kategori. Tambahkan kategori pertama di atas.
              </p>
            ) : (
              categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{cat.name}</p>
                    <p className="text-[11px] text-slate-400">{cat.slug}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(cat.id)}
                    disabled={deletingId === cat.id}
                    aria-label={`Hapus kategori ${cat.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    {deletingId === cat.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
