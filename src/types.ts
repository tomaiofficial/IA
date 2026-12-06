export type AstraVoiceId = "Kore" | "Puck" | "Zephyr" | "Fenrir" | "Charon";

export interface AstraVoiceProfile {
  id: AstraVoiceId;
  name: string;
  gender: "female" | "male";
  personality: string;
  description: string;
  samplePhrase: string;
  badge: string;
}

export type AstraPersonaId = "polyvalent" | "curieux" | "mentor" | "creatif" | "debat";

export interface AstraPersona {
  id: AstraPersonaId;
  name: string;
  iconName: string;
  tagline: string;
  description: string;
  greeting: string;
}

export interface AstraMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  audioUrl?: string | null;
  imageBase64?: string | null;
}

export type AstraInteractionState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "camera";

