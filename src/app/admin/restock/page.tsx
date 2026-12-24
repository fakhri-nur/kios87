import { isSupabaseConfigured } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RestockClient } from "@/components/admin/restock/RestockClient";
import type { Product, RestockLog, UnitConversion } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminRestockPage() {
  const supabaseConfigured = isSupabaseConfigured();
  let products: Product[] = [];
  let conversions: UnitConversion[] = [];
  let logs: RestockLog[] = [];
  let errorMessage: string | null = null;
  let restockLogsAvailable = true;

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const [productsRes, conversionsRes, logsRes] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("is_active", true)
          .order("name", { ascending: true }),
        supabase
          .from("unit_conversions")
          .select("*")
          .order("conversion_factor", { ascending: false }),
        supabase
          .from("restock_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      if (productsRes.error) {
        errorMessage = `Gagal memuat produk: ${productsRes.error.message}`;
      } else {
        products = (productsRes.data ?? []) as Product[];
      }

      if (!conversionsRes.error) {
        conversions = (conversionsRes.data ?? []) as UnitConversion[];
      }

      if (logsRes.error) {
        restockLogsAvailable = false;
      } else {
        logs = (logsRes.data ?? []) as RestockLog[];
      }
    } catch {
      errorMessage = "Tidak dapat terhubung ke database Supabase saat ini.";
    }
  }

  return (
    <RestockClient
      products={products}
      conversions={conversions}
      logs={logs}
      errorMessage={errorMessage}
      supabaseConfigured={supabaseConfigured}
      restockLogsAvailable={restockLogsAvailable}
    />
  );
}
