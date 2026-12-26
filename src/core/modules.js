// Подключаемые модули (src/modules/<имя>/index.js). Есть папка при сборке - функция включена, нет - выключена.
// Чат из src/modules/ ничего не импортирует: модуль сам регистрируется здесь через init(api).
// Модули не импортируют друг друга. Точки подключения:
//   openVideoNote()                                   - короткий тап по кнопке микрофона
//   startVoiceRecording()                             - долгое зажатие кнопки микрофона
//   audioPlayer(host, blobUrl, url)                   - плеер голосового/аудио
//   renderImage(host, blobUrl)                        - расшифрованная картинка в ленте
//   renderVideo(host, blobUrl, url)                   - расшифрованное видео в ленте
//   viewImage(src)                                    - картинка на весь экран
//   videoThumb(file)                                  - превью-кадр отправляемого видео
//   chatOpened()                                      - открыт чат
//   callSignal(stanza, bare)                          - входящий сигнал звонка
//   stickerPack(host, url, senderJid)                 - карточка пака стикеров в ленте
//   loggedIn()                                        - вход выполнен
//   sendEdit(toJid, targetId, body)                   - отправка правки, возвращает {sent}
//   sendDisplayed(toJid, msgId)                       - сообщение показано пользователю
//   displayedReceived(bare, msgId)                    - собеседник прочитал сообщение
import { debugLog, errMsg } from './debug-log.js';

const hooks = new Map();
const api = { provide: (name, fn) => hooks.set(name, fn) };
let loading = null;
const modules = import.meta.glob('../modules/*/index.js');

// Синхронная проверка наличия модуля: нужна разметке и кнопкам до того, как загрузятся чанки.
export const hasModule = name => `../modules/${name}/index.js` in modules;

async function loadModule(path, load){
  try{
    (await load()).init(api);
  }catch(e){
    debugLog(`module ${path}: ${errMsg(e)}`);
  }
}

// Повторные вызовы отдают тот же промис.
export function loadModules(){
  loading ||= Promise.all(
    Object.entries(modules).map(([path, load]) => loadModule(path, load))
  );
  return loading;
}

export const hasHook = name => hooks.has(name);

// Нет модуля - ничего не происходит. Ошибка модуля не должна ронять чат.
export function runHook(name, ...args){
  try{
    return hooks.get(name)?.(...args);
  }catch(e){
    debugLog(`hook ${name}: ${errMsg(e)}`);
  }
}

// Для событий, которые могут прийти до загрузки модуля.
export async function runHookLoaded(name, ...args){
  await loadModules();
  return runHook(name, ...args);
}
