export const INTENTS = [
  "SCAM_CHECK",
  "COPYWRITING",
  "PHARMACY_SEARCH",
  "IMAGE_EXPLAIN",
  "SOCIAL_REQUEST",
  "DUTCH_PAY",
  "PRICE_CHECK",
  "MEMO",
  "TRANSLATE",
  "GENERAL_HELP",
] as const;

export const ACTION_TYPES = [
  "KAKAO_SHARE",
  "ITEM_BEG_SHARE",
  "PHONE_CALL",
  "MAP_DIRECTION",
  "COPY_TEXT",
  "SAVE_MEMO",
  "SET_ALARM",
  "NOTIFY_PARTNER",
  "TAXI_CALL",
] as const;

export type Intent = (typeof INTENTS)[number];
export type ActionType = (typeof ACTION_TYPES)[number];
export type RiskLevel = "SAFE" | "WARNING" | "DANGER";
export type AnswerSource = "gemini" | "guide" | "live";
export const SOLVE_CATEGORIES = [
  "pharmacy_otc",
  "smishing_guard",
  "general",
  "shopping_general",
  "shopping_health",
  "shopping_gift",
  "medical_insurance",
  "auto_tax",
  "telecom_utility",
  "finance_card",
  "home_service",
  "travel_stay",
] as const;
export type SolveCategory = (typeof SOLVE_CATEGORIES)[number];
export const REPLY_LANES = ["product", "living", "general"] as const;
export type ReplyLane = (typeof REPLY_LANES)[number];
export const ACTION_MODES = ["need_photo", "blurry_photo", "draft_copy", "doc_analyzed", "product_analyzed", "simple_qa"] as const;
export type ActionMode = (typeof ACTION_MODES)[number];

export interface SolveAction {
  type: ActionType;
  label: string;
  payload: string;
}

export interface PublicItem {
  name: string;
  badge?: string;
  detail?: string;
  address?: string;
  phone?: string;
  mapUrl?: string;
  detailUrl?: string;
}

export const AFFILIATE_CATEGORIES = ["rental", "auto_lease", "insurance", "card"] as const;
export type AffiliateCategory = (typeof AFFILIATE_CATEGORIES)[number];

export interface AdviceActionCard {
  category: AffiliateCategory;
  title: string;
  description: string;
  ctaLabel: string;
  url: string;
  disclosureText: string;
  query?: string;
}

export interface SolveResult {
  intent: Intent;
  summarySpeech: string;
  ttsSummary?: string;
  displayTitle: string;
  displayBody: string;
  riskLevel: RiskLevel;
  actions: SolveAction[];
  source: AnswerSource;
  model?: string;
  category?: SolveCategory;
  lane?: ReplyLane;
  actionMode?: ActionMode;
  itemName?: string;
  items?: PublicItem[];
  quickReplies?: string[];
  followUps?: string[];
  suggestDocument?: boolean;
  updatedProfile?: Record<string, string>;
  actionCard?: AdviceActionCard;
  remaining?: number;
  action_type?: "shopping" | "place" | "video" | "none" | null;
  action_keyword?: string;
  action_query?: string;
  secondary_action_type?: "shopping" | "place" | "none" | null;
  secondary_action_query?: string | null;
  docHint?: string;
  affiliateOffer?: { label: string; href: string; disclosure?: string; official?: boolean } | null;
  affiliateOffers?: { label: string; href: string; disclosure?: string; official?: boolean }[];
  lockedPreview?: boolean;
  riskCount?: number;
  draftBasis?: string;
  draftDocument?: boolean;
}

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface AdviceLocation {
  lat: number;
  lng: number;
  sido?: string;
  sigungu?: string;
  label?: string;
}

export interface SolveRequestBody {
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  images?: (string | { base64?: string; mimeType?: string })[];
  pdfBase64?: string;
  lat?: number | null;
  lng?: number | null;
  hintIntent?: Intent;
  deviceId?: string;
  photoTitle?: string;
  photoItemName?: string;
  history?: ChatTurn[];
  advice?: boolean;
  stream?: boolean;
  message?: string;
  location?: AdviceLocation;
  userProfile?: { ageGroup?: string; gender?: string };
}
