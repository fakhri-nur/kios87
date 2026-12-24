"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  BarChart3,
  Calendar,
  ShoppingCart,
  Trophy,
  Truck,
  UserCheck,
} from "lucide-react";
import { formatRupiah } from "@/lib/calculations";
import {
  formatWibDateShort,
  formatWibDateTime,
  type ReportPreset,
} from "@/lib/date-wib";
import { formatQty } from "@/lib/product-helpers";
import type {
  Product,
  RestockLog,
  Transaction,
  TransactionItem,
} from "@/types/database";

type ReportTab = "sale" | "personal_use" | "top_products" | "restock";

interface ReportsClientProps {
  preset: ReportPreset;
  startDate: string;
  endDate: string;
  transactions: Transaction[];
  saleItems: TransactionItem[];
  restockLogs: RestockLog[];
  products: Product[];
  errorMessage?: string | null;
  supabaseConfigured: boolean;
  restockLogsAvailable: boolean;
}

export function ReportsClient({
  preset,
  startDate,
  endDate,
  transactions,
  saleItems,
  restockLogs,
  products,
  errorMessage,
  supabaseConfigured,
  restockLogsAvailable,
}: ReportsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ReportTab>("sale");
  const [customStart, setCustomStart] = useState(startDate);
  const [customEnd, setCustomEnd] = useState(endDate);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const saleTransactions = useMemo(
    () => transactions.filter((t) => t.type === "sale"),
    [transactions],
  );
  const personalUseTransactions = useMemo(
    () => transactions.filter((t) => t.type === "personal_use"),
    [transactions],
  );

  const aggregates = useMemo(() => {
    let totalRevenue = 0;
    let totalGrossProfit = 0;
    let totalPriveCogs = 0;
    let voidCount = 0;
    let completedSaleCount = 0;

    for (const tx of transactions) {
      if (tx.status === "void") {
        voidCount += 1;
        continue;
      }
      if (tx.type === "sale") {
        totalRevenue += Number(tx.total_revenue) || 0;
        totalGrossProfit += Number(tx.gross_profit) || 0;
        completedSaleCount += 1;
      } else if (tx.type === "personal_use") {
        totalPriveCogs += Number(tx.total_cogs) || 0;
      }
    }

    const totalRestockSpend = restockLogs.reduce(
      (sum, log) => sum + (Number(log.purchase_total_price) || 0),
      0,
    );

    return {
      totalRevenue,
      totalGrossProfit,
      totalPriveCogs,
      voidCount,
      completedSaleCount,
      totalRestockSpend,
    };
  }, [transactions, restockLogs]);

  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        name: string;
        baseUnit: string;
        totalQty: number;
        totalRevenue: number;
        totalProfit: number;
      }
    >();

    for (const item of saleItems) {
      const existing = map.get(item.product_id);
      if (existing) {
        existing.totalQty += Number(item.qty) || 0;
        existing.totalRevenue += Number(item.subtotal_revenue) || 0;
        existing.totalProfit += Number(item.subtotal_profit) || 0;
      } else {
        map.set(item.product_id, {
          productId: item.product_id,
          name: item.product_name_snapshot,
          baseUnit: item.base_unit_snapshot,
          totalQty: Number(item.qty) || 0,
          totalRevenue: Number(item.subtotal_revenue) || 0,
          totalProfit: Number(item.subtotal_profit) || 0,
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.totalRevenue - a.totalRevenue || b.totalQty - a.totalQty,
    );
  }, [saleItems]);

  function selectPreset(nextPreset: Exclude<ReportPreset, "custom">) {
    router.push(`/admin/reports?preset=${nextPreset}`);
  }

  function applyCustomRange() {
    if (!customStart || !customEnd) return;
    const [s, e] =
      customStart <= customEnd
        ? [customStart, customEnd]
        : [customEnd, customStart];
    router.push(`/admin/reports?preset=custom&start=${s}&end=${e}`);
  }

  const tabs: Array<{
    key: ReportTab;
    label: string;
    count: number;
    icon: typeof ShoppingCart;
  }> = [
    {
      key: "sale",
      label: "Penjualan",
      count: saleTransactions.length,
      icon: ShoppingCart,
    },
    {
      key: "personal_use",
      label: "Ambil Sendiri",
      count: personalUseTransactions.length,
      icon: UserCheck,
    },
    {
      key: "top_products",
      label: "Produk Terlaris",
      count: topProducts.length,
      icon: Trophy,
    },
    {
      key: "restock",
      label: "Riwayat Kulakan",
      count: restockLogs.length,
      icon: Truck,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 md:text-2xl">
          Laporan &amp; Analitik
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Periode:{" "}
          <strong className="text-slate-700">
            {formatWibDateShort(startDate)}
          </strong>
          {startDate !== endDate && (
            <>
              {" "}
              –{" "}
              <strong className="text-slate-700">
                {formatWibDateShort(endDate)}
              </strong>
            </>
          )}{" "}
          (WIB / UTC+7)
        </p>
      </div>

      {!supabaseConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Supabase belum dikonfigurasi di file <code>.env.local</code>.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Filter Rentang Waktu */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "today", label: "Hari Ini" },
              { key: "7d", label: "7 Hari Terakhir" },
              { key: "month", label: "Bulan Ini" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => selectPreset(item.key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                preset === item.key
                  ? "bg-teal-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600">
              <Calendar className="h-3.5 w-3.5" />
              Dari Tanggal
            </label>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={applyCustomRange}
            className="rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Terapkan Rentang
          </button>
        </div>
      </section>

      {/* Kartu Agregat */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Total Omzet (sale)
          </p>
          <p className="mt-1 text-base font-bold text-teal-800 md:text-lg">
            {formatRupiah(aggregates.totalRevenue)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {aggregates.completedSaleCount} transaksi selesai
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Est. Laba Kotor
          </p>
          <p className="mt-1 text-base font-bold text-emerald-700 md:text-lg">
            {formatRupiah(aggregates.totalGrossProfit)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Omzet − HPP</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Nilai Prive (HPP)
          </p>
          <p className="mt-1 text-base font-bold text-amber-700 md:text-lg">
            {formatRupiah(aggregates.totalPriveCogs)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Tidak masuk omzet
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">
            Total Kulakan
          </p>
          <p className="mt-1 text-base font-bold text-slate-900 md:text-lg">
            {formatRupiah(aggregates.totalRestockSpend)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {restockLogs.length} nota restock
          </p>
        </div>

        <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Ban className="h-3.5 w-3.5 text-red-500" />
            Transaksi VOID
          </div>
          <p className="mt-1 text-base font-bold text-red-600 md:text-lg">
            {aggregates.voidCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Dikecualikan dari omzet
          </p>
        </div>
      </section>

      {/* Tab Riwayat */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div
          role="tablist"
          aria-label="Tab laporan"
          className="flex gap-1 overflow-x-auto border-b border-slate-200 p-2"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-teal-700 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-4">
          {activeTab === "sale" && (
            <TransactionTable
              items={saleTransactions}
              emptyText="Belum ada transaksi penjualan pada rentang tanggal ini."
              mode="sale"
            />
          )}

          {activeTab === "personal_use" && (
            <TransactionTable
              items={personalUseTransactions}
              emptyText="Belum ada catatan ambil sendiri (prive) pada rentang tanggal ini."
              mode="personal_use"
            />
          )}

          {activeTab === "top_products" && (
            <>
              {topProducts.length === 0 ? (
                <EmptyState text="Belum ada produk terjual pada rentang tanggal ini." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">#</th>
                        <th className="px-3 py-2.5">Produk</th>
                        <th className="px-3 py-2.5 text-right">Qty Terjual</th>
                        <th className="px-3 py-2.5 text-right">Omzet</th>
                        <th className="px-3 py-2.5 text-right">Est. Laba</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topProducts.map((item, idx) => (
                        <tr key={item.productId} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-semibold text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900">
                            {item.name}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right text-slate-700">
                            {formatQty(item.totalQty)} {item.baseUnit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-teal-800">
                            {formatRupiah(item.totalRevenue)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-emerald-700">
                            {formatRupiah(item.totalProfit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {activeTab === "restock" && (
            <>
              {!restockLogsAvailable ? (
                <EmptyState text="Tabel restock_logs belum aktif. Jalankan schema_fase3.sql di Supabase SQL Editor." />
              ) : restockLogs.length === 0 ? (
                <EmptyState text="Belum ada riwayat kulakan pada rentang tanggal ini." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Waktu (WIB)</th>
                        <th className="px-3 py-2.5">Produk</th>
                        <th className="px-3 py-2.5">Kulakan</th>
                        <th className="px-3 py-2.5 text-right">Total Nota</th>
                        <th className="px-3 py-2.5 text-right">
                          HPP Lama → Baru
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {restockLogs.map((log) => {
                        const prod = productById.get(log.product_id);
                        return (
                          <tr key={log.id} className="hover:bg-slate-50">
                            <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                              {formatWibDateTime(log.created_at)}
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-slate-900">
                                {prod?.name ?? "Produk"}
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
                                {prod?.base_unit ?? ""})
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
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function TransactionTable({
  items,
  emptyText,
  mode,
}: {
  items: Transaction[];
  emptyText: string;
  mode: "sale" | "personal_use";
}) {
  if (items.length === 0) {
    return <EmptyState text={emptyText} />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
          <tr>
            <th className="px-3 py-2.5">Kode &amp; Waktu (WIB)</th>
            {mode === "sale" && <th className="px-3 py-2.5">Metode</th>}
            {mode === "sale" && (
              <th className="px-3 py-2.5 text-right">Omzet</th>
            )}
            <th className="px-3 py-2.5 text-right">Nilai HPP</th>
            {mode === "sale" && (
              <th className="px-3 py-2.5 text-right">Laba Kotor</th>
            )}
            <th className="px-3 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((tx) => (
            <tr key={tx.id} className="hover:bg-slate-50">
              <td className="px-3 py-2.5">
                <p className="font-semibold text-slate-900">
                  {tx.transaction_code}
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatWibDateTime(tx.created_at)}
                  {tx.notes ? ` • ${tx.notes}` : ""}
                </p>
              </td>
              {mode === "sale" && (
                <td className="px-3 py-2.5 uppercase text-slate-600">
                  {tx.payment_method}
                </td>
              )}
              {mode === "sale" && (
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-teal-800">
                  {formatRupiah(tx.total_revenue)}
                </td>
              )}
              <td className="whitespace-nowrap px-3 py-2.5 text-right text-slate-700">
                {formatRupiah(tx.total_cogs)}
              </td>
              {mode === "sale" && (
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-emerald-700">
                  {formatRupiah(tx.gross_profit)}
                </td>
              )}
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
      <BarChart3 className="mx-auto mb-2 h-7 w-7 text-slate-300" />
      <p className="text-xs text-slate-500">{text}</p>
    </div>
  );
}
