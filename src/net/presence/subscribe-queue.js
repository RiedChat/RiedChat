import { debugLog } from '../../core/debug-log.js';
import { contactName } from '../../core/dom-utils.js';
import { state, rosterLoaded } from '../../core/state.js';
import { t } from '../../i18n/t.js';
import { confirmChoice } from '../../ui/confirm-modal.js';

const pending = new Set();
let chain = Promise.resolve();

export function queueSubscriptionApproval(bare){
  if(pending.has(bare)) return;
  pending.add(bare);
  chain = chain
    .then(() => askSubscription(bare))
    .catch(() => {})
    .finally(() => pending.delete(bare));
}

async function askSubscription(bare){
  await rosterLoaded;
  // Мы сами добавляли этот контакт - его встречный запрос ожидаем, второй раз не спрашиваем.
  const added = state.roster[bare]?.ask === 'subscribe' || state.roster[bare]?.subscription === 'to';
  const allow = added || await confirmChoice(
    t('presence.subscribeTitle'),
    t('presence.subscribeDesc', {name: contactName(bare), jid: bare}),
    t('presence.allow'),
    t('presence.decline')
  );
  if(!state.connection?.connected) return;
  state.connection.send($pres({to: bare, type: allow ? 'subscribed' : 'unsubscribed'}));
  // Разрешение делает подписку взаимной сразу, а не после перезахода.
  if(allow && !added && state.roster[bare]?.subscription !== 'both'){
    state.connection.send($pres({to: bare, type: 'subscribe'}));
  }
  debugLog('presence: ' + (allow ? 'разрешили' : 'отклонили') + ' подписку для ' + bare);
}
