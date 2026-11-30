"use strict";

const installButton = document.getElementById("install-app");
const installGuide = document.getElementById("install-guide");
const connection = document.getElementById("connection-status");
const standalone = window.matchMedia("(display-mode: standalone)");
let installPrompt;

function showInstallAvailability() {
  installButton.hidden = !window.isSecureContext || standalone.matches || navigator.standalone === true;
}

function showConnection() {
  connection.hidden = navigator.onLine;
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  showInstallAvailability();
});

window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installButton.hidden = true;
});

installButton.addEventListener("click", async () => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    try {
      const result = await prompt.prompt();
      if (result?.outcome === "accepted") installButton.hidden = true;
      return;
    } catch { /* The browser menu still offers a home-screen shortcut. */ }
  }
  if (typeof installGuide.showModal === "function") installGuide.showModal();
  else installGuide.setAttribute("open", "");
});
installGuide.querySelector("button").addEventListener("click", () => {
  if (typeof installGuide.close === "function") installGuide.close();
  else installGuide.removeAttribute("open");
  installButton.focus();
});

window.addEventListener("online", showConnection);
window.addEventListener("offline", showConnection);
standalone.addEventListener?.("change", showInstallAvailability);
showInstallAvailability();
showConnection();

if (window.isSecureContext && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {
    /* The tracker works in the browser even if its offline page cannot be installed. */
  });
}
