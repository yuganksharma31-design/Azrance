"use client";

import React, { useEffect, useRef } from "react";
import Image from "next/image";

interface HeroBottleMotionProps {
  src: string;
  alt: string;
}

/**
 * Pure-GPU 3D commercial-video motion showcase for the real AZRANCE flacon.
 * Uses direct DOM transforms inside requestAnimationFrame (zero React re-renders,
 * pauses automatically offscreen) for locked 60fps smoothness without WebGL overhead.
 */
export function HeroBottleMotion({ src, alt }: HeroBottleMotionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const stage = stageRef.current;
    if (!container || !stage) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let rafId = 0;
    let inView = true;
    let pointerX = 0;
    let pointerY = 0;
    let currentX = 0;
    let currentY = 0;
    const start = performance.now();

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              inView = Boolean(entries[0]?.isIntersecting);
            },
            { rootMargin: "100px 0px" }
          )
        : null;
    io?.observe(container);

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };

    const onPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
    };

    container.addEventListener("pointermove", onPointerMove, { passive: true });
    container.addEventListener("pointerleave", onPointerLeave, { passive: true });

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (!inView) return;

      const t = (now - start) / 1000;
      currentX += (pointerX - currentX) * 0.06;
      currentY += (pointerY - currentY) * 0.06;

      // Seamless cinematic orbital motion layered with subtle pointer parallax
      const autoRotY = Math.sin(t * 0.65) * 5.2;
      const autoRotX = Math.cos(t * 0.48) * 2.4;
      const floatY = Math.sin(t * 0.9) * 7;
      const breatheScale = 1.035 + Math.sin(t * 0.55) * 0.022;

      const rotY = autoRotY + currentX * 6.5;
      const rotX = autoRotX - currentY * 4.5;

      stage.style.transform = `perspective(1150px) translate3d(0, ${floatY.toFixed(2)}px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${breatheScale.toFixed(4)})`;

      if (glowRef.current) {
        const gx = (Math.sin(t * 0.5) * 14 + currentX * 18).toFixed(1);
        const gy = (Math.cos(t * 0.45) * 10 + currentY * 14).toFixed(1);
        glowRef.current.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      io?.disconnect();
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-[360px] sm:h-[460px] lg:h-[580px] w-full overflow-hidden bg-obsidian select-none"
    >
      {/* Back Volumetric Champagne Halo */}
      <div
        ref={glowRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
      >
        <div className="w-[74%] h-[74%] rounded-full bg-[radial-gradient(circle,rgba(201,169,110,0.22)_0%,rgba(201,169,110,0.06)_48%,transparent_72%)] blur-2xl" />
      </div>

      {/* Subtle Orbital Gold Ring Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="w-[78%] aspect-square rounded-full border border-gold/15 azrance-orbit-ring" />
      </div>

      {/* 3D Animated Real Bottle Stage */}
      <div
        ref={stageRef}
        className="relative w-full h-full will-change-transform mix-blend-lighten"
        style={{ transformStyle: "preserve-3d" }}
      >
        <Image
          src={src}
          alt={alt}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 50vw"
          className="object-contain p-2 sm:p-5 object-center"
        />

        {/* Subtle Specular Glass Light Sweep */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden mix-blend-screen"
        >
          <div className="azrance-light-sweep absolute -inset-y-1/2 -left-1/2 w-[55%] bg-gradient-to-r from-transparent via-gold/20 to-transparent skew-x-[-22deg]" />
        </div>
      </div>

      {/* Floating Gold Dust Motes */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="azrance-mote left-[22%] top-[28%]" style={{ animationDelay: "0s" }} />
        <span className="azrance-mote left-[76%] top-[22%]" style={{ animationDelay: "1.4s" }} />
        <span className="azrance-mote left-[18%] top-[68%]" style={{ animationDelay: "2.3s" }} />
        <span className="azrance-mote left-[81%] top-[64%]" style={{ animationDelay: "0.8s" }} />
        <span className="azrance-mote left-[48%] top-[16%]" style={{ animationDelay: "3.1s" }} />
      </div>

      {/* Seamless Edge Blending into #080808 Obsidian Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_54%,#080808_96%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-obsidian via-obsidian/60 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-obsidian/80 to-transparent"
      />
    </div>
  );
}
