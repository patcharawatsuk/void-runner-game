import './style.css';
import './abilities.css';
import './visitors.css';
import './readability.css';
import './reticle.css';
import './horizon.css';
import './sound.css';
import './combat.css';
import './flight.css';
import './localization.css';
import './leaderboard.css';
import './typography.css';
import { readLanguage, applyLanguage } from './game/Localization';
import { Game } from './game/Game';

let game: Game | undefined;
try {
  game = new Game();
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

if (import.meta.hot) import.meta.hot.dispose(() => game?.dispose());
window.addEventListener('pagehide', event => { if (!event.persisted) game?.dispose(); });
