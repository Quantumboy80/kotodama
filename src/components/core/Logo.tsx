"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, AnimatePresence } from "motion/react";

export type KotodamaLogoStatus = "idle" | "thinking" | "response";

interface LogoProps {
  className?: string;
  status?: KotodamaLogoStatus;
}

export default function Logo({ className = "size-12", status = "idle" }: LogoProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isClicked, setIsClicked] = useState(false);
  const [clickCount, setClickCount] = useState(0);

  // Smooth spring-damped cursor tracking
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rawTilt = useMotionValue(0);

  const followX = useSpring(rawX, { stiffness: 140, damping: 18, mass: 0.6 });
  const followY = useSpring(rawY, { stiffness: 140, damping: 18, mass: 0.6 });
  const eyeX = useSpring(rawX, { stiffness: 220, damping: 20 });
  const eyeY = useSpring(rawY, { stiffness: 220, damping: 20 });
  const tilt = useSpring(rawTilt, { stiffness: 160, damping: 16 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const dx = e.clientX - centerX;
      const dy = e.clientY - centerY;
      const dist = Math.hypot(dx, dy) || 1;

      // Normalized direction scaled to subtle movement bounds
      const maxOffset = 3.5;
      const factor = Math.min(dist / 260, 1);
      rawX.set((dx / dist) * maxOffset * factor);
      rawY.set((dy / dist) * maxOffset * factor);
      rawTilt.set(Math.max(-12, Math.min(12, (dx / 180) * 10)));
    };

    const handleMouseLeave = () => {
      rawX.set(0);
      rawY.set(0);
      rawTilt.set(0);
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    document.addEventListener("mouseleave", handleMouseLeave);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, [rawX, rawY, rawTilt]);

  const handleClick = () => {
    setIsClicked(true);
    setClickCount((c) => c + 1);
    setTimeout(() => setIsClicked(false), 650);
  };

  const showHappyEyes = status === "response" || isClicked;
  const showThinkingEyes = status === "thinking" && !isClicked;
  const showSparkle = status === "response" || status === "idle" || isClicked;

  return (
    <motion.div
      ref={containerRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleClick}
      className={`relative inline-flex select-none items-center justify-center ${className}`}
      style={{ x: followX, y: followY }}
      aria-label="Kotodama interactive companion logo"
    >
      {/* Click Ripple */}
      <AnimatePresence>
        {isClicked && (
          <motion.span
            key={clickCount}
            initial={{ scale: 0.4, opacity: 0.7 }}
            animate={{ scale: 1.5, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            className="pointer-events-none absolute inset-1 rounded-full border-2 border-black/40 dark:border-white/60"
          />
        )}
      </AnimatePresence>

      {/* Idle Floating + Breathing + Click Squish/Bounce */}
      <motion.div
        className="relative h-full w-full"
        animate={
          isClicked
            ? {
                scaleX: [1, 1.18, 0.9, 1.04, 1],
                scaleY: [1, 0.8, 1.14, 0.96, 1],
                y: [0, 3, -6, 0],
              }
            : {
                y: [0, -2.5, 0],
                scaleX: [1, 0.985, 1],
                scaleY: [1, 1.025, 1],
              }
        }
        transition={
          isClicked
            ? { duration: 0.55, ease: "easeOut" }
            : { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
        }
        style={{ rotate: isHovered ? tilt : 0 }}
      >
        <svg
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full overflow-visible"
        >
          <defs>
            {/* Dark mode glowing body gradient */}
            <radialGradient id="kotodama-body-dark" cx="38%" cy="30%" r="68%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
              <stop offset="45%" stopColor="#27272a" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#09090b" stopOpacity="0.98" />
            </radialGradient>

            {/* Light mode sleek monochrome body gradient */}
            <radialGradient id="kotodama-body-light" cx="38%" cy="28%" r="70%">
              <stop offset="0%" stopColor="#52525b" />
              <stop offset="50%" stopColor="#18181b" />
              <stop offset="100%" stopColor="#000000" />
            </radialGradient>

            {/* Soft glow filter for dark mode */}
            <filter id="kotodama-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Back half of orbital ring */}
          <motion.g
            animate={status === "thinking" ? { rotate: 360 } : { rotate: 0 }}
            transition={
              status === "thinking"
                ? { duration: 2.2, repeat: Infinity, ease: "linear" }
                : { duration: 0.4 }
            }
            style={{ originX: "50px", originY: "56px" }}
          >
            <path
              d="M 14 58 C 12 45, 36 37, 64 41 C 82 43, 91 50, 88 57"
              className="stroke-zinc-400/70 dark:stroke-white/40"
              strokeWidth="2.8"
              strokeLinecap="round"
              fill="none"
            />
          </motion.g>

          {/* Mochi Spirit Body */}
          <path
            d="M 50 22 C 33 22, 22 36, 22 54 C 22 69, 31 76, 48 76 C 67 76, 78 68, 78 52 C 78 34, 67 22, 50 22 Z"
            className="fill-[url(#kotodama-body-light)] stroke-black dark:fill-[url(#kotodama-body-dark)] dark:stroke-white/85"
            strokeWidth="2.2"
          />

          {/* Top-left inner specular highlight */}
          <path
            d="M 32 34 C 36 28, 43 26, 49 26"
            className="stroke-white/40 dark:stroke-white/75"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />

          {/* Expressive Eyes */}
          <motion.g style={{ x: eyeX, y: eyeY }}>
            {showHappyEyes ? (
              <>
                {/* Happy curved eyes (^ ^) */}
                <path
                  d="M 42 48 Q 46 42 50 48"
                  stroke="#ffffff"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M 57 48 Q 61 42 65 48"
                  stroke="#ffffff"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  fill="none"
                />
              </>
            ) : showThinkingEyes ? (
              <>
                {/* Focused eyes (- -) */}
                <line
                  x1="42"
                  y1="46"
                  x2="49"
                  y2="46"
                  stroke="#ffffff"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <line
                  x1="57"
                  y1="46"
                  x2="64"
                  y2="46"
                  stroke="#ffffff"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                {/* Idle / Hover pill eyes */}
                <motion.rect
                  x="43"
                  y="40"
                  width="5"
                  height="11"
                  rx="2.5"
                  fill="#ffffff"
                  animate={
                    isHovered
                      ? { scaleY: 1.15, rotate: -6 }
                      : { scaleY: [1, 1, 0.15, 1, 1] }
                  }
                  transition={
                    isHovered
                      ? { duration: 0.2 }
                      : { duration: 4.5, repeat: Infinity, times: [0, 0.88, 0.92, 0.96, 1] }
                  }
                  style={{ originX: "45.5px", originY: "45.5px" }}
                />
                <motion.rect
                  x="57"
                  y="40"
                  width="5"
                  height="11"
                  rx="2.5"
                  fill="#ffffff"
                  animate={
                    isHovered
                      ? { scaleY: 1.15, rotate: -6 }
                      : { scaleY: [1, 1, 0.15, 1, 1] }
                  }
                  transition={
                    isHovered
                      ? { duration: 0.2 }
                      : { duration: 4.5, repeat: Infinity, times: [0, 0.88, 0.92, 0.96, 1] }
                  }
                  style={{ originX: "59.5px", originY: "45.5px" }}
                />
              </>
            )}
          </motion.g>

          {/* Front half of orbital ring (wraps in front of spirit) */}
          <motion.g
            animate={status === "thinking" ? { rotate: 360 } : { rotate: 0 }}
            transition={
              status === "thinking"
                ? { duration: 2.2, repeat: Infinity, ease: "linear" }
                : { duration: 0.4 }
            }
            style={{ originX: "50px", originY: "56px" }}
          >
            <path
              d="M 88 57 C 84 67, 63 73, 38 70 C 20 68, 13 62, 14 58"
              className="stroke-zinc-900 dark:stroke-white"
              strokeWidth="3.4"
              strokeLinecap="round"
              fill="none"
            />
          </motion.g>

          {/* Hover "?" indicator or Sparkle */}
          <AnimatePresence mode="wait">
            {isHovered && !isClicked && status === "idle" ? (
              <motion.text
                key="curious"
                x="79"
                y="26"
                initial={{ opacity: 0, scale: 0.5, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.5 }}
                transition={{ duration: 0.2 }}
                className="fill-black font-bold dark:fill-white"
                fontSize="16"
              >
                ?
              </motion.text>
            ) : (
              showSparkle && (
                <motion.path
                  key="sparkle"
                  d="M 82 14 L 84.2 20.8 L 91 23 L 84.2 25.2 L 82 32 L 79.8 25.2 L 73 23 L 79.8 20.8 Z"
                  className="fill-black dark:fill-white"
                  initial={{ scale: 0.6, opacity: 0.6 }}
                  animate={{
                    scale: isClicked ? [1, 1.35, 1] : [0.85, 1.1, 0.85],
                    opacity: [0.7, 1, 0.7],
                    rotate: [0, 12, 0],
                  }}
                  transition={{
                    duration: isClicked ? 0.5 : 2.8,
                    repeat: isClicked ? 0 : Infinity,
                    ease: "easeInOut",
                  }}
                  style={{ originX: "82px", originY: "23px" }}
                />
              )
            )}
          </AnimatePresence>
        </svg>
      </motion.div>
    </motion.div>
  );
}
