"use client";

import React, { useEffect, useState } from "react";
import { useGLTF } from "@react-three/drei";

/**
 * Checks whether an external Blender .glb asset exists at `url` before calling useGLTF,
 * avoiding 404 console errors while allowing seamless drop-in Blender GLB replacement.
 */
function LoadedGlbScene({
  url,
  scale = 1,
  position = [0, 0, 0],
}: {
  url: string;
  scale?: number;
  position?: [number, number, number];
}) {
  const gltf = useGLTF(url);
  return <primitive object={gltf.scene.clone()} scale={scale} position={position} />;
}

export function OptionalGlbAsset({
  url,
  scale = 1,
  position = [0, 0, 0],
  fallback,
}: {
  url: string | null | undefined;
  scale?: number;
  position?: [number, number, number];
  fallback: React.ReactNode;
}) {
  const [exists, setExists] = useState(false);

  useEffect(() => {
    let active = true;
    if (!url) {
      setExists(false);
      return;
    }
    fetch(url, { method: "HEAD" })
      .then((res) => {
        const ct = res.headers.get("content-type") || "";
        // Ensure static server didn't return an HTML fallback page
        const isGlb = res.ok && !ct.includes("text/html");
        if (active) setExists(isGlb);
      })
      .catch(() => {
        if (active) setExists(false);
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (exists && url) {
    return (
      <React.Suspense fallback={fallback}>
        <LoadedGlbScene url={url} scale={scale} position={position} />
      </React.Suspense>
    );
  }

  return <>{fallback}</>;
}
