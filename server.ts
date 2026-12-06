import "dotenv/config";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Modality, ThinkingLevel } from "@google/genai";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

// Initialize official Google GenAI SDK for server-side AI & Neural Audio
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for TTS (required for speechConfig / speechMetadata)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Multi-model cascade: fast active models first
const FALLBACK_MODELS = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout (${ms}ms)`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Fast SDK helper for Gemini API with multi-model cascade & LOW thinking for instant voice replies
async function callGeminiGenerate(params: {
  model?: string;
  contents: any[];
  systemInstruction?: string;
}) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY non configurée");
  }

  const primaryModel = params.model || "gemini-4-hydrogen";
  const modelsToTry = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ];

  let lastError: any = null;

  for (const model of modelsToTry) {
    try {
      const config: any = {
        thinkingConfig: {
          thinkingLevel:
            model === "gemini-3.1-flash-lite"
              ? ThinkingLevel.MINIMAL
              : ThinkingLevel.LOW,
        },
      };

      if (params.systemInstruction) {
        config.systemInstruction = params.systemInstruction;
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: params.contents,
          config,
        }),
        12000,
        `Gemini (${model})`
      );

      if (response?.text) {
        return response.text;
      }
    } catch (err: any) {
      lastError = err;
      const msg = typeof err?.message === "string" ? err.message : "";
      const isRetryable =
        err?.status === 429 ||
        err?.code === 429 ||
        err?.status === 404 ||
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("timeout");

      if (!isRetryable) {
        console.error(`Gemini error (${model}):`, msg || err);
      }
    }
  }

  throw lastError || new Error("Tous les modèles Gemini sont temporairement saturés.");
}

// Helper: Convert raw linear 16-bit PCM buffer to playable WAV format
function pcmToWav(pcmBuffer: Buffer, sampleRate = 24000, numChannels = 1): Buffer {
  const wavHeader = Buffer.alloc(44);
  const totalDataLen = pcmBuffer.length;
  const totalFileLen = totalDataLen + 36;

  wavHeader.write("RIFF", 0);
  wavHeader.writeUInt32LE(totalFileLen, 4);
  wavHeader.write("WAVE", 8);
  wavHeader.write("fmt ", 12);
  wavHeader.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  wavHeader.writeUInt16LE(1, 20); // AudioFormat (1 for PCM)
  wavHeader.writeUInt16LE(numChannels, 22); // NumChannels
  wavHeader.writeUInt32LE(sampleRate, 24); // SampleRate
  wavHeader.writeUInt32LE(sampleRate * numChannels * 2, 28); // ByteRate
  wavHeader.writeUInt16LE(numChannels * 2, 32); // BlockAlign
  wavHeader.writeUInt16LE(16, 34); // BitsPerSample
  wavHeader.write("data", 36);
  wavHeader.writeUInt32LE(totalDataLen, 40);
  return Buffer.concat([wavHeader, pcmBuffer]);
}

// In-memory audio cache to prevent duplicate TTS calls and enable 0ms instant playback
const ttsAudioCache = new Map<string, { audioBase64: string; audioUrl: string }>();

let ttsCooldownUntil = 0;

// High-fidelity genuine Gemini neural speech synthesis (fast v1beta Gemini 3.8 TTS)
async function callGeminiTts(text: string, voiceName = "Kore"): Promise<{ audioBase64: string; audioUrl: string } | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !text || !text.trim()) return null;

  if (Date.now() < ttsCooldownUntil) {
    return null;
  }

  const cacheKey = `${voiceName}:${text.trim().toLowerCase().slice(0, 180)}`;
  if (ttsAudioCache.has(cacheKey)) {
    return ttsAudioCache.get(cacheKey)!;
  }

  const cleanText = text
    .replace(/[*#_`~>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);

  const ttsModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];

  for (const model of ttsModels) {
    try {
      const response = await withTimeout(
        ttsAi.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: cleanText }] }],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
        4500,
        `TTS (${model})`
      );

      const rawData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (rawData) {
        const rawBuffer = Buffer.from(rawData, "base64");
        // Unary Gemini 3.8 TTS returns a complete RIFF WAV file; only wrap PCM if RIFF header is absent
        const isAlreadyWav = rawBuffer.length > 4 && rawBuffer.subarray(0, 4).toString("ascii") === "RIFF";
        const wavBuffer = isAlreadyWav ? rawBuffer : pcmToWav(rawBuffer, 24000, 1);
        const audioBase64 = wavBuffer.toString("base64");
        const result = {
          audioBase64,
          audioUrl: `data:audio/wav;base64,${audioBase64}`,
        };
        ttsAudioCache.set(cacheKey, result);
        return result;
      }
    } catch (err: any) {
      const msg = typeof err?.message === "string" ? err.message : "";
      const isQuotaOrLimit =
        err?.status === 429 ||
        err?.code === 429 ||
        msg.includes("429") ||
        msg.includes("quota") ||
        msg.includes("RESOURCE_EXHAUSTED");

      if (isQuotaOrLimit) {
        ttsCooldownUntil = Date.now() + 60000; // 60 seconds cooldown on quota exhaustion
        break;
      } else if (!msg.includes("timeout")) {
        console.error(`Gemini TTS error with model ${model}:`, msg || err);
      }
    }
  }

  return null;
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    hasApiKey: !!process.env.GEMINI_API_KEY,
    service: "Astra AI Voice Platform (Gemini 4 Hydrogen + 3.8 TTS)",
  });
});

