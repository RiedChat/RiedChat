// ===================== features/text-mode.js =====================
// Текстовый режим (на аккаунт): картинки, видео, кружки, аудио, стикеры и файлы не показываются и не скачиваются, вместо них строка текста.
import { toggleSetting } from '../core/toggle-setting.js';

export const textMode = toggleSetting('xmppTextMode', false, 'text-mode-toggle', { perAccount: true });

// Класс на <html>: по нему CSS прячет аватарки собеседника (css/sidebar.css).
export const applyTextModeClass = () => document.documentElement.classList.toggle('text-mode', !!textMode.load());
