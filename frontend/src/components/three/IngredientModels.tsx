"use client";

import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { FragranceNote } from "@/lib/types";
import { OptionalGlbAsset } from "./AssetModelLoader";

function createCitrusCrossSectionTexture(colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Outer rind + white pith
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.arc(256, 256, 252, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f5efe2";
  ctx.beginPath();
  ctx.arc(256, 256, 234, 0, Math.PI * 2);
  ctx.fill();

  // Radial segments
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2 + 0.05;
    const a1 = ((i + 1) / segs) * Math.PI * 2 - 0.05;
    ctx.fillStyle = colorHex;
    ctx.beginPath();
    ctx.moveTo(256, 256);
    ctx.arc(256, 256, 214, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Inner juicy highlight
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.moveTo(256, 256);
    ctx.arc(256, 256, 165, a0 + 0.04, a1 - 0.04);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = "#f9f5eb";
  ctx.beginPath();
  ctx.arc(256, 256, 22, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodGrainTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = i % 2 === 0 ? "rgba(25,14,6,0.28)" : "rgba(235,205,165,0.12)";
    ctx.lineWidth = 1 + (i % 3);
    const x = (i * 29) % 256;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 8, 85, x - 8, 170, x + 3, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLeafShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.14, 0.12, 0.17, 0.34, 0, 0.52);
  s.bezierCurveTo(-0.17, 0.34, -0.14, 0.12, 0, 0);
  return s;
}

function createPetalShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.12, 0.14, 0.16, 0.32, 0, 0.42);
  s.bezierCurveTo(-0.16, 0.32, -0.12, 0.14, 0, 0);
  return s;
}