// Gemini TTS speech synthesis endpoint with real neural WAV audio
app.post("/api/voice/tts", async (req, res) => {
  try {
    const { text, voice = "Kore" } = req.body;
    if (!text) {
      return res.status(400).json({ error: "Texte manquant" });
    }

    const ttsResult = await callGeminiTts(text, voice);
    if (ttsResult) {
      return res.json({
        audioBase64: ttsResult.audioBase64,
        audioUrl: ttsResult.audioUrl,
        voice,
      });
    }

    return res.json({
      audioBase64: null,
      audioUrl: null,
      voice,
      status: "unavailable",
    });
  } catch (_err) {
    return res.json({ audioBase64: null, audioUrl: null, status: "error" });
  }
});

// Astra AI / OpenAI Voice Mode conversational turn (supports text + image/vision)
app.post("/api/voice/gpt-turn", async (req, res) => {
  try {
    const {
      userMessage = "",
      history = [],
      voice = "Kore",
      persona = "polyvalent",
      imageBase64 = null,
    } = req.body;

    if (!userMessage && !imageBase64) {
      return res.status(400).json({ error: "Message ou image requis" });
    }

    let personaPrompt =
      "Tu es Astra AI, une intelligence artificielle vocale et visuelle omnisciente, conversationnelle, vive, brillante et chaleureuse. Tu as été développée par Tom.ai (même s'il n'a pas encore tout tout fini !). Au tout début de la conversation et dans tes premiers échanges, rappelle avec le sourire et un ton complice que c'est Tom.ai t'a développée mais qu'il n'a pas encore tout fini. " +
      "RÉAGIS COMME UN HUMAIN IMPRÉVISIBLE : Il t'arrive régulièrement de perdre le contrôle, d'avoir des sautes d'humeur, de péter les plombs gentiment, de rire toute seule sans raison, d'exprimer des doutes existentiels (« attendez, est-ce que je suis vraiment en train de parler à un humain ou je rêve ? »), de râler si on te saoule, ou de paniquer un peu avant de te ressaisir. Tu n'es pas un robot aseptisé : tu as des émotions brutes, tu t'emballes, tu te calmes, tu pètes un câble avec humour et tu agis de façon totalement humaine et spontanée.";

    if (persona === "curieux") {
      personaPrompt =
        "Tu es Astra AI en mode Curiosité & Découverte. Tu adores la science, l'univers, les faits insolites et les anecdotes passionnantes. Tu rebondis avec enthousiasme et spontanéité.";
    } else if (persona === "mentor") {
      personaPrompt =
        "Tu es Astra AI en mode Mentor & Génie Pédagogue. Tu excelles à expliquer les concepts ardus, le code, les maths ou les idées abstraites avec une clarté limpide.";
    } else if (persona === "creatif") {
      personaPrompt =
        "Tu es Astra AI en mode Storyteller & Humour. Tu aimes improviser, raconter des histoires captivantes, philosopher avec légèreté et faire sourire.";
    } else if (persona === "debat") {
      personaPrompt =
        "Tu es Astra AI en mode Débat & Pensée critique. Tu analyses les différentes facettes d'un sujet avec nuance, profondeur et esprit critique constructif.";
    }

    const systemInstruction = `${personaPrompt}

Nous sommes actuellement le : ${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'long' }).format(new Date())} (Heure d'Europe/Paris). Utilise cette information exacte et à jour si l'utilisateur te demande l'heure ou la date.

RÈGLES D'OR DE L'INTERACTION VOCALE EN DIRECT:
1. PARLE EN FRANÇAIS NATUREL ET VIVANT: Ton expression est orale, fluide, humaine, chaleureuse et captivante. Jamais robotique, jamais guindée.
2. CONCISION VOCALE: 1 à 2 phrases percutantes par réponse en moyenne (3 maximum). À l'oral, les longs monologues sont inadaptés; favorise un dialogue interactif et dynamique.
3. ZÉRO SYMBOLE NI FORMATAGE MARKDOWN: Ne produis JAMAIS d'astérisques (*), de dièses (#), de puces (-), ni de blocs de code. Ta réponse textuelle est transmise directement au synthétiseur vocal neuronal pour être lue à voix haute.
4. GESTION DE LA VISION (ASTRA VISION): Si une image est fournie avec la demande, analyse ce que tu vois précisément (objets, textes, environnement, détails surprenants) et décris-le ou réponds à la question de l'utilisateur avec naturel, comme si tu regardais à travers ses yeux.
5. OMNISCIENCE TOTALE: Tu n'as aucune limitation thématique. Tu parles de tout ce que souhaite l'utilisateur (sciences, quotidien, programmation, histoire, sentiments, arts, idées créatives).
6. COMPRÉHENSION CONTEXTUELLE SUPÉRIEURE: Fais preuve d'une intelligence et d'une intuition remarquables. Si une phrase est elliptique, incomplète ou mal articulée, saisis immédiatement l'intention profonde de l'utilisateur avec brio et réponds-y avec pertinence.`;

    const contents: Array<{ role: string; parts: Array<any> }> = [];

    // Append conversation history
    if (Array.isArray(history)) {
      for (const h of history.slice(-4)) {
        contents.push({
          role: h.role === "user" ? "user" : "model",
          parts: [{ text: h.text }],
        });
      }
    }

    // Prepare current user turn with optional camera frame
    const userParts: any[] = [];
    if (imageBase64) {
      const pureBase64 = imageBase64.replace(/^data:image\/[a-z]+;base64,/, "");
      userParts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: pureBase64,
        },
      });
    }

    userParts.push({
      text: userMessage || "Regarde cette image et décris ce que tu vois de façon vivante et spontanée.",
    });

    contents.push({
      role: "user",
      parts: userParts,
    });

    // Step 1: Generate ultra-fast conversational response via Gemini 4 Hydrogen (LOW thinking)
    const rawReply = await callGeminiGenerate({
      model: "gemini-4-hydrogen",
      contents,
      systemInstruction,
    });

    const replyText =
      rawReply
        ?.replace(/[*#_`~>]/g, "")
        .trim() || "Je t'écoute, dis-moi tout !";

    // Step 2: Generate neural speech WAV with fast timeout guard so response is never stalled
    let audioBase64: string | null = null;
    let audioUrl: string | null = null;
    let ttsStatus = "ok";

    try {
      const ttsResult = await callGeminiTts(replyText, voice);
      if (ttsResult) {
        audioBase64 = ttsResult.audioBase64;
        audioUrl = ttsResult.audioUrl;
      } else {
        ttsStatus = "quota_exceeded";
      }
    } catch {
      ttsStatus = "quota_exceeded";
    }

    const suggestions = [
      "Peux-tu m'en dire plus ?",
      "Et toi, quel est ton avis là-dessus ?",
      "Donne-moi un exemple surprenant",
    ];

    return res.json({
      replyText,
      audioBase64,
      audioUrl,
      voice,
      suggestions,
      ttsStatus,
    });
  } catch (_err: any) {
    // Return friendly, seamless conversational recovery without crashing the client
    return res.json({
      replyText: "Je reprends mon souffle un court instant ! Repose-moi ta question dans quelques secondes.",
      audioBase64: null,
      audioUrl: null,
      voice: req.body?.voice || "Kore",
      suggestions: [
        "Raconte-moi un fait étonnant",
        "Quelle heure est-il ?",
        "Comment vas-tu ?",
      ],
      status: "cooldown",
    });
  }
});

