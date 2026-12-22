export type Language = 'th' | 'en';
export const LANGUAGE_KEY = 'voidrunner.language';

export function readLanguage(storage: Pick<Storage, 'getItem'> | null, browserLanguage = 'th'): Language {
  try {
    const saved = storage?.getItem(LANGUAGE_KEY);
    if (saved === 'th' || saved === 'en') return saved;
  } catch { /* Browser privacy settings may block storage. */ }
  return browserLanguage.toLowerCase().startsWith('th') ? 'th' : 'en';
}

export function saveLanguage(storage: Pick<Storage, 'setItem'> | null, language: Language): void {
  try { storage?.setItem(LANGUAGE_KEY, language); } catch { /* Keep the current selection in memory. */ }
}

export const controls = [
  ['W A S D / ↑ ← ↓ →', 'บังคับยานขึ้น ซ้าย ลง ขวา', 'Steer up, left, down and right'],
  ['Mouse', 'เลื่อนเมาส์เพื่อบังคับยาน ไม่ต้องกดคลิกค้าง', 'Move to steer; no click required'],
  ['Space / FIRE', 'กดค้างเพื่อยิงต่อเนื่องขณะเล่น', 'Hold to fire continuously during flight'],
  ['Right click / WARP', 'วาร์ป 3 วินาที ใช้พลังงาน 50 (2 คอร์)', 'Warp for 3 seconds; costs 50 energy (2 cores)'],
  ['Esc / PAUSE', 'พักเกมเพื่ออ่านความรู้ · Esc อีกครั้งเพื่อเล่นต่อ', 'Pause to read facts; Esc again to resume'],
  ['Enter / Space', 'เริ่มจากหน้าเมนู หรือเล่นใหม่หลังจบรอบ', 'Launch from the menu or retry after a run'],
  ['Touch', 'แตะฝั่งซ้ายเพื่อเปิดจอย โยกค้างเพื่อเคลื่อนยาน ปล่อยเพื่อหยุด · อีกนิ้วกด FIRE ค้างหรือแตะ WARP · แนะนำแนวนอน', 'Touch the left half for a floating stick; hold off-center to fly, release to stop · Hold FIRE or tap WARP with another finger · Landscape recommended'],
] as const;

