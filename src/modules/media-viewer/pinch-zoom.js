// ===================== modules/media-viewer/pinch-zoom.js =====================
// Щипок двумя пальцами в просмотрщике: масштаб от 1 (исходный) до MAX_SCALE, при увеличении - сдвиг одним пальцем.
// Трансформируется само медиа (img/video), слушаем всю модалку: щипать можно и рядом с картинкой.
const MAX_SCALE = 5;
const DRAG_SLOP = 8; // px - меньше считается тапом, а не перетаскиванием

export function wirePinchZoom(modal, content){
  const pointers = new Map(); // pointerId -> {x, y, startX, startY}
  let scale = 1, x = 0, y = 0;
  let gestured = false; // был щипок/сдвиг: следующий click не должен закрыть модалку или дёрнуть видео

  const media = () => content.firstElementChild;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  function apply(){
    const el = media();
    if(!el) return;
    // Не даём утащить медиа за край экрана.
    const maxX = Math.max(0, (el.offsetWidth * scale - modal.clientWidth) / 2);
    const maxY = Math.max(0, (el.offsetHeight * scale - modal.clientHeight) / 2);
    x = clamp(x, -maxX, maxX);
    y = clamp(y, -maxY, maxY);
    el.style.transform = scale === 1 ? '' : `translate(${x}px, ${y}px) scale(${scale})`;
    // Нативные controls масштабируются вместе с видео и уезжают за экран - прячем, пока увеличено (тап = пауза/пуск).
    if(el.tagName === 'VIDEO') el.controls = scale === 1;
  }

  function reset(){
    pointers.clear();
    scale = 1; x = 0; y = 0;
    gestured = false;
    apply();
  }

  // Середина и расстояние между первыми двумя пальцами.
  function pinch(){
    const [a, b] = pointers.values();
    return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  modal.addEventListener('pointerdown', (e) => {
    if(e.target.closest('.media-viewer-close')) return;
    if(!pointers.size) gestured = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
  });

  modal.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    const el = media();
    if(!p || !el) return;
    const before = pointers.size >= 2 ? pinch() : null;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if(before){
      const after = pinch();
      const next = clamp(scale * (after.dist / (before.dist || 1)), 1, MAX_SCALE);
      const ratio = next / scale;
      // Центр медиа без трансформации; точка под пальцами должна остаться под пальцами.
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2 - x;
      const cy = rect.top + rect.height / 2 - y;
      x = after.mx - cx - ratio * (before.mx - cx - x);
      y = after.my - cy - ratio * (before.my - cy - y);
      scale = next;
      gestured = true;
    } else {
      // Один палец: сдвиг только в увеличенном виде, иначе не мешаем полосе перемотки.
      if(scale === 1) return;
      if(!gestured && Math.hypot(p.x - p.startX, p.y - p.startY) < DRAG_SLOP) return;
      x += dx;
      y += dy;
      gestured = true;
    }
    modal.setPointerCapture?.(e.pointerId);
    apply();
  });

  const release = (e) => { pointers.delete(e.pointerId); };
  modal.addEventListener('pointerup', release);
  modal.addEventListener('pointercancel', release);

  // capture: раньше обработчика закрытия по фону.
  modal.addEventListener('click', (e) => {
    if(e.target.closest('.media-viewer-close')) return;
    if(gestured){
      gestured = false;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const el = media();
    if(scale > 1 && el?.tagName === 'VIDEO' && e.target === el){
      e.preventDefault();
      if(el.paused) el.play().catch(() => {});
      else el.pause();
    }
  }, true);

  return { reset };
}
