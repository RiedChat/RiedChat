// Здесь только CSS (порядок прежний - каскад не меняется), debug-log и модули с побочным эффектом, не достижимые из app.js.

// CSS: порядок совпадает с прежним порядком <link>, каскад не меняется.
import './css/base.css';
import './css/login.css';
import './css/sidebar.css';
import './css/chat-header.css';
import './css/messages.css';
import './css/media-messages.css';
import './css/composer.css';
import './css/modals.css';
import './css/mobile.css';

import { applyDom, t } from './i18n/t.js';
import './core/debug-log.js';
// Расширяют omemo (crypto/omemo/state.js) побочным эффектом и не достижимы из app.js - импорт обязателен, порядок прежний.
import './crypto/omemo/index.js';
// src/modules/* не импортируются здесь: их подключает core/modules.js отдельными чанками.
import { acquireSingleTab } from './core/single-tab.js';

if(await acquireSingleTab()) await import('./app.js');
else document.body.textContent = t('app.otherTab');

// Переводит статику index.html (data-i18n*) один раз при старте; динамический текст вызывает t() сам.
applyDom();
