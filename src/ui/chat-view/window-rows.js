// ===================== ui/chat-view/window-rows.js =====================
// План строк окна виртуализации: сообщения и служебные строки. Без DOM.

// Номер календарного дня в локальном часовом поясе без выделения строки; подпись разделителя (relativeDayLabel) считается только при смене дня.
function localDayKey(time){
  const d = new Date(time);
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
}

// Окно виртуализации - индексы сообщений. Для сообщений окна достраиваются служебные строки: разделитель дня / плашка непрочитанных / баннер даунгрейда. key уникален в чате и между чатами (префикс bareJid), чтобы diff не переиспользовал узел чужого чата с тем же idx (см. list-diff.js).
export function buildWindowRows(chatJid, list, win, firstUnreadIdx){
  const rows = [];
  // Ключ сообщения - по m.id, не по индексу: при удалении индексы сдвигаются, и с 'msg:<idx>' diff переиспользовал бы узлы со старым содержимым. Дубль/пустой id - откат на индекс (в пределах окна: reconcileKeyedChildren пропускает дубли ключей, и сообщение пропало бы).
  const seenIds = new Set();
  for(let i = win.top; i <= win.bottom; i++){
    const m = list[i];
    let idTok = m.id ? 'id:' + m.id : 'idx:' + i;
    if(seenIds.has(idTok)) idTok += '#' + i;
    seenIds.add(idTok);
    // День сравниваем с предыдущим сообщением списка, а не окна: первая строка окна не получает ложный разделитель.
    const dayKey = localDayKey(m.time);
    if(i === 0 || localDayKey(list[i - 1].time) !== dayKey){
      rows.push({ key: chatJid + '|day:' + dayKey, kind: 'day', time: m.time });
    }
    if(i === firstUnreadIdx){
      rows.push({ key: chatJid + '|unread', kind: 'unread' });
    }
    // Даунгрейд-баннер (incoming.js: m.downgraded): сообщение без <encrypted> в обычно зашифрованном чате - признак возможной MITM-подмены, поэтому заметная плашка над сообщением (одной иконки замка мало).
    if(m.downgraded && !m.out){
      rows.push({ key: chatJid + '|downgrade:' + idTok, kind: 'downgrade' });
    }
    rows.push({ key: chatJid + '|msg:' + idTok, kind: 'msg', m, mIdx: i });
  }
  return rows;
}
