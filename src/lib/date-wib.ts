/**
 * Helper tanggal & waktu berbasis zona waktu WIB (Asia/Jakarta, UTC+7).
 * Memastikan transaksi malam hari (misal 23:30 WIB = 16:30 UTC) tidak salah tanggal.
 */

export const WIB_TIME_ZONE = "Asia/Jakarta";
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: string | null | undefined): value is string {
  if (!value || !DATE_ONLY_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00+07:00`);
  return !Number.isNaN(parsed.getTime());
}

/**
 * Mengembalikan tanggal hari ini dalam format `YYYY-MM-DD` sesuai WIB.
 */
export function getWibDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Menggeser tanggal `YYYY-MM-DD` sebanyak `deltaDays` hari kalender.
 */
export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const base = new Date(`${dateStr}T12:00:00+07:00`);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return getWibDateString(base);
}

/**
 * Awal hari WIB (`00:00:00.000+07:00`) sebagai ISO UTC string untuk query Supabase.
 */
export function getWibDayStartIso(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00.000+07:00`).toISOString();
}

/**
 * Akhir hari WIB (`23:59:59.999+07:00`) sebagai ISO UTC string untuk query Supabase.
 */
export function getWibDayEndIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999+07:00`).toISOString();
}

export type ReportPreset = "today" | "7d" | "month" | "custom";

export function getWibPresetRange(
  preset: Exclude<ReportPreset, "custom">,
  now: Date = new Date(),
): { startDate: string; endDate: string } {
  const today = getWibDateString(now);

  if (preset === "7d") {
    return {
      startDate: addDaysToDateString(today, -6),
      endDate: today,
    };
  }

  if (preset === "month") {
    const [year, month] = today.split("-");
    return {
      startDate: `${year}-${month}-01`,
      endDate: today,
    };
  }

  return {
    startDate: today,
    endDate: today,
  };
}

export function formatWibDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: WIB_TIME_ZONE,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatWibDateShort(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: WIB_TIME_ZONE,
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(`${dateStr}T12:00:00+07:00`));
  } catch {
    return dateStr;
  }
}
