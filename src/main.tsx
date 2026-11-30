import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/golos-text/400.css';
import '@fontsource/golos-text/500.css';
import '@fontsource/golos-text/600.css';
import '@fontsource/golos-text/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource/cormorant-garamond/700.css';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';
import {attemptModuleRecoveryReload} from './utils/lazyWithRetry.ts';
import {syncSeoPageUrls} from './utils/seoMeta.ts';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    if (attemptModuleRecoveryReload()) {
      event.preventDefault();
    }
  });
}

syncSeoPageUrls();
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary variant="page">
    <App />
  </ErrorBoundary>,
);
