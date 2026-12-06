import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  Camera,
  CameraOff,
  Send,
  RotateCcw,
  Sliders,
  FileText,
  Play,
  Square,
  Compass,
  BrainCircuit,
  Palette,
  Scale,
  X,
  Eye,
  Check,
  ChevronRight,
  HelpCircle,
  MessageSquare,
  Radio,
} from "lucide-react";
import { AudioOrb } from "./AudioOrb";
import {
  AstraVoiceId,
  AstraVoiceProfile,
  AstraPersonaId,
  AstraMessage,
  AstraInteractionState,
} from "../types";
import { ASTRA_VOICES, ASTRA_PERSONAS } from "../data/voices";
import {
  playAstraVoice,
  stopAllAudio,
  unlockAudio,
  createMicrophoneMeter,
  createSpeechRecognizer,
  VoiceRecorder,
  playAstraSound,
  getAudioContext,
} from "../utils/audio";

export const AstraVoiceExperience: React.FC = () => {
  // Core conversational state
  const [selectedVoice, setSelectedVoice] = useState<AstraVoiceId>("Kore");
  const [selectedPersona, setSelectedPersona] = useState<AstraPersonaId>("polyvalent");
  const [interactionState, setInteractionState] = useState<AstraInteractionState>("idle");
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [isHandsFree, setIsHandsFree] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);

  // Conversation history & subtitles
  const [messages, setMessages] = useState<AstraMessage[]>([
    {
      id: "welcome-1",
      role: "assistant",
      text: "Bonjour ! Je suis Astra AI. C'est Tom.ai qui m'a développée, même s'il n'a pas encore tout fini ! Je suis ravie de discuter avec toi.",
      timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    },
    {
      id: "welcome-2",
      role: "assistant",
      text: "Je me présente une seconde fois pour être sûre : je suis Astra, créée par Tom.ai qui peaufine encore les derniers détails ! De quoi aimerais-tu qu'on discute ?",
      timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [currentSubtitle, setCurrentSubtitle] = useState<string>(
    "Bonjour ! Je suis Astra, développée par Tom.ai (qui n'a pas encore tout fini !). Touche l'orbe pour me parler."
  );
  const [inputQuery, setInputQuery] = useState<string>("");

  // Modals and drawers
  const [showTranscript, setShowTranscript] = useState<boolean>(false);
  const [showVoiceModal, setShowVoiceModal] = useState<boolean>(false);
  const [previewingVoice, setPreviewingVoice] = useState<AstraVoiceId | null>(null);
  const [quotaReached, setQuotaReached] = useState<boolean>(false);

  // Vision state
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);

  // References
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const voiceRecorderRef = useRef<VoiceRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const micMeterCleanupRef = useRef<(() => void) | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isProcessingRef = useRef<boolean>(false);
  const isStoppingListeningRef = useRef<boolean>(false);
  const speechSilenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTranscriptRef = useRef<string>("");
  const handsFreeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live synced state refs to eliminate stale closures inside timers and SpeechRecognition callbacks
  const interactionStateRef = useRef<AstraInteractionState>(interactionState);
  const messagesRef = useRef<AstraMessage[]>(messages);
  const isHandsFreeRef = useRef<boolean>(isHandsFree);
  const isMutedRef = useRef<boolean>(isMuted);
  const selectedVoiceRef = useRef<AstraVoiceId>(selectedVoice);
  const selectedPersonaRef = useRef<AstraPersonaId>(selectedPersona);
  const capturedImageRef = useRef<string | null>(capturedImage);

  const setInteractionStateSync = (next: AstraInteractionState) => {
    interactionStateRef.current = next;
    setInteractionState(next);
  };

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    selectedPersonaRef.current = selectedPersona;
  }, [selectedPersona]);

  useEffect(() => {
    capturedImageRef.current = capturedImage;
  }, [capturedImage]);

  useEffect(() => {
    cameraStreamRef.current = cameraStream;
  }, [cameraStream]);

  const activeVoiceObj = ASTRA_VOICES.find((v) => v.id === selectedVoice) || ASTRA_VOICES[0];
  const activePersonaObj = ASTRA_PERSONAS.find((p) => p.id === selectedPersona) || ASTRA_PERSONAS[0];

  // Quick suggestions
  const quickPrompts = [
    "Raconte-moi un fait étonnant sur l'espace",
    "Explique-moi la théorie de la relativité simplement",
    "Dis-moi une anecdote fascinante sur l'histoire",
    "Improvise une petite histoire originale",
  ];

  // Auto scroll transcript drawer
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTranscript]);

  // Clean up only on component unmount
  useEffect(() => {
    return () => {
      stopAllAudio();
      if (stopAudioRef.current) stopAudioRef.current();
      if (micMeterCleanupRef.current) micMeterCleanupRef.current();
      if (handsFreeTimerRef.current) clearTimeout(handsFreeTimerRef.current);
      if (speechSilenceTimerRef.current) clearTimeout(speechSilenceTimerRef.current);
      if (voiceRecorderRef.current) {
        voiceRecorderRef.current.stop().catch(() => {});
        voiceRecorderRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((track) => track.stop());
        micStreamRef.current = null;
      }
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  // Unlock audio on first global touch
  const handleUserTouch = async () => {
    if (!hasInteracted) {
      setHasInteracted(true);
      await unlockAudio();
    }
  };

  // Test sound function so user can hear Astra immediately
  const handleTestAudio = async () => {
    await handleUserTouch();
    stopAllAudio();
    setIsMuted(false);
    isMutedRef.current = false;
    playAstraSound("wake");
    setInteractionStateSync("speaking");
    setCurrentSubtitle(`Test audio : Bonjour ! Je suis ${activeVoiceObj.name}. Le son est parfaitement activé !`);
    const testPhrase = `Bonjour ! Je suis ${activeVoiceObj.name}. Le son fonctionne parfaitement ! Pose-moi n'importe quelle question ou parle-moi.`;

    const stopFn = await playAstraVoice(testPhrase, null, selectedVoiceRef.current, {
      onStart: () => setInteractionStateSync("speaking"),
      onFrequency: (lvl) => setAudioLevel(lvl),
      onEnd: () => {
        setInteractionStateSync("idle");
        setAudioLevel(0);
      },
    });
    stopAudioRef.current = stopFn;
  };

  // Play welcome speech when user clicks to listen or requests it
  const handlePlayWelcome = async () => {
    await handleUserTouch();
    stopAllAudio();
    setIsMuted(false);
    isMutedRef.current = false;
    playAstraSound("wake");
    setInteractionStateSync("speaking");
    setCurrentSubtitle("Bonjour ! Je suis Astra AI. Je suis prête à discuter avec toi de tout ce qui t'intéresse.");

    const stopFn = await playAstraVoice(
      "Bonjour ! Je suis Astra AI. Je suis prête à discuter avec toi de tout ce qui t'intéresse, avec une vraie voix naturelle. De quoi aimerais-tu parler ?",
      null,
      selectedVoiceRef.current,
      {
        onStart: () => setInteractionStateSync("speaking"),
        onFrequency: (lvl) => setAudioLevel(lvl),
        onEnd: () => {
          setInteractionStateSync("idle");
          setAudioLevel(0);
          if (isHandsFreeRef.current) {
            handsFreeTimerRef.current = setTimeout(() => startListening(), 400);
          }
        },
      }
    );
    stopAudioRef.current = stopFn;
  };

  const releaseMicResources = () => {
    if (micMeterCleanupRef.current) {
      micMeterCleanupRef.current();
      micMeterCleanupRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    setAudioLevel(0);
  };

  // Start listening to the user's voice
  const startListening = async () => {
    // Never interrupt if Astra is currently generating a response or already listening
    if (
      isProcessingRef.current ||
      interactionStateRef.current === "thinking" ||
      interactionStateRef.current === "listening"
    ) {
      return;
    }

    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    if (speechSilenceTimerRef.current) {
      clearTimeout(speechSilenceTimerRef.current);
      speechSilenceTimerRef.current = null;
    }

    await handleUserTouch();
    stopAllAudio();
    if (stopAudioRef.current) {
      stopAudioRef.current();
      stopAudioRef.current = null;
    }

    const ctx = getAudioContext();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }

    // Ensure no stale recognition or mic stream lingers
    releaseMicResources();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
    }

    playAstraSound("ping");
    setInteractionStateSync("listening");
    setCurrentSubtitle("Je t'écoute... Parle maintenant.");

    // Acquire a SINGLE microphone MediaStream shared between meter and fallback recorder
    let sharedMicStream: MediaStream | null = null;
    try {
      sharedMicStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      // If user aborted while permission dialog was open, stop tracks immediately
      if (interactionStateRef.current !== "listening") {
        sharedMicStream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = sharedMicStream;

      micMeterCleanupRef.current = createMicrophoneMeter(sharedMicStream, (lvl) => {
        setAudioLevel(lvl);
      });

      const recorder = new VoiceRecorder();
      const started = await recorder.start(sharedMicStream);
      if (started) {
        voiceRecorderRef.current = recorder;
      }
    } catch (e: any) {
      console.warn("Microphone access notice:", e);
      if (e?.name === "NotAllowedError" || e?.name === "PermissionDeniedError") {
        setInteractionStateSync("idle");
        setCurrentSubtitle("Accès au micro refusé. Autorise le microphone dans ton navigateur.");
        return;
      }
    }

    // Initialize speech recognition with fast responsive silence detection (800ms final, 1600ms interim)
    pendingTranscriptRef.current = "";
    const rec = createSpeechRecognizer(
      (text, isFinal) => {
        if (!text || !text.trim() || interactionStateRef.current !== "listening") return;
        const clean = text.trim();
        pendingTranscriptRef.current = clean;
        setCurrentSubtitle(clean);

        if (speechSilenceTimerRef.current) {
          clearTimeout(speechSilenceTimerRef.current);
          speechSilenceTimerRef.current = null;
        }

        if (clean.length > 1) {
          const delayMs = isFinal ? 800 : 1600;
          speechSilenceTimerRef.current = setTimeout(() => {
            const queryToSend = pendingTranscriptRef.current.trim();
            if (
              queryToSend.length > 1 &&
              !isProcessingRef.current &&
              interactionStateRef.current === "listening"
            ) {
              handleSendMessage(queryToSend);
            }
          }, delayMs);
        }
      },
      (errEvent) => {
        const errCode = errEvent?.error;
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          setCurrentSubtitle("Accès au micro refusé. Autorise le microphone dans ton navigateur.");
          stopListening(true);
        }
      },
      () => {
        // Recover if browser SpeechRecognition terminates prematurely while still listening
        if (
          interactionStateRef.current === "listening" &&
          !isProcessingRef.current &&
          !isStoppingListeningRef.current
        ) {
          if (speechSilenceTimerRef.current) {
            clearTimeout(speechSilenceTimerRef.current);
            speechSilenceTimerRef.current = null;
          }
          const buffered = pendingTranscriptRef.current.trim();
          if (buffered.length > 1) {
            handleSendMessage(buffered);
          } else if (voiceRecorderRef.current) {
            stopListening(false);
          } else {
            releaseMicResources();
            setInteractionStateSync("idle");
          }
        }
      }
    );

    if (rec) {
      recognitionRef.current = rec;
      try {
        rec.start();
      } catch (e) {
        console.warn("Recognition already active", e);
      }
    } else if (!sharedMicStream) {
      setInteractionStateSync("idle");
      setCurrentSubtitle("Micro ou reconnaissance vocale indisponible sur ce navigateur.");
    }
  };

  // Stop listening and transcribe audio via Gemini if SpeechRecognition didn't fire
  const stopListening = async (skipTranscribe = false) => {
    if (isStoppingListeningRef.current) return;
    isStoppingListeningRef.current = true;

    try {
      if (speechSilenceTimerRef.current) {
        clearTimeout(speechSilenceTimerRef.current);
        speechSilenceTimerRef.current = null;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }

      let transcriptToUse = pendingTranscriptRef.current.trim();
      pendingTranscriptRef.current = "";

      if (micMeterCleanupRef.current) {
        micMeterCleanupRef.current();
        micMeterCleanupRef.current = null;
      }
      setAudioLevel(0);

      if (!skipTranscribe && !transcriptToUse && voiceRecorderRef.current) {
        try {
          setCurrentSubtitle("Astra analyse ton message vocal...");
          const result = await voiceRecorderRef.current.stop();
          voiceRecorderRef.current = null;
          releaseMicResources();

          if (result && result.base64) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 9000);
            try {
              const resp = await fetch("/api/voice/transcribe", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ audioBase64: result.base64, mimeType: result.mimeType }),
                signal: controller.signal,
              });
              if (resp.ok) {
                const data = await resp.json();
                if (data.transcript && data.transcript.trim()) {
                  transcriptToUse = data.transcript.trim();
                }
              }
            } finally {
              clearTimeout(timeoutId);
            }
          }
        } catch (e) {
          console.warn("VoiceRecorder transcription error:", e);
        }
      } else {
        if (voiceRecorderRef.current) {
          voiceRecorderRef.current.stop().catch(() => {});
          voiceRecorderRef.current = null;
        }
        releaseMicResources();
      }

      if (interactionStateRef.current === "listening") {
        setInteractionStateSync("idle");
      }

      if (!skipTranscribe && transcriptToUse.length > 1 && !isProcessingRef.current) {
        await handleSendMessage(transcriptToUse);
      } else if (!skipTranscribe && !transcriptToUse && !isProcessingRef.current) {
        setCurrentSubtitle("Je n'ai rien entendu. Touche l'orbe et parle un peu plus fort.");
      }
    } finally {
      isStoppingListeningRef.current = false;
    }
  };

  // Interrupt Astra while speaking
  const handleInterrupt = () => {
    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    if (speechSilenceTimerRef.current) {
      clearTimeout(speechSilenceTimerRef.current);
      speechSilenceTimerRef.current = null;
    }
    stopAllAudio();
    if (stopAudioRef.current) {
      stopAudioRef.current();
      stopAudioRef.current = null;
    }
    stopListening(true);
    playAstraSound("interrupt");
    setInteractionStateSync("idle");
    setAudioLevel(0);
  };

  // Send message to Astra backend and receive response with audio
  const handleSendMessage = async (userText: string, imageToSend: string | null = null) => {
    const cleanUserText = userText.trim();
    const currentImg = imageToSend || capturedImageRef.current;

    if (!cleanUserText && !currentImg) return;

    // Prevent duplicate simultaneous requests
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    if (speechSilenceTimerRef.current) {
      clearTimeout(speechSilenceTimerRef.current);
      speechSilenceTimerRef.current = null;
    }

    await handleUserTouch();
    await stopListening(true);
    stopAllAudio();

    const userMsg: AstraMessage = {
      id: Date.now().toString(),
      role: "user",
      text: cleanUserText || "Regarde cette image",
      timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      imageBase64: currentImg,
    };

    const recentHistory = messagesRef.current.slice(-4).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery("");
    setCapturedImage(null);
    capturedImageRef.current = null;
    setInteractionStateSync("thinking");
    setCurrentSubtitle("Astra réfléchit...");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 18000);

    try {
      const activeVoice = selectedVoiceRef.current;
      const response = await fetch("/api/voice/gpt-turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: cleanUserText,
          history: recentHistory,
          voice: activeVoice,
          persona: selectedPersonaRef.current,
          imageBase64: currentImg,
        }),
        signal: controller.signal,
      });

      let data: any = null;
      try {
        data = await response.json();
      } catch {}

      if (data?.ttsStatus === "quota_exceeded") {
        setQuotaReached(true);
      }

      const replyText =
        data?.replyText ||
        "Je reprends mon souffle un court instant ! Repose-moi ta question dans quelques secondes.";
      const audioBase64 = data?.audioBase64;
      const audioUrl = data?.audioUrl || (audioBase64 ? `data:audio/wav;base64,${audioBase64}` : null);

      const assistantMsg: AstraMessage = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        text: replyText,
        timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        audioUrl,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setCurrentSubtitle(replyText);

      // If not muted, play voice response immediately (skipServerTts avoids a duplicate blocking /api/voice/tts round-trip)
      if (!isMutedRef.current) {
        setInteractionStateSync("speaking");
        const stopFn = await playAstraVoice(replyText, audioUrl, activeVoice, {
          skipServerTts: true,
          onStart: () => {
            setInteractionStateSync("speaking");
          },
          onFrequency: (lvl) => setAudioLevel(lvl),
          onEnd: () => {
            setInteractionStateSync("idle");
            setAudioLevel(0);
            if (isHandsFreeRef.current && !isProcessingRef.current) {
              handsFreeTimerRef.current = setTimeout(() => {
                startListening();
              }, 700);
            }
          },
        });
        stopAudioRef.current = stopFn;
      } else {
        setInteractionStateSync("idle");
        setAudioLevel(0);

        if (isHandsFreeRef.current && !isProcessingRef.current) {
          const readingDelay = Math.min(8500, Math.max(4500, replyText.length * 45));
          handsFreeTimerRef.current = setTimeout(() => {
            startListening();
          }, readingDelay);
        }
      }
    } catch (err: any) {
      setInteractionStateSync("idle");
      setAudioLevel(0);
      if (err?.name === "AbortError") {
        setCurrentSubtitle("La réponse a pris trop de temps. Réessaie !");
      } else {
        setCurrentSubtitle("Astra reprend son souffle un court instant. Repose ta question dans quelques secondes !");
      }
    } finally {
      clearTimeout(timeoutId);
      isProcessingRef.current = false;
    }
  };

  // Toggle Camera Vision (Project Astra mode)
  const toggleCamera = async () => {
    await handleUserTouch();
    if (isCameraActive) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        setCameraStream(null);
      }
      setIsCameraActive(false);
      setInteractionStateSync("idle");
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } },
        });
        setCameraStream(stream);
        setIsCameraActive(true);
        setInteractionStateSync("camera");
        setCurrentSubtitle("Vision Astra active. Montre un objet ou ton écran et demande 'Que vois-tu ?'");
      } catch (err) {
        console.warn("Camera access denied:", err);
        setCurrentSubtitle("Accès caméra refusé ou indisponible.");
      }
    }
  };

  // Capture frame from webcam and ask Astra
  const captureAndAsk = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    setCapturedImage(dataUrl);
    capturedImageRef.current = dataUrl;

    handleSendMessage("Regarde ce que je te montre à travers ma caméra. Peux-tu me décrire ce que c'est et m'en parler ?", dataUrl);
  };

  // Audition preview of a voice
  const auditionVoice = async (voice: AstraVoiceProfile) => {
    setPreviewingVoice(voice.id);
    stopAllAudio();
    await unlockAudio();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: voice.samplePhrase,
          voice: voice.id,
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      const stopFn = await playAstraVoice(voice.samplePhrase, data?.audioUrl, voice.id, {
        skipServerTts: true,
        onEnd: () => setPreviewingVoice(null),
      });
      stopAudioRef.current = stopFn;
    } catch (e) {
      console.warn("Audition error:", e);
      const stopFn = await playAstraVoice(voice.samplePhrase, null, voice.id, {
        skipServerTts: true,
        onEnd: () => setPreviewingVoice(null),
      });
      stopAudioRef.current = stopFn;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  return (
    <div
      onClick={handleUserTouch}
      className="relative min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between overflow-hidden select-none font-sans"
    >
      {/* Background radial atmosphere */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-20%,rgba(56,189,248,0.12),rgba(255,255,255,0))] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_50%_120%,rgba(99,102,241,0.08),rgba(255,255,255,0))] pointer-events-none" />

      {/* Hidden canvas for snapshot capture */}
      <canvas ref={canvasRef} className="hidden" />

      {/* TOP BAR */}
      <header className="relative z-30 flex items-center justify-between px-3 sm:px-8 py-3 sm:py-4 border-b border-slate-900/80 bg-slate-950/70 backdrop-blur-md">
        {/* Brand */}
        <div className="flex items-center space-x-2.5 sm:space-x-3">
          <div className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 shadow-md shadow-cyan-500/20">
            <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500" />
            </span>
          </div>
          <div>
            <div className="flex items-center space-x-1.5 sm:space-x-2">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-white">ASTRA AI</h1>
              <span className="px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
                VOIX NATURELLE HD
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 hidden xs:block">
              Expérience vocale & visuelle style ChatGPT Voice
            </p>
          </div>
        </div>

        {/* Action controls */}
        <div className="flex items-center space-x-1.5 sm:space-x-2.5">
          {/* Quick Audio Test Button */}
          <button
            id="test-audio-button"
            onClick={handleTestAudio}
            className="flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-semibold transition-all active:scale-95 shadow-sm"
            title="Tester le son immédiatement"
          >
            <Volume2 className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
            <span className="hidden xs:inline">Tester le son</span>
          </button>

          {/* Active Voice Pill */}
          <button
            id="choose-voice-button"
            onClick={() => setShowVoiceModal(true)}
            className="flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 text-xs text-slate-200 transition-colors"
            title="Choisir la voix d'Astra"
          >
            <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
            <span className="font-medium">{activeVoiceObj.name}</span>
            <Sliders className="w-3 h-3 text-slate-400 ml-0.5" />
          </button>

          {/* Hands-free mode toggle */}
          <button
            id="hands-free-toggle"
            onClick={() => setIsHandsFree(!isHandsFree)}
            className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              isHandsFree
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200"
            }`}
            title="Mode conversation continue mains-libres"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isHandsFree ? "bg-emerald-400 animate-pulse" : "bg-slate-600"}`} />
            <span className="hidden md:inline">Mains-libres</span>
          </button>

          {/* Mute Audio */}
          <button
            id="mute-toggle-button"
            onClick={() => {
              if (!isMuted) stopAllAudio();
              setIsMuted(!isMuted);
            }}
            className={`p-2 rounded-full border transition-colors ${
              isMuted
                ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                : "bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800"
            }`}
            title={isMuted ? "Son coupé (clique pour réactiver)" : "Son activé"}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
          </button>

          {/* Transcript History button */}
          <button
            id="transcript-drawer-button"
            onClick={() => setShowTranscript(!showTranscript)}
            className="flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800 text-xs font-medium transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Historique</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-800 text-slate-400">
              {messages.length}
            </span>
          </button>
        </div>
      </header>

      {/* CENTER STAGE: ORB & INTERACTIVE DISPLAY */}
      <main className="relative flex-1 flex flex-col items-center justify-center px-4 max-w-4xl mx-auto w-full py-4">
        {/* Mode & Persona Selector Chips */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2 sm:mb-4">
          {ASTRA_PERSONAS.map((persona) => {
            const isSelected = selectedPersona === persona.id;
            return (
              <button
                key={persona.id}
                onClick={() => setSelectedPersona(persona.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                  isSelected
                    ? "bg-cyan-500/20 text-cyan-200 border-cyan-500/50 shadow-sm shadow-cyan-500/20"
                    : "bg-slate-900/70 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-300"
                }`}
              >
                {persona.name}
              </button>
            );
          })}
        </div>

        {/* Quota warning banner if Gemini TTS limit reached */}
        {quotaReached && (
          <div className="mb-3 px-4 py-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-center justify-between max-w-xl mx-auto w-full">
            <span>⚠️ Quota journalier Gemini TTS atteint (10 requêtes gratuites). Les réponses textuelles s'affichent normalement.</span>
            <button onClick={() => setQuotaReached(false)} className="text-amber-400 hover:text-amber-200 ml-2 font-bold px-1">×</button>
          </div>
        )}

        {/* Live Camera Preview for Astra Vision */}
        <AnimatePresence>
          {isCameraActive && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 15 }}
              className="relative w-full max-w-sm aspect-video bg-black rounded-2xl overflow-hidden border border-amber-500/40 shadow-xl shadow-amber-500/10 mb-4"
            >
              <video
                ref={(ref) => {
                  videoRef.current = ref;
                  if (ref && cameraStream) {
                    ref.srcObject = cameraStream;
                    ref.play().catch(() => {});
                  }
                }}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute top-2 left-2 flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-xs border border-amber-500/30 text-[10px] text-amber-300 font-semibold">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span>ASTRA VISION EN DIRECT</span>
              </div>
              <div className="absolute bottom-2 inset-x-2 flex justify-between items-center">
                <span className="text-[11px] text-white/80 bg-black/60 px-2 py-0.5 rounded">
                  Pointe la caméra vers ce que tu veux analyser
                </span>
                <button
                  onClick={captureAndAsk}
                  className="px-3 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/25 transition-all"
                >
                  Analyser & Poser
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Central 3D Astra Audio Orb */}
        <AudioOrb
          state={interactionState}
          audioLevel={audioLevel}
          voiceName={activeVoiceObj.name}
          onClick={() => {
            if (interactionState === "speaking") {
              handleInterrupt();
            } else if (interactionState === "listening") {
              stopListening();
            } else {
              startListening();
            }
          }}
        />

        {/* Live Subtitle / Spoken Transcript Caption */}
        <div className="w-full max-w-2xl px-4 min-h-[72px] flex flex-col items-center justify-center text-center my-2">
          {/* Real-time Interaction State Badge */}
          <div className="mb-2 min-h-[22px]">
            {interactionState === "listening" && (
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>À votre tour, je vous écoute...</span>
              </span>
            )}
            {interactionState === "thinking" && (
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/25 animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                <span>Astra réfléchit...</span>
              </span>
            )}
            {interactionState === "speaking" && (
              <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                <span>Astra vous répond</span>
              </span>
            )}
          </div>

          <motion.p
            key={currentSubtitle}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-base sm:text-lg font-medium text-slate-200 leading-relaxed drop-shadow-sm"
          >
            "{currentSubtitle}"
          </motion.p>

          {/* Quick Listen / Replay Button */}
          {interactionState !== "speaking" && interactionState !== "listening" && messages.length > 0 && (
            <button
              onClick={async () => {
                const lastMsg = [...messages].reverse().find((m) => m.role === "assistant");
                if (lastMsg) {
                  stopAllAudio();
                  await unlockAudio();
                  setInteractionStateSync("speaking");
                  await playAstraVoice(lastMsg.text, lastMsg.audioUrl, selectedVoiceRef.current, {
                    onFrequency: (lvl) => setAudioLevel(lvl),
                    onEnd: () => {
                      setInteractionStateSync("idle");
                      setAudioLevel(0);
                    },
                  });
                } else {
                  handlePlayWelcome();
                }
              }}
              className="mt-2.5 inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs text-cyan-300 bg-cyan-950/70 hover:bg-cyan-900/90 border border-cyan-800/70 transition-all cursor-pointer shadow-sm active:scale-95"
            >
              <Play className="w-3 h-3 fill-current text-cyan-400" />
              <span>Réécouter la voix à haute voix</span>
            </button>
          )}
        </div>

        {/* Quick Suggestion Pills */}
        <div className="flex flex-wrap items-center justify-center gap-2 mt-3 max-w-2xl">
          {quickPrompts.map((prompt, idx) => (
            <button
              key={idx}
              onClick={() => handleSendMessage(prompt)}
              className="px-3 py-1.5 rounded-full text-xs text-slate-300 bg-slate-900/80 hover:bg-slate-800/90 border border-slate-800/80 hover:border-cyan-500/40 hover:text-cyan-200 transition-all duration-200"
            >
              {prompt}
            </button>
          ))}
        </div>
      </main>

      {/* BOTTOM CONTROLS DOCK */}
      <footer className="relative z-30 px-4 sm:px-8 py-4 sm:py-5 border-t border-slate-900/80 bg-slate-950/80 backdrop-blur-lg">
        <div className="max-w-3xl mx-auto flex flex-col sm:flex-row items-center gap-3">
          {/* Main voice microphone trigger */}
          <div className="flex items-center space-x-3 w-full sm:w-auto justify-center">
            {/* Camera / Vision toggle button */}
            <button
              onClick={toggleCamera}
              className={`p-3 rounded-full border transition-all ${
                isCameraActive
                  ? "bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-lg shadow-amber-500/20"
                  : "bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700"
              }`}
              title={isCameraActive ? "Désactiver la caméra" : "Activer la Vision Astra (Caméra)"}
            >
              {isCameraActive ? <CameraOff className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
            </button>

            {/* Central Giant Mic / Stop Button */}
            <button
              id="main-talk-button"
              onClick={() => {
                if (interactionState === "speaking") {
                  handleInterrupt();
                } else if (interactionState === "listening") {
                  stopListening();
                } else {
                  startListening();
                }
              }}
              className={`relative flex items-center justify-center w-14 h-14 rounded-full font-bold shadow-xl transition-all active:scale-95 ${
                interactionState === "speaking"
                  ? "bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/30"
                  : interactionState === "listening"
                  ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/30 animate-pulse"
                  : interactionState === "thinking"
                  ? "bg-violet-600 text-white shadow-violet-600/30"
                  : "bg-gradient-to-tr from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-cyan-500/30"
              }`}
            >
              {interactionState === "speaking" ? (
                <Square className="w-5 h-5 fill-current" />
              ) : interactionState === "listening" ? (
                <Mic className="w-6 h-6 animate-bounce" />
              ) : interactionState === "thinking" ? (
                <Sparkles className="w-6 h-6 animate-spin" />
              ) : (
                <Mic className="w-6 h-6" />
              )}
            </button>

            {/* Hear Welcome Speech */}
            <button
              id="play-welcome-button"
              onClick={handlePlayWelcome}
              className="p-3 rounded-full bg-slate-900 text-slate-400 border border-slate-800 hover:text-cyan-300 hover:border-cyan-500/40 transition-all"
              title="Écouter la présentation d'Astra"
            >
              <Volume2 className="w-5 h-5" />
            </button>
          </div>

          {/* Quick text input bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (inputQuery.trim()) {
                handleSendMessage(inputQuery.trim());
              }
            }}
            className="flex-1 w-full flex items-center bg-slate-900/90 border border-slate-800 rounded-full px-4 py-2 focus-within:border-cyan-500/50 transition-colors"
          >
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Écris ta question à Astra si tu préfères..."
              className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputQuery.trim()}
              className="p-1.5 rounded-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:hover:bg-cyan-500 text-slate-950 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </footer>

      {/* MODAL: VOICE SELECTOR & AUDITION */}
      <AnimatePresence>
        {showVoiceModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Sliders className="w-5 h-5 text-cyan-400" />
                    Voix d'Astra AI
                  </h3>
                  <p className="text-xs text-slate-400">
                    Choisis la voix naturelle d'Astra. Tu peux écouter un extrait avant de valider.
                  </p>
                </div>
                <button
                  onClick={() => setShowVoiceModal(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 my-5 max-h-[60vh] overflow-y-auto pr-1">
                {ASTRA_VOICES.map((voice) => {
                  const isSelected = selectedVoice === voice.id;
                  const isPreviewing = previewingVoice === voice.id;
                  return (
                    <div
                      key={voice.id}
                      onClick={() => setSelectedVoice(voice.id)}
                      className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? "bg-cyan-500/10 border-cyan-500/50 shadow-md shadow-cyan-500/10"
                          : "bg-slate-950/60 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div
                          className={`flex items-center justify-center w-10 h-10 rounded-full font-bold text-sm ${
                            isSelected
                              ? "bg-cyan-500 text-slate-950"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {voice.name[0]}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-slate-100 text-sm">{voice.name}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 font-medium border border-slate-700">
                              {voice.badge}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">{voice.description}</p>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        {/* Audition button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            auditionVoice(voice);
                          }}
                          className={`p-2 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
                            isPreviewing
                              ? "bg-cyan-500 text-slate-950 border-cyan-400 animate-pulse"
                              : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
                          }`}
                          title="Écouter un extrait"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span className="text-[11px] hidden sm:inline">Écouter</span>
                        </button>

                        {isSelected && (
                          <div className="p-1 bg-cyan-500/20 text-cyan-300 rounded-full">
                            <Check className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleTestAudio}
                  className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Tester mes haut-parleurs
                </button>
                <button
                  onClick={() => setShowVoiceModal(false)}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold text-sm shadow-md shadow-cyan-500/20"
                >
                  Valider
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DRAWER: TRANSCRIPT HISTORY */}
      <AnimatePresence>
        {showTranscript && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs">
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="w-full max-w-md h-full bg-slate-900 border-l border-slate-800 flex flex-col shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between p-4 border-b border-slate-800">
                <div className="flex items-center space-x-2">
                  <FileText className="w-5 h-5 text-cyan-400" />
                  <h3 className="font-bold text-slate-100 text-base">Transcription de la discussion</h3>
                </div>
                <button
                  onClick={() => setShowTranscript(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Messages list */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                        msg.role === "user"
                          ? "bg-cyan-600 text-white rounded-br-none"
                          : "bg-slate-800 text-slate-200 border border-slate-700/60 rounded-bl-none"
                      }`}
                    >
                      {msg.imageBase64 && (
                        <img
                          src={msg.imageBase64}
                          alt="Snapshot Vision"
                          className="w-full h-36 object-cover rounded-lg mb-2 border border-white/20"
                        />
                      )}
                      <p className="leading-relaxed">{msg.text}</p>
                    </div>

                    <div className="flex items-center space-x-2 mt-1 px-1">
                      <span className="text-[10px] text-slate-500">{msg.timestamp}</span>
                      {msg.role === "assistant" && (
                        <button
                          onClick={async () => {
                            stopAllAudio();
                            await unlockAudio();
                            setInteractionStateSync("speaking");
                            await playAstraVoice(msg.text, msg.audioUrl, selectedVoiceRef.current, {
                              onFrequency: (lvl) => setAudioLevel(lvl),
                              onEnd: () => {
                                setInteractionStateSync("idle");
                                setAudioLevel(0);
                              },
                            });
                          }}
                          className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-medium cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Réécouter à voix haute
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Drawer footer */}
              <div className="p-4 border-t border-slate-800 flex items-center justify-between">
                <button
                  onClick={() => {
                    setMessages([
                      {
                        id: Date.now().toString(),
                        role: "assistant",
                        text: "Discussion réinitialisée. De quoi souhaites-tu parler ?",
                        timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
                      },
                    ]);
                    setCurrentSubtitle("Discussion réinitialisée.");
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-rose-500/10 transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Effacer l'historique
                </button>
                <button
                  onClick={() => setShowTranscript(false)}
                  className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  Fermer
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
