import { getDeviceId } from "@/lib/device";

export const PROFILE_STORAGE_KEY = "orba_user_profile";

export const AGE_GROUPS = ["10대", "20대", "30대", "40대", "50대", "60대 이상"] as const;
export const GENDERS = ["남성", "여성"] as const;

export type AgeGroup = (typeof AGE_GROUPS)[number];
export type Gender = (typeof GENDERS)[number];
export type UserProfile = { ageGroup: AgeGroup; gender: Gender };

export function parseUserProfile(value: unknown): UserProfile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { ageGroup?: unknown; gender?: unknown };
  const ageGroup = AGE_GROUPS.find((item) => item === row.ageGroup);
  const gender = GENDERS.find((item) => item === row.gender);
  if (!ageGroup || !gender) return null;
  return { ageGroup, gender };
}

export function readUserProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    return parseUserProfile(JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || "null"));
  } catch {
    return null;
  }
}

export function writeUserProfile(profile: UserProfile) {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export async function syncUserProfile(profile: UserProfile) {
  writeUserProfile(profile);
  try {
    await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: getDeviceId(), ageGroup: profile.ageGroup, gender: profile.gender }),
    });
  } catch {
    // 이 기기 저장은 이미 끝났다.
  }
}

export async function restoreUserProfile(): Promise<UserProfile | null> {
  const local = readUserProfile();
  if (local) return local;
  try {
    const response = await fetch(`/api/profile?deviceId=${encodeURIComponent(getDeviceId())}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { profile?: unknown };
    const profile = parseUserProfile(data.profile);
    if (profile) writeUserProfile(profile);
    return profile;
  } catch {
    return null;
  }
}

const SUBJECT_ROLES = ["임산부", "임신", "부모님", "어머니", "아버지", "엄마", "아빠", "자녀", "아들", "딸", "신생아", "영유아", "유아", "청소년", "어르신", "노인", "시니어"] as const;

export type SubjectHint = { ageGroup?: AgeGroup; gender?: Gender; role?: string; label: string };

export function subjectFromText(text: string): SubjectHint | null {
  const raw = text.replace(/여자친구|남자친구/g, " ");
  const compact = raw.replace(/\s+/g, "");
  const role = SUBJECT_ROLES.find((item) => compact.includes(item));
  const ageGroup = ageHint(compact);
  const years = raw.match(/만?\s*(\d{1,2})\s*세/)?.[1];
  let gender: Gender | undefined = /여성|여자|여아/.test(compact) ? "여성" : /남성|남자|남아/.test(compact) ? "남성" : undefined;
  if (!gender && /딸|어머니|엄마|임산부/.test(compact)) gender = "여성";
  if (!gender && /아들|아버지|아빠/.test(compact)) gender = "남성";
  const spoken = spokenAge(compact);
  if (!role && !ageGroup && !gender && !years && !spoken) return null;
  const label = [role, years ? `${years}세` : spoken || ageGroup, gender].filter(Boolean).join(" ");
  return { ageGroup, gender, role, label };
}

function spokenAge(text: string): string | undefined {
  if (text.includes("60대이상")) return "60대 이상";
  const hit = text.match(/90대|80대|70대|60대|50대|40대|30대|20대|10대/)?.[0];
  if (!hit) return undefined;
  return hit === "60대" ? "60대 이상" : hit;
}

function toolAgeLine(text: string): string {
  const compact = text.replace(/\s+/g, "");
  const years = text.match(/만?\s*(\d{1,2})\s*세/)?.[1];
  if (years) return `실손·장학금·복지 도구의 나이는 ${years}세를 넣어라.`;
  if (/90대/.test(compact)) return "실손·장학금·복지 도구의 나이는 95세를 넣어라.";
  if (/80대/.test(compact)) return "실손·장학금·복지 도구의 나이는 85세를 넣어라.";
  if (/70대/.test(compact)) return "실손·장학금·복지 도구의 나이는 75세를 넣어라.";
  return "나이대만 있으면 10대는 15세, 20대는 25세, 30대는 35세, 40대는 45세, 50대는 55세, 60대 이상은 65세로 넣어라.";
}

function ageHint(text: string): AgeGroup | undefined {
  if (/60대이상|70대|80대|90대|만?(?:6[0-9]|[7-9][0-9])세/.test(text)) return "60대 이상";
  if (/10대|만?1[0-9]세|청소년/.test(text)) return "10대";
  if (/20대|만?2[0-9]세/.test(text)) return "20대";
  if (/30대|만?3[0-9]세/.test(text)) return "30대";
  if (/40대|만?4[0-9]세/.test(text)) return "40대";
  if (/50대|만?5[0-9]세/.test(text)) return "50대";
  if (/60대/.test(text)) return "60대 이상";
  if (/(?:^|[^0-9])만?[0-9]세/.test(text)) return "10대";
  return undefined;
}

export function profileForRequest(profile: UserProfile, text: string): { ageGroup?: string; gender?: string; subject?: string } {
  const hinted = subjectFromText(text);
  if (!hinted) return { ageGroup: profile.ageGroup, gender: profile.gender };
  const elder = /70대|80대|90대/.test(text.replace(/\s+/g, ""));
  const next: { ageGroup?: string; gender?: string; subject?: string } = { subject: hinted.label };
  if (hinted.ageGroup && !elder) next.ageGroup = hinted.ageGroup;
  else if (!hinted.role && !elder) next.ageGroup = profile.ageGroup;
  if (hinted.gender) next.gender = hinted.gender;
  else if (!hinted.role) next.gender = profile.gender;
  return next;
}

export function profileInstruction(profile: UserProfile, text: string, _mode: "precise" | "fast" | "normal" = "normal"): string {
  const hinted = subjectFromText(text);
  if (hinted) {
    const ageLine = toolAgeLine(text);
    return `초기 선택값은 연령대 ${profile.ageGroup}, 성별 ${profile.gender}이다. 이번 질문이나 서류에 다른 대상이 있으므로 그 대상을 최우선으로 한다. 이번 대상: ${hinted.label}. 공공데이터 조회와 분석은 이 대상 기준으로 하라. 초기 선택 연령·성별로 덮지 마라. ${ageLine} 말투는 쉬운 해요체로 유지하라.`;
  }
  const fixed = `질문과 서류에 나이·성별·대상이 없다. 이때만 기본값은 연령대 ${profile.ageGroup}, 성별 ${profile.gender}이다. 나이를 추정하지 말라는 규칙은 이 기본값을 무시하라는 뜻이 아니다. 보험·지원금 선택지로 연령이나 성별을 다시 고르라고 하지 마라. 말투는 쉬운 해요체로 유지하라.`;
  if (profile.ageGroup === "10대") {
    return `${fixed}\n기본 대상이 10대이면 급식, 학사일정, 청소년 장학금을 우선해서 답하라. 필요하면 학교·일정·장학금 도구를 호출하라.`;
  }
  return `${fixed}\n${profile.ageGroup} ${profile.gender}에게 맞는 정부 지원금, 복지, 보험, 생활 정보를 이번 질문에 도움이 되는 범위에서 우선 추천하라. 질문과 무관한 지원금은 나열하지 마라.`;
}
