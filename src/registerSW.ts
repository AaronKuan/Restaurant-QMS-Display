/// <reference types="vite/client" />

const SW_UPDATE_INTERVAL_MS = 60 * 60 * 1000; // Check for updates every hour

export function registerServiceWorker() {
  if (!import.meta.env.PROD) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const register = () => {
    try {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          // Periodically check for updated deployments on 24/7 signage screens
          window.setInterval(() => {
            registration.update().catch(() => {
              // Ignore offline update check failures
            });
          }, SW_UPDATE_INTERVAL_MS);
        })
        .catch(() => {
          // Safely ignore registration failures (e.g., insecure HTTP or restricted WebView)
        });
    } catch {
      // Safely ignore synchronous errors in restricted environments
    }
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
}
