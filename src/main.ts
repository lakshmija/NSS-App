/*
 * Application bootstrap.
 *
 * Everything imported here — Material Web components, Roboto, Material
 * Symbols and the M3 tokens — is bundled locally by Vite. No stylesheet,
 * font, script or API request ever leaves the app origin.
 */
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';
import '@fontsource/noto-sans-malayalam/malayalam-400.css';
import '@fontsource/noto-sans-malayalam/malayalam-700.css';
import '@material/web/typography/md-typescale-styles.css';

import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/button/text-button.js';
import '@material/web/fab/fab.js';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/radio/radio.js';
import '@material/web/textfield/outlined-text-field.js';

import './styles/tokens.css';
import './styles/app.css';

import { NssApp } from './app/app';
import { setupPwa } from './pwa/register';

if (!customElements.get('nss-app')) {
  customElements.define('nss-app', NssApp);
}

const app = document.querySelector<NssApp>('nss-app');

setupPwa({
  onNeedRefresh: (reload) => app?.notifyUpdateAvailable(reload),
  onOfflineReady: () => app?.notifyOfflineReady(),
  onRegistered: () => app?.notifyServiceWorkerRegistered(),
  onError: () => app?.notifyServiceWorkerError(),
});
