import React from "react";
import { motion } from "motion/react";
import { Mic, Sparkles, Volume2, Eye } from "lucide-react";
import { AstraInteractionState } from "../types";

interface AudioOrbProps {
  state: AstraInteractionState;
  audioLevel?: number; // 0 to 1
  onClick?: () => void;
  voiceName?: string;
}

export const AudioOrb: React.FC<AudioOrbProps> = ({
  state,
  audioLevel = 0,
  onClick,
  voiceName = "Clara",
}) => {
  const isSpeaking = state === "speaking";
  const isListening = state === "listening";
  const isThinking = state === "thinking";
  const isCamera = state === "camera";

  // Dynamic scale influenced by audio energy
  const audioMultiplier = Math.min(1.4, 1 + audioLevel * 0.45);

  return (
    <div
      className="relative flex flex-col items-center justify-center my-6 select-none cursor-pointer group"
      id="astra-audio-orb-container"
      onClick={onClick}
    >
      {/* Outer ambient glow halo */}
      <div className="relative flex items-center justify-center w-64 h-64 sm:w-80 sm:h-80">
        {/* Layer 1: Diffused ambient field */}
        <motion.div
          animate={
            isSpeaking
              ? {
                  scale: [1 * audioMultiplier, 1.25 * audioMultiplier, 1.05 * audioMultiplier],
                  opacity: [0.4, 0.7, 0.4],
                }
              : isListening
              ? {
                  scale: [1 * audioMultiplier, 1.18 * audioMultiplier, 1],
                  opacity: [0.35, 0.65, 0.35],
                }
              : isThinking
              ? {
                  scale: [1, 1.1, 0.95, 1.15, 1],
                  opacity: [0.4, 0.8, 0.4],
                  rotate: [0, 180, 360],
                }
              : isCamera
              ? {
                  scale: [1, 1.08, 1],
                  opacity: [0.3, 0.55, 0.3],
                }
              : {
                  scale: [1, 1.04, 1],
                  opacity: [0.2, 0.35, 0.2],
                }
          }
          transition={{
            duration: isSpeaking ? 1.4 : isThinking ? 2.2 : 3.5,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className={`absolute inset-0 rounded-full blur-3xl transition-colors duration-700 ${
            isSpeaking
              ? "bg-gradient-to-tr from-cyan-500/50 via-sky-500/40 to-blue-600/50"
              : isListening
              ? "bg-gradient-to-tr from-emerald-500/45 via-teal-500/35 to-cyan-500/45"
              : isThinking
              ? "bg-gradient-to-tr from-violet-600/55 via-fuchsia-500/45 to-indigo-500/55"
              : isCamera
              ? "bg-gradient-to-tr from-amber-500/40 via-orange-500/30 to-cyan-500/40"
              : "bg-gradient-to-tr from-cyan-600/25 via-blue-600/20 to-slate-700/30"
          }`}
        />

        {/* Layer 2: Reactive Acoustic Wave Ring */}
        <motion.div
          animate={{
            scale: isSpeaking || isListening ? [1, audioMultiplier * 1.15, 1] : [1, 1.03, 1],
            opacity: isSpeaking || isListening ? [0.4, 0.85, 0.4] : 0.2,
          }}
          transition={{
            duration: 0.8,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className={`absolute w-56 h-56 sm:w-68 sm:h-68 rounded-full border transition-colors duration-500 ${
            isSpeaking
              ? "border-cyan-400/40 shadow-[0_0_25px_rgba(34,211,238,0.25)]"
              : isListening
              ? "border-emerald-400/40 shadow-[0_0_25px_rgba(52,211,153,0.25)]"
              : isThinking
              ? "border-violet-400/50 border-dashed animate-spin"
              : "border-slate-700/40"
          }`}
        />

        {/* Layer 3: Secondary orbital spinning ring */}
        <motion.div
          animate={{
            rotate: isThinking ? -360 : 360,
            scale: isSpeaking ? [1, 1.06, 1] : 1,
          }}
          transition={{
            rotate: { duration: isThinking ? 4 : 24, repeat: Infinity, ease: "linear" },
            scale: { duration: 1.6, repeat: Infinity, ease: "easeInOut" },
          }}
          className={`absolute w-48 h-48 sm:w-56 sm:h-56 rounded-full border border-dashed transition-colors duration-700 ${
            isSpeaking
              ? "border-sky-300/30"
              : isListening
              ? "border-teal-300/30"
              : isThinking
              ? "border-purple-300/50"
              : "border-slate-800/60"
          }`}
        />

        {/* Layer 4: Central 3D Core Sphere (The Astra / OpenAI Orb) */}
        <motion.div
          animate={
            isSpeaking
              ? {
                  scale: [
                    0.96 * audioMultiplier,
                    1.08 * audioMultiplier,
                    0.98 * audioMultiplier,
                    1.04 * audioMultiplier,
                    0.96 * audioMultiplier,
                  ],
                }
              : isListening
              ? {
                  scale: [1, 1.05 * audioMultiplier, 1],
                }
              : isThinking
              ? {
                  scale: [0.95, 1.04, 0.95],
                }
              : isCamera
              ? {
                  scale: [1, 1.03, 1],
                }
              : {
                  scale: [1, 1.03, 1],
                }
          }
          transition={{
            duration: isSpeaking ? 1.2 : 2.8,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className={`relative z-10 w-36 h-36 sm:w-44 sm:h-44 rounded-full flex flex-col items-center justify-center shadow-2xl transition-all duration-700 ${
            isSpeaking
              ? "bg-gradient-to-tr from-cyan-600 via-sky-500 to-indigo-400 shadow-cyan-500/40 ring-4 ring-cyan-400/30"
              : isListening
              ? "bg-gradient-to-tr from-emerald-600 via-teal-500 to-cyan-400 shadow-emerald-500/40 ring-4 ring-emerald-400/30"
              : isThinking
              ? "bg-gradient-to-tr from-violet-600 via-purple-500 to-fuchsia-400 shadow-violet-500/40 ring-4 ring-violet-400/30"
              : isCamera
              ? "bg-gradient-to-tr from-amber-600 via-orange-500 to-cyan-500 shadow-amber-500/40 ring-4 ring-amber-400/30"
              : "bg-gradient-to-tr from-slate-900 via-slate-800 to-slate-700 shadow-slate-950/80 ring-2 ring-slate-700/40 group-hover:ring-cyan-500/30"
          }`}
        >
          {/* 3D Specular Highlight Gloss */}
          <div className="absolute top-2 left-4 w-14 h-8 bg-white/30 rounded-full blur-[2px] transform -rotate-30 pointer-events-none" />
          <div className="absolute bottom-3 right-5 w-8 h-4 bg-cyan-300/20 rounded-full blur-[3px] pointer-events-none" />

          {/* Center icon / status indicator */}
          <div className="relative z-20 flex flex-col items-center justify-center text-white">
            {isSpeaking ? (
              <motion.div
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
                className="flex items-center space-x-1"
              >
                <div className="w-1.5 h-6 bg-white rounded-full animate-pulse" />
                <div className="w-1.5 h-10 bg-white rounded-full animate-pulse delay-75" />
                <div className="w-1.5 h-8 bg-white rounded-full animate-pulse delay-150" />
                <div className="w-1.5 h-4 bg-white rounded-full animate-pulse delay-100" />
              </motion.div>
            ) : isListening ? (
              <motion.div
                animate={{ scale: [1, 1.15, 1] }}
                transition={{ duration: 0.8, repeat: Infinity }}
                className="p-3 bg-white/20 rounded-full backdrop-blur-sm"
              >
                <Mic className="w-7 h-7 text-white animate-pulse" />
              </motion.div>
            ) : isThinking ? (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
              >
                <Sparkles className="w-8 h-8 text-white/90" />
              </motion.div>
            ) : isCamera ? (
              <Eye className="w-8 h-8 text-amber-100" />
            ) : (
              <div className="p-3 bg-white/10 rounded-full group-hover:bg-white/20 transition-colors">
                <Mic className="w-7 h-7 text-cyan-300 group-hover:scale-110 transition-transform" />
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Status caption badge under the Orb */}
      <div className="mt-2 text-center">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium backdrop-blur-md transition-colors ${
            isSpeaking
              ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/30"
              : isListening
              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/30"
              : isThinking
              ? "bg-violet-500/20 text-violet-200 border border-violet-500/30"
              : isCamera
              ? "bg-amber-500/20 text-amber-200 border border-amber-500/30"
              : "bg-slate-800/60 text-slate-400 border border-slate-700/50 group-hover:text-slate-200"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isSpeaking
                ? "bg-cyan-400 animate-ping"
                : isListening
                ? "bg-emerald-400 animate-pulse"
                : isThinking
                ? "bg-violet-400 animate-spin"
                : isCamera
                ? "bg-amber-400 animate-pulse"
                : "bg-slate-500"
            }`}
          />
          {isSpeaking
            ? `Astra parle (${voiceName})`
            : isListening
            ? "À ton écoute..."
            : isThinking
            ? "Astra réfléchit..."
            : isCamera
            ? "Vision Astra active"
            : "Touche l'orbe pour parler"}
        </span>
      </div>
    </div>
  );
};
