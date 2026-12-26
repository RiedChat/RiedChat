// ===================== ui/chat-view/unread-tracking.js =====================
// Плашка «Непрочитанные сообщения» и пометка чата прочитанным. Используется render-messages.js, но самостоятельна (IntersectionObserver + запись в историю).
import { $, isUnread, isNearBottom } from '../../core/dom-utils.js';
import { runHookLoaded } from '../../core/modules.js';
import { state, messagesOf } from '../../core/state.js';
import { history } from '../../net/history.js';
import { patchRosterRow } from '../roster.js';

import { getWindow, isAppendPinned } from './virtual-list.js';

let unreadObserver = null;

// Когда плашка полностью уходит выше видимой области, чат считается прочитанным и плашка убирается без полной перерисовки (не дёргаем скролл).
export function watchUnreadDivider(dividerEl, chatJid){
  const messagesEl = $('messages');
  if(!messagesEl || !dividerEl) return;
  const observer = new IntersectionObserver((entries) => {
    for(const entry of entries){
      // isIntersecting=false и rect.top < 0 (относительно списка) - плашка ушла вверх, то есть пролистана. Если она ниже видимой области (rect.top > 0) - ещё не пройдена.
      if(!entry.isIntersecting && entry.boundingClientRect.bottom < (entry.rootBounds ? entry.rootBounds.top : 0)){
        // Плашка выше экрана ещё не значит, что увидены все: читаем только если дошли до низа.
        if(!markReadIfSeen(chatJid)) continue;
        stopUnreadTracking();
        dividerEl.remove();
      }
    }
  }, {root: messagesEl, threshold: 0});
  observer.observe(dividerEl);
  unreadObserver = observer;
}

export function stopUnreadTracking(){
  if(unreadObserver){
    unreadObserver.disconnect();
    unreadObserver = null;
  }
}

// Помечает входящие прочитанными, сохраняет на диск, обновляет счётчик в сайдбаре (roster.js читает m.read). Шлёт <displayed> (XEP-0333) на последнее входящее с запросом подтверждения - это двойная галочка у собеседника.
export function markChatRead(chatJid){
  const list = messagesOf(chatJid);
  const unread = list.filter(isUnread);
  if(!unread.length) return;
  unread.forEach(m => { m.read = true; });
  history.saveThread(chatJid, list);
  // Перерисовываем одну строку ростера (roster.js:patchRosterRow). Ростер сортируется по имени, поэтому замена на месте безопасна.
  patchRosterRow(chatJid);
  const lastMarkableId = list.findLast(m => m && !m.out && m.markable)?.id;
  if(lastMarkableId) runHookLoaded('sendDisplayed', chatJid, lastMarkableId);
}

// В DOM смонтирован конец истории и список прокручен к нему.
export function isAtLatest(chatJid){
  const el = $('messages');
  const count = messagesOf(chatJid).length;
  if(!el) return false;
  if(isAppendPinned(chatJid)) return true;
  return !count || (getWindow(chatJid)?.bottom === count - 1 && isNearBottom(el));
}

// Пользователь действительно видит низ этого чата: вкладка видима, чат на экране (на мобильном не список контактов).
export function isChatSeen(chatJid){
  if(state.activeChat !== chatJid || document.visibilityState !== 'visible') return false;
  if(window.innerWidth <= 768 && !$('app')?.classList.contains('mobile-chat-open')) return false;
  return isAtLatest(chatJid);
}

export function markReadIfSeen(chatJid){
  if(!isChatSeen(chatJid)) return false;
  markChatRead(chatJid);
  return true;
}
