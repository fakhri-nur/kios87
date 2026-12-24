"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  CreditCard,
  History,
  Loader2,
  Minus,
  PackageOpen,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import {
  calculateTransactionItemTotals,
  formatRupiah,
} from "@/lib/calculations";
import { formatQty } from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/client";
import type {
  Category,
  PaymentMethod,
  Product,
  Transaction,
  TransactionType,
} from "@/types/database";

interface PosClientProps {
  products: Product[];
  categories: Category[];
  recentTransactions: Transaction[];
  errorMessage?: string | null;
  supabaseConfigured: boolean;
}

interface CartItem {
  product: Product;
  qty: number;
}

const PAYMENT_OPTIONS: Array<{ value: Exclude<PaymentMethod, "none">; label: string }> = [
  { value: "cash", label: "Tunai" },
  { value: "qris", label: "QRIS" },
  { value: "transfer", label: "Transfer" },
];

const QUICK_CASH_AMOUNTS = [10000, 20000, 50000, 100000];

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PosClient({
  products,
  categories,
  recentTransactions,
  errorMessage,
  supabaseConfigured,
}: PosClientProps) {
  const router = useRouter();
  const [mode, setMode] = useState<TransactionType>("sale");
  const [paymentMethod, setPaymentMethod] =
    useState<Exclude<PaymentMethod, "none">>("cash");
  const [cashReceived, setCashReceived] = useState("");
  const [notes, setNotes] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("all");
  const [cart, setCart] = useState<CartItem[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Transaction | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat =
        selectedCategoryId === "all" || p.category_id === selectedCategoryId;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.sku?.toLowerCase().includes(q) ?? false);
      return matchCat && matchSearch;
    });
  }, [products, searchQuery, selectedCategoryId]);

  const cartSummary = useMemo(() => {
    let totalRevenue = 0;
    let totalCogs = 0;
    let totalProfit = 0;
    let totalQty = 0;

    for (const item of cart) {
      const line = calculateTransactionItemTotals({
        type: mode,
        qty: item.qty,
        unitPrice: item.product.sell_price,
        unitCost: item.product.avg_cost,
      });
      totalRevenue += line.subtotalRevenue;
      totalCogs += line.subtotalCogs;
      totalProfit += line.subtotalProfit;
      totalQty += item.qty;
    }

    return {
      totalRevenue,
      totalCogs,
      totalProfit,
      totalQty,
    };
  }, [cart, mode]);

  const hasStockError = cart.some((item) => item.qty > item.product.stock_qty);
  const parsedCashReceived = Number(cashReceived || 0);
  const cashChange =
    mode === "sale" && paymentMethod === "cash"
      ? parsedCashReceived - cartSummary.totalRevenue
      : 0;
  const isCashShort =
    mode === "sale" &&
    paymentMethod === "cash" &&
    cart.length > 0 &&
    parsedCashReceived < cartSummary.totalRevenue;

  function addToCart(product: Product) {
    setActionError(null);
    if (product.stock_qty <= 0) {
      setActionError(`Stok "${product.name}" sedang habis.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.qty + 1 > product.stock_qty) {
          setActionError(
            `Stok "${product.name}" tersisa ${formatQty(product.stock_qty)} ${product.base_unit}.`,
          );
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, qty: item.qty + 1 }
            : item,
        );
      }
      return [...prev, { product, qty: 1 }];
    });
  }

  function updateItemQty(productId: string, nextQty: number) {
    setActionError(null);
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.product.id !== productId));
      return;
    }

    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId) return item;
        if (nextQty > item.product.stock_qty) {
          setActionError(
            `Stok "${item.product.name}" hanya tersisa ${formatQty(item.product.stock_qty)} ${item.product.base_unit}.`,
          );
          return { ...item, qty: item.product.stock_qty };
        }
        return { ...item, qty: nextQty };
      }),
    );
  }

  function clearCart() {
    setCart([]);
    setCashReceived("");
    setNotes("");
    setActionError(null);
  }

  async function handleCheckout() {
    setActionError(null);
    if (!supabaseConfigured) {
      setActionError("Supabase belum dikonfigurasi di .env.local.");
      return;
    }
    if (cart.length === 0) {
      setActionError("Keranjang masih kosong.");
      return;
    }
    if (hasStockError) {
      setActionError("Ada item yang melebihi stok tersedia. Kurangi qty terlebih dahulu.");
      return;
    }
    if (isCashShort) {
      setActionError("Uang tunai diterima masih kurang dari total belanja.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await (
        supabase.rpc as unknown as (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{
          data: Transaction | null;
          error: { message: string } | null;
        }>
      )("process_pos_transaction", {
        p_type: mode,
        p_payment_method: mode === "personal_use" ? "none" : paymentMethod,
        p_cash_received:
          mode === "personal_use"
            ? 0
            : paymentMethod === "cash"
              ? parsedCashReceived
              : cartSummary.totalRevenue,
        p_notes: notes.trim() || null,
        p_items: cart.map((item) => ({
          product_id: item.product.id,
          qty: item.qty,
        })),
      });

      if (error || !data) {
        setActionError(
          `Gagal memproses transaksi: ${error?.message ?? "Respon kosong"} (Pastikan schema_fase3.sql sudah dijalankan di Supabase.)`,
        );
        return;
      }

      setReceipt(data);
      clearCart();
      router.refresh();
    } catch {
      setActionError("Terjadi gangguan koneksi saat menyimpan transaksi.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVoidTransaction(tx: Transaction) {
    const reason = window.prompt(
      `Batalkan (VOID) transaksi ${tx.transaction_code}? Stok akan dikembalikan otomatis.\n\nAlasan pembatalan (opsional):`,
      "Salah input kasir",
    );
    if (reason === null) return;

    setActionError(null);
    setVoidingId(tx.id);
    try {
      const supabase = createClient();
      const { error } = await (
        supabase.rpc as unknown as (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{ error: { message: string } | null }>
      )("void_pos_transaction", {
        p_transaction_id: tx.id,
        p_reason: reason.trim() || null,
      });

      if (error) {
        setActionError(`Gagal membatalkan transaksi: ${error.message}`);
        return;
      }

      if (receipt?.id === tx.id) {
        setReceipt(null);
      }
      router.refresh();
    } catch {
      setActionError("Terjadi gangguan koneksi saat membatalkan transaksi.");
    } finally {
      setVoidingId(null);
    }
  }

  const isPersonalUse = mode === "personal_use";

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
            Kasir (POS)
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Pilih mode transaksi penjualan normal atau ambil sendiri (prive).
          </p>
        </div>

        <div
          role="group"
          aria-label="Mode transaksi kasir"
          className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 sm:w-auto"
        >
          <button
            type="button"
            onClick={() => setMode("sale")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              mode === "sale"
                ? "bg-teal-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Penjualan (sale)
          </button>
          <button
            type="button"
            onClick={() => setMode("personal_use")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              mode === "personal_use"
                ? "bg-amber-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            Prive (personal_use)
          </button>
        </div>
      </div>

      {/* Peringatan mode prive */}
      {isPersonalUse && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <strong>Mode Ambil Sendiri (Prive):</strong> stok tetap berkurang,
          metode bayar otomatis <code>none</code>, kas masuk{" "}
          <strong>Rp 0</strong>, dan dicatat sebesar nilai{" "}
          <strong>HPP (avg_cost)</strong> agar omzet warung tidak palsu.
        </div>
      )}

      {!supabaseConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Supabase belum dikonfigurasi di file <code>.env.local</code>.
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

      {/* Layout Utama Kasir: Produk (kiri) + Keranjang (kanan) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Kiri: Daftar Produk */}
        <section className="space-y-3 lg:col-span-7">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari produk dijual..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-9 pl-10 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId("all")}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                selectedCategoryId === "all"
                  ? "bg-teal-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              Semua
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                  selectedCategoryId === cat.id
                    ? "bg-teal-700 text-white"
                    : "border border-slate-200 bg-white text-slate-600"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <PackageOpen className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-medium text-slate-700">
                Tidak ada produk dijual yang cocok.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {filteredProducts.map((product) => {
                const isOutOfStock = product.stock_qty <= 0;
                const isLow =
                  !isOutOfStock &&
                  product.min_stock_qty > 0 &&
                  product.stock_qty <= product.min_stock_qty;
                const inCartQty =
                  cart.find((c) => c.product.id === product.id)?.qty ?? 0;

                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => addToCart(product)}
                    className={`relative flex flex-col rounded-2xl border p-3 text-left transition-all ${
                      isOutOfStock
                        ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60"
                        : inCartQty > 0
                          ? isPersonalUse
                            ? "border-amber-500 bg-amber-50/40 ring-1 ring-amber-400"
                            : "border-teal-600 bg-teal-50/40 ring-1 ring-teal-500"
                          : "border-slate-200 bg-white hover:border-teal-400 hover:shadow-xs active:scale-[0.99]"
                    }`}
                  >
                    {inCartQty > 0 && (
                      <span
                        className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${
                          isPersonalUse ? "bg-amber-600" : "bg-teal-700"
                        }`}
                      >
                        {formatQty(inCartQty)}
                      </span>
                    )}

                    <p className="line-clamp-2 pr-7 text-xs font-bold leading-snug text-slate-900">
                      {product.name}
                    </p>
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isOutOfStock
                          ? "text-red-600"
                          : isLow
                            ? "text-amber-700"
                            : "text-slate-500"
                      }`}
                    >
                      {isOutOfStock
                        ? "Stok habis"
                        : `Stok: ${formatQty(product.stock_qty)} ${product.base_unit}`}
                    </p>

                    <div className="mt-auto pt-2.5">
                      <p
                        className={`text-sm font-bold ${
                          isPersonalUse ? "text-amber-800" : "text-teal-800"
                        }`}
                      >
                        {formatRupiah(
                          isPersonalUse ? product.avg_cost : product.sell_price,
                        )}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {isPersonalUse ? "Nilai HPP" : `per ${product.base_unit}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Kanan: Keranjang & Pembayaran */}
        <aside className="lg:col-span-5">
          <div className="sticky top-20 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart
                  className={`h-4 w-4 ${
                    isPersonalUse ? "text-amber-600" : "text-teal-700"
                  }`}
                />
                <h2 className="text-sm font-bold text-slate-900">
                  Keranjang ({formatQty(cartSummary.totalQty)})
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-medium text-red-600 hover:text-red-700"
                >
                  Kosongkan
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Ketuk produk di sebelah kiri untuk menambahkan ke keranjang.
              </p>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {cart.map((item) => {
                  const unitAmount = isPersonalUse
                    ? item.product.avg_cost
                    : item.product.sell_price;
                  return (
                    <div
                      key={item.product.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {item.product.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatRupiah(unitAmount)} × {formatQty(item.qty)} ={" "}
                          <strong className="text-slate-700">
                            {formatRupiah(unitAmount * item.qty)}
                          </strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateItemQty(item.product.id, item.qty - 1)
                          }
                          aria-label="Kurangi qty"
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold text-slate-900">
                          {formatQty(item.qty)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateItemQty(item.product.id, item.qty + 1)
                          }
                          aria-label="Tambah qty"
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateItemQty(item.product.id, 0)}
                          aria-label="Hapus item"
                          className="ml-0.5 rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Metode Bayar & Kalkulator Kembalian */}
            {mode === "sale" && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-slate-700">
                    Metode Pembayaran
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPaymentMethod(opt.value)}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold ${
                          paymentMethod === opt.value
                            ? "border-teal-700 bg-teal-50 text-teal-800"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {opt.value === "cash" ? (
                          <Wallet className="h-3.5 w-3.5" />
                        ) : (
                          <CreditCard className="h-3.5 w-3.5" />
                        )}
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethod === "cash" && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Uang Diterima (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder="Masukkan nominal tunai..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCashReceived(String(cartSummary.totalRevenue))
                        }
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                      >
                        Uang Pas
                      </button>
                      {QUICK_CASH_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setCashReceived(String(amt))}
                          className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                        >
                          {formatRupiah(amt)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Catatan */}
            <div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isPersonalUse
                    ? "Catatan prive (misal: buat makan malam)"
                    : "Catatan transaksi (opsional)"
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
              />
            </div>

            {/* Ringkasan Total */}
            <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Kas Masuk (Omzet)</span>
                <strong className="text-slate-900">
                  {formatRupiah(cartSummary.totalRevenue)}
                </strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total Nilai HPP</span>
                <span>{formatRupiah(cartSummary.totalCogs)}</span>
              </div>
              {!isPersonalUse ? (
                <>
                  <div className="flex justify-between text-emerald-700">
                    <span>Est. Laba Kotor</span>
                    <strong>{formatRupiah(cartSummary.totalProfit)}</strong>
                  </div>
                  {paymentMethod === "cash" && cashReceived !== "" && (
                    <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold">
                      <span className="text-slate-700">Kembalian</span>
                      <span
                        className={
                          cashChange >= 0 ? "text-teal-800" : "text-red-600"
                        }
                      >
                        {formatRupiah(Math.max(0, cashChange))}
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-amber-800">
                  <span>Nilai Prive (HPP)</span>
                  <span>{formatRupiah(cartSummary.totalCogs)}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={
                cart.length === 0 ||
                hasStockError ||
                isCashShort ||
                isSubmitting ||
                !supabaseConfigured
              }
              className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isPersonalUse
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-teal-700 hover:bg-teal-800"
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan...
                </>
              ) : isPersonalUse ? (
                "Catat Ambil Sendiri (Prive)"
              ) : (
                `Bayar ${formatRupiah(cartSummary.totalRevenue)}`
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Riwayat Transaksi Terakhir + Void */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Transaksi Terakhir
            </h2>
            <p className="text-xs text-slate-500">
              Batalkan (void) jika ada salah input agar stok kembali otomatis.
            </p>
          </div>
        </div>

        {recentTransactions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
            Belum ada transaksi tercatat.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Kode</th>
                  <th className="px-3 py-2.5">Mode</th>
                  <th className="px-3 py-2.5 text-right">Omzet</th>
                  <th className="px-3 py-2.5 text-right">HPP</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">
                        {tx.transaction_code}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTime(tx.created_at)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          tx.type === "personal_use"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-teal-100 text-teal-800"
                        }`}
                      >
                        {tx.type === "personal_use" ? "Prive" : "Sale"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                      {formatRupiah(tx.total_revenue)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600">
                      {formatRupiah(tx.total_cogs)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          tx.status === "void"
                            ? "bg-red-100 text-red-700"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {tx.status === "void" ? "VOID" : "Selesai"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {tx.status === "completed" && (
                        <button
                          type="button"
                          onClick={() => handleVoidTransaction(tx)}
                          disabled={voidingId === tx.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          {voidingId === tx.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Ban className="h-3 w-3" />
                          )}
                          Void
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal Struk / Konfirmasi Transaksi */}
      {receipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl">
            <div
              className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
                receipt.type === "personal_use"
                  ? "bg-amber-100 text-amber-700"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {receipt.type === "personal_use"
                ? "Prive Berhasil Dicatat"
                : "Transaksi Berhasil!"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {receipt.transaction_code}
            </p>

            <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-4 text-left text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Mode</span>
                <strong className="text-slate-900">
                  {receipt.type === "personal_use"
                    ? "Ambil Sendiri (personal_use)"
                    : "Penjualan (sale)"}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Metode Bayar</span>
                <strong className="uppercase text-slate-900">
                  {receipt.payment_method}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Kas Masuk (Omzet)</span>
                <strong className="text-teal-800">
                  {formatRupiah(receipt.total_revenue)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total HPP</span>
                <strong className="text-slate-900">
                  {formatRupiah(receipt.total_cogs)}
                </strong>
              </div>
              {receipt.type === "sale" && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Laba Kotor</span>
                    <strong className="text-emerald-700">
                      {formatRupiah(receipt.gross_profit)}
                    </strong>
                  </div>
                  {receipt.payment_method === "cash" && (
                    <div className="flex justify-between border-t border-slate-200 pt-2">
                      <span className="text-slate-500">Kembalian</span>
                      <strong className="text-slate-900">
                        {formatRupiah(
                          Math.max(
                            0,
                            receipt.cash_received - receipt.total_revenue,
                          ),
                        )}
                      </strong>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => handleVoidTransaction(receipt)}
                disabled={voidingId === receipt.id}
                className="flex-1 rounded-xl border border-red-200 px-3 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Batalkan (Void)
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="flex-1 rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Transaksi Baru
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
