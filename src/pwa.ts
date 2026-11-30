import { registerSW } from 'virtual:pwa-register';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent('pwa:update-available'));
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      if (registration.waiting) {
        window.dispatchEvent(new CustomEvent('pwa:update-available'));
      }
      setInterval(() => {
        registration.update().catch(() => {});
      }, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      });
    },
  });

  window.addEventListener('pwa:apply-update', () => {
    updateSW(true);
  });
}
