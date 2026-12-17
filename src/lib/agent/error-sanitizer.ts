/**
 * Converts raw RouterOS REST or Node network errors into safe, plain-Indonesian
 * messages without leaking internal host IPs, ports, REST paths, or MikroTik `.id` tokens.
 */
export function sanitizeRouterErrorForUser(
  err: unknown,
  fallbackMessage: string
): string {
  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();

  if (
    lower.includes("timeout") ||
    lower.includes("econnrefused") ||
    lower.includes("ehostunreach") ||
    lower.includes("enetunreach") ||
    lower.includes("enotfound") ||
    lower.includes("offline")
  ) {
    return "Router target tidak dapat dijangkau. Pastikan perangkat aktif dan dapat diakses.";
  }

  if (lower.includes("401") || lower.includes("unauthorized")) {
    return "Autentikasi ke RouterOS gagal. Periksa kredensial akun layanan router.";
  }

  if (lower.includes("already have") || lower.includes("already exists")) {
    return "Pengaturan serupa sudah ada di router (konflik duplikasi nama atau nilai).";
  }

  if (
    lower.includes("http 400") ||
    lower.includes("bad request") ||
    lower.includes("input does not match")
  ) {
    return "RouterOS menolak salah satu parameter perubahan karena tidak cocok dengan kondisi perangkat.";
  }

  if (lower.includes("http 404") || lower.includes("tidak ditemukan")) {
    return "Objek konfigurasi yang dirujuk tidak ditemukan pada router.";
  }

  if (lower.includes("simulasi kegagalan")) {
    return raw;
  }

  return fallbackMessage;
}
