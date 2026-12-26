// Одновременно играет одно видео/кружок (в ленте и в полноэкранном просмотрщике).
// "play" не всплывает - слушаем в capture-фазе на document.
export function wireExclusivePlayback(){
  document.addEventListener('play', (e) => {
    if(e.target?.tagName !== 'VIDEO') return;
    document.querySelectorAll('video').forEach(v => { if(v !== e.target) v.pause(); });
  }, true);
}
