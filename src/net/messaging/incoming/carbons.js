// XEP-0280 Message Carbons: копии сообщений, которые идут через другие наши устройства.
import { NS_CALL, NS_CARBONS, NS_CHAT_MARKERS, NS_FORWARD, NS_LAST_MESSAGE_CORRECTION } from '../../../core/constants.js';
import { state, ensureChat } from '../../../core/state.js';
import { appendMessage } from '../../../ui/chat-view/render-messages.js';
import { patchMessageBody } from '../../../ui/chat-view/message-patch.js';
import { patchRosterRow } from '../../../ui/roster.js';
import { history } from '../../history.js';
import { parseMessageBody } from '../../message-body-parser.js';

const childOf = (el, name, ns) => Array.from(el?.children || []).find(c => c.localName === name && c.namespaceURI === ns);

// null - не carbon; {type:'forged'} - обёртка не от нашего bare JID (CVE-2017-5589), станзу надо отбросить.
export function unwrapCarbon(stanza){
  const wrapper = childOf(stanza, 'sent', NS_CARBONS) || childOf(stanza, 'received', NS_CARBONS);
  if(!wrapper) return null;
  if(stanza.getAttribute('from') !== state.myBareJid) return { type:'forged' };
  const inner = childOf(childOf(wrapper, 'forwarded', NS_FORWARD), 'message', 'jabber:client');
  if(!inner || childOf(inner, 'call-signal', NS_CALL)) return { type:'ignored' };
  return { type: wrapper.localName, inner };
}

// Копия нашего сообщения, отправленного с другого устройства.
export async function handleSentCarbon(stanza){
  const to = stanza.getAttribute('to');
  if(!to || stanza.getAttribute('type') === 'error' || childOf(stanza, 'displayed', NS_CHAT_MARKERS)) return true;
  const bare = Strophe.getBareJidFromJid(to);
  if(bare === state.myBareJid) return true;

  const parsed = await parseMessageBody(stanza);
  if(!parsed?.body) return true;

  const replaceId = childOf(stanza, 'replace', NS_LAST_MESSAGE_CORRECTION)?.getAttribute('id');
  if(replaceId){
    const list = state.messages[bare] || [];
    const idx = list.findIndex(m => m?.out && m.id === replaceId);
    if(idx === -1 || parsed.failed || (list[idx].encrypted && !parsed.encrypted)) return true;
    Object.assign(list[idx], { body: parsed.body, encrypted: parsed.encrypted, edited: true });
    history.saveThread(bare, list);
    if(state.activeChat === bare) patchMessageBody(idx);
    patchRosterRow(bare);
    return true;
  }

  ensureChat(bare);
  const list = state.messages[bare];
  const id = stanza.getAttribute('id') || crypto.randomUUID();
  if(list.some(m => m?.out && m.id === id)) return true;
  // synced: чужой скролл не дёргаем (render-messages.js:appendMessage).
  list.push({ id, body: parsed.body, time: Date.now(), out:true, encrypted: parsed.encrypted, read:true, status:'sent', synced:true });
  history.saveThread(bare, list);
  if(state.activeChat === bare) appendMessage(list.length - 1);
  patchRosterRow(bare);
  return true;
}