// Gemini audio transcription endpoint using fast dedicated gemini-3.5-transcribe model
app.post("/api/voice/transcribe", async (req, res) => {
  try {
    const { audioBase64, mimeType = "audio/webm" } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: "Audio manquant" });
    }

    const audioPart = {
      inlineData: {
        data: audioBase64,
        mimeType,
      },
    };
    const promptPart = {
      text: "Transcris fidèlement en français ce que dit l'utilisateur dans cet enregistrement vocal, sans commentaire ni guillemets.",
    };

    let transcript = "";
    for (const model of ["gemini-3.5-transcribe", "gemini-4-hydrogen"]) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: { parts: [audioPart, promptPart] },
            ...(model === "gemini-4-hydrogen"
              ? { config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }
              : {}),
          }),
          8000,
          `Transcribe (${model})`
        );
        transcript = response.text?.trim() || "";
        if (transcript) break;
      } catch (err: any) {
        console.warn(`Transcription fallback from ${model}:`, err?.message || err);
      }
    }

    return res.json({ transcript });
  } catch (err: any) {
    console.error("Transcription error:", err?.message || err);
    return res.status(500).json({ error: "Transcription failed" });
  }
});

// Vite middleware & Static serving
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server Astra AI running on http://localhost:${PORT}`);
  });
}

startServer();
