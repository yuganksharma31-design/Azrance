"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { RotateCcw, Sparkles } from "lucide-react";
import { FragranceNote } from "@/lib/types";
import { AzranceBottleModel } from "./AzranceBottleModel";
import { InteractiveIngredientNode } from "./IngredientModels";

function checkWebGL(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const c = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

interface PyramidSceneProps {
  perfumeName: string;
  liquidColor: string;
  slug?: string;
  topNotes: FragranceNote[];
  heartNotes: FragranceNote[];
  baseNotes: FragranceNote[];
  activeLayer: "all" | "top" | "heart" | "base";
  selectedNote: FragranceNote | null;
  exploreBottle: boolean;
  resetSignal: number;
  isMobile: boolean;
  reducedMotion: boolean;
  onSelectNote: (note: FragranceNote) => void;
}

function PyramidCanvasScene({
  perfumeName,
  liquidColor,
  slug,
  topNotes,
  heartNotes,
  baseNotes,
  activeLayer,
  selectedNote,
  exploreBottle,
  resetSignal,
  isMobile,
  reducedMotion,
  onSelectNote,
}: PyramidSceneProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();

  const visibleNotes = useMemo(() => {
    const items: {
      note: FragranceNote;
      layer: "top" | "heart" | "base";
      position: [number, number, number];
    }[] = [];

    const addRing = (list: FragranceNote[], layer: "top" | "heart" | "base", radius: number, y: number) => {
      list.forEach((n, i) => {
        const angle = (i / Math.max(1, list.length)) * Math.PI * 2 + (layer === "heart" ? 0.45 : layer === "base" ? 0.9 : 0);
        items.push({
          note: n,
          layer,
          position: [Math.cos(angle) * radius, y, Math.sin(angle) * (radius * 0.68)],
        });
      });
    };

    if (activeLayer === "all" || activeLayer === "top") {
      addRing(topNotes, "top", isMobile ? 2.15 : 2.5, 1.15);
    }
    if (activeLayer === "all" || activeLayer === "heart") {
      addRing(heartNotes, "heart", isMobile ? 2.55 : 2.95, 0.05);
    }
    if (activeLayer === "all" || activeLayer === "base") {
      addRing(baseNotes, "base", isMobile ? 2.8 : 3.25, -1.0);
    }
    return items;
  }, [topNotes, heartNotes, baseNotes, activeLayer, isMobile]);

  const animateCamera = (pos: [number, number, number], target: [number, number, number]) => {
    if (reducedMotion) {
      camera.position.set(...pos);
      if (controlsRef.current) {
        controlsRef.current.target.set(...target);
        controlsRef.current.update();
      }
      return;
    }
    gsap.to(camera.position, {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      duration: 0.9,
      ease: "power3.out",
    });
    if (controlsRef.current) {
      gsap.to(controlsRef.current.target, {
        x: target[0],
        y: target[1],
        z: target[2],
        duration: 0.9,
        ease: "power3.out",
        onUpdate: () => controlsRef.current?.update(),
      });
    }
  };

  // Reset camera or focus bottle / layer smoothly
  useEffect(() => {
    if (exploreBottle) {
      animateCamera([0, 0.25, isMobile ? 4.8 : 4.2], [0, 0.1, 0]);
      return;
    }
    if (activeLayer === "top") {
      animateCamera([0, 1.35, isMobile ? 7.0 : 6.4], [0, 0.8, 0]);
    } else if (activeLayer === "heart") {
      animateCamera([0, 0.45, isMobile ? 7.2 : 6.6], [0, 0.05, 0]);
    } else if (activeLayer === "base") {
      animateCamera([0, -0.35, isMobile ? 7.4 : 6.8], [0, -0.65, 0]);
    } else {
      animateCamera([0, 0.55, isMobile ? 8.2 : 7.3], [0, 0, 0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLayer, exploreBottle, resetSignal, isMobile]);

  const handleSelectIngredient = (note: FragranceNote, pos: [number, number, number]) => {
    onSelectNote(note);
    // Smoothly nudge camera toward ingredient without losing bottle context
    const camX = pos[0] * 0.62;
    const camY = pos[1] + 0.45;
    const camZ = Math.max(5.2, pos[2] + 4.8);
    animateCamera([camX, camY, camZ], [pos[0] * 0.4, pos[1] * 0.55, pos[2] * 0.4]);
  };

  return (
    <>
      <color attach="background" args={["#090909"]} />
      <ambientLight intensity={0.42} />
      <spotLight position={[5, 7, 5]} angle={0.45} penumbra={0.85} intensity={130} color="#ffe3b3" castShadow />
      <spotLight position={[-5, 3, -4]} angle={0.6} penumbra={1} intensity={65} color="#c6a66b" />
      <pointLight position={[0, -1.5, 3]} intensity={14} color="#c6a66b" />

      <Environment resolution={isMobile ? 128 : 256}>
        <Lightformer form="rect" intensity={2.8} color="#fff3d9" position={[0, 4, 4]} scale={[6, 2, 1]} />
        <Lightformer form="rect" intensity={2.0} color="#c6a66b" position={[-4, 1, 2]} rotation={[0, Math.PI / 2, 0]} scale={[4, 5, 1]} />
        <Lightformer form="rect" intensity={1.8} color="#f4efe7" position={[4, 2, 2]} rotation={[0, -Math.PI / 2, 0]} scale={[4, 5, 1]} />
      </Environment>

      {/* Center AZRANCE Bottle */}
      <AzranceBottleModel
        perfumeName={perfumeName}
        liquidColor={liquidColor}
        slug={slug}
        scale={0.78}
        position={[0, -0.15, 0]}
      />

      {/* Realistic Botanical & Resin 3D Ingredients */}
      {!exploreBottle &&
        visibleNotes.map(({ note, layer, position }) => (
          <InteractiveIngredientNode
            key={`${layer}-${note.id}`}
            note={note}
            layer={layer}
            position={position}
            selected={selectedNote?.id === note.id}
            reducedMotion={reducedMotion}
            onSelect={handleSelectIngredient}
          />
        ))}

      <ContactShadows position={[0, -1.65, 0]} frames={1} opacity={0.6} scale={10} blur={2.4} far={4} color="#000000" />

      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        enableZoom
        enableRotate
        minDistance={3.6}
        maxDistance={11.5}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.62}
        autoRotate={!reducedMotion && !selectedNote}
        autoRotateSpeed={0.45}
      />
    </>
  );
}

interface FragranceNotes3DProps {
  perfumeName: string;
  liquidColor: string;
  slug?: string;
  topNotes: FragranceNote[];
  heartNotes: FragranceNote[];
  baseNotes: FragranceNote[];
  activeLayer: "all" | "top" | "heart" | "base";
  selectedNote: FragranceNote | null;
  onSelectNote: (note: FragranceNote) => void;
}

export function FragranceNotes3D({
  perfumeName,
  liquidColor,
  slug,
  topNotes,
  heartNotes,
  baseNotes,
  activeLayer,
  selectedNote,
  onSelectNote,
}: FragranceNotes3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [webglOk, setWebglOk] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [exploreBottle, setExploreBottle] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: "200px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    setWebglOk(checkWebGL());
    const mqM = window.matchMedia("(max-width: 767px)");
    const mqR = window.matchMedia("(prefers-reduced-motion: reduce)");
    setIsMobile(mqM.matches);
    setReducedMotion(mqR.matches);
    const update = () => {
      setIsMobile(mqM.matches);
      setReducedMotion(mqR.matches);
    };
    mqM.addEventListener("change", update);
    mqR.addEventListener("change", update);
    return () => {
      mqM.removeEventListener("change", update);
      mqR.removeEventListener("change", update);
    };
  }, []);

  if (!webglOk) {
    return (
      <div className="h-[380px] sm:h-[460px] flex flex-col items-center justify-center bg-onyx border border-gold/20 p-6 text-center space-y-2">
        <p className="text-sm text-ivory">3D WebGL viewport unavailable on this device.</p>
        <p className="text-xs text-muted">
          Use the interactive Top, Heart, and Base Notes cards beside this panel to inspect every ingredient.
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full h-[400px] sm:h-[480px] lg:h-[540px] relative border border-gold/25 bg-obsidian overflow-hidden">
      <Canvas
        shadows
        frameloop={inView ? "always" : "demand"}
        dpr={isMobile ? [1, 1.25] : [1, 1.5]}
        camera={{ position: [0, 0.55, isMobile ? 8.2 : 7.3], fov: 40 }}
        gl={{ antialias: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <PyramidCanvasScene
          perfumeName={perfumeName}
          liquidColor={liquidColor}
          slug={slug}
          topNotes={topNotes}
          heartNotes={heartNotes}
          baseNotes={baseNotes}
          activeLayer={activeLayer}
          selectedNote={selectedNote}
          exploreBottle={exploreBottle}
          resetSignal={resetSignal}
          isMobile={isMobile}
          reducedMotion={reducedMotion}
          onSelectNote={onSelectNote}
        />
      </Canvas>

      {/* Top Interactive Controls */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <button
          type="button"
          onClick={() => setExploreBottle((prev) => !prev)}
          className={`pointer-events-auto px-3 py-1.5 text-[10px] tracking-luxury uppercase border transition-colors inline-flex items-center gap-1.5 ${
            exploreBottle
              ? "bg-gold text-obsidian border-gold font-semibold"
              : "bg-obsidian/85 text-gold border-gold/35 hover:border-gold"
          }`}
        >
          <Sparkles className="w-3 h-3" />
          {exploreBottle ? "Show Pyramid" : "Inspect Bottle"}
        </button>

        <button
          type="button"
          onClick={() => {
            setExploreBottle(false);
            setResetSignal((n) => n + 1);
          }}
          className="pointer-events-auto px-3 py-1.5 text-[10px] tracking-luxury uppercase border border-gold/35 bg-obsidian/85 text-ivory/90 hover:border-gold hover:text-gold inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3 h-3" />
          Reset Camera
        </button>
      </div>

      {/* Bottom Selected Note / Instructions HUD */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2 text-[10px] sm:text-[11px] tracking-wider uppercase text-muted">
        <span className="bg-obsidian/75 px-2.5 py-1 border border-white/10">
          Drag to rotate · Scroll/pinch to zoom · Click any 3D ingredient
        </span>
        {selectedNote && (
          <span className="bg-obsidian/85 px-3 py-1 border border-gold/35 text-gold">
            {selectedNote.name} · {selectedNote.category}
          </span>
        )}
      </div>
    </div>
  );
}
