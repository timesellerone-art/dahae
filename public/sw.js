const SHARE_CACHE = "dahae-share";

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.pathname !== "/share-target") return;
  event.respondWith(receiveShare(event.request));
});

async function receiveShare(request) {
  try {
    const form = await request.formData();
    const payload = {
      title: String(form.get("title") || "").slice(0, 300),
      text: String(form.get("text") || "").slice(0, 4000),
      url: String(form.get("url") || "").slice(0, 1000),
    };
    const cache = await caches.open(SHARE_CACHE);
    await cache.put("/share-pending.json", new Response(JSON.stringify(payload), {
      headers: { "Content-Type": "application/json" },
    }));
    const media = form.get("media");
    if (media && typeof media.size === "number" && media.size > 0 && media.size < 8_000_000) {
      await cache.put("/share-pending-image", new Response(media, {
        headers: { "Content-Type": media.type || "image/jpeg" },
      }));
    }
    return Response.redirect(new URL("/?share=1", self.location.origin).href, 303);
  } catch {
    return Response.redirect(new URL("/?share=1", self.location.origin).href, 303);
  }
}
