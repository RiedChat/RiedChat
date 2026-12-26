// ===================== app.js =====================
// Точка входа: открытие чата и подключение обработчиков из features/*.js.
import './core/native-download.js';
import { $, isAppActive } from './core/dom-utils.js';
import { persistLastScreen } from './core/last-seen-storage.js';
import { loadModules, runHook } from './core/modules.js';
import { state } from './core/state.js';
import { omemo } from './crypto/omemo/state.js';
import { wireChatControls } from './features/chat-controls.js';
import { wireComposer } from './features/composer.js';
import { wireContacts } from './features/contacts.js';
import { wireLogin } from './features/login.js';
import { wireMicGesture } from './features/mic-gesture.js';
import { wireProfile } from './features/profile/modal.js';
import { wireThemeSettings } from './features/theme-settings.js';
import { wireViewport } from './features/viewport.js';
import { wireResilience, reconnectIfNeeded } from './net/connection/resilience.js';
import { renderChatHead, updateOmemoBadge, renderReplyBar } from './ui/chat-head.js';
import { renderMessages } from './ui/chat-view/render-messages.js';
import { markReadIfSeen } from './ui/chat-view/unread-tracking.js';
import { renderRoster, onRosterOpen } from './ui/roster.js';
import { checkSecurityWarnings } from './ui/security-warnings.js';

export function openChat(jid){
  state.activeChat = jid;
  state.replyTo = null; // привязана к чату
  state.editing = null; // привязано к чату
  persistLastScreen(jid); // чтобы при входе открыть тот же чат
  $('empty-state').style.display = 'none';
  $('conversation').style.display = 'flex';
  renderChatHead();
  renderMessages({opening: true});
  renderReplyBar();
  runHook('chatOpened');
  $('app').classList.add('mobile-chat-open');
  // Прочитано только если конец переписки на экране; иначе - после прокрутки вниз.
  markReadIfSeen(jid);
  renderRoster();
  omemo.getDeviceList(jid).then(() => updateOmemoBadge());
  if(window.innerWidth > 768) $('msg-input').focus();
  // Крипто-предупреждения по контакту (смена identity-ключа, новое устройство).
  checkSecurityWarnings(jid);
}

onRosterOpen(openChat);

// Вызывается из Android (onBackPressed): true - "назад" обработан (закрыта модалка/чат),
// false - нечего обрабатывать, Android сам сделает goBack() или свернёт приложение.
function handleAndroidBack(){
  // Нативный <dialog> (confirm, vault, отпечатки) закрываем как Escape: close('cancel') даёт тот же результат, что клик по фону.
  const openDialog = document.querySelector('dialog[open]');
  if(openDialog){
    openDialog.close('cancel');
    return true;
  }
  const openModal = document.querySelector('.modal-overlay.active');
  if(openModal){
    // Просмотрщик закрываем его кнопкой: иначе видео продолжит играть за закрытой модалкой.
    if(openModal.id === 'media-viewer-modal') $('media-viewer-close').click();
    else openModal.classList.remove('active');
    return true;
  }
  if($('app').classList.contains('mobile-chat-open')){
    $('back-btn').click();
    return true;
  }
  return false;
}
window.__androidHandleBack = handleAndroidBack;

// Вызывается из Android (onResume): visibilitychange/pageshow в WebView при
// сворачивании ненадёжны, поэтому reconnectIfNeeded вызывается явно.
window.__androidResume = function(){
  if(!isAppActive()) return; // ещё не залогинены
  reconnectIfNeeded();
};

function wireEvents(){
  wireResilience();
  wireViewport();
  wireLogin();
  wireComposer();
  wireMicGesture();
  // Всё из src/modules/ - подключаемые модули, грузятся отдельными чанками.
  loadModules();
  wireContacts();
  wireChatControls();
  wireProfile();
  wireThemeSettings();
}

// app.js грузится динамическим import() из main.js: DOMContentLoaded к этому моменту мог уже пройти.
if(document.readyState === 'loading'){
  document.addEventListener('DOMContentLoaded', wireEvents);
} else {
  wireEvents();
}
