// Progressive Web App: registers the service worker and shows an "Install app" button
// when the browser allows installing (Chrome, Edge, Android). On iPhone/iPad, Safari has no
// install prompt: users tap Share, then "Add to Home Screen".

let deferredPrompt = null;

export function setupPwa(installButton) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker not registered:', err));
  }
  if (!installButton) return;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // show our own button instead of the browser's mini bar
    deferredPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installButton.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    installButton.hidden = true;
  });
}

/** True when the page is running as an installed app (no browser address bar). */
export const isInstalledApp = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
