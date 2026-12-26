// ===================== net/connection/bootstrap.js =====================
// Инициализация после логина (вызывается из connect.js по CONNECTED); шаги - отдельные функции.
import { NS_CARBONS, NS_DISCO_INFO } from '../../core/constants.js';
import { debugLog, errMsg } from '../../core/debug-log.js';
import { toast } from '../../core/dom-utils.js';
import { sendIqAsync, iqErrorCondition } from '../../core/iq.js';
import { runHook } from '../../core/modules.js';
import { state } from '../../core/state.js';
import { omemo } from '../../crypto/omemo/state.js';
import { renderAvatarButton } from '../../features/profile/avatar.js';
import { t } from '../../i18n/t.js';
import { applyTextModeClass } from '../../features/text-mode.js';
import { updateOmemoBadge } from '../../ui/chat-head.js';
import { prependMessages } from '../../ui/chat-view/render-messages.js';
import { showApp } from '../../ui/login-screen.js';
import { patchRosterRow } from '../../ui/roster.js';
import { history } from '../history.js';
import { dbNameFor } from '../history/schema.js';
import { onMessage } from '../messaging/incoming.js';
import { broadcastPresence, onDiscoInfoIq } from '../presence/caps.js';
import { onPresence } from '../presence/incoming.js';
import { fetchRoster, onRosterPush } from '../roster.js';
import { discoverUploadComponent } from '../upload/slot.js';
import { loadVCardCache } from '../vcard-storage.js';

export async function onLoggedIn(){
  showApp();
  await loadVCardCache();
  renderAvatarButton();
  runHook('loggedIn');

// Грузим локальную историю ДО fetchRoster(), иначе он создаст пустые треды поверх неё.
  await _initHistory();

// Обработчики - после загрузки истории: иначе входящее во время loadAll() сохранило бы тред без старых сообщений.
  state.connection.addHandler(onMessage, null, 'message', null, null, null);
  state.connection.addHandler(onPresence, null, 'presence', null, null, null);
// Отвечаем на disco#info тем же списком фич, что в caps hash - иначе контакты не примут наш hash
// и не подпишутся на device-list.
  state.connection.addHandler(onDiscoInfoIq, NS_DISCO_INFO, 'iq', 'get', null, null);

  state.connection.addHandler(onRosterPush, 'jabber:iq:roster', 'iq', 'set', null, null);

// OMEMO - ДО presence: после него сервер отдаёт офлайн-сообщения, и без ключей они не расшифруются.
  await _initOmemo();

// Анонсируем omemo:2:devices+notify через XEP-0115 (+ ник/аватар, см. presence/caps.js:broadcastPresence) -
// так приходят push-уведомления о device-list, без форс-рефреша перед отправкой.
  await broadcastPresence();

  // XEP-0280: без этого сервер не присылает копии сообщений других наших устройств.
  sendIqAsync($iq({type:'set'}).c('enable', {xmlns: NS_CARBONS}))
    .catch(e => debugLog('[carbons] не включены: ' + iqErrorCondition(e)));

  applyTextModeClass();
  fetchRoster();
  discoverUploadComponent();
}

async function _initHistory(){
  // Тихий реконнект того же аккаунта: history уже открыта, state.messages в памяти свежее диска.
  if(history.db && history.dbName === dbNameFor(state.myBareJid)) return;
  try{
    await history.init(state.myBareJid);
    const saved = await history.loadRecent();
    Object.keys(saved).forEach(jid => { state.messages[jid] = saved[jid] || []; });
    // Старая часть - в фоне, вход её не ждёт.
    history.loadOlder((jid, older) => {
      prependMessages(jid, older);
      patchRosterRow(jid);
    }).catch(e => {
      debugLog('[history] не удалось догрузить старую переписку: ' + errMsg(e));
      toast(t('connection.loadHistoryFailed', {detail: errMsg(e)}));
    });
  }catch(e){
    console.warn('не удалось загрузить сохранённую историю переписки', e);
    debugLog('[history] инициализация не удалась: ' + errMsg(e) + ' - работаем без локальной истории в этой сессии');
// Показываем ошибку пользователю - молчаливое зависание на этом шаге выглядело как "ничего не работает".
    toast(t('connection.loadHistoryFailed', {detail: errMsg(e)}));
// history.db остаётся null - методы history.js в этом случае no-op, остальная инициализация не блокируется.
  }
}

async function _initOmemo(){
  try{
    await omemo.init(state.connection, state.myBareJid);
  }catch(e){
    console.error('OMEMO init непойманная ошибка', e);
    toast(t('connection.omemoUnavailable', {detail: errMsg(e)}));
  }
  updateOmemoBadge();
}
