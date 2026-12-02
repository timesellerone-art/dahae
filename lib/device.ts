const DEVICE_KEY = "dahae-device-id";

export function cleanDeviceId(value: unknown): string {
  if (typeof value !== "string") return "";
  const id = value.trim();
  return /^[0-9a-f-]{16,40}$/i.test(id) ? id : "";
}

export function getDeviceId(): string {
  const existing = localStorage.getItem(DEVICE_KEY);
  if (existing && cleanDeviceId(existing)) return existing;
  const id = crypto.randomUUID();
  localStorage.setItem(DEVICE_KEY, id);
  return id;
}
