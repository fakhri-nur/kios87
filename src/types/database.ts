/**
 * Tipe data TypeScript yang sinkron dengan `schema.sql` di Supabase.
 */

export type ProductType = "ready" | "raw" | "crafted";
export type TransactionType = "sale" | "personal_use";
export type TransactionStatus = "completed" | "void";
export type PaymentMethod = "cash" | "qris" | "transfer" | "none";
export type AvailabilityStatus = "tersedia" | "sisa_sedikit";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  category_id: string | null;
  sku: string | null;
  name: string;
  type: ProductType;
  description: string | null;
  image_url: string | null;
  base_unit: string;
  stock_qty: number;
  min_stock_qty: number;
  avg_cost: number;
  sell_price: number;
  recipe_yield_qty: number;
  is_for_sale: boolean;
  is_available_online: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UnitConversion {
  id: string;
  product_id: string;
  unit_name: string;
  conversion_factor: number;
  is_default_purchase: boolean;
  last_buy_price?: number | null;
  created_at: string;
  updated_at: string;
}

export interface RestockLog {
  id: string;
  product_id: string;
  unit_conversion_id: string | null;
  unit_name: string;
  purchase_qty: number;
  conversion_factor: number;
  added_base_qty: number;
  purchase_total_price: number;
  incoming_unit_cost: number;
  old_stock_qty: number;
  new_stock_qty: number;
  old_avg_cost: number;
  new_avg_cost: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Recipe {
  id: string;
  product_id: string;
  ingredient_product_id: string;
  qty_used: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeOverhead {
  id: string;
  product_id: string;
  name: string;
  cost_amount: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  transaction_code: string;
  type: TransactionType;
  status: TransactionStatus;
  payment_method: PaymentMethod;
  cash_received: number;
  total_revenue: number;
  total_cogs: number;
  gross_profit: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionItem {
  id: string;
  transaction_id: string;
  product_id: string;
  product_name_snapshot: string;
  product_type_snapshot: ProductType;
  base_unit_snapshot: string;
  qty: number;
  unit_price: number;
  unit_cost_snapshot: number;
  subtotal_revenue: number;
  subtotal_cogs: number;
  subtotal_profit: number;
  created_at: string;
}

/**
 * Representasi aman dari view `public_catalog_products` untuk halaman publik `/`.
 * Tidak memuat HPP (`avg_cost`) dan tidak memuat angka stok eksak (`stock_qty`).
 */
export interface PublicCatalogProduct {
  id: string;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  sku: string | null;
  name: string;
  type: ProductType;
  description: string | null;
  image_url: string | null;
  base_unit: string;
  sell_price: number;
  availability_status: AvailabilityStatus;
  updated_at: string;
}

/**
 * Helper tipe Database kompatibel dengan `createClient<Database>()`.
 */
export interface Database {
  public: {
    Tables: {
      categories: {
        Row: Category;
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: Product;
        Insert: {
          id?: string;
          category_id?: string | null;
          sku?: string | null;
          name: string;
          type?: ProductType;
          description?: string | null;
          image_url?: string | null;
          base_unit?: string;
          stock_qty?: number;
          min_stock_qty?: number;
          avg_cost?: number;
          sell_price?: number;
          recipe_yield_qty?: number;
          is_for_sale?: boolean;
          is_available_online?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          category_id?: string | null;
          sku?: string | null;
          name?: string;
          type?: ProductType;
          description?: string | null;
          image_url?: string | null;
          base_unit?: string;
          stock_qty?: number;
          min_stock_qty?: number;
          avg_cost?: number;
          sell_price?: number;
          recipe_yield_qty?: number;
          is_for_sale?: boolean;
          is_available_online?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      unit_conversions: {
        Row: UnitConversion;
        Insert: {
          id?: string;
          product_id: string;
          unit_name: string;
          conversion_factor: number;
          is_default_purchase?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          unit_name?: string;
          conversion_factor?: number;
          is_default_purchase?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "unit_conversions_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      recipes: {
        Row: Recipe;
        Insert: {
          id?: string;
          product_id: string;
          ingredient_product_id: string;
          qty_used: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          ingredient_product_id?: string;
          qty_used?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipes_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recipes_ingredient_product_id_fkey";
            columns: ["ingredient_product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_overheads: {
        Row: RecipeOverhead;
        Insert: {
          id?: string;
          product_id: string;
          name: string;
          cost_amount: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          name?: string;
          cost_amount?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_overheads_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      transactions: {
        Row: Transaction;
        Insert: {
          id?: string;
          transaction_code: string;
          type?: TransactionType;
          status?: TransactionStatus;
          payment_method?: PaymentMethod;
          cash_received?: number;
          total_revenue?: number;
          total_cogs?: number;
          gross_profit?: number;
          notes?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          transaction_code?: string;
          type?: TransactionType;
          status?: TransactionStatus;
          payment_method?: PaymentMethod;
          cash_received?: number;
          total_revenue?: number;
          total_cogs?: number;
          gross_profit?: number;
          notes?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      transaction_items: {
        Row: TransactionItem;
        Insert: {
          id?: string;
          transaction_id: string;
          product_id: string;
          product_name_snapshot: string;
          product_type_snapshot: ProductType;
          base_unit_snapshot: string;
          qty: number;
          unit_price?: number;
          unit_cost_snapshot?: number;
          subtotal_revenue?: number;
          subtotal_cogs?: number;
          subtotal_profit?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          transaction_id?: string;
          product_id?: string;
          product_name_snapshot?: string;
          product_type_snapshot?: ProductType;
          base_unit_snapshot?: string;
          qty?: number;
          unit_price?: number;
          unit_cost_snapshot?: number;
          subtotal_revenue?: number;
          subtotal_cogs?: number;
          subtotal_profit?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transaction_items_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transaction_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      public_catalog_products: {
        Row: PublicCatalogProduct;
        Relationships: [];
      };
    };
    Functions: Record<string, never>;
    Enums: {
      product_type: ProductType;
      transaction_type: TransactionType;
      transaction_status: TransactionStatus;
      payment_method: PaymentMethod;
    };
    CompositeTypes: Record<string, never>;
  };
}
