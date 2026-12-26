// ===================== modules/wallpaper/text-skin.js =====================
// Скин текста на всём интерфейсе: находит каждый светлый текст (и добавленный позже) и помечает классом skin-txt.
// Текст на инвертированных кнопках не трогаем: скин сделал бы его невидимым.
const SKIP = 'svg, script, style, textarea, input, select, option';
const EMOJI_RE = /\p{Extended_Pictographic}/u;

// Проверяем только сам элемент: background-clip:text предка не дорисовывает буквы в дочерних блоках
// с overflow/ellipsis или позиционированием (название трека, имя файла).
const hasClip = (el) => getComputedStyle(el).webkitBackgroundClip.includes('text');

function markText(node){
  const el = node.parentElement;
  const text = node.nodeValue.trim();
  if(!el || !text || EMOJI_RE.test(text) || el.closest(SKIP) || el.classList.contains('skin-txt') || hasClip(el)) return;
  const style = getComputedStyle(el);
  const [r, g, b] = style.color.match(/[\d.]+/g).map(Number);
  // Скинуем только текст цвета темы: светлый в тёмной, тёмный в светлой.
  const light = document.documentElement.dataset.theme === 'light';
  if(((r + g + b) / 3 < 128) !== light) return;
  // У элемента с собственным фоном background-clip:text обрезал бы фон - оборачиваем только текст.
  const plain = style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none';
  if(plain){
    el.classList.add('skin-txt');
    return;
  }
  const span = document.createElement('span');
  span.className = 'skin-txt';
  node.replaceWith(span);
  span.appendChild(node);
}

function scan(root){
  if(root.nodeType === Node.TEXT_NODE) return markText(root);
  if(root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while(walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(markText);
}

let observer = null;
let theme;

export function setTextSkin(enabled){
  if(!enabled){
    observer?.disconnect();
    observer = null;
    document.querySelectorAll('.skin-txt').forEach((el) => el.classList.remove('skin-txt'));
    return;
  }
  // Смена темы меняет цвета текста: размечаем заново.
  if(observer && theme !== document.documentElement.dataset.theme) setTextSkin(false);
  if(observer) return;
  theme = document.documentElement.dataset.theme;
  observer = new MutationObserver((records) => {
    for(const record of records){
      if(record.type === 'characterData') markText(record.target);
      else record.addedNodes.forEach(scan);
    }
  });
  scan(document.body);
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
}
