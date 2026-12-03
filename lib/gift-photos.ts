import { mkdir, readFile, writeFile } from "fs/promises";
import os from "os";
import path from "path";

type StoredPhoto = { bytes: Buffer; contentType: string; expires: number };

const TTL_MS = 30 * 60 * 1000;
const MAX_PHOTOS = 40;

const store = new Map<string, StoredPhoto>();

function folder() {
  return path.join(os.tmpdir(), "dahae-gift-photos");
}

function prune() {
  const now = Date.now();
  for (const [id, photo] of store) {
    if (photo.expires <= now) store.delete(id);
  }
  while (store.size > MAX_PHOTOS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

export async function saveGiftPhoto(bytes: Buffer, contentType: string): Promise<string> {
  prune();
  const id = crypto.randomUUID().replace(/-/g, "");
  const photo = { bytes, contentType, expires: Date.now() + TTL_MS };
  store.set(id, photo);
  try {
    const dir = folder();
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, id), bytes);
    await writeFile(path.join(dir, `${id}.type`), contentType, "utf8");
  } catch {
    // 같은 서버 메모리에 있으면 사진 주소는 그대로 연다.
  }
  return id;
}

export async function readGiftPhoto(id: string): Promise<StoredPhoto | null> {
  if (!/^[a-f0-9]{32}$/.test(id)) return null;
  prune();
  const cached = store.get(id);
  if (cached) return cached;
  try {
    const bytes = await readFile(path.join(folder(), id));
    const contentType = (await readFile(path.join(folder(), `${id}.type`), "utf8")).trim() || "image/jpeg";
    const photo = { bytes, contentType, expires: Date.now() + TTL_MS };
    store.set(id, photo);
    return photo;
  } catch {
    return null;
  }
}