function IngredientMeshAssembly({ note }: { note: FragranceNote }) {
  const slug = note.slug.toLowerCase();
  const cat = note.category.toLowerCase();

  const citrusTex = useMemo(() => {
    if (
      slug.includes("grapefruit") ||
      slug.includes("lemon") ||
      slug.includes("bergamot") ||
      slug.includes("citrus")
    ) {
      return createCitrusCrossSectionTexture(note.color_hex || "#E5C84B");
    }
    return null;
  }, [slug, note.color_hex]);

  const woodTex = useMemo(() => {
    if (
      cat === "wood" ||
      slug.includes("sandalwood") ||
      slug.includes("cedar") ||
      slug.includes("oud") ||
      slug.includes("oak") ||
      slug.includes("cinnamon")
    ) {
      return createWoodGrainTexture(note.color_hex || "#7B4F32");
    }
    return null;
  }, [cat, slug, note.color_hex]);

  const leafGeo = useMemo(
    () =>
      new THREE.ExtrudeGeometry(createLeafShape(), {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
      }),
    []
  );

  const petalGeo = useMemo(
    () =>
      new THREE.ExtrudeGeometry(createPetalShape(), {
        depth: 0.01,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.005,
        bevelSegments: 2,
      }),
    []
  );

  useEffect(() => {
    return () => {
      citrusTex?.dispose();
      woodTex?.dispose();
      leafGeo.dispose();
      petalGeo.dispose();
    };
  }, [citrusTex, woodTex, leafGeo, petalGeo]);

  // 1. Citrus Halves (Grapefruit, Lemon, Bergamot, Citrus)
  if (citrusTex) {
    const rindColor = slug.includes("grapefruit")
      ? "#e38c4c"
      : slug.includes("bergamot")
      ? "#4e7a30"
      : note.color_hex || "#e3c53d";
    return (
      <group rotation={[0.38, -0.3, 0.22]}>
        {/* Outer dimpled citrus rind hemisphere */}
        <mesh castShadow>
          <sphereGeometry args={[0.28, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={rindColor} roughness={0.58} metalness={0.04} />
        </mesh>
        {/* Flat cut face showing radial segments */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.28, 32]} />
          <meshStandardMaterial map={citrusTex} roughness={0.28} metalness={0.05} />
        </mesh>
      </group>
    );
  }

  // 2. Botanical Leaf Sprigs (Mint, Patchouli, Rosemary, Green Notes)
  if (slug.includes("mint") || slug.includes("patchouli") || slug.includes("green")) {
    const leafCol = note.color_hex || "#489C7E";
    return (
      <group rotation={[0.2, 0.3, 0]}>
        {/* Central stem */}
        <mesh position={[0, -0.05, 0]}>
          <cylinderGeometry args={[0.014, 0.02, 0.42, 10]} />
          <meshStandardMaterial color="#3c6b47" roughness={0.75} />
        </mesh>
        {[
          { pos: [0, 0.05, 0] as [number, number, number], rot: [0.35, 0, -0.45] as [number, number, number], sc: 0.72 },
          { pos: [0, 0.06, 0] as [number, number, number], rot: [0.35, 0, 0.45] as [number, number, number], sc: 0.72 },
          { pos: [0, 0.14, 0.02] as [number, number, number], rot: [-0.25, 0.2, 0] as [number, number, number], sc: 0.85 },
        ].map((l, idx) => (
          <mesh key={idx} geometry={leafGeo} position={l.pos} rotation={l.rot} scale={l.sc} castShadow>
            <meshStandardMaterial color={leafCol} roughness={0.52} metalness={0.05} />
          </mesh>
        ))}
      </group>
    );
  }

  if (slug.includes("rosemary")) {
    return (
      <group rotation={[0.2, 0.2, -0.2]}>
        <mesh>
          <cylinderGeometry args={[0.015, 0.022, 0.56, 8]} />
          <meshStandardMaterial color="#5c4632" roughness={0.85} />
        </mesh>
        {Array.from({ length: 12 }).map((_, i) => {
          const y = -0.18 + i * 0.036;
          const a = i * 1.1;
          return (
            <mesh
              key={i}
              position={[Math.cos(a) * 0.08, y, Math.sin(a) * 0.08]}
              rotation={[0.7, a, 0.6]}
            >
              <cylinderGeometry args={[0.006, 0.01, 0.16, 6]} />
              <meshStandardMaterial color="#4E6E4E" roughness={0.62} />
            </mesh>
          );
        })}
      </group>
    );
  }

  // 3. Pink Pepper / Coffee / Raspberry Clusters
  if (slug.includes("pink-pepper") || slug.includes("raspberry")) {
    const berryCol = note.color_hex || "#C95B6B";
    const offsets: [number, number, number][] = [
      [0, 0.08, 0],
      [-0.1, 0.02, 0.07],
      [0.1, 0.03, 0.06],
      [0.04, -0.08, 0.08],
      [-0.08, -0.07, -0.06],
      [0.09, -0.04, -0.08],
      [0, 0.14, -0.05],
      [-0.04, 0.0, -0.11],
    ];
    return (
      <group>
        {offsets.map((p, i) => (
          <mesh key={i} position={p} castShadow>
            <sphereGeometry args={[0.078, 16, 16]} />
            <meshStandardMaterial color={berryCol} roughness={0.32} metalness={0.08} />
          </mesh>
        ))}
      </group>
    );
  }

  if (slug.includes("coffee")) {
    return (
      <group rotation={[0.4, 0.4, 0.2]}>
        {[-0.09, 0.09].map((x, idx) => (
          <mesh key={idx} position={[x, idx * 0.04, idx * -0.05]} rotation={[0.2, idx * 0.6, 0.3]} scale={[0.85, 1.25, 0.65]}>
            <sphereGeometry args={[0.13, 20, 20]} />
            <meshStandardMaterial color="#3E2723" roughness={0.42} metalness={0.06} />
          </mesh>
        ))}
      </group>
    );
  }

  // 4. Ginger Rhizome & Nutmeg & Saffron & Cinnamon
  if (slug.includes("ginger")) {
    return (
      <group rotation={[0.2, 0.3, 0.1]}>
        <mesh position={[-0.04, 0, 0]} rotation={[0, 0, 1.2]} castShadow>
          <capsuleGeometry args={[0.09, 0.26, 8, 16]} />
          <meshStandardMaterial color="#c99c52" roughness={0.72} />
        </mesh>
        <mesh position={[0.14, 0.09, 0.05]} rotation={[0.3, 0.2, 0.5]} castShadow>
          <capsuleGeometry args={[0.07, 0.16, 8, 16]} />
          <meshStandardMaterial color="#d4aa62" roughness={0.68} />
        </mesh>
        {/* Cut fibrous yellow slice */}
        <mesh position={[-0.18, -0.06, 0.1]} rotation={[0.4, 0.6, 0.2]}>
          <cylinderGeometry args={[0.085, 0.085, 0.03, 20]} />
          <meshStandardMaterial color="#edd174" roughness={0.45} />
        </mesh>
      </group>
    );
  }

  if (slug.includes("nutmeg")) {
    return (
      <group rotation={[0.3, 0.4, 0]}>
        <mesh scale={[0.85, 1.15, 0.85]} castShadow>
          <sphereGeometry args={[0.21, 24, 24]} />
          <meshStandardMaterial color="#7E5132" roughness={0.78} />
        </mesh>
        {/* Crimson mace aril ribbons */}
        <mesh rotation={[0.8, 0.4, 0]}>
          <torusGeometry args={[0.18, 0.024, 8, 28]} />
          <meshStandardMaterial color="#b3392b" roughness={0.55} />
        </mesh>
      </group>
    );
  }

  if (slug.includes("saffron")) {
    return (
      <group>
        {Array.from({ length: 11 }).map((_, i) => {
          const a = (i / 11) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04]}
              rotation={[Math.sin(a) * 0.45, a, Math.cos(a) * 0.45]}
            >
              <cylinderGeometry args={[0.016, 0.005, 0.44, 8]} />
              <meshStandardMaterial color="#B83B2A" roughness={0.5} />
            </mesh>
          );
        })}
      </group>
    );
  }

  if (slug.includes("cinnamon")) {
    return (
      <group rotation={[0.4, 0.2, 0.5]}>
        <mesh position={[-0.06, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 0.48, 20, 1, true]} />
          <meshStandardMaterial color="#8B4513" roughness={0.82} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0.07, 0.03, 0.04]} rotation={[0.1, 0, -0.25]}>
          <cylinderGeometry args={[0.052, 0.052, 0.44, 20, 1, true]} />
          <meshStandardMaterial color="#9C5221" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );
  }

  // 5. Florals (Jasmine, Rose, Peony, Orange Blossom, Tuberose, Lavender)
  if (cat === "floral") {
    if (slug.includes("lavender")) {
      return (
        <group rotation={[0.15, 0, -0.2]}>
          <mesh position={[0, -0.1, 0]}>
            <cylinderGeometry args={[0.014, 0.018, 0.55, 8]} />
            <meshStandardMaterial color="#587a52" roughness={0.75} />
          </mesh>
          {Array.from({ length: 10 }).map((_, i) => (
            <mesh
              key={i}
              position={[Math.sin(i * 2.1) * 0.045, 0.02 + i * 0.032, Math.cos(i * 2.1) * 0.045]}
            >
              <sphereGeometry args={[0.042, 10, 10]} />
              <meshStandardMaterial color="#8C7AA9" roughness={0.65} />
            </mesh>
          ))}
        </group>
      );
    }

    const petalCount = slug.includes("rose") || slug.includes("peony") ? 8 : 5;
    const petalColor = note.color_hex || "#F2EDE4";
    return (
      <group rotation={[0.35, 0, 0]}>
        {/* Golden stamen heart */}
        <mesh position={[0, 0.04, 0]}>
          <sphereGeometry args={[0.065, 16, 16]} />
          <meshStandardMaterial color="#e3b64b" roughness={0.45} />
        </mesh>
        {Array.from({ length: petalCount }).map((_, i) => {
          const a = (i / petalCount) * Math.PI * 2;
          return (
            <mesh
              key={i}
              geometry={petalGeo}
              position={[Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04]}
              rotation={[Math.PI / 2 - 0.35, a, 0]}
              scale={0.75}
              castShadow
            >
              <meshStandardMaterial color={petalColor} roughness={0.65} metalness={0.04} />
            </mesh>
          );
        })}
      </group>
    );
  }

  // 6. Woods (Sandalwood, Cedarwood, Oud, Oak)
  if (woodTex) {
    return (
      <group rotation={[0.35, 0.3, -0.25]}>
        <mesh position={[-0.07, 0, 0]} rotation={[0.08, 0.1, 0.15]} castShadow>
          <cylinderGeometry args={[0.075, 0.092, 0.52, 10]} />
          <meshStandardMaterial map={woodTex} roughness={0.86} metalness={0.03} />
        </mesh>
        <mesh position={[0.09, -0.03, 0.06]} rotation={[-0.12, 0.3, -0.2]} castShadow>
          <cylinderGeometry args={[0.065, 0.08, 0.46, 9]} />
          <meshStandardMaterial map={woodTex} roughness={0.88} metalness={0.03} />
        </mesh>
      </group>
    );
  }

  // 7. Vanilla Pods
  if (slug.includes("vanilla") || slug.includes("tonka")) {
    return (
      <group rotation={[0.25, 0.2, 0.4]}>
        <mesh position={[-0.05, 0, 0]} rotation={[0.1, 0, 0.15]}>
          <capsuleGeometry args={[0.035, 0.42, 8, 14]} />
          <meshStandardMaterial color="#3b2618" roughness={0.55} />
        </mesh>
        <mesh position={[0.06, -0.02, 0.05]} rotation={[-0.1, 0.2, -0.15]}>
          <capsuleGeometry args={[0.032, 0.38, 8, 14]} />
          <meshStandardMaterial color="#4a3120" roughness={0.52} />
        </mesh>
      </group>
    );
  }

  // 8. Orchard Fruit (Green Apple, Pear, Fruity Notes)
  if (slug.includes("apple") || slug.includes("pear") || slug.includes("fruit")) {
    return (
      <group>
        <mesh scale={slug.includes("pear") ? [0.85, 1.2, 0.85] : [1, 0.94, 1]} castShadow>
          <sphereGeometry args={[0.23, 24, 24]} />
          <meshStandardMaterial color={note.color_hex || "#7CB342"} roughness={0.28} metalness={0.04} />
        </mesh>
        <mesh position={[0, 0.24, 0]} rotation={[0, 0, 0.2]}>
          <cylinderGeometry args={[0.014, 0.018, 0.14, 8]} />
          <meshStandardMaterial color="#5c4028" roughness={0.8} />
        </mesh>
      </group>
    );
  }

  // 9. Resins, Amber, Incense, Marine & Musk (Translucent organic resin nuggets / droplets)
  const isAquatic = cat === "aquatic";
  return (
    <group rotation={[0.25, 0.4, 0.1]}>
      <mesh scale={[1.1, 0.88, 0.92]} castShadow>
        <icosahedronGeometry args={[0.23, 2]} />
        <meshPhysicalMaterial
          color={note.color_hex || "#C68B3C"}
          transmission={isAquatic ? 0.85 : 0.62}
          transparent
          opacity={0.92}
          roughness={isAquatic ? 0.08 : 0.22}
          ior={isAquatic ? 1.34 : 1.54}
          thickness={0.45}
          clearcoat={0.8}
        />
      </mesh>
      <mesh position={[0.17, -0.09, 0.1]} scale={0.52}>
        <icosahedronGeometry args={[0.16, 1]} />
        <meshPhysicalMaterial
          color={note.color_hex || "#C68B3C"}
          transmission={0.58}
          transparent
          opacity={0.88}
          roughness={0.24}
          ior={1.52}
        />
      </mesh>
    </group>
  );
}

