// ===================== modules/voice/player/track-player.js =====================
// Режим 2: аудиофайл или музыка (название из тегов, иначе имя файла; обложка) - карточка трека: обложка/иконка с play поверх, название, исполнитель+длительность; при воспроизведении вторая строка - бегунок с таймкодом.
import { clamp01, formatMmSs } from '../../../core/dom-utils.js';
import { runHook } from '../../../core/modules.js';
import { html, raw } from '../../../core/safe-html.js';
import { state } from '../../../core/state.js';
import { t } from '../../../i18n/t.js';

import { bindTimeline, mountVoiceFrame, playButtonHtml, seekByClick, wireVoiceAudio } from './audio-lifecycle.js';

const BUTTON_HIDE_MS = 2000;
const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE = 10;

// Удержание круга с обложкой открывает её на весь экран (хук модуля media-viewer); короткое нажатие не открывает.
function wireCoverPreview(avatar, src){
  let timer = 0;
  let fired = false;
  let x = 0, y = 0;
  const cancel = () => clearTimeout(timer);

  avatar.addEventListener('pointerdown', (e) => {
    cancel();
    fired = false;
    if(e.button !== 0 || state.selecting) return;
    x = e.clientX; y = e.clientY;
    timer = setTimeout(() => {
      fired = true;
      navigator.vibrate?.(15);
      runHook('viewImage', src);
    }, LONG_PRESS_MS);
  });
  avatar.addEventListener('pointermove', (e) => {
    if(Math.hypot(e.clientX - x, e.clientY - y) > MOVE_TOLERANCE) cancel(); // это прокрутка
  });
  avatar.addEventListener('pointerup', cancel);
  avatar.addEventListener('pointercancel', cancel);
  avatar.addEventListener('contextmenu', (e) => e.preventDefault());
  // click после удержания не должен ни ставить паузу, ни показывать кнопку.
  avatar.addEventListener('click', (e) => {
    if(!fired) return;
    fired = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

export function mountTrackPlayer(host, blobUrl, tags, fileName){
  const bubble = host.closest('.bubble');
  if(bubble) bubble.classList.add('has-track');
  host.classList.add('track-frame');

  const title = tags.title || fileName || t('voicePlayer.untitled');
  const artist = tags.artist || '';

  const markup = html`
    <div class="voice-msg track-msg">
      <div class="track-avatar${tags.cover ? ' has-cover' : ''}">
        <div class="track-avatar-clip">
          ${tags.cover ? html`<img class="track-cover" src="${raw(tags.cover)}" alt="">` : raw(`<div class="track-avatar-fallback">
            <svg viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3z"/></svg>
          </div>`)}
          ${playButtonHtml('track-play')}
        </div>
      </div>
      <div class="voice-body track-body">
        <div class="track-title" title="${title}">${title}</div>
        <div class="track-static">
          <span class="track-duration">…</span>${artist ? html`<span class="track-dot">•</span><span class="track-artist">${artist}</span>` : ''}
        </div>
        <div class="track-progress" hidden>
          <span class="track-time">${formatMmSs(0)}</span>
          <span class="track-bar"><span class="track-bar-fill"></span><span class="track-bar-dot"></span></span>
        </div>
      </div>
    </div>`;

  const { audio, els } = mountVoiceFrame(host, blobUrl, markup, {
    durationEl: '.track-duration',
    staticRow: '.track-static',
    progressRow: '.track-progress',
    timeEl: '.track-time',
    barFill: '.track-bar-fill',
    barDot: '.track-bar-dot',
    bar: '.track-bar',
  });
  const { durationEl, staticRow, progressRow, timeEl, barFill, barDot, bar } = els;

  const updateBar = (frac) => {
    frac = clamp01(frac);
    barFill.style.width = (frac * 100) + '%';
    barDot.style.left = (frac * 100) + '%';
  };

  const updateRows = () => {
    const started = audio.currentTime > 0 || !audio.paused;
    staticRow.hidden = started;
    progressRow.hidden = !started;
  };

  bindTimeline(audio, {
    onDuration: duration => { durationEl.textContent = formatMmSs(duration); },
    onTime: (currentTime, duration) => {
      timeEl.textContent = formatMmSs(currentTime);
      if(duration > 0) updateBar(currentTime / duration);
      updateRows();
    },
    onEnded: () => {
      audio.currentTime = 0; updateBar(0); updateRows();
      timeEl.textContent = formatMmSs(0);
    },
  });
  wireVoiceAudio(audio, host, {onPlay: updateRows});

  // Кнопка поверх обложки: после первого запуска появляется по нажатию на карточку и при play/pause, через 2 с исчезает.
  const playBtn = host.querySelector('.track-play');
  let hideTimer = 0;
  let wasPlayed = false;
  const revealButton = () => {
    clearTimeout(hideTimer);
    playBtn.classList.remove('is-hidden');
    if(wasPlayed) hideTimer = setTimeout(() => playBtn.classList.add('is-hidden'), BUTTON_HIDE_MS);
  };
  audio.addEventListener('play', () => { wasPlayed = true; revealButton(); });
  audio.addEventListener('pause', revealButton);
  const avatar = host.querySelector('.track-avatar');
  if(tags.cover) wireCoverPreview(avatar, tags.cover);
  // Весь круг работает как кнопка play/pause, а не только значок в центре (в том числе когда значок скрыт).
  avatar.addEventListener('click', (e) => {
    if(!e.target.closest('.track-play')) playBtn.click();
  });

  // Нажатия и перетаскивание по шкале перемотки кнопку не показывают.
  host.querySelector('.track-msg').addEventListener('click', (e) => {
    if(!e.target.closest('.track-progress')) revealButton();
  });

  // Клик и перетаскивание бегунка (мышь/тач), как в Telegram.
  const seekFromEvent = (e) => {
    const frac = seekByClick(audio, bar, e.clientX);
    if(frac !== null) updateBar(frac);
  };
  // setPointerCapture на bar (как в message-swipe/gesture.js) вместо window-слушателей pointermove/pointerup: move/up идут на bar, куда бы ни уехал палец. Раньше window-listener'ы вешались при каждом mountTrackPlayer() и не снимались - при перемонтировании плееров они копились всю сессию.
  let dragging = false;
  bar.addEventListener('pointerdown', (e) => {
    dragging = true;
    bar.setPointerCapture(e.pointerId);
    seekFromEvent(e);
    e.preventDefault();
  });
  // Флаг dragging нужен: без него наведение мыши на bar без нажатия вызывало бы pointermove и двигало воспроизведение.
  bar.addEventListener('pointermove', (e) => { if(dragging) seekFromEvent(e); });
  bar.addEventListener('pointerup', (e) => {
    dragging = false;
    bar.releasePointerCapture(e.pointerId);
  });
  bar.addEventListener('pointercancel', () => { dragging = false; });
}

