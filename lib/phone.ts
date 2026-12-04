export function normalizePhone(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length < 10) return "";
  let local = digits;
  if (local.startsWith("82") && local.length >= 11) local = `0${local.slice(2)}`;
  else if (local.startsWith("10") && local.length === 10) local = `0${local}`;
  return local;
}

export function isValidPhone(value: string | null | undefined): boolean {
  return /^01[016789]\d{7,8}$/.test(normalizePhone(value));
}

export function toE164Kr(value: string | null | undefined): string {
  const normalized = normalizePhone(value);
  if (!normalized.startsWith("0")) return "";
  return `+82${normalized.slice(1)}`;
}
