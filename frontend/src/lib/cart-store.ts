"use client";

import { create } from "zustand";
import { apiFetch, getOrCreateCartSession } from "./api";
import { CartState } from "./types";

interface CartStore {
  cart: CartState | null;
  drawerOpen: boolean;
  loading: boolean;
  error: string | null;
  setDrawerOpen: (open: boolean) => void;
  fetchCart: () => Promise<void>;
  addItem: (variantId: number, quantity?: number) => Promise<void>;
  updateItem: (itemId: number, quantity?: number, newVariantId?: number) => Promise<void>;
  removeItem: (itemId: number) => Promise<void>;
  applyCoupon: (code: string) => Promise<void>;
  removeCoupon: () => Promise<void>;
}

export const useCartStore = create<CartStore>((set, get) => ({
  cart: null,
  drawerOpen: false,
  loading: false,
  error: null,

  setDrawerOpen: (open) => set({ drawerOpen: open }),

  fetchCart: async () => {
    try {
      const sess = getOrCreateCartSession();
      const data = await apiFetch<CartState>(`/cart/${sess}`);
      set({ cart: data, error: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : "Failed to load cart" });
    }
  },

  addItem: async (variantId, quantity = 1) => {
    set({ loading: true, error: null });
    try {
      const sess = getOrCreateCartSession();
      const data = await apiFetch<CartState>(`/cart/${sess}/items`, {
        method: "POST",
        body: JSON.stringify({ variant_id: variantId, quantity }),
      });
      set({ cart: data, drawerOpen: true, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to add item",
      });
      throw err;
    }
  },

  updateItem: async (itemId, quantity, newVariantId) => {
    set({ loading: true, error: null });
    try {
      const sess = getOrCreateCartSession();
      const data = await apiFetch<CartState>(`/cart/${sess}/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity, new_variant_id: newVariantId }),
      });
      set({ cart: data, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to update item",
      });
    }
  },

  removeItem: async (itemId) => {
    set({ loading: true, error: null });
    try {
      const sess = getOrCreateCartSession();
      const data = await apiFetch<CartState>(`/cart/${sess}/items/${itemId}`, {
        method: "DELETE",
      });
      set({ cart: data, loading: false });
    } catch (err) {
      set({ loading: false });
    }
  },

  applyCoupon: async (code) => {
    set({ loading: true, error: null });
    try {
      const sess = getOrCreateCartSession();
      const data = await apiFetch<CartState>(`/cart/${sess}/coupon`, {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      set({ cart: data, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Invalid coupon",
      });
      throw err;
    }
  },

  removeCoupon: async () => {
    const sess = getOrCreateCartSession();
    const data = await apiFetch<CartState>(`/cart/${sess}/coupon`, {
      method: "DELETE",
    });
    set({ cart: data, error: null });
  },
}));
