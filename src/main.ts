import './style.css';
import './abilities.css';
import './visitors.css';
import './readability.css';
import './reticle.css';
import './horizon.css';
import './sound.css';
import './combat.css';
import './flight.css';
import { Game } from './game/Game';

let game: Game | undefined;
try {
  game = new Game();
} catch (error: unknown) {
  console.error('Unable to initialize flight systems:', error);
  const notice = document.getElementById('error');
  if (notice) {
    notice.textContent = 'Flight systems could not start. This experience requires WebGL 2. Enable hardware acceleration and try a current browser.';
    notice.hidden = false;
  }
}

if (import.meta.hot) import.meta.hot.dispose(() => game?.dispose());
window.addEventListener('pagehide', event => { if (!event.persisted) game?.dispose(); });
