/**
 * Fungsi murni (pure functions) untuk kalkulasi stok, HPP rata-rata,
 * HPP resep produk olahan (`crafted`), dan subtotal transaksi.
 *
 * Tidak memiliki side effect dan tidak bergantung pada Supabase/browser.
 */

import type { AvailabilityStatus, TransactionType } from "@/types/database";

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

/**
 * Membulatkan nominal uang (Rupiah) ke 2 angka desimal sesuai numeric(14,2).
 */
export const roundMoney = (value: number): number => roundTo(value, 2);

/**
 * Membulatkan kuantitas stok ke 4 angka desimal sesuai numeric(14,4).
 */
export const roundQty = (value: number): number => roundTo(value, 4);

/**
 * Format angka ke format mata uang Rupiah (contoh: Rp 12.500).
 */
export function formatRupiah(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(safeAmount);
}

// -----------------------------------------------------------------------------
// 1. KALKULASI KULAKAN MULTI-SATUAN & HPP RATA-RATA (AVERAGE COST)
// -----------------------------------------------------------------------------

export interface RestockAverageCostInput {
  /** Stok saat ini di database (dalam `base_unit`). */
  currentStockQty: number;
  /** HPP rata-rata saat ini per `base_unit`. */
  currentAvgCost: number;
  /** Jumlah beli dalam satuan kulakan (misal: 2 dus). */
  purchaseQty: number;
  /** Faktor konversi ke `base_unit` (misal: 1 dus = 40 pcs -> 40). */
  conversionFactor: number;
  /** Total harga beli untuk seluruh `purchaseQty` tersebut. */
  purchaseTotalPrice: number;
}

export interface RestockAverageCostResult {
  /** Tambahan stok dalam `base_unit` (`purchaseQty * conversionFactor`). */
  addedBaseQty: number;
  /** Stok akhir setelah kulakan (dalam `base_unit`). */
  newStockQty: number;
  /** Harga modal per `base_unit` dari barang kulakan baru. */
  incomingUnitCost: number;
  /** Nilai persediaan lama (sebelum kulakan). */
  previousInventoryValue: number;
  /** Nilai persediaan yang baru masuk. */
  incomingInventoryValue: number;
  /** Total nilai persediaan setelah kulakan. */
  newInventoryValue: number;
  /** HPP rata-rata baru per `base_unit`. */
  newAvgCost: number;
}

/**
 * Menghitung stok masuk & HPP rata-rata baru saat kulakan multi-satuan.
 *
 * Rumus weighted average cost:
 *   newAvgCost = (stokLama * hppLama + totalHargaBeliBaru) / (stokLama + qtyMasukBase)
 *
 * Jika `currentStockQty <= 0`, maka HPP baru langsung memakai harga modal per
 * `base_unit` dari kulakan masuk agar saldo awal 0/minus tidak merusak rata-rata.
 */
export function calculateRestockAverageCost(
  input: RestockAverageCostInput,
): RestockAverageCostResult {
  const {
    currentStockQty,
    currentAvgCost,
    purchaseQty,
    conversionFactor,
    purchaseTotalPrice,
  } = input;

  if (!Number.isFinite(currentStockQty) || !Number.isFinite(currentAvgCost)) {
    throw new Error("Stok dan HPP saat ini harus berupa angka valid.");
  }
  if (currentAvgCost < 0) {
    throw new Error("HPP saat ini tidak boleh negatif.");
  }
  if (purchaseQty <= 0 || !Number.isFinite(purchaseQty)) {
    throw new Error("Jumlah kulakan harus lebih besar dari 0.");
  }
  if (conversionFactor <= 0 || !Number.isFinite(conversionFactor)) {
    throw new Error("Faktor konversi satuan harus lebih besar dari 0.");
  }
  if (purchaseTotalPrice < 0 || !Number.isFinite(purchaseTotalPrice)) {
    throw new Error("Total harga kulakan tidak boleh negatif.");
  }

  const addedBaseQty = roundQty(purchaseQty * conversionFactor);
  const incomingUnitCost = roundMoney(purchaseTotalPrice / addedBaseQty);
  const newStockQty = roundQty(currentStockQty + addedBaseQty);

  const effectiveOldStock = Math.max(0, currentStockQty);
  const previousInventoryValue = roundMoney(effectiveOldStock * currentAvgCost);
  const incomingInventoryValue = roundMoney(purchaseTotalPrice);
  const newInventoryValue = roundMoney(
    previousInventoryValue + incomingInventoryValue,
  );

  const denominatorQty = effectiveOldStock + addedBaseQty;
  const newAvgCost =
    effectiveOldStock <= 0
      ? incomingUnitCost
      : roundMoney(newInventoryValue / denominatorQty);

  return {
    addedBaseQty,
    newStockQty,
    incomingUnitCost,
    previousInventoryValue,
    incomingInventoryValue,
    newInventoryValue,
    newAvgCost,
  };
}

// -----------------------------------------------------------------------------
// 2. KALKULASI HPP PRODUK OLAHAN (`crafted`)
// -----------------------------------------------------------------------------

export interface RecipeIngredientCostItem {
  /** Jumlah bahan yang dipakai per batch (dalam `base_unit` bahan tersebut). */
  qtyUsed: number;
  /** HPP rata-rata bahan per `base_unit` (`products.avg_cost`). */
  unitCost: number;
}

