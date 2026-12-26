// ===================== net/messaging/incoming.js =====================
// Приём входящих станз: служебные (early) обработчики -> разбор обычного сообщения.
// Логика обработчиков - в net/messaging/incoming/*.js, здесь диспетчеризация. Исходящие - net/messaging/outgoing.js.
import { unwrapCarbon, handleSentCarbon } from './incoming/carbons.js';
import { earlyHandlers } from './incoming/early-handlers.js';
import { handleIncomingMessage } from './incoming/message-handler.js';

export async function onMessage(stanza){
  // Carbon разбираем первым: обработчики ниже ищут дочерние элементы в глубину и увидели бы вложенное сообщение.
  const carbon = unwrapCarbon(stanza);
  if(carbon){
    if(carbon.type === 'sent') await handleSentCarbon(carbon.inner);
    else if(carbon.type === 'received') await onMessage(carbon.inner);
    return true;
  }

  const bare = Strophe.getBareJidFromJid(stanza.getAttribute('from'));
  const type = stanza.getAttribute('type');

  for(const handler of earlyHandlers){
    if(handler.match(stanza, bare, type)){
      await handler.handle(stanza, bare, type);
      return true;
    }
  }

  return handleIncomingMessage(stanza, bare, type);
}
