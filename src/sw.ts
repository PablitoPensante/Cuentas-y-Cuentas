/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching";

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<unknown> };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// `registerType: "prompt"` keeps a new version waiting until the user accepts
// the update. The UI sends this message from "Actualizar ahora".
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "POST" || !url.pathname.endsWith("/share-target")) return;

  event.respondWith((async () => {
    const data = await request.formData();
    const shared = data.getAll("files").find((value): value is File => value instanceof File && value.type.startsWith("image/"));
    const destination = new URL("./", self.registration.scope);
    if (shared) {
      const id = crypto.randomUUID();
      const cache = await caches.open("cuentas-shared-receipts");
      const key = new URL(`shared-receipts/${id}`, self.registration.scope).toString();
      await cache.put(key, new Response(shared, { headers: { "content-type": shared.type, "x-file-name": encodeURIComponent(shared.name || "comprobante.jpg") } }));
      destination.searchParams.set("shared_receipt", id);
    }
    return Response.redirect(destination.toString(), 303);
  })());
});
