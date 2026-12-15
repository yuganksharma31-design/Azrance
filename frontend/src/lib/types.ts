export interface FragranceNote {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  color_hex: string;
  visual_shape: string;
  layer?: "top" | "heart" | "base";
  intensity?: number;
}

export interface ProductImage {
  id: number;
  image_url: string;
  alt_text: string;
  is_primary: boolean;
  sort_order: number;
}

export interface ProductVariant {
  id: number;
  sku: string;
  size_label: string;
  volume_ml: number;
  price: number;
  compare_at_price: number | null;
  weight_grams: number;
  is_tester: boolean;
  is_returnable: boolean;
  is_active: boolean;
  available_stock: number;
  low_stock: boolean;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  subtitle: string | null;
  inspired_by: string | null;
  category: string;
  collection_name: string;
  scent_family: string;
  concentration: string;
  occasions: string | null;
  atmosphere_theme: string;
  liquid_color_hex: string;
  short_description: string;
  fragrance_story: string;
  is_bestseller: boolean;
  is_new_arrival: boolean;
  is_signature: boolean;
  contains_alcohol: boolean;
  is_dangerous_goods: boolean;
  hsn_code: string;
  images: ProductImage[];
  variants: ProductVariant[];
  top_notes: FragranceNote[];
  heart_notes: FragranceNote[];
  base_notes: FragranceNote[];
  average_rating: number;
  review_count: number;
}

export interface CartItem {
  id: number;
  variant_id: number;
  product_id: number;
  product_slug: string;
  product_name: string;
  category: string;
  size_label: string;
  sku: string;
  unit_price: number;
  compare_at_price: number | null;
  quantity: number;
  line_total: number;
  available_stock: number;
  image_url: string | null;
  all_variants: { id: number; size_label: string; price: number }[];
}

export interface CartState {
  session_token: string;
  coupon_code: string | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  estimated_shipping: number;
  free_shipping_threshold: number;
}

export interface CourierOption {
  courier_company_id: number;
  courier_name: string;
  rate: number;
  cod_charges: number;
  estimated_delivery_days: string;
  etd: string | null;
  is_surface: boolean;
  cod: number;
  rating: number;
  dg_eligible?: boolean;
}
