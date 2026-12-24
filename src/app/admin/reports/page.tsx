import { isSupabaseConfigured } from "@/lib/auth";
import {
  getWibDayEndIso,
  getWibDayStartIso,
  getWibPresetRange,
  isValidDateString,
  type ReportPreset,
} from "@/lib/date-wib";
import { createClient } from "@/lib/supabase/server";
import { ReportsClient } from "@/components/admin/reports/ReportsClient";
import type {
  Product,
  RestockLog,
  Transaction,
  TransactionItem,
} from "@/types/database";

export const dynamic = "force-dynamic";

interface AdminReportsPageProps {
  searchParams: Promise<{
    preset?: string | string[];
    start?: string | string[];
    end?: string | string[];
  }>;
}

export default async function AdminReportsPage({
  searchParams,
}: AdminReportsPageProps) {
  const params = await searchParams;
  const rawPreset = Array.isArray(params.preset) ? params.preset[0] : params.preset;
  const rawStart = Array.isArray(params.start) ? params.start[0] : params.start;
  const rawEnd = Array.isArray(params.end) ? params.end[0] : params.end;

  let preset: ReportPreset = "today";
  let startDate: string;
  let endDate: string;

  if (
    rawPreset === "custom" &&
    isValidDateString(rawStart) &&
    isValidDateString(rawEnd)
  ) {
    preset = "custom";
    [startDate, endDate] =
      rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
  } else if (rawPreset === "7d" || rawPreset === "month") {
    preset = rawPreset;
    const range = getWibPresetRange(rawPreset);
    startDate = range.startDate;
    endDate = range.endDate;
  } else {
    preset = "today";
    const range = getWibPresetRange("today");
    startDate = range.startDate;
    endDate = range.endDate;
  }

  const supabaseConfigured = isSupabaseConfigured();
  let transactions: Transaction[] = [];
  let saleItems: TransactionItem[] = [];
  let restockLogs: RestockLog[] = [];
  let products: Product[] = [];
  let errorMessage: string | null = null;
  let restockLogsAvailable = true;

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const startIso = getWibDayStartIso(startDate);
      const endIso = getWibDayEndIso(endDate);

      const [txRes, logsRes, productsRes] = await Promise.all([
        supabase
          .from("transactions")
          .select("*")
          .gte("created_at", startIso)
          .lte("created_at", endIso)
          .order("created_at", { ascending: false }),
        supabase
          .from("restock_logs")
          .select("*")
          .gte("created_at", startIso)
          .lte("created_at", endIso)
          .order("created_at", { ascending: false }),
        supabase.from("products").select("*"),
      ]);

      if (txRes.error) {
        errorMessage = `Gagal memuat laporan transaksi: ${txRes.error.message}`;
      } else {
        transactions = (txRes.data ?? []) as Transaction[];
      }

      if (logsRes.error) {
        restockLogsAvailable = false;
      } else {
        restockLogs = (logsRes.data ?? []) as RestockLog[];
      }

      if (!productsRes.error) {
        products = (productsRes.data ?? []) as Product[];
      }

      const completedSaleIds = transactions
        .filter((tx) => tx.type === "sale" && tx.status === "completed")
        .map((tx) => tx.id);

      if (completedSaleIds.length > 0) {
        const itemsRes = await supabase
          .from("transaction_items")
          .select("*")
          .in("transaction_id", completedSaleIds);

        if (!itemsRes.error) {
          saleItems = (itemsRes.data ?? []) as TransactionItem[];
        }
      }
    } catch {
      errorMessage = "Tidak dapat terhubung ke database Supabase saat ini.";
    }
  }

  return (
    <ReportsClient
      preset={preset}
      startDate={startDate}
      endDate={endDate}
      transactions={transactions}
      saleItems={saleItems}
      restockLogs={restockLogs}
      products={products}
      errorMessage={errorMessage}
      supabaseConfigured={supabaseConfigured}
      restockLogsAvailable={restockLogsAvailable}
    />
  );
}
