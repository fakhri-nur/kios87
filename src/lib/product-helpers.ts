import type { ProductType } from "@/types/database";

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  ready: "Barang Jadi",
  raw: "Bahan Baku",
  crafted: "Produk Olahan",
};

export const PRODUCT_TYPE_BADGE_CLASSES: Record<ProductType, string> = {
  ready: "bg-sky-100 text-sky-800",
  raw: "bg-amber-100 text-amber-800",
  crafted: "bg-teal-100 text-teal-800",
};

export const COMMON_BASE_UNITS = [
  "pcs",
  "butir",
  "gram",
  "ml",
  "porsi",
  "bungkus",
  "botol",
  "cup",
] as const;

export function slugifyCategory(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function formatQty(qty: number): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 4,
  }).format(safe);
}
