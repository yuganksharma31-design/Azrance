"use client";

import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import { OptionalGlbAsset } from "./AssetModelLoader";

/**
 * Renders the matte black & champagne-gold AZRANCE front label texture
 * calibrated directly from blue-intense-1.jpg & desert-gem-1.jpg.
 */
export function useAzranceLabelTexture(perfumeName: string): THREE.CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d")!;

    const drawLabel = (logoImg?: HTMLImageElement) => {
      // Matte obsidian card
      ctx.fillStyle = "#080808";
      ctx.fillRect(0, 0, 1024, 1024);

      // Subtle hairline champagne-gold frame
      ctx.strokeStyle = "#C6A66B";
      ctx.lineWidth = 6;
      ctx.strokeRect(32, 32, 960, 960);

      if (logoImg) {
        // Draw upper portion of brand logo (gold A + swoosh + Azrance + Taha'if of Love)
        const srcW = logoImg.width;
        const srcH = logoImg.height;
        const drawW = 540;
        const drawH = (srcH / srcW) * drawW;
        ctx.drawImage(logoImg, (1024 - drawW) / 2, 70, drawW, drawH);
        // Darken bottom overlap below tagline just in case
        ctx.fillStyle = "#080808";
        ctx.fillRect(50, 560, 924, 410);
      } else {
        // Crisp fallback monogram matching logo.jpg
        ctx.save();
        const grad = ctx.createLinearGradient(380, 100, 660, 320);
        grad.addColorStop(0, "#E5C98B");
        grad.addColorStop(0.5, "#C6A66B");
        grad.addColorStop(1, "#9E7B42");
        ctx.fillStyle = grad;
        ctx.strokeStyle = grad;
        ctx.font = "600 200px Georgia, serif";
        ctx.textAlign = "center";
        ctx.fillText("A", 512, 290);
        ctx.beginPath();
        ctx.moveTo(310, 245);
        ctx.quadraticCurveTo(510, 305, 765, 228);
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = "#F4EFE7";
        ctx.font = "500 108px Georgia, serif";
        ctx.textAlign = "center";
        ctx.fillText("Azrance", 512, 420);

        ctx.fillStyle = "#E8DFD1";
        ctx.font = "italic 46px Georgia, serif";
        ctx.fillText("Taha'if of Love", 512, 492);
      }

      // Fragrance name in rich champagne gold
      ctx.fillStyle = "#D4AF5A";
      const fontSize = perfumeName.length > 14 ? 62 : 74;
      ctx.font = `600 ${fontSize}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.fillText(perfumeName, 512, 675);

      // Eau De Parfum & Net Vol
      ctx.fillStyle = "#E5DDD0";
      ctx.font = "italic 42px Georgia, serif";
      ctx.fillText("Eau De Parfum", 512, 815);

      ctx.fillStyle = "#D4C5AE";
      ctx.font = "500 38px Arial, sans-serif";
      ctx.fillText("NET VOL.: 50 ML", 512, 885);
    };

    drawLabel();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      drawLabel(img);
      tex.needsUpdate = true;
    };
    img.src = "/images/azrance/brand/logo.jpg";

    return tex;
  }, [perfumeName]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return texture;
}

interface AzranceBottleModelProps {
  perfumeName: string;
  liquidColor?: string;
  slug?: string;
  scale?: number;
  position?: [number, number, number];
}

export function AzranceBottleModel({
  perfumeName,
  liquidColor = "#D4AF37",
  slug,
  scale = 1,
  position = [0, 0, 0],
}: AzranceBottleModelProps) {
  const labelTex = useAzranceLabelTexture(perfumeName);
  const glbUrl = slug ? `/models/bottles/${slug}.glb` : "/models/bottles/azrance-flacon-50ml.glb";

  const proceduralFlacon = (
    <group>
      {/* Outer beveled crystal glass flacon (66:64:32 proportions) */}
      <RoundedBox args={[2.16, 2.1, 1.06]} radius={0.075} smoothness={5} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#faf8f3"
          transmission={0.92}
          transparent
          opacity={1}
          roughness={0.045}
          ior={1.52}
          thickness={0.72}
          reflectivity={0.95}
          clearcoat={1}
          clearcoatRoughness={0.03}
          attenuationColor="#f2ece0"
          attenuationDistance={4.5}
        />
      </RoundedBox>

      {/* Heavy solid crystal punt/base */}
      <RoundedBox
        args={[2.08, 0.28, 0.98]}
        radius={0.04}
        smoothness={4}
        position={[0, -0.89, 0]}
      >
        <meshPhysicalMaterial
          color="#ffffff"
          transmission={0.96}
          transparent
          roughness={0.025}
          ior={1.54}
          thickness={0.95}
          clearcoat={1}
        />
      </RoundedBox>

      {/* Internal perfume liquid volume */}
      <RoundedBox
        args={[1.82, 1.56, 0.76]}
        radius={0.035}
        smoothness={3}
        position={[0, 0.04, 0]}
      >
        <meshPhysicalMaterial
          color={liquidColor}
          transmission={0.72}
          transparent
          opacity={0.9}
          roughness={0.07}
          ior={1.36}
          thickness={0.55}
          attenuationColor={liquidColor}
          attenuationDistance={1.8}
        />
      </RoundedBox>

      {/* Subtle glass shoulder rim */}
      <RoundedBox
        args={[1.92, 0.08, 0.86]}
        radius={0.03}
        smoothness={3}
        position={[0, 1.04, 0]}
      >
        <meshPhysicalMaterial
          color="#f8f6f0"
          transmission={0.9}
          transparent
          roughness={0.05}
          ior={1.52}
          thickness={0.4}
        />
      </RoundedBox>

      {/* Internal clear glass atomizer stem + dip tube */}
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.024, 0.024, 1.84, 16]} />
        <meshPhysicalMaterial color="#f5f2eb" transmission={0.85} transparent opacity={0.55} roughness={0.1} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <cylinderGeometry args={[0.07, 0.055, 0.22, 20]} />
        <meshPhysicalMaterial color="#ece8df" transmission={0.75} transparent opacity={0.65} roughness={0.15} />
      </mesh>

      {/* Gold crimped collar */}
      <mesh position={[0, 1.14, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.255, 0.16, 40]} />
        <meshStandardMaterial color="#d4b06a" metalness={0.96} roughness={0.14} />
      </mesh>

      {/* Tall polished champagne-gold cylindrical cap */}
      <group position={[0, 1.66, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.355, 0.355, 0.92, 64]} />
          <meshStandardMaterial color="#d8b572" metalness={0.98} roughness={0.1} envMapIntensity={1.45} />
        </mesh>
        {/* Subtle beveled cap top rim */}
        <mesh position={[0, 0.46, 0]}>
          <cylinderGeometry args={[0.335, 0.355, 0.035, 64]} />
          <meshStandardMaterial color="#e0bf80" metalness={0.98} roughness={0.08} envMapIntensity={1.5} />
        </mesh>
      </group>

      {/* Front matte obsidian label with gold border */}
      <mesh position={[0, 0.02, 0.535]}>
        <planeGeometry args={[1.56, 1.56]} />
        <meshStandardMaterial map={labelTex} roughness={0.58} metalness={0.12} />
      </mesh>
    </group>
  );

  return (
    <group scale={scale} position={position}>
      <OptionalGlbAsset url={glbUrl} fallback={proceduralFlacon} />
    </group>
  );
}
