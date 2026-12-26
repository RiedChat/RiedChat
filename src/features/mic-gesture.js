// ===================== features/mic-gesture.js =====================
// Жест на кнопке микрофона: pointerdown запускает таймер AUDIO_HOLD_THRESHOLD_MS.
// Таймер сработал при нажатой кнопке - зажатие, старт голосового (modules/voice).
// Отпускание раньше таймера - короткий тап, открывается кружок (modules/video-note).
// pointerleave/pointercancel до таймера гасят жест.
import { $ } from '../core/dom-utils.js';
import { hasModule, runHook } from '../core/modules.js';

// Порог удержания: короткий тап - кружок, удержание ≥1,5с - голосовое.
const AUDIO_HOLD_THRESHOLD_MS = 1500;

export function wireMicGesture(){
  const btn = $('mic-btn');
  let holdTimer = null;
  let holdFired = false;

  const clearHoldTimer = () => { clearTimeout(holdTimer); holdTimer = null; };

  btn.addEventListener('pointerdown', (e) => {
    if(typeof e.button === 'number' && e.button !== 0) return; // только левая кнопка/тач/перо
    holdFired = false;
    clearHoldTimer();
    if(!hasModule('voice')) return; // без голосовых долгое зажатие - тот же тап
    holdTimer = setTimeout(() => { holdFired = true; runHook('startVoiceRecording'); }, AUDIO_HOLD_THRESHOLD_MS);
  });
  btn.addEventListener('pointerup', () => {
    clearHoldTimer();
    // Порог не сработал - тап, открываем кружок (если модуль есть). Сработал - голосовое уже идёт, отпускание его не трогает
    // (запись до явного "отправить"/"отменить").
    if(!holdFired) runHook('openVideoNote');
  });
  btn.addEventListener('pointerleave', clearHoldTimer);
  btn.addEventListener('pointercancel', clearHoldTimer);
}
