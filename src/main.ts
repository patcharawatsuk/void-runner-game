import { readLanguage, applyLanguage } from './game/Localization';
import { Game } from './game/Game';
import { ScreenPages } from './game/ScreenPages';

let game: Game | undefined;
let pages: ScreenPages | undefined;
try {
  pages = new ScreenPages();
  game = new Game(pages);
} catch (error: unknown) {
  console.error('Unable to initialize flight systems:', error);
  const notice = document.getElementById('error');
  if (notice) {
    let language = readLanguage(null, navigator.language);
    try { language = readLanguage(localStorage, navigator.language); } catch { /* Storage may be disabled. */ }
    applyLanguage(language);
    notice.textContent = language === 'th'
      ? 'เริ่มระบบการบินไม่ได้ เกมนี้ต้องใช้ WebGL 2 โปรดเปิดการเร่งกราฟิกด้วยฮาร์ดแวร์และใช้เบราว์เซอร์รุ่นปัจจุบัน'
      : 'Flight systems could not start. This experience requires WebGL 2. Enable hardware acceleration and try a current browser.';
    notice.hidden = false;
  }
}

if (import.meta.hot) import.meta.hot.dispose(() => { game?.dispose(); pages?.dispose(); });
window.addEventListener('pagehide', event => { if (!event.persisted) { game?.dispose(); pages?.dispose(); } });
