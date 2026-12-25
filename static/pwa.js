let installPrompt = null;

function isInstalledApp() {
  return window.matchMedia("(display-mode: standalone)").matches
    || window.navigator.standalone === true;
}

function syncInstallButton() {
  const button = document.getElementById("installAppBtn");
  if (button && isInstalledApp()) button.remove();
}

function syncConnectivityStatus() {
  let banner = document.getElementById("offlineStatusBanner");
  if (navigator.onLine) {
    banner?.remove();
    document.documentElement.classList.remove("app-is-offline");
    return;
  }
  document.documentElement.classList.add("app-is-offline");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "offlineStatusBanner";
    banner.className = "offline-status-banner";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    banner.textContent = "Offline mode · downloaded pages and previously viewed learning content remain available";
    document.body.appendChild(banner);
  }
}

function urlBase64ToUint8Array(value) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const encoded = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(encoded);
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

async function notificationConfig() {
  const response = await fetch("/notifications/config", {cache:"no-store"});
  if (!response.ok) return { enabled: false };
  return response.json();
}

function showNotificationHelp() {
  document.querySelector(".notification-help")?.remove();
  const panel = document.createElement("section");
  panel.className = "notification-help";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-labelledby", "notificationHelpTitle");
  panel.innerHTML = '<h2 id="notificationHelpTitle">Notifications are blocked</h2><p>Your browser is currently preventing Arounus alerts. Open the site settings beside the address bar, change Notifications to Allow, then reload this page.</p><button class="btn secondary" type="button">Got it</button>';
  panel.querySelector("button").addEventListener("click", () => panel.remove());
  document.body.appendChild(panel);
  window.setTimeout(() => document.addEventListener("pointerdown", event => {
    if (!panel.contains(event.target)) panel.remove();
  }, { once: true }), 0);
}

function learningNotificationAccount() {
  const active = sessionStorage.getItem("activeRole");
  const role = location.pathname.startsWith("/lecturers") ? "lecturer" :
    location.pathname.startsWith("/students") ? "student" :
    active === "lecturer" ? "lecturer" : active === "student" ? "student" :
    sessionStorage.getItem("studentToken") ? "student" : "lecturer";
  const token = sessionStorage.getItem(role + "Token");
  return token ? {role, token, header: role === "student" ? "X-Student-Token" : "X-Lecturer-Token"} : null;
}

window.ArounusNotifications = {
  async signOut(role) {
    const token = sessionStorage.getItem(role + "Token");
    if (!token || !navigator.serviceWorker || !("PushManager" in window)) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) return;
      await fetch("/" + role + "/notifications/subscribe", {
        method:"DELETE", keepalive:true, headers: {"Content-Type":"application/json",
          [role==="student"?"X-Student-Token":"X-Lecturer-Token"]:token},
        body:JSON.stringify({endpoint:subscription.endpoint})
      }).catch(()=>{});
      await subscription.unsubscribe();
    } catch (_) {}
  }
};

async function setupLearningPushNotifications() {
  const account = learningNotificationAccount();
  if (!account || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) return;
  const {role, token, header} = account;

  const config = await notificationConfig().catch(() => ({ enabled: false }));
  if (!config.enabled || !config.public_key) return;

  const navigation = document.querySelector("#appWrap header.top nav") || document.querySelector("header.top nav");
  if (!navigation || document.getElementById("notificationToggle")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.id = "notificationToggle";
  button.className = "notification-toggle";
  button.title = "Manage Arounus notifications on this device";
  const accountActions = document.getElementById("studentHomeActions");
  (accountActions || navigation).appendChild(button);

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  const saveSubscription = async value => {
    const response = await fetch("/" + role + "/notifications/subscribe", {
      method: "POST",
      headers: {"Content-Type":"application/json", [header]:token},
      body: JSON.stringify(value.toJSON()),
    });
    if (!response.ok) throw new Error("Could not save notification settings");
  };
  // A browser endpoint must always belong to the currently signed-in account.
  if (subscription && Notification.permission === "granted") {
    try { await saveSubscription(subscription); }
    catch (_) { await subscription.unsubscribe().catch(()=>{}); subscription=null; }
  }
  const paint = () => {
    if (Notification.permission === "denied") {
      button.textContent = "Alerts blocked";
      button.title = "Learn how to allow notifications";
      button.classList.remove("is-on");
    } else if (subscription) {
      button.textContent = "Alerts on";
      button.classList.add("is-on");
    } else {
      button.textContent = "Enable alerts";
      button.classList.remove("is-on");
    }
  };
  paint();

  button.addEventListener("click", async () => {
    if (Notification.permission === "denied") {
      showNotificationHelp();
      return;
    }
    button.disabled = true;
    try {
      if (subscription) {
        if (!window.confirm("Turn off Arounus notifications on this device?")) return;
        await fetch("/" + role + "/notifications/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json", [header]: token },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
        subscription = null;
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return;
        const newSubscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.public_key),
        });
        try { await saveSubscription(newSubscription); }
        catch(error) {
          await newSubscription.unsubscribe();
          throw error;
        }
        subscription = newSubscription;
      }
    } catch (_) {
      button.textContent = "Alerts unavailable";
    } finally {
      button.disabled = false;
      paint();
    }
  });
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register("/service-worker.js?v=19", { updateViaCache: "none" });
      await registration.update();
      if (registration.waiting) registration.waiting.postMessage({ type: "SKIP_WAITING" });
    } catch (_) { /* The app remains usable without offline caching. */ }
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (sessionStorage.getItem("nucleocampusCacheV19Reloaded")) return;
    sessionStorage.setItem("nucleocampusCacheV19Reloaded", "true");
    window.location.reload();
  });
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  const button = document.getElementById("installAppBtn");
  if (button) button.classList.remove("hidden");
});

window.addEventListener("appinstalled", () => {
  const button = document.getElementById("installAppBtn");
  const hint = document.getElementById("installHint");
  if (button) button.remove();
  if (hint) hint.textContent = "Arounus is installed with offline access on this device.";
});

window.addEventListener("online", syncConnectivityStatus);
window.addEventListener("offline", syncConnectivityStatus);

document.addEventListener("DOMContentLoaded", () => {
  const button = document.getElementById("installAppBtn");
  const hint = document.getElementById("installHint");
  syncInstallButton();
  syncConnectivityStatus();
  if (button) {
    button.addEventListener("click", async () => {
      if (installPrompt) {
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
        button.classList.add("hidden");
      } else if (hint) {
        hint.textContent = "Use your browser menu and choose Add to Home Screen. Open learning content once while online to keep it available offline.";
      }
    });
  }
  setupLearningPushNotifications().catch(()=>{});
});

window.matchMedia("(display-mode: standalone)").addEventListener("change", syncInstallButton);
