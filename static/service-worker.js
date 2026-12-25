const OFFLINE_VERSION = "v129";
const SHELL_CACHE = `nucleocampus-shell-${OFFLINE_VERSION}`;
const DATA_CACHE = `nucleocampus-data-${OFFLINE_VERSION}`;
const EXTERNAL_CACHE = `nucleocampus-external-${OFFLINE_VERSION}`;

// Everything required to open every Arounus workspace is downloaded when
// the app is installed. Keep this list limited to files that ship with the app.
const APP_SHELL = [
  "/static/arounus-interface.css?v=1", "/static/arounus-interface.js?v=1",
  "/static/module-live.js?v=2", "/static/module-live.css", "/static/live-entry.css?v=1", "/static/live-classroom-entry.js?v=4", "/static/live-invite.js?v=3",
  "/static/student-library.js?v=16", "/static/tutor-workspace.js?v=3",
  "/static/market-photos.js?v=44b43ce6983c",
  "/static/image-preview.css?v=9859df73aff4", "/static/image-preview.js?v=b46cba06eb60",
  "/static/chat-ui.js?v=14", "/static/chat-ui.css?v=10", "/static/home-messaging.js?v=6",
  "/static/market-notifications.js?v=1",
  "/static/room-availability.css?v=2",
  "/static/market-safety.css?v=1", "/static/market-safety.js?v=1",
  "/static/app-traffic.js?v=1", "/static/admin-traffic.js?v=1", "/static/admin-traffic.css?v=1",
  "/", "/learning", "/learning/guide", "/students", "/students/messages", "/lecturers", "/lecturers/messages",
  "/students/lessons", "/lecturers/lessons", "/lecturers/guide", "/live",
  "/posts", "/community", "/src", "/market", "/admin", "/comrade",
  "/tools/pdf", "/tools/media", "/trust", "/premium", "/reset-password",
  "/static/campus-home.css?v=6", "/static/campus-home.js?v=straight20261105", "/static/campus-browse.css?v=nearest20261105", "/static/campus-redirect.js?v=2",
  "/static/media-compressor.js?v=2", "/static/admin-workspace.css?v=4", "/static/admin-workspace.js?v=3",
  "/static/document-organizer.js",
  "/static/site-footer.css?v=2", "/static/compact-entry.css?v=3", "/static/learning-auth.js?v=2",
  "/about", "/static/about.css?v=3", "/static/about.js?v=3", "/static/images/founder-tebogo-manyubele.png",
  "/static/tutor-dashboard.css?v=1", "/static/tutor-dashboard.js?v=1",
  "/static/tutor-workspace.css?v=2", "/static/tutor-workspace.js?v=3",
  "/static/experience.js?v=24", "/static/experience.js?v=26", "/static/experience.js?v=21", "/static/quiz-builder.js?v=19",
  "/static/experience.js?v=26", "/static/experience.js?v=21", "/static/quiz-builder.js?v=19",
  "/static/student-dashboard.css?v=1", "/static/student-dashboard.js?v=1", "/static/student-library.js?v=13",
  "/static/student-dashboard.css?v=3", "/static/student-dashboard.js?v=3", "/static/student-library.js?v=14",
  "/static/style.css", "/static/ui.css?v=2", "/static/product.css", "/static/theme.css?v=2",
  "/static/brand-intro.css?v=1", "/static/brand-intro.js?v=2",
  "/static/floating-video.css?v=1", "/static/floating-video.js?v=3", "/static/media/campus-intro.jpg",
  "/static/light.css?v=5", "/static/messaging.css",
  "/static/market-sell.css?v=8",
  "/static/lesson-insights.css", "/static/quiz-builder.css",
  "/static/quiz-math-tools.css", "/static/mathlive-fonts.css?v=1",
  "/static/experience.js?v=26", "/static/experience.js?v=21", "/static/experience.js?v=18", "/static/experience.js?v=19", "/static/student-library.css?v=6", "/static/student-library.js?v=12", "/static/tutor-library.css?v=1", "/static/tutor-library.js?v=9", "/static/tutor-library.js?v=3", "/static/profile-menu.css?v=1", "/static/profile-menu.js?v=3", "/static/messages-page.css?v=4", "/static/messages-page.js?v=5", "/static/loading.js", "/static/pwa.js?v=19",
  "/static/module-names.js?v=3", "/static/student-module-enrollment.js?v=3", "/static/module-picker.css?v=1", "/static/module-picker.js?v=1", "/static/username-suggestion.js", "/static/student-messaging.js?v=2",
  "/static/lecturer-messaging.js?v=2", "/static/admin-messaging.js?v=2",
  "/static/admin-market-ads.js?v=6", "/static/market-auth.js?v=6", "/static/market-sell.js?v=17", "/static/market-contact.js?v=4",
  "/static/market-metrics.js?v=56f1e17fc63f", "/static/video-access.js?v=5", "/static/media-url.js?v=1",
  "/static/lesson-insights.js", "/static/admin-finance.js?v=1", "/static/quiz-builder.js?v=17",
  "/static/quiz-import-template.csv", "/static/standard-quiz-template.json",
  "/static/fun-quiz-template.json", "/static/fun-quiz-images-scenario-template.json",
  "/static/lesson.json", "/static/manifest.webmanifest",
  "/favicon.ico", "/branding/logo", "/branding/logo?v=metallic-us", "/static/icons/favicon.ico",
  "/static/icons/favicon-96x96.png?v=5", "/static/icons/apple-touch-icon.png?v=5",
  "/static/icons/icon-192x192.png?v=5", "/static/icons/icon-512x512.png?v=5", "/static/icons/og-card.png",
  "/static/icons/bioscientistapp-sticker.png"
];

