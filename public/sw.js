// const CACHE_NAME = "qct-pdf-studio-v1";
// self.addEventListener("install", (event) => {
//     event.waitUntil(
//         caches.open(CACHE_NAME).then((cache) => cache.addAll(["./", "./index.html", "./manifest.json"]))
//     );
// });
// self.addEventListener("fetch", (event) => {
//     event.respondWith(
//         caches.match(event.request).then((cached) => cached || fetch(event.request))
//     );
// });
const CACHE_NAME = "qct-pdf-studio-v2";
const CORE_ASSETS = [
    "./",
    "./index.html",
    "./manifest.json",
    "./icon512.png",
    "./icon912.png"
];

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            )
        ).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    const url = new URL(event.request.url);
    const isHtmlOrManifest =
        event.request.mode === "navigate" ||
        url.pathname.endsWith("/manifest.json") ||
        url.pathname.endsWith("/index.html");

    if (isHtmlOrManifest) {
        event.respondWith(
            fetch(event.request)
                .then((response) => {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                    return response;
                })
                .catch(() => caches.match(event.request))
        );
        return;
    }

    event.respondWith(
        caches.match(event.request).then(
            (cached) =>
                cached ||
                fetch(event.request).then((response) => {
                    if (url.origin === self.location.origin && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                    }
                    return response;
                })
        )
    );
});