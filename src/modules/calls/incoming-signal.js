// =================== modules/calls/incoming-signal.js ===================
// Входящий call-сигнал: тип (offer/answer/candidate/decline/hangup/busy) открыт в
// <call-signal type="..." id="..."> (core/constants.js:NS_CALL) - по нему early-handlers.js матчит
// станзу ДО расшифровки. SDP/ICE - только внутри <encrypted>, расшифровка тем же omemo.decryptStanza.
import { state } from '../../core/state.js';
import { omemo } from '../../crypto/omemo/state.js';

import { onSignal } from './signal-handlers.js';

export async function handleCallSignal(stanza, bare){
  const sigEl = stanza.querySelector('call-signal');
  const type = sigEl.getAttribute('type');
  const callId = sigEl.getAttribute('id');
  if(!type || !callId) return;

  // Полный JID нужен обработчику сигналов для ответных сигналов на КОНКРЕТНЫЙ ресурс (call-signal.js,
  // outgoing-call.js:targetJidsFor, signal-handlers.js:_onAnswer): по bare JID сервер роутит на один
  // "самый доступный" ресурс, а offer уходит на все онлайн-ресурсы контакта.
  const fromJid = stanza.getAttribute('from');
  const fromResource = Strophe.getResourceFromJid(fromJid) || null;

  if(bare === state.myBareJid){
    // Сервер не эхо-возвращает станзу отправителю, поэтому сигнал от нашего bare JID - только от ДРУГОГО
    // нашего ресурса (звонок самому себе); обрабатываем как обычный, signal-handlers решит через 'busy'.
    // Без ресурса или с нашим текущим ресурсом (сбой маршрутизации/эхо) - отбрасываем.
    if(!fromResource || fromResource === state.myResource) return;
  }

  if(!stanza.querySelector('encrypted')) return;  // без OMEMO-конверта - отбрасываем (plaintext-фоллбека для звонков нет)

  let payload;
  try{
    const plain = await omemo.decryptStanza(stanza);
    if(plain === null) return;  // конверт для другого нашего устройства
    payload = plain ? JSON.parse(plain) : {};
  }catch(e){
    console.warn('handleCallSignal: не удалось расшифровать/распарсить сигнал', e);
    return;
  }

  onSignal(fromJid, bare, type, callId, payload);
}
