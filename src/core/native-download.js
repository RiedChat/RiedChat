// Android WebView не передаёт имя из <a download> в DownloadListener (для blob: приходит только сам URL),
// поэтому в приложении отдаём файл вместе с именем в мост window.AndroidDownloadInterface (BlobDownloader.java).
// В обычном браузере моста нет - клик обрабатывается как обычно.
const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// Имя приходит от собеседника: на Android 9 и ниже приложение пишет файл по этому имени напрямую.
const safeName = (name) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '_') || 'file';

async function save(bridge, url, name){
  try{
    const blob = await (await fetch(url)).blob();
    bridge.saveBase64(await toBase64(blob), safeName(name), blob.type || 'application/octet-stream');
  }catch(e){
    bridge.onError(String(e));
  }
}

document.addEventListener('click', (e) => {
  const bridge = window.AndroidDownloadInterface;
  const link = bridge && e.target.closest?.('a[download]');
  if(!link || !link.href.startsWith('blob:')) return;
  e.preventDefault();
  save(bridge, link.href, link.download || 'file');
}, true);
