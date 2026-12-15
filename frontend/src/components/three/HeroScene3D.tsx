"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, Sparkles } from "@react-three/drei";
import { AzranceBottleModel } from "./AzranceBottleModel";

function checkWebGLSupport(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function HeroStudioStage({
  perfumeName,
  liquidColor,
  slug,
  scrollProgress,
  mouseRef,
  isMobile,
  reducedMotion,
}: {
  perfumeName: string;
  liquidColor: string;
  slug?: string;
  scrollProgress: number;
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
  isMobile: boolean;
  reducedMotion: boolean;
}) {
  const bottleRef = useRef<THREE.Group>(null);
  const rimLightRef = useRef<THREE.SpotLight>(null);
  const { camera } = useThree();

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (bottleRef.current && !reducedMotion) {
      const targetY =
        Math.sin(t * 0.35) * 0.28 +
        mouseRef.current.x * 0.35 +
        scrollProgress * Math.PI * 0.55;
      const targetX = mouseRef.current.y * 0.1 - scrollProgress * 0.08;
      bottleRef.current.rotation.y = THREE.MathUtils.lerp(
        bottleRef.current.rotation.y,
        targetY,
        0.06
      );
      bottleRef.current.rotation.x = THREE.MathUtils.lerp(
        bottleRef.current.rotation.x,
        targetX,
        0.06
      );
      bottleRef.current.position.y = Math.sin(t * 1.1) * 0.04;
    }

    if (rimLightRef.current && !reducedMotion) {
      rimLightRef.current.intensity = 65 + Math.sin(t * 0.8) * 12;
    }

    const baseZ = isMobile ? 5.6 : 5.9;
    camera.position.z = THREE.MathUtils.lerp(
      camera.position.z,
      baseZ - scrollProgress * 0.65,
      0.06
    );
  });

  return (
    <>
      <color attach="background" args={["#080808"]} />
      <fog attach="fog" args={["#080808", 7, 16]} />

      <ambientLight intensity={0.35} />
      <spotLight
        position={[4.5, 7, 5.5]}
        angle={0.42}
        penumbra={0.85}
        intensity={135}
        color="#ffe6bd"
        castShadow
      />
      <spotLight
        ref={rimLightRef}
        position={[-5, 3.5, -3.5]}
        angle={0.55}
        penumbra={1}
        intensity={70}
        color="#c6a66b"
      />
      <pointLight position={[0, -1.6, 2.8]} intensity={14} distance={10} color="#c6a66b" />

      <Environment resolution={isMobile ? 128 : 256}>
        <group rotation={[-Math.PI / 4, 0, 0]}>
          <Lightformer
            form="rect"
            intensity={3}
            color="#fff2d6"
            position={[0, 4, 4]}
            scale={[6, 2, 1]}
          />
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#c6a66b"
            position={[-4, 1, 2]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[4, 5, 1]}
          />
          <Lightformer
            form="rect"
            intensity={2}
            color="#f4efe7"
            position={[4, 2, 2]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={[4, 5, 1]}
          />
        </group>
      </Environment>

      <group ref={bottleRef} position={[0, -0.15, 0]}>
        <AzranceBottleModel
          perfumeName={perfumeName}
          liquidColor={liquidColor}
          slug={slug}
          scale={isMobile ? 0.92 : 1.0}
        />
      </group>

      {!reducedMotion && (
        <Sparkles
          count={isMobile ? 28 : 65}
          scale={[6.5, 4.5, 4]}
          size={isMobile ? 1.6 : 2.1}
          speed={0.25}
          opacity={0.55}
          color="#C6A66B"
        />
      )}

      <ContactShadows
        position={[0, -1.3, 0]}
        opacity={0.65}
        scale={8}
        blur={2.2}
        far={4}
        color="#000000"
      />
    </>
  );
}

interface HeroScene3DProps {
  perfumeName?: string;
  liquidColor?: string;
  slug?: string;
  scrollProgress?: number;
}

export function HeroScene3D({
  perfumeName = "Bleu Intense",
  liquidColor = "#DCE5EC",
  slug = "blue-intense",
  scrollProgress = 0,
}: HeroScene3DProps) {
  const mouseRef = useRef({ x: 0, y: 0 });
  const [webglOk, setWebglOk] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setWebglOk(checkWebGLSupport());
    const mqMobile = window.matchMedia("(max-width: 1023px)");
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    setIsMobile(mqMobile.matches);
    setReducedMotion(mqMotion.matches);

    const onChange = () => {
      setIsMobile(mqMobile.matches);
      setReducedMotion(mqMotion.matches);
    };
    mqMobile.addEventListener("change", onChange);
    mqMotion.addEventListener("change", onChange);
    return () => {
      mqMobile.removeEventListener("change", onChange);
      mqMotion.removeEventListener("change", onChange);
    };
  }, []);

  if (!webglOk) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-obsidian">
        <img
          src="/images/azrance/products/blue-intense-1.jpg"
          alt={`AZRANCE ${perfumeName} Eau De Parfum`}
          className="max-h-full max-w-full object-contain opacity-95"
        />
      </div>
    );
  }

  return (
    <div
      className="w-full h-full"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        mouseRef.current = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
        };
      }}
    >
      <Canvas
        shadows
        dpr={isMobile ? [1, 1.35] : [1, 2]}
        camera={{ position: [0, 0.25, isMobile ? 5.6 : 5.9], fov: 36 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      >
        <HeroStudioStage
          perfumeName={perfumeName}
          liquidColor={liquidColor}
          slug={slug}
          scrollProgress={scrollProgress}
          mouseRef={mouseRef}
          isMobile={isMobile}
          reducedMotion={reducedMotion}
        />
      </Canvas>
    </div>
  );
}
