"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

const HOLD_MS = 3500;
const FADE_MS = 650;
const EASE = [0.16, 1, 0.3, 1] as const;
const SYMBOL_MASK = "radial-gradient(circle at 50% 50%, black 46%, transparent 70%)";

export function SplashScreen({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"hold" | "leave" | "done">("hold");

  useEffect(() => {
    const hold = window.setTimeout(() => setPhase("leave"), HOLD_MS);
    return () => window.clearTimeout(hold);
  }, []);

  useEffect(() => {
    if (phase !== "leave") return;
    const gone = window.setTimeout(() => setPhase("done"), FADE_MS);
    return () => window.clearTimeout(gone);
  }, [phase]);

  return (
    <>
      <div className={phase === "hold" ? "opacity-0" : "opacity-100 transition-opacity duration-[650ms] ease-out"}>{children}</div>
      {phase === "done" ? null : (
        <motion.div
          className="fixed inset-0 z-[120] flex items-center justify-center overflow-hidden bg-[#020504]"
          initial={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          animate={phase === "leave" ? { opacity: 0, scale: 1.04, filter: "blur(8px)" } : { opacity: 1, scale: 1, filter: "blur(0px)" }}
          transition={{ duration: phase === "leave" ? 0.65 : 0, ease: EASE }}
          style={{ pointerEvents: phase === "leave" ? "none" : "auto" }}
          aria-hidden={phase === "leave"}
        >
          <div className="relative flex flex-col items-center">
            <div className="relative flex h-[300px] w-[300px] items-center justify-center sm:h-[360px] sm:w-[360px]">
              <motion.div
                aria-hidden
                className="pointer-events-none absolute h-[520px] w-[520px] rounded-full"
                style={{
                  background:
                    "radial-gradient(circle, rgba(18,92,74,0.55) 0%, rgba(6,36,30,0.28) 46%, transparent 72%)",
                }}
                initial={{ opacity: 0, scale: 0.72 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 2.2, ease: EASE }}
              />
              <motion.div
                className="relative h-[300px] w-[300px] mix-blend-lighten sm:h-[360px] sm:w-[360px]"
                style={{ maskImage: SYMBOL_MASK, WebkitMaskImage: SYMBOL_MASK }}
                initial={{ scale: 0.82, filter: "blur(18px)", opacity: 0 }}
                animate={{ scale: 1, filter: "blur(0px)", opacity: 1 }}
                transition={{ delay: 0.35, duration: 1.75, ease: EASE }}
              >
                <Image
                  src="/images/orba-symbol.jpg"
                  alt="ORBA"
                  width={360}
                  height={360}
                  priority
                  className="h-full w-full object-cover"
                />
              </motion.div>
            </div>
            <motion.div
              aria-hidden
              className="mt-8 h-[1px] w-[140px] origin-center bg-gradient-to-r from-transparent via-[#7CE0C3]/55 to-transparent"
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ delay: 1.8, duration: 0.7, ease: EASE }}
            />
            <motion.p
              initial={{ opacity: 0, y: 10, letterSpacing: "0.38em" }}
              animate={{ opacity: 1, y: 0, letterSpacing: "0.24em" }}
              transition={{ delay: 2.05, duration: 0.95, ease: EASE }}
              className="mt-4 px-6 text-center text-[12px] font-medium whitespace-nowrap text-white sm:text-[13px]"
            >
              시선 끝에 닿는 가장 빠른 해답
            </motion.p>
          </div>
        </motion.div>
      )}
    </>
  );
}
