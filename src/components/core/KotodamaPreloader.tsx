"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import Logo from "./Logo";

const GRID_CELLS = Array.from({ length: 9 }, (_, i) => i);

const PARTICLES = [
  { id: 0, x: -110, y: -70, delay: 0.1, size: 5 },
  { id: 1, x: 120, y: -85, delay: 0.25, size: 4 },
  { id: 2, x: -135, y: 55, delay: 0.35, size: 6 },
  { id: 3, x: 105, y: 75, delay: 0.15, size: 5 },
  { id: 4, x: -45, y: -115, delay: 0.4, size: 4 },
  { id: 5, x: 55, y: 110, delay: 0.2, size: 5 },
];

export default function KotodamaPreloader() {
  const [show, setShow] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    try {
      const seen = sessionStorage.getItem("kotodama_preloader_seen");
      if (seen) return;
      sessionStorage.setItem("kotodama_preloader_seen", "1");
    } catch {
      // Ignore storage errors
    }

    setShow(true);

    const start = performance.now();
    const duration = 1850;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);
      if (elapsed < duration) {
        rafId = requestAnimationFrame(tick);
      } else {
        setTimeout(() => setShow(false), 180);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <AnimatePresence mode="popLayout">
      {show && (
        <motion.div
          key="kotodama-preloader"
          initial={{ y: 0 }}
          exit={{ y: "-100%" }}
          transition={{ duration: 0.9, ease: [0.785, 0.135, 0.15, 0.86] }}
          onClick={() => setShow(false)}
          className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-zinc-950 text-white select-none"
        >
          {/* Floating kinetic particles */}
          <div className="pointer-events-none relative flex items-center justify-center">
            {PARTICLES.map((p) => (
              <motion.span
                key={p.id}
                initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
                animate={{
                  opacity: [0, 0.85, 0],
                  x: [0, p.x * 0.7, p.x],
                  y: [0, p.y * 0.7, p.y],
                  scale: [0.4, 1.1, 0.2],
                }}
                transition={{
                  duration: 1.8,
                  delay: p.delay,
                  repeat: Infinity,
                  ease: "easeOut",
                }}
                style={{ width: p.size, height: p.size }}
                className="absolute rounded-full bg-white/80"
              />
            ))}

            {/* Skiper15-inspired 3x3 Kinetic Box Grid + Companion */}
            <div className="relative flex flex-col items-center gap-6">
              <div className="relative flex items-center justify-center">
                <div className="grid grid-cols-3 gap-2">
                  {GRID_CELLS.map((idx) => (
                    <motion.div
                      key={idx}
                      initial={{ scale: 0.5, opacity: 0.2 }}
                      animate={{
                        scale: [0.6, 1, 0.6],
                        opacity: [0.25, 0.95, 0.25],
                        borderRadius: ["4px", "10px", "4px"],
                      }}
                      transition={{
                        duration: 1.2,
                        delay: (idx % 3) * 0.1 + Math.floor(idx / 3) * 0.1,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      className="h-5 w-5 border border-white/40 bg-white/15"
                    />
                  ))}
                </div>

                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.5, ease: "easeOut" }}
                  className="absolute -top-10 -right-10"
                >
                  <Logo className="size-12" status="thinking" />
                </motion.div>
              </div>

              {/* Brand & Progress Counter */}
              <div className="flex flex-col items-center gap-2 text-center">
                <motion.h1
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.1 }}
                  className="font-excon text-2xl font-black tracking-[0.22em] text-white uppercase sm:text-3xl"
                >
                  Kotodama
                </motion.h1>

                <div className="flex items-center gap-3">
                  <div className="h-[2px] w-32 overflow-hidden rounded-full bg-white/15">
                    <motion.div
                      className="h-full bg-white"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <span className="w-9 text-right font-mono text-xs text-white/70">
                    {progress}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          <span className="absolute bottom-6 font-mono text-[11px] tracking-widest text-white/35 uppercase">
            Click anywhere to skip
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
