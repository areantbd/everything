import './styles/app.css';
import { $t } from './i18n/index.js';
import { App } from './app/app.js';

const app = new App(document.getElementById('app'));
app.init().catch((err) => {
  console.error(err);
  const el = document.getElementById('app');
  el.removeAttribute('aria-busy');
  el.textContent = $t('Circuits could not start: {0}', err.message);
});

// Exposed for debugging from the browser console.
window.circuits = app;
