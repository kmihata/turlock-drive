import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { startHomeward } from './state';
import './styles.css';

// Samwise lesson: a new plan should arrive when the app is opened, with no
// hidden accept step. autoUpdate reloads once the new service worker takes over.
if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      // An installed iPhone app is resumed, not reloaded, so ask for a new
      // version each time it comes back to the front.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) reg?.update().catch(() => {});
      });
    },
  });
}

startHomeward();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
