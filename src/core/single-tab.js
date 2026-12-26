// Две вкладки перезаписывают блоки истории друг друга, поэтому работает только одна.
// true - эта вкладка первая; блокировка держится до её закрытия.
export function acquireSingleTab(){
  if(!navigator.locks) return Promise.resolve(true);
  return new Promise(resolve => {
    navigator.locks.request('riedchat-tab', { ifAvailable: true }, lock => {
      resolve(!!lock);
      return lock ? new Promise(() => {}) : undefined;
    });
  });
}