// Only authored UI markup is used here; no player or remote content is interpreted as HTML.
const copy: readonly [string, string, string][] = [
  ['#rotate-hint', 'แนะนำแนวนอน · แตะฝั่งซ้ายแล้วโยกจอย อีกนิ้วกด FIRE ค้าง', 'Landscape recommended · Touch the left half to steer; hold FIRE with another finger'],
  ['.top-status', '● ระบบการบินพร้อมใช้งาน / เขต 07', '● FLIGHT SYSTEMS ONLINE / SECTOR 07'],
  ['.volume-control > span', 'ระดับเสียง', 'VOLUME'],
  ['.hero-copy > .eyebrow', '✦ สำรวจอวกาศไร้จุดสิ้นสุด · V.01', '✦ ENDLESS SPACE FLIGHT · V.01'],
  ['h1', 'สู่ขอบฟ้า<br /><span>จักรวาล</span>', 'BEYOND<br />THE <span>EDGE.</span>'],
  ['.hero-description', 'จากโลกสีฟ้าสู่แอนโดรเมดา<br />สำรวจจักรวาล เรียนรู้ระหว่างทาง ไปให้ไกลกว่าเดิม', 'From the pale blue dot to Andromeda.<br />Explore the cosmos. Learn along the way. Go further.'],
  ['#launch', '↗ เริ่มเดินทาง <span class="button-arrow">→</span>', '↗ LAUNCH <span class="button-arrow">→</span>'],
  ['.hero-copy > .launch-caption', '<kbd>ENTER</kbd> / <kbd>SPACE</kbd> เริ่มบิน', '<kbd>ENTER</kbd> / <kbd>SPACE</kbd> TO LAUNCH'],
  ['.personal-best .micro-label', 'คะแนนสูงสุด · กติกา V2', 'PERSONAL BEST · FLIGHT V2'],
  ['.best-unit', 'คะแนน', 'PTS'],
  ['.ship-label', '● อินเตอร์เซปเตอร์ / VX–01<small>ยานเบา · พร้อมสำรวจอวกาศ</small>', '● INTERCEPTOR / VX–01<small>LIGHT CLASS · DEEP SPACE READY</small>'],
  ['.orbit-label', 'กำลังเครื่องยนต์ <span>100%</span><i></i>', 'ENGINE OUTPUT <span>100%</span><i></i>'],
  ['.briefing-heading', '<span>เตรียมพร้อมก่อนบิน</span><span>03 แนวทาง ↙</span>', '<span>FLIGHT BRIEFING</span><span>03 DIRECTIVES ↙</span>'],
  ['.briefing-item:nth-child(1) h2', 'ควบคุมยาน', 'TAKE CONTROL'],
  ['.briefing-item:nth-child(1) p', '<kbd>WASD</kbd> / ลูกศร · เลื่อนเมาส์ · จอสัมผัสแตะฝั่งซ้ายแล้วโยกจอยค้าง ปล่อยเพื่อหยุด', '<kbd>WASD</kbd> / arrows · Move mouse · Touch the left half and hold the stick to steer; release to stop'],
  ['.briefing-item:nth-child(2) h2', 'หาเส้นทางของคุณ', 'FIND YOUR FLOW'],
  ['.briefing-item:nth-child(2) p', 'ต่อคอมโบภายใน 5 วินาที · บินเฉียดคอร์เพื่อให้แม่เหล็กอ่อน ๆ ดูดเข้าหายาน ได้ +25 พลังงาน · ยังต้องหลบสิ่งกีดขวาง', 'Chain actions within 5s · Fly near cores for a gentle magnetic pull and +25 energy · Keep dodging obstacles'],
  ['.briefing-item:nth-child(3) h2', 'ยิงและหลบหนี', 'FIRE & ESCAPE'],
  ['.briefing-item:nth-child(3) p', 'กด Space / FIRE ค้าง · เอเลี่ยนยิงรัว กระจาย 3 ทิศ และกวาดยิง · ยิงสวน 4 นัด +300 · คลิกขวา / WARP เพื่อหนี', 'Hold Space / FIRE · Raiders unleash bursts, 3-way spreads & sweeps · Hit 4 times for +300 · Right click / WARP to escape'],
  ['.score-panel > .micro-label', 'คะแนนภารกิจ', 'MISSION SCORE'],
  ['.flight-stats > div:nth-child(1) > .micro-label', 'คะแนนสูงสุด', 'BEST SCORE'],
  ['.flight-stats > div:nth-child(2) > .micro-label', 'ความเร็ววาร์ป', 'WARP VELOCITY'],
  ['.flight-stats > div:nth-child(3) > .micro-label', 'ระยะเดินทาง', 'JOURNEY DISTANCE'],
  ['#pause-button', 'Ⅱ พักเกม <kbd>ESC</kbd>', 'Ⅱ PAUSE <kbd>ESC</kbd>'],
  ['.energy-heading > span', 'พลังงานวาร์ป', 'WARP ENERGY'],
  ['#spawn-button', 'ยิงค้าง · FIRE', 'HOLD FIRE'],
  ['.ability-panel > small', 'WARP 3 วินาที / 2.5× · ใช้ 50 พลังงาน<br />คอร์ +25 พลังงาน · กด SPACE / FIRE ค้างเพื่อยิง', 'WARP 3s / 2.5× · COST 50 ENERGY<br />ENERGY CORE +25 · HOLD SPACE / FIRE TO FIRE'],
  ['#read-fact', 'พักอ่านความรู้ <kbd>ESC</kbd>', 'Pause to read <kbd>ESC</kbd>'],
  ['.combo-panel > .micro-label', 'คอมโบทักษะ · 5 วินาที', 'SKILL CHAIN · 5s'],
  ['.combo-panel > small', 'คอร์ · เคลียร์ · หลบเฉียด', 'Cores · Clear targets · Near misses'],
  ['#visitor-warning > small', 'หลบชุดกระสุน · กด FIRE / Space ค้างยิงสวน +300 · WARP หนีได้', 'Dodge bursts · Hold FIRE / Space to return fire +300 · WARP to escape'],
  ['.flight-bottom > span:nth-child(1)', '● กำลังบิน', '● LIVE FLIGHT'],
  ['.flight-bottom > span:nth-child(2)', 'ความคงทน 0 = จบรอบ · เก็บพลังงาน', 'HULL 0 = FLIGHT OVER · COLLECT ENERGY'],
  ['#game-over .eyebrow', '✦ บันทึกการบิน / คะแนน V2', '✦ FLIGHT RECORDER / SCORE V2'],
  ['#over-title', 'สิ้นสุด<br /><span>การเดินทาง</span>', 'END OF<br /><span>TRANSMISSION.</span>'],
  ['#new-record', 'สถิติใหม่ของคุณ ↗', 'NEW PERSONAL BEST ↗'],
  ['.final-stats > div:nth-child(1) > span', 'คะแนนรอบนี้', 'FINAL SCORE'],
  ['.final-stats > div:nth-child(2) > span', 'ระยะทาง', 'DISTANCE'],
  ['.final-stats > div:nth-child(3) > span', 'คะแนนสูงสุด · V2', 'BEST SCORE · V2'],
  ['.run-summary > div:nth-child(1) dt', 'เวลารอด', 'Survival time'],
  ['.run-summary > div:nth-child(2) dt', 'คอมโบสูงสุด', 'Best chain'],
  ['.run-summary > div:nth-child(3) dt', 'เป้าหมายที่เคลียร์', 'Targets cleared'],
  ['.run-summary > div:nth-child(4) dt', 'ผ่านสมบูรณ์ / สนาม', 'Perfect / Fields'],
  ['.run-summary > div:nth-child(5) dt', 'หลบเฉียด', 'Near misses'],
  ['.run-summary > div:nth-child(6) dt', 'โบนัสคอมโบ', 'Combo bonus'],
  ['#retry', 'บินอีกครั้ง <span class="button-arrow">↗</span>', 'RETRY FLIGHT <span class="button-arrow">↗</span>'],
  ['#game-over .launch-caption', '<kbd>SPACE</kbd> หรือ <kbd>ENTER</kbd> เพื่อเริ่มใหม่', '<kbd>SPACE</kbd> OR <kbd>ENTER</kbd> TO REDEPLOY'],
  ['#pause-screen .eyebrow', 'หยุดการเดินทางชั่วคราว', 'NAVIGATION ON HOLD'],
  ['#pause-title', 'พัก<span>การบิน</span>', 'FLIGHT <span>PAUSED.</span>'],
  ['#pause-screen .over-card > p:first-of-type', 'หยุดเวลาไว้แล้ว · อ่านได้โดยไม่ต้องหลบสิ่งกีดขวาง', 'Time is paused · Read without dodging obstacles'],
  ['.reading-card > small, [data-reading-disclaimer]', 'ภาพและเส้นทางเป็นการจำลองเชิงศิลป์ ไม่ใช่มาตราส่วนจริง', 'Artistic scenes and cinematic route; not to scale'],
  ['#continue', 'เล่นต่อ <span class="button-arrow">→</span>', 'CONTINUE <span class="button-arrow">→</span>'],
  ['#exit-flight', 'กลับหน้าเริ่มต้น', 'EXIT TO MENU'],
  ['.pause-note', 'ออกเพื่อจบรอบปัจจุบันและกลับหน้าเริ่มต้น · เก็บคะแนนสูงสุดไว้', 'End this run and return to the menu · Your best score is saved'],
  ['#pause-screen .launch-caption', '<kbd>ESC</kbd> เพื่อเล่นต่อ', '<kbd>ESC</kbd> TO CONTINUE'],
  ['.footer > span:first-child', 'หน่วยสำรวจอวกาศ / ก่อตั้ง 2086', 'DEEP SPACE DIVISION / EST. 2086'],
  ['.footer-center', 'ไม่สิ้นสุดการค้นพบ', 'NO DESTINATION. JUST DISTANCE.'],
  ['.footer-right', '● ทุกระบบพร้อมใช้งาน', '● ALL SYSTEMS NOMINAL'],
];

