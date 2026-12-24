/**
 * Memastikan URL redirect setelah login hanya menuju path internal yang aman.
 * Mencegah open redirect (misal `https://evil.com` atau `//evil.com`).
 */
export function getSafeNextPath(
  rawNext: string | null | undefined,
  fallback = "/admin",
): string {
  if (!rawNext || typeof rawNext !== "string") {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed === "/login" ||
    trimmed.startsWith("/login?")
  ) {
    return fallback;
  }

  return trimmed;
}

/**
 * Mengecek apakah variabel environment Supabase sudah terkonfigurasi.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/**
 * Menerjemahkan pesan error umum dari Supabase Auth ke bahasa Indonesia yang jelas.
 */
export function mapAuthErrorMessage(message: string): string {
  const lower = message.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Email atau password salah. Silakan periksa kembali.";
  }
  if (lower.includes("email not confirmed")) {
    return "Email belum dikonfirmasi. Silakan cek kotak masuk email Anda.";
  }
  if (
    lower.includes("too many requests") ||
    lower.includes("rate limit")
  ) {
    return "Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi.";
  }
  if (lower.includes("network") || lower.includes("fetch failed")) {
    return "Koneksi ke server gagal. Periksa jaringan internet Anda.";
  }
  if (lower.includes("user banned") || lower.includes("disabled")) {
    return "Akun ini sedang dinonaktifkan.";
  }

  return "Gagal masuk. Pastikan email dan password benar lalu coba lagi.";
}
