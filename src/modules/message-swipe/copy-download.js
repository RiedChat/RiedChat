import { toast } from '../../core/dom-utils.js';
import { state } from '../../core/state.js';
import { t } from '../../i18n/t.js';
import { fileNameOf } from '../../net/media/mime-kind.js';
import { media } from '../../net/media.js';

// ---------- действие: свайп слева направо -> копировать текст / скачать медиа ----------
export async function swipeAction(msg, bubble){
  const kind = bubble.dataset.kind;
  if(kind && kind !== 'text'){
    let url = bubble.dataset.downloadUrl;
    // Вложение ещё за плашкой (видео и кружки - всегда до тапа): расшифровываем ради скачивания.
    const src = url ? null : bubble.querySelector('[data-media-url]')?.dataset.mediaUrl;
    if(src){
      toast(t('copyDownload.fileLoading'));
      const entry = await media.decrypt(src, undefined, msg.out ? state.myBareJid : state.activeChat);
      url = entry.status === 'done' ? entry.blobUrl : null;
    }
    if(!url){
      toast(t(src ? 'media.decryptFailed' : 'copyDownload.fileLoading'));
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = bubble.dataset.downloadName || (src && fileNameOf(src)) || '';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Не держим расшифрованный файл в памяти, если за это время его не открыли в ленте.
    if(src) setTimeout(() => { if(!bubble.dataset.downloadUrl) media.release(src); }, 60000);
    toast(t('copyDownload.downloadStarted'));
    return;
  }

  const text = msg.body || '';
  try{
    await navigator.clipboard.writeText(text);
    toast(t('copyDownload.textCopied'));
  }catch{
    toast(t('copyDownload.copyFailed'));
  }
}