export interface RecipeOverheadCostItem {
  /** Biaya overhead tetap per batch (gas, minyak goreng, kemasan, dsb). */
  costAmount: number;
}

export interface CraftedUnitCostInput {
  /** Daftar bahan baku dalam 1 batch resep. */
  ingredients: RecipeIngredientCostItem[];
  /** Daftar biaya overhead tetap dalam 1 batch resep. */
  overheads: RecipeOverheadCostItem[];
  /** Jumlah hasil porsi dari 1 batch resep (`products.recipe_yield_qty`). */
  yieldQty: number;
}

export interface CraftedUnitCostResult {
  /** Total biaya seluruh bahan baku untuk 1 batch. */
  totalIngredientCost: number;
  /** Total seluruh biaya overhead untuk 1 batch. */
  totalOverheadCost: number;
  /** Total biaya produksi 1 batch (`totalIngredientCost + totalOverheadCost`). */
  totalBatchCost: number;
  /** Jumlah hasil porsi per batch. */
  yieldQty: number;
  /** HPP per porsi (`totalBatchCost / yieldQty`). */
  unitCost: number;
}

/**
 * Menghitung total HPP per porsi untuk produk olahan (`crafted`).
 *
 * Rumus:
 *   unitCost = (total harga bahan + total overhead) / jumlah hasil porsi
 */
export function calculateCraftedUnitCost(
  input: CraftedUnitCostInput,
): CraftedUnitCostResult {
  const { ingredients, overheads, yieldQty } = input;

  if (yieldQty <= 0 || !Number.isFinite(yieldQty)) {
    throw new Error("Jumlah hasil porsi (yieldQty) harus lebih besar dari 0.");
  }

  let totalIngredientRaw = 0;
  for (const item of ingredients) {
    if (item.qtyUsed < 0 || !Number.isFinite(item.qtyUsed)) {
      throw new Error("Jumlah bahan baku pada resep tidak boleh negatif.");
    }
    if (item.unitCost < 0 || !Number.isFinite(item.unitCost)) {
      throw new Error("HPP bahan baku pada resep tidak boleh negatif.");
    }
    totalIngredientRaw += item.qtyUsed * item.unitCost;
  }

  let totalOverheadRaw = 0;
  for (const overhead of overheads) {
    if (overhead.costAmount < 0 || !Number.isFinite(overhead.costAmount)) {
      throw new Error("Biaya overhead tidak boleh negatif.");
    }
    totalOverheadRaw += overhead.costAmount;
  }

  const totalIngredientCost = roundMoney(totalIngredientRaw);
  const totalOverheadCost = roundMoney(totalOverheadRaw);
  const totalBatchCost = roundMoney(totalIngredientCost + totalOverheadCost);
  const unitCost = roundMoney(totalBatchCost / yieldQty);

  return {
    totalIngredientCost,
    totalOverheadCost,
    totalBatchCost,
    yieldQty: roundQty(yieldQty),
    unitCost,
  };
}

// -----------------------------------------------------------------------------
// 3. KALKULASI ITEM TRANSAKSI (`sale` vs `personal_use`)
// -----------------------------------------------------------------------------

export interface TransactionItemTotalsInput {
  type: TransactionType;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface TransactionItemTotalsResult {
  unitPrice: number;
  subtotalRevenue: number;
  subtotalCogs: number;
  subtotalProfit: number;
}

/**
 * Menghitung omzet, HPP, dan laba kotor untuk satu baris transaksi kasir.
 * - `sale`: omzet = harga jual * qty, laba kotor = omzet - HPP
 * - `personal_use`: omzet = 0, laba kotor = 0, dicatat sebesar nilai HPP
 */
export function calculateTransactionItemTotals(
  input: TransactionItemTotalsInput,
): TransactionItemTotalsResult {
  const { type, qty, unitPrice, unitCost } = input;

  if (qty <= 0 || !Number.isFinite(qty)) {
    throw new Error("Kuantitas transaksi harus lebih besar dari 0.");
  }
  if (unitPrice < 0 || !Number.isFinite(unitPrice)) {
    throw new Error("Harga jual tidak boleh negatif.");
  }
  if (unitCost < 0 || !Number.isFinite(unitCost)) {
    throw new Error("HPP tidak boleh negatif.");
  }

  const subtotalCogs = roundMoney(unitCost * qty);

  if (type === "personal_use") {
    return {
      unitPrice: 0,
      subtotalRevenue: 0,
      subtotalCogs,
      subtotalProfit: 0,
    };
  }

  const subtotalRevenue = roundMoney(unitPrice * qty);
  const subtotalProfit = roundMoney(subtotalRevenue - subtotalCogs);

  return {
    unitPrice: roundMoney(unitPrice),
    subtotalRevenue,
    subtotalCogs,
    subtotalProfit,
  };
}

/**
 * Menentukan label ketersediaan katalog publik tanpa membocorkan angka stok eksak.
 */
export function getCatalogAvailabilityStatus(
  stockQty: number,
  minStockQty: number,
): AvailabilityStatus | "habis" {
  if (stockQty <= 0) {
    return "habis";
  }
  if (minStockQty > 0 && stockQty <= minStockQty) {
    return "sisa_sedikit";
  }
  return "tersedia";
}
