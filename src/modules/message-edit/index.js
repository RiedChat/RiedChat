// ===================== modules/message-edit =====================
// Редактирование своего отправленного текстового сообщения:
// - тач: тап двумя пальцами по пузырю (message-edit/two-finger.js);
// - ПК: средняя кнопка мыши либо два клика подряд (message-edit/click-triggers.js).
// Открывает плашку над полем ввода, как цитата (ui/chat-head.js:renderReplyBar), с заголовком "Редактирование"; текст подставляется в поле.
// Отправка - message-edit/send-edit.js:editMessage (XEP-0308), хук sendEdit из sendCurrentMessage при state.editing != null.
// Закрывается кликом по плашке, как цитата (features/composer.js).
import { $ } from '../../core/dom-utils.js';

import { wireClickTriggers } from './click-triggers.js';
import { editMessage } from './send-edit.js';
import { wireTwoFingerEdit } from './two-finger.js';

export function init(api){
  api.provide('sendEdit', editMessage);

  const el = $('messages');

  wireTwoFingerEdit(el);
  wireClickTriggers(el);
}
