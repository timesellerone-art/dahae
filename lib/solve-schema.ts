import { Type } from "@google/genai";
import { ACTION_MODES, ACTION_TYPES, INTENTS, SOLVE_CATEGORIES, type ActionMode, type ActionType, type Intent, type RiskLevel, type SolveCategory, type SolveResult } from "@/lib/types";

export const SOLVE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    intent: { type: Type.STRING, enum: [...INTENTS] },
    summarySpeech: { type: Type.STRING },
    displayTitle: { type: Type.STRING },
    displayBody: { type: Type.STRING },
    itemName: { type: Type.STRING },
    riskLevel: { type: Type.STRING, enum: ["SAFE", "WARNING", "DANGER"] },
    category: { type: Type.STRING, enum: [...SOLVE_CATEGORIES] },
    actionMode: { type: Type.STRING, enum: [...ACTION_MODES] },
    actions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: [...ACTION_TYPES] },
          label: { type: Type.STRING },
          payload: { type: Type.STRING },
        },
        required: ["type", "label", "payload"],
      },
    },
  },
  required: ["intent", "summarySpeech", "displayTitle", "displayBody", "riskLevel", "category", "actionMode", "actions"],
};

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function parseSolveResult(raw: string): Omit<SolveResult, "source" | "model"> | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      data = JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const intent = record.intent;
  const risk = record.riskLevel;
  if (!INTENTS.includes(intent as Intent)) return null;
  if (risk !== "SAFE" && risk !== "WARNING" && risk !== "DANGER") return null;
  const actions = Array.isArray(record.actions)
    ? record.actions.slice(0, 6).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const action = item as Record<string, unknown>;
        if (!ACTION_TYPES.includes(action.type as ActionType)) return [];
        const label = clip(action.label, 40);
        const payload = clip(action.payload, 4000);
        if (!label || !payload) return [];
        return [{ type: action.type as ActionType, label, payload }];
      })
    : [];
  const displayBody = clip(record.displayBody, 4000);
  const summarySpeech = clip(record.summarySpeech, 500);
  const displayTitle = clip(record.displayTitle, 80);
  const itemName = clip(record.itemName, 80);
  if (!displayBody || !summarySpeech || !displayTitle) return null;
  const category = SOLVE_CATEGORIES.includes(record.category as SolveCategory)
    ? (record.category as SolveCategory)
    : "general";
  const actionMode = ACTION_MODES.includes(record.actionMode as ActionMode)
    ? (record.actionMode as ActionMode)
    : "simple_qa";
  return {
    intent: intent as Intent,
    summarySpeech,
    displayTitle,
    displayBody,
    riskLevel: risk as RiskLevel,
    category,
    actionMode,
    actions,
    ...(itemName ? { itemName } : {}),
  };
}

export function stripDangerousCalls(result: SolveResult, userText: string): SolveResult {
  if (result.riskLevel !== "DANGER") return result;
  const digitsInText = userText.replace(/\D/g, "");
  return {
    ...result,
    actions: result.actions.filter((action) => {
      if (action.type !== "PHONE_CALL") return true;
      const digits = action.payload.replace(/\D/g, "");
      return !digits || !digitsInText.includes(digits);
    }),
  };
}