const LEGACY_PAGE_URLS = {
  'academics.html': '/learning', 'arounus-guide.html': '/learning/guide',
  'student.html': '/students', 'lecturer.html': '/lecturers',
  'lessons_student.html': '/students/lessons', 'lessons_lecturer.html': '/lecturers/lessons',
  'tutor_guide.html': '/lecturers/guide', 'live_lesson.html': '/live',
  'fun.html': '/community', 'index.html': '/market', 'marketing.html': '/market',
  'admin.html': '/admin', 'pdf_tools.html': '/tools/pdf',
  'media_compressor.html': '/tools/media', 'trust.html': '/trust',
  'premium.html': '/premium', 'comrade.html': '/comrade',
  'reset-password.html': '/reset-password', 'about.html': '/about'
};

// These libraries are cached when their corresponding workspace first uses
// them. They never delay or block installation of the offline app shell.
const OPTIONAL_EXTERNAL_ASSETS = [
  "https://cdn.jsdelivr.net/npm/livekit-client@2.21.0/dist/livekit-client.umd.min.js",
  "https://unpkg.com/livekit-client@2.21.0/dist/livekit-client.umd.min.js",
  "https://cdn.jsdelivr.net/npm/mathlive@0.110.0/+esm",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  "https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap"
];

const TRUSTED_EXTERNAL_ORIGINS = new Set([
  "https://cdn.jsdelivr.net", "https://unpkg.com", "https://cdnjs.cloudflare.com",
  "https://fonts.googleapis.com", "https://fonts.gstatic.com",
  "https://tessdata.projectnaptha.com"
]);

const ACCOUNT_HEADERS = [
  "X-Student-Token", "X-Lecturer-Token", "X-Landlord-Token",
  "X-Src-Token", "X-Lecturer-Pin"
];