const labels: readonly [string, string, string][] = [
  ['#viewport', 'เกมบินสำรวจอวกาศสามมิติ', '3D space flight game'],
  ['.brand', 'หน้าเริ่มต้น Voidrunner', 'Voidrunner home'],
  ['#volume', 'ระดับเสียง', 'Sound volume'],
  ['#hud', 'ข้อมูลการบิน', 'Flight telemetry'],
  ['#pause-button', 'พักเกม', 'Pause game'],
  ['#spawn-button', 'กดค้างเพื่อยิง หรือกด Space ค้าง', 'Hold to fire, or hold Space'],
  ['#hull-meter', 'ความคงทนของยาน', 'Ship hull integrity'],
  ['#energy-meter', 'พลังงานวาร์ป', 'Warp energy'],
  ['#zone-progress', 'ความคืบหน้าด่านปัจจุบัน', 'Progress through current region'],
  ['#combo-time', 'เวลาต่อคอมโบที่เหลือ', 'Time remaining to continue chain'],
  ['.reading-card', 'ความรู้เกี่ยวกับบริเวณปัจจุบัน', 'Facts about the current region'],
];

export function applyLanguage(language: Language): void {
  document.documentElement.lang = language;
  document.title = language === 'th' ? 'VOIDRUNNER — สู่ขอบฟ้าจักรวาล' : 'VOIDRUNNER — Beyond the edge';
  for (const [selector, th, en] of copy) {
    const target = document.documentElement.classList.contains('single-screen')
      ? selector.replace(/\.briefing-item:nth-child\((\d)\)/, '.briefing-item[data-directive="$1"]')
      : selector;
    document.querySelectorAll(target).forEach(node => { node.innerHTML = language === 'th' ? th : en; });
  }
  for (const [selector, th, en] of labels) {
    document.querySelectorAll(selector).forEach(node => node.setAttribute('aria-label', language === 'th' ? th : en));
  }
  const hullLabel = document.querySelector('label[for="hull-meter"]');
  if (hullLabel?.firstChild?.nodeType === Node.TEXT_NODE) hullLabel.firstChild.textContent = language === 'th' ? 'ความคงทน ' : 'HULL ';
  document.querySelectorAll<HTMLButtonElement>('[data-language-option]').forEach(button => {
    const active = button.dataset.languageOption === language;
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', language === 'th'
      ? active ? 'ภาษาไทยที่เลือกอยู่' : 'เปลี่ยนเป็นภาษาอังกฤษ'
      : active ? 'English selected' : 'Switch to Thai');
  });
  document.querySelectorAll('[data-language-label]').forEach(node => { node.textContent = language === 'th' ? 'ภาษา' : 'Language'; });
  document.querySelectorAll('[data-controls-title]').forEach(node => { node.textContent = language === 'th' ? 'วิธีควบคุม · ปุ่มทั้งหมด' : 'Controls · All keys'; });
  document.querySelectorAll('[data-controls-content]').forEach(node => {
    node.innerHTML = `<dl>${controls.map(([key, th, en]) => `<div><dt><kbd>${key}</kbd></dt><dd>${language === 'th' ? th : en}</dd></div>`).join('')}</dl>`;
  });
}

