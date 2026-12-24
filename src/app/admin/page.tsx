import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Package,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Truck,
  UserCheck,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/auth";
import { formatRupiah } from "@/lib/calculations";
import {
  getWibDateString,
  getWibDayEndIso,
  getWibDayStartIso,
} from "@/lib/date-wib";
import { formatQty } from "@/lib/product-helpers";
import { createClient } from "@/lib/supabase/server";
import type { Product, Transaction } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const supabaseConfigured = isSupabaseConfigured();
  const todayWib = getWibDateString();

  let todayRevenue = 0;
  let todayGrossProfit = 0;
  let todayPersonalUseCogs = 0;
  let todaySaleCount = 0;
  let lowStockProducts: Product[] = [];
  let errorMessage: string | null = null;

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const startIso = getWibDayStartIso(todayWib);
      const endIso = getWibDayEndIso(todayWib);

      const [txRes, productsRes] = await Promise.all([
        supabase
          .from("transactions")
          .select("*")
          .eq("status", "completed")
          .gte("created_at", startIso)
          .lte("created_at", endIso),
        supabase
          .from("products")
          .select("*")
          .eq("is_active", true)
          .order("stock_qty", { ascending: true }),
      ]);

      if (txRes.error) {
        errorMessage = `Gagal memuat ringkasan transaksi: ${txRes.error.message}`;
      } else {
        const transactions = (txRes.data ?? []) as Transaction[];
        for (const tx of transactions) {
          if (tx.type === "sale") {
            todayRevenue += Number(tx.total_revenue) || 0;
            todayGrossProfit += Number(tx.gross_profit) || 0;
            todaySaleCount += 1;
          } else if (tx.type === "personal_use") {
            todayPersonalUseCogs += Number(tx.total_cogs) || 0;
          }
        }
      }

      if (!productsRes.error) {
        const activeProducts = (productsRes.data ?? []) as Product[];
        lowStockProducts = activeProducts.filter(
          (p) =>
            p.stock_qty <= 0 ||
            (p.min_stock_qty > 0 && p.stock_qty <= p.min_stock_qty),
        );
      }
    } catch {
      errorMessage = "Tidak dapat terhubung ke database Supabase saat ini.";
    }
  }

  const summaryCards = [
    {
      label: "Omzet Hari Ini",
      value: formatRupiah(todayRevenue),
      note: "Transaksi sale selesai",
      icon: TrendingUp,
      accent: "bg-teal-50 text-teal-700",
    },
    {
      label: "Estimasi Laba Kotor",
      value: formatRupiah(todayGrossProfit),
      note: "Omzet − HPP (sale)",
      icon: BarChart3,
      accent: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Ambil Sendiri (Prive)",
      value: formatRupiah(todayPersonalUseCogs),
      note: "Dicatat sebesar nilai HPP",
      icon: UserCheck,
      accent: "bg-amber-50 text-amber-700",
    },
    {
      label: "Transaksi Penjualan",
      value: `${todaySaleCount}`,
      note: "Struk sale hari ini (WIB)",
      icon: Receipt,
      accent: "bg-sky-50 text-sky-700",
    },
  ];

  const shortcuts = [
    {
      href: "/admin/pos",
      label: "Buka Kasir (POS)",
      desc: "Penjualan & prive",
      icon: ShoppingCart,
    },
    {
      href: "/admin/restock",
      label: "Input Kulakan",
      desc: "Restock multi-satuan",
      icon: Truck,
    },
    {
      href: "/admin/products",
      label: "Produk & Resep",
      desc: "Barang, satuan, HPP",
      icon: Package,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
            Ringkasan Warung
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Performa hari ini ({todayWib} WIB) — hanya menghitung transaksi{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              completed
            </code>
            .
          </p>
        </div>
        <Link
          href="/admin/reports"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Lihat Laporan Lengkap
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {!supabaseConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Supabase belum dikonfigurasi di file <code>.env.local</code>.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {/* Kartu Metrik Hari Ini */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">
                  {card.label}
                </p>
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${card.accent}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-lg font-bold text-slate-900 md:text-2xl">
                {card.value}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{card.note}</p>
            </div>
          );
        })}
      </section>

      {/* Shortcut Cepat */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-teal-400 hover:shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition-colors group-hover:bg-teal-700 group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-500">{item.desc}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-700" />
            </Link>
          );
        })}
      </section>

      {/* Daftar Stok Menipis */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Stok Menipis ({lowStockProducts.length})
              </h2>
              <p className="text-xs text-slate-500">
                Produk aktif dengan stok habis atau mencapai batas menipis.
              </p>
            </div>
          </div>
          <Link
            href="/admin/restock"
            className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Kulakan Sekarang
          </Link>
        </div>

        {lowStockProducts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
            Semua stok produk aktif masih aman.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {lowStockProducts.slice(0, 12).map((product) => {
              const isOut = product.stock_qty <= 0;
              return (
                <div
                  key={product.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {product.name}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isOut
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {isOut ? "Habis" : "Menipis"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Sisa:{" "}
                      <strong className="text-slate-700">
                        {formatQty(product.stock_qty)} {product.base_unit}
                      </strong>{" "}
                      • Batas minimum: {formatQty(product.min_stock_qty)}{" "}
                      {product.base_unit}
                    </p>
                  </div>
                  <Link
                    href="/admin/restock"
                    className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    + Kulakan
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
