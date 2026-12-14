"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";

const TOTAL_BLOCKS = 10;

export default function KotodamaPreloader() {
  const [show, setShow] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 2000;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);
      if (elapsed < duration) {
        rafId = requestAnimationFrame(tick);
      } else {
        setTimeout(() => setShow(false), 450);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const filledBlocks = Math.floor((progress / 100) * TOTAL_BLOCKS);

  return (
    <AnimatePresence mode="popLayout">
      {show && (
        <motion.div
          key="kotodama-preloader"
          initial={{ y: 0 }}
          exit={{ y: "-100%" }}
          transition={{ duration: 0.9, ease: [0.785, 0.135, 0.15, 0.86] }}
          onClick={() => setShow(false)}
          className="fixed inset-0 z-[9999] flex cursor-pointer items-center justify-center overflow-hidden bg-[#f2f2f2] text-zinc-800 select-none dark:bg-zinc-950 dark:text-zinc-100"
        >
          {/* Floating Bottom-Left Tilted Card */}
          <motion.div
            initial={{ opacity: 0, x: -60, y: 60, rotate: -14 }}
            animate={
              progress >= 45
                ? { opacity: 1, x: 0, y: 0, rotate: -10 }
                : { opacity: 0, x: -60, y: 60, rotate: -14 }
            }
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute -bottom-6 left-4 hidden w-56 rounded-2xl border border-black/5 bg-white p-5 font-mono text-xs leading-relaxed tracking-wide text-zinc-700 shadow-sm sm:block md:left-10 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <div className="mb-2 flex justify-end gap-1">
              <span className="h-2 w-2 rounded-full bg-zinc-200 dark:bg-zinc-700" />
            </div>
            <p className="font-semibold uppercase">
              Notes, Flashcards,
              <br />
              Quizzes &amp; AI.
            </p>
            <p className="mt-3 text-[11px] text-zinc-400 uppercase">
              Kotodama Study
              <br />
              Platform
            </p>
          </motion.div>

          {/* Floating Top-Right Tilted Card */}
          <motion.div
            initial={{ opacity: 0, x: 60, y: -60, rotate: 16 }}
            animate={
              progress >= 65
                ? { opacity: 1, x: 0, y: 0, rotate: 11 }
                : { opacity: 0, x: 60, y: -60, rotate: 16 }
            }
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute top-10 -right-4 hidden w-52 rounded-2xl border border-black/5 bg-white p-5 font-mono text-xs leading-relaxed tracking-wide text-zinc-700 shadow-sm sm:block md:right-8 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <p className="font-semibold uppercase">
              With ♥ for
              <br />
              Students,
              <br />
              Everywhere
            </p>
          </motion.div>

          {/* Floating Bottom-Right Info Card */}
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={
              progress >= 30
                ? { opacity: 1, y: 0 }
                : { opacity: 0, y: 50 }
            }
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute right-4 -bottom-4 hidden w-72 rounded-2xl border border-black/5 bg-white p-5 font-mono text-[11px] leading-relaxed text-zinc-500 shadow-sm md:right-10 md:block dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-400"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-zinc-700 uppercase dark:text-zinc-200">
                Kotodama
              </span>
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
            </div>
            <p>
              Organize personal &amp; community study notes, explore AI-powered
              explanations, and prepare smarter for every exam.
            </p>
          </motion.div>

          {/* Center LOADER Card (Exact Skiper15 Style) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="relative z-10 w-[320px] rounded-2xl border border-black/5 bg-white px-6 py-5 shadow-sm sm:w-[390px] dark:border-white/10 dark:bg-zinc-900"
          >
            {/* Header */}
            <div className="mb-6 flex items-center justify-between">
              <span className="font-mono text-xs font-medium tracking-wider text-zinc-700 uppercase dark:text-zinc-300">
                Loader
              </span>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
              </div>
            </div>

            {/* 10 Segmented Progress Blocks */}
            <div className="grid grid-cols-10 gap-1.5">
              {Array.from({ length: TOTAL_BLOCKS }).map((_, idx) => {
                const isFilled = idx < filledBlocks;
                const isLeading = idx === filledBlocks && progress < 100;
                return (
                  <motion.div
                    key={idx}
                    initial={false}
                    animate={{
                      scale: isFilled ? 1 : isLeading ? 0.96 : 0.92,
                      opacity: isFilled ? 1 : isLeading ? 0.7 : 0.35,
                    }}
                    transition={{ duration: 0.15 }}
                    className={`aspect-square rounded-[5px] transition-colors duration-150 ${
                      isFilled
                        ? "bg-zinc-700 dark:bg-zinc-200"
                        : isLeading
                          ? "bg-zinc-400 dark:bg-zinc-500"
                          : "bg-zinc-200 dark:bg-zinc-800"
                    }`}
                  />
                );
              })}
            </div>

            {/* Percentage Footer */}
            <div className="mt-5 flex justify-end">
              <span className="font-mono text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {progress}%
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