const statusTranslations: Record<string, string> = {
  'หลบกระสุนที่ยังเหลือ': 'Dodge remaining projectiles',
  'เอเลี่ยนจู่โจมกำลังเข้ามา': 'Alien raider approaching',
  'เอเลี่ยนจู่โจมกำลังพุ่งเข้ามา!': 'Aggressive alien raider closing in!',
  'เอเลี่ยนกำลังถอย': 'Alien departing',
  'กำลังล็อกแนวยิง · หลบออกจากเส้นเตือน': 'Locking aim · Move away from the warning line',
  'กำลังล็อกแนวยิง · หลบออกจากเส้นเตือน!': 'Locking aim · Evade the warning line!',
  'ล็อกเป้าพลาสม่า 3 ทิศ · หลบให้พ้นรัศมี!': '3-way plasma spread locked · Dodge clear!',
  'เตรียมกวาดยิงขวาง · เคลื่อนที่ขึ้นลงหรือสวนทาง!': 'Sweeping barrage incoming · Weave vertically or counter!',
  'ยิงรัว 6 นัด · หลบด้านข้าง': '6-shot burst · Dodge sideways',
  'ยิงรัว 8 นัด · หลบด้านข้าง!': '8-shot rapid burst · Dodge sideways!',
  'ระดมยิงกระจาย 3 ชุด · หลบต่อเนื่อง!': 'Triple spread volley · Keep dodging!',
  'กวาดยิง 7 นัด · หลบออกจากแนว!': '7-shot sweep · Stay out of the beam!',
  'พักยิง · เล็งแล้วยิงสวนได้!': 'Reloading · Aim and return fire!',
  'พักยิงสั้น ๆ · เล็งแล้วยิงสวน!': 'Brief reload · Aim and return fire!',
  'หินกระจายหลายระดับ · อ่านช่องว่างใหม่': 'Scattered rocks · Watch for new gaps',
  'ช่องเลี้ยวไม่เป็นจังหวะ · ตามคอร์': 'Irregular turns · Follow the cores',
  'กลุ่มน้ำแข็งเยื้องแนว · ดูช่องผ่าน': 'Staggered ice · Watch the openings',
  'กลุ่มน้ำแข็งและผลึกอวกาศเยื้องแนว · ดูช่องผ่าน': 'Staggered ice & cosmic crystals · Watch the openings',
  'ดาวหางต่างระยะ · หางไม่ทำความเสียหาย': 'Staggered comets · Tails do not cause damage',
  'ดาวหางและอุกกาบาตร้อนต่างระยะ · หางไม่ทำความเสียหาย': 'Staggered comets & meteoroids · Tails do not cause damage',
  'ซากยานกระจายไม่เป็นแถว · ยิงหรือหลบ': 'Scattered debris · Clear or dodge',
  'แถบอุกกาบาตโลหะชนิด M และอุกกาบาตลุกไหม้ · หลบหรือยิง': 'M-type iron asteroids & ablating meteoroids · Dodge or fire',
  'วงแหวนสถานีชำรุดและทุ่นเตือนโคจร · เฝ้าระวังเศษซาก': 'Broken station rings & orbital beacons · Watch for debris',
  'ดาวเทียมปลดระวาง · ชิ้นส่วนจรวด · เศษชนและระเบิด · อุปกรณ์หลุดมือ · เศษเล็กความเร็วสูง': 'Retired satellites · rocket stages · collision fragments · lost astronaut gear · tiny high-speed debris',
};
const fieldNames: Record<string, string> = {
  'ROCK CLUSTERS': 'กลุ่มหิน', 'SLALOM BELT': 'แถบทางคดเคี้ยว', 'ICE WAVES': 'คลื่นน้ำแข็ง',
  'COMET FAN': 'แนวดาวหาง', 'SALVAGE FIELD': 'สนามซากอวกาศ',
  'IRON BELT': 'แถบอุกกาบาตโลหะ', 'KESSLER DEBRIS': 'ซากเคสเลอร์', 'ORBITAL DEBRIS': 'เศษซากวงโคจร',
};
export function localizeStatus(text: string, language: Language): string {
  return language === 'en' ? statusTranslations[text] ?? text : fieldNames[text] ?? text;
}
