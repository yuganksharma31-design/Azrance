"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { FragranceNote, Product } from "@/lib/types";

const FragranceNotes3D = dynamic(
  () => import("@/components/three/FragranceNotes3D").then((m) => m.FragranceNotes3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[460px] lg:h-[540px] bg-obsidian border border-gold/20 flex items-center justify-center text-xs tracking-luxury uppercase text-gold/70">
        Illuminating 3D Fragrance Composition...
      </div>
    ),
  }
);

interface InteractivePyramidProps {
  product: Product;
  show3D?: boolean;
}

export function InteractivePyramid({ product, show3D = true }: InteractivePyramidProps) {
  const [activeLayer, setActiveLayer] = useState<"all" | "top" | "heart" | "base">("all");
  const [selectedNote, setSelectedNote] = useState<FragranceNote | null>(
    product.top_notes[0] || product.heart_notes[0] || product.base_notes[0] || null
  );

  React.useEffect(() => {
    setSelectedNote(
      product.top_notes[0] || product.heart_notes[0] || product.base_notes[0] || null
    );
    setActiveLayer("all");
  }, [product]);

  const layers: {
    key: "top" | "heart" | "base";
    title: string;
    subtitle: string;
    notes: FragranceNote[];
  }[] = [
    {
      key: "top",
      title: "TOP NOTES",
      subtitle: "The First Impression",
      notes: product.top_notes,
    },
    {
      key: "heart",
      title: "HEART NOTES",
      subtitle: "The Soul of the Fragrance",
      notes: product.heart_notes,
    },
    {
      key: "base",
      title: "BASE NOTES",
      subtitle: "The Lasting Signature",
      notes: product.base_notes,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Layer Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: "Full Pyramid" },
            { id: "top", label: "Top Notes" },
            { id: "heart", label: "Heart Notes" },
            { id: "base", label: "Base Notes" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveLayer(tab.id)}
            className={`px-4 py-2 text-xs tracking-luxury uppercase border transition-colors ${
              activeLayer === tab.id
                ? "bg-gold text-obsidian border-gold font-semibold"
                : "bg-charcoal/50 text-ivory/75 border-gold/20 hover:border-gold/60"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className={show3D ? "grid grid-cols-1 lg:grid-cols-12 gap-8 items-start" : "space-y-6"}>
        {show3D && (
          <div className="lg:col-span-7">
            <FragranceNotes3D
              perfumeName={product.name}
              liquidColor={product.liquid_color_hex}
              slug={product.slug}
              topNotes={product.top_notes}
              heartNotes={product.heart_notes}
              baseNotes={product.base_notes}
              activeLayer={activeLayer}
              selectedNote={selectedNote}
              onSelectNote={setSelectedNote}
            />
          </div>
        )}

        <div className={show3D ? "lg:col-span-5 space-y-5" : "grid grid-cols-1 md:grid-cols-3 gap-6"}>
          {layers.map((layer) => {
            const dimmed = activeLayer !== "all" && activeLayer !== layer.key;
            return (
              <motion.div
                key={layer.key}
                animate={{ opacity: dimmed ? 0.35 : 1 }}
                className="p-5 bg-onyx border border-gold/20 space-y-3"
              >
                <div className="flex items-baseline justify-between border-b border-white/10 pb-2">
                  <h4 className="text-xs tracking-luxury uppercase text-gold font-medium">
                    {layer.title}
                  </h4>
                  <span className="text-[11px] text-muted italic">{layer.subtitle}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {layer.notes.map((n) => {
                    const isSel = selectedNote?.id === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setSelectedNote(n)}
                        className={`px-3 py-1.5 text-xs border transition-all flex items-center gap-2 ${
                          isSel
                            ? "border-gold bg-gold/15 text-gold"
                            : "border-white/15 bg-charcoal/60 text-ivory/85 hover:border-gold/50"
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block border border-white/20"
                          style={{ backgroundColor: n.color_hex }}
                        />
                        {n.name}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            );
          })}

          {selectedNote && (
            <div className="p-5 bg-charcoal/80 border border-gold/35 space-y-2 md:col-span-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] tracking-luxury uppercase text-gold">
                  Ingredient Profile · {selectedNote.category}
                </span>
                <span
                  className="w-3 h-3 rounded-full border border-white/20"
                  style={{ backgroundColor: selectedNote.color_hex }}
                />
              </div>
              <h5 className="font-serif text-2xl text-ivory">{selectedNote.name}</h5>
              <p className="text-sm text-ivory/80 leading-relaxed">{selectedNote.description}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