export function InteractiveIngredientNode({
  note,
  layer,
  position,
  selected,
  reducedMotion,
  onSelect,
}: {
  note: FragranceNote;
  layer: "top" | "heart" | "base";
  position: [number, number, number];
  selected: boolean;
  reducedMotion: boolean;
  onSelect: (note: FragranceNote, pos: [number, number, number]) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = React.useState(false);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    const bob = reducedMotion ? 0 : Math.sin(t * 1.4 + position[0] * 1.3) * 0.08;
    groupRef.current.position.set(position[0], position[1] + bob, position[2]);
    if (!reducedMotion) {
      groupRef.current.rotation.y += selected ? 0.015 : 0.006;
    }
    const targetScale = selected ? 1.32 : hovered ? 1.16 : 1;
    groupRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.12);
  });

  const glbUrl = `/models/ingredients/${note.slug}.glb`;

  return (
    <group
      ref={groupRef}
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(note, position);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "auto";
      }}
    >
      <OptionalGlbAsset url={glbUrl} fallback={<IngredientMeshAssembly note={note} />} />

      {/* Selection / hover golden aura ring */}
      {(selected || hovered) && (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.22, 0]}>
          <ringGeometry args={[0.32, 0.36, 36]} />
          <meshBasicMaterial
            color={selected ? "#D4AF37" : "#C6A66B"}
            transparent
            opacity={selected ? 0.88 : 0.45}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}