function offlineJson(message, status = 503) {
  return new Response(JSON.stringify({ detail: message, offline: true }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

async function accountCacheKey(request) {
  const accountValue = ACCOUNT_HEADERS.map(name => request.headers.get(name) || "").join("|");
  if (!accountValue.replaceAll("|", "")) return request;
  const bytes = new TextEncoder().encode(accountValue);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const accountHash = [...new Uint8Array(digest)].slice(0, 12).map(value => value.toString(16).padStart(2, "0")).join("");
  const url = new URL(request.url);
  url.searchParams.set("__offline_account", accountHash);
  return new Request(url.href, { method: "GET" });
}

async function cacheResponse(cacheName, key, response) {
  // A redirected response must not be stored under the original page URL.
  if (!response || !response.ok || response.redirected || response.status === 206) return response;
  const directive = response.headers.get("Cache-Control") || "";
  if (/no-store/i.test(directive)) return response;
  try {
    await (await caches.open(cacheName)).put(key, response.clone());
  } catch (_) {
    // A full device cache must never turn a successful online request into an error.
  }
  return response;
}

function isMarketNavigation(url) {
  if (url.pathname === '/market') return true;
  if (url.pathname !== '/' && url.pathname !== '/src') return false;
  if (url.pathname === '/' && ['arounus.com', 'www.arounus.com'].includes(url.hostname)) {
    return ['market', 'listing', 'saved', 'sell', 'create', 'tour', 'account',
      'campus', 'q', 'max', 'sort', 'category'].some(key => url.searchParams.has(key));
  }
  return !url.searchParams.has('role') && !url.searchParams.has('mode') && url.hash !== '#register';
}

function isCachedMarketPage(response) {
  if (!response || !response.url || response.redirected) return false;
  const url = new URL(response.url);
  return url.origin === self.location.origin && isMarketNavigation(url);
}

async function networkFirst(request, cacheName, key = request) {
  try {
    const response = await fetch(request);
    return await cacheResponse(cacheName, key, response);
  } catch (_) {
    return (await caches.match(key)) || null;
  }
}

async function cachedExternal(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    try { await (await caches.open(EXTERNAL_CACHE)).put(request, response.clone()); } catch (_) {}
  }
  return response;
}

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL_CACHE).then(shell => shell.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const current = new Set([SHELL_CACHE, DATA_CACHE, EXTERNAL_CACHE]);
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("nucleocampus-") && !current.has(key)).map(key => caches.delete(key)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") {
    if (url.origin !== self.location.origin) return;
    event.respondWith(fetch(request).catch(() => offlineJson("This action needs an internet connection. Your current page and unsaved entries are still available.")));
    return;
  }

  if (request.mode !== "navigate" && url.origin === self.location.origin &&
      (/^(?:\/(?:student|lecturer|admin)|\/marketing\/provider)\/messages(?:\/(?:unread|sync|delivered|read))?$/.test(url.pathname) ||
       /^\/(?:student|lecturer|admin)\/(?:message-people|chat-people|chat-pins|chat-groups(?:\/.*)?)$/.test(url.pathname))) {
    event.respondWith(fetch(request, {cache:"no-store"}).catch(() => offlineJson("Connect to the internet to open messages.")));
    return;
  }

  // Let the browser stream video (including range requests) without saving
  // an entire promotional video in the installed app's offline cache.
  if (url.origin === self.location.origin && url.pathname === '/static/media/campus-intro.mp4') return;
  if (url.origin === self.location.origin && (
    url.pathname === '/student/live-classrooms' ||
    url.pathname.startsWith('/student/live-classrooms/') ||
    url.pathname.startsWith('/live/classrooms/')
  )) {
    event.respondWith(fetch(request, {cache:'no-store'}).catch(() => offlineJson("Live classrooms require an internet connection.")));
    return;
  }

  if (url.origin !== self.location.origin) {
    if (TRUSTED_EXTERNAL_ORIGINS.has(url.origin)) {
      event.respondWith(cachedExternal(request).catch(() => new Response("", { status: 503 })));
    }
    return;
  }

  if (request.mode === "navigate") {
    const legacyName = url.pathname.startsWith('/static/') ? url.pathname.slice('/static/'.length) : '';
    if (Object.hasOwn(LEGACY_PAGE_URLS, legacyName)) {
      event.respondWith(Response.redirect(new URL(LEGACY_PAGE_URLS[legacyName] + url.search, url.origin), 308));
      return;
    }
    event.respondWith((async () => {
      try {
        const authNavigation = url.pathname === "/" || url.pathname === "/learning" || url.pathname === "/market" || url.pathname === "/reset-password";
        const preload = authNavigation ? null : await event.preloadResponse;
        if (preload) return await cacheResponse(SHELL_CACHE, request, preload);
        const online = await fetch(request, authNavigation ? {cache:"reload"} : undefined);
        return await cacheResponse(SHELL_CACHE, request, online);
      } catch (_) {
        const candidates = [
          await caches.match(request, { ignoreSearch: true }),
          await caches.match(url.pathname, { ignoreSearch: true }),
          await caches.match('/')
        ];
        if (isMarketNavigation(url)) {
          const marketPage = await caches.match('/market');
          return [...candidates, marketPage].find(isCachedMarketPage) || new Response(
            '<!doctype html><html lang="en"><title>Market offline</title><p>The market is unavailable offline. <a href="/market">Try again</a>.</p></html>',
            {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}}
          );
        }
        if (url.pathname === '/learning' || (url.pathname === '/' && ['arounus.com','www.arounus.com'].includes(url.hostname))) {
          return (await caches.match('/learning')) || new Response('Learning is unavailable offline. Connect to the internet to sign in.', {status: 503});
        }
        return candidates.find(Boolean) || new Response('Page unavailable offline.', {status: 503});
      }
    })());
    return;
  }

  const isShellAsset = url.pathname === "/favicon.ico"
    || url.pathname === "/branding/logo"
    || url.pathname.startsWith("/static/");
  if (isShellAsset) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      return (await networkFirst(request, SHELL_CACHE)) || offlineJson("This app file is not available offline.");
    })());
    return;
  }

  // Previously viewed profiles, modules, quizzes, lessons, results, images and
  // public content are refreshed online and reused when there is no connection.
  event.respondWith((async () => {
    const key = await accountCacheKey(request);
    const response = await networkFirst(request, DATA_CACHE, key);
    return response || offlineJson("You are offline and this content has not been downloaded on this device yet.");
  })());
});

self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) { payload = {}; }
  const title = payload.title || "Arounus";
  const options = {
    body: payload.body || "You have a new Arounus update.",
    icon: "/static/icons/icon-192x192.png?v=5",
    badge: "/static/icons/favicon-96x96.png?v=5",
    tag: payload.tag || "nucleocampus-update",
    renotify: true,
    data: { url: payload.url || "/students" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const requested = new URL(event.notification.data?.url || "/students", self.location.origin);
  const destination = requested.origin === self.location.origin ? requested.href : self.location.origin + "/";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async windows => {
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (!existing) return clients.openWindow(destination);
    try {
      if (existing.navigate) await existing.navigate(destination);
      else return clients.openWindow(destination);
      return await existing.focus();
    } catch (_) { return clients.openWindow(destination); }
  }));
});
