import { controls, type Language } from './Localization';
import { textPages } from './TextPages';
import { requestLandscape } from './Landscape';

type Label = readonly [string, string];
interface PageTab { label: Label; panel: HTMLElement; button: HTMLButtonElement }
interface Screen { root: HTMLElement; tabs: PageTab[]; selected: number }
const node = (selector: string): HTMLElement => {
  const result = document.querySelector<HTMLElement>(selector);
  if (!result) throw new Error(`Missing screen content: ${selector}`);
  return result;
};

/** Moves existing controls, preserving their IDs and listeners, into viewport-sized pages. */
export class ScreenPages {
  private language: Language = 'th';
  private readonly screens: Screen[] = [];
  private readonly events = new AbortController();
  private readonly guideBodies: HTMLElement[] = [];
  private readonly guidePositions: number[] = [];
  private readonly guideCounters: HTMLElement[] = [];
  private readonly reading = node('#reading-fact');
  private readonly reader = document.createElement('div');
  private readonly readerText = document.createElement('p');
  private readonly readerCounter = document.createElement('span');
  private readonly readerPrevious = document.createElement('button');
  private readonly readerNext = document.createElement('button');
  private readonly readerObserver: MutationObserver;
  private readonly resizeObserver: ResizeObserver;
  private readingPages: string[] = [];
  private readingPage = 0;
  private readonly labels = new Map<HTMLElement, Label>();
  private readonly cover = document.createElement('section');

  constructor() {
    this.buildMenu();
    this.buildPause();
    this.buildResults();
    this.readerObserver = new MutationObserver(() => { this.readingPage = 0; this.paginateReading(); });
    this.readerObserver.observe(this.reading, { childList: true, characterData: true, subtree: true });
    this.resizeObserver = new ResizeObserver(() => this.paginateReading());
    this.resizeObserver.observe(this.reader);
    document.documentElement.classList.add('single-screen');
  }

  private text(label: Label): string { return label[this.language === 'th' ? 0 : 1]; }

  private button(label: Label, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    this.labels.set(button, label);
    button.textContent = this.text(label);
    button.addEventListener('click', action, { signal: this.events.signal });
    return button;
  }

  private screen(id: string, title: HTMLElement, actions: HTMLElement[]): Screen {
    const root = node(`#${id}`);
    const header = document.createElement('header');
    header.className = 'page-heading';
    header.append(title);
    const tabs = document.createElement('div');
    tabs.className = 'page-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', id);
    const body = document.createElement('div');
    body.className = 'page-body';
    const footer = document.createElement('div');
    footer.className = 'page-actions';
    footer.append(...actions);
    root.replaceChildren(header, tabs, body, footer);
    root.classList.add('paged-screen');
    const screen: Screen = { root, tabs: [], selected: 0 };
    this.screens.push(screen);
    return screen;
  }

  private tab(screen: Screen, label: Label, content: HTMLElement[]): HTMLElement {
    const index = screen.tabs.length;
    const panel = document.createElement('section');
    panel.className = 'page-panel';
    panel.id = `${screen.root.id}-page-${index}`;
    panel.setAttribute('role', 'tabpanel');
    panel.tabIndex = 0;
    panel.append(...content);
    const button = this.button(label, () => this.select(screen, index));
    button.id = `${panel.id}-tab`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', panel.id);
    panel.setAttribute('aria-labelledby', button.id);
    button.addEventListener('keydown', event => {
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % screen.tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + screen.tabs.length - 1) % screen.tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = screen.tabs.length - 1;
      else return;
      event.preventDefault();
      event.stopPropagation();
      this.select(screen, next);
      screen.tabs[next]!.button.focus();
    }, { signal: this.events.signal });
    screen.tabs.push({ label, panel, button });
    screen.root.querySelector('.page-tabs')!.append(button);
    screen.root.querySelector('.page-body')!.append(panel);
    this.select(screen, 0);
    return panel;
  }

  private select(screen: Screen, index: number): void {
    screen.selected = index;
    screen.tabs.forEach((tab, i) => {
      tab.panel.hidden = i !== index;
      tab.button.tabIndex = i === index ? 0 : -1;
      tab.button.setAttribute('aria-selected', String(i === index));
    });
    if (screen.root.id === 'pause-screen') this.paginateReading();
  }

  show(id: string, index = 0): void {
    const screen = this.screens.find(screen => screen.root.id === id);
    if (screen) this.select(screen, index);
  }

  private guide(): HTMLElement {
    const root = document.createElement('div');
    root.className = 'paged-guide';
    const body = document.createElement('div');
    body.className = 'guide-body';
    const counter = document.createElement('span');
    const index = this.guideBodies.length;
    this.guideBodies.push(body);
    this.guideCounters.push(counter);
    this.guidePositions.push(0);
    const navigation = document.createElement('div');
    navigation.className = 'page-navigation';
    const step = (direction: number) => {
      this.guidePositions[index] = (this.guidePositions[index]! + direction + controls.length) % controls.length;
      this.renderGuides();
    };
    navigation.append(this.button(['← ก่อนหน้า', '← Previous'], () => step(-1)), counter, this.button(['ถัดไป →', 'Next →'], () => step(1)));
    root.append(body, navigation);
    return root;
  }

  enterMenu(): boolean {
    if (this.cover.hidden) return false;
    void requestLandscape();
    this.cover.hidden = true;
    node('#menu').hidden = false;
    this.show('menu');
    node('#launch').focus({ preventScroll: true });
    return true;
  }

  private buildCover(title: HTMLElement): void {
    this.cover.id = 'cover-screen';
    title.id = 'cover-title';
    this.cover.setAttribute('aria-labelledby', title.id);
    const copy = document.createElement('div');
    copy.className = 'cover-copy';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'cover-eyebrow';
    eyebrow.textContent = 'VOIDRUNNER · DEEP SPACE FLIGHT';
    const description = document.createElement('p');
    description.className = 'cover-description';
    this.labels.set(description, ['จากโลกสีฟ้าสู่แอนโดรเมดา\nสำรวจจักรวาล แล้วไปให้ไกลกว่าเดิม', 'From the pale blue dot to Andromeda.\nExplore the cosmos. Go further.']);
    const enter = this.button(['เข้าสู่เกม →', 'ENTER GAME →'], () => { this.enterMenu(); });
    enter.id = 'enter-menu';
    enter.className = 'primary-button';
    const shipLabel = document.createElement('span');
    shipLabel.className = 'cover-ship-label';
    shipLabel.textContent = 'INTERCEPTOR / VX–01';
    shipLabel.setAttribute('aria-hidden', 'true');
    copy.append(eyebrow, title, description, enter);
    this.cover.append(copy, shipLabel);
    node('#app').append(this.cover);
    node('#menu').hidden = true;
  }

  private buildMenu(): void {
    const coverTitle = node('h1');
    const title = document.createElement('h2');
    title.textContent = 'VOIDRUNNER';
    const player = node('#player-panel');
    const country = node('#country-hint');
    const status = node('#cloud-status');
    const total = node('#total-plays');
    const pending = node('#retry-save').parentElement!;
    const leaderboard = node('#show-leaderboard');
    const best = node('.personal-best');
    const description = node('.hero-description');
    const briefing = node('.briefing');
    const screen = this.screen('menu', title, [node('#launch'), leaderboard]);
    const back = this.button(['← หน้าปก', '← Cover'], () => {
      if (node('#player-panel').inert) return;
      node('#menu').hidden = true;
      this.cover.hidden = false;
      node('#enter-menu').focus({ preventScroll: true });
    });
    back.id = 'back-to-cover';
    screen.root.querySelector('.page-actions')!.prepend(back);
    this.buildCover(coverTitle);
    const home = this.tab(screen, ['เริ่มบิน', 'Launch'], [player, best]);
    home.classList.add('launch-page');
    const profile = this.tab(screen, ['ผู้เล่น', 'Player'], [country, status, total, pending]);
    profile.classList.add('profile-page');
    this.tab(screen, ['วิธีเล่น', 'Controls'], [this.guide()]);
    // Keep the authored directives accessible as separate cards, not a scrolling list.
    const intro = document.createElement('div');
    intro.className = 'intro-pages';
    const cards = [description, ...briefing.querySelectorAll<HTMLElement>('.briefing-item')];
    cards.slice(1).forEach((card, i) => { card.dataset.directive = String(i + 1); });
    const navigation = document.createElement('div');
    navigation.className = 'page-navigation';
    const counter = document.createElement('span');
    let selected = 0;
    const update = () => { cards.forEach((card, i) => { card.hidden = i !== selected; }); counter.textContent = `${selected + 1} / ${cards.length}`; };
    navigation.append(this.button(['← ก่อนหน้า', '← Previous'], () => { selected = (selected + cards.length - 1) % cards.length; update(); }), counter, this.button(['ถัดไป →', 'Next →'], () => { selected = (selected + 1) % cards.length; update(); }));
    intro.append(...cards, navigation);
    update();
    this.tab(screen, ['ภารกิจ', 'Mission'], [intro]);
  }

  private buildPause(): void {
    const title = node('#pause-title');
    const tools = node('.pause-tools .language-control');
    const note = node('.pause-note');
    const reading = node('.reading-card');
    const region = node('#reading-region');
    const readingTitle = node('#reading-title');
    const disclaimer = node('.reading-card > small');
    disclaimer.dataset.readingDisclaimer = '';
    const screen = this.screen('pause-screen', title, [node('#continue'), node('#exit-flight')]);
    this.tab(screen, ['พักเกม', 'Paused'], [tools, note]);
    const atlas = this.tab(screen, ['ความรู้', 'Atlas'], [reading]);
    atlas.classList.add('atlas-page');
    this.reader.className = 'reader-page';
    this.readerText.className = 'reader-text';
    this.reader.append(this.readerText);
    const navigation = document.createElement('div');
    navigation.className = 'page-navigation';
    this.readerPrevious.type = this.readerNext.type = 'button';
    this.labels.set(this.readerPrevious, ['← ก่อนหน้า', '← Previous']);
    this.labels.set(this.readerNext, ['ถัดไป →', 'Next →']);
    this.readerPrevious.addEventListener('click', () => { this.readingPage = Math.max(0, this.readingPage - 1); this.renderReading(); }, { signal: this.events.signal });
    this.readerNext.addEventListener('click', () => { this.readingPage = Math.min(this.readingPages.length - 1, this.readingPage + 1); this.renderReading(); }, { signal: this.events.signal });
    navigation.append(this.readerPrevious, this.readerCounter, this.readerNext);
    this.reading.hidden = true;
    reading.replaceChildren(region, readingTitle, this.reading, this.reader, navigation);
    this.tab(screen, ['วิธีเล่น', 'Controls'], [this.guide()]);
    this.tab(screen, ['เกี่ยวกับ', 'About'], [disclaimer]);
  }

  private buildResults(): void {
    const title = node('#over-title');
    const stats = node('.final-stats');
    const record = node('#new-record');
    const cause = node('#final-cause');
    const summary = node('.run-summary');
    const tip = node('#final-tip');
    const cloud = node('.result-cloud');
    const screen = this.screen('game-over', title, [node('#retry')]);
    this.tab(screen, ['คะแนน', 'Score'], [record, stats]);
    this.tab(screen, ['สถิติ', 'Stats'], [summary]);
    this.tab(screen, ['คำแนะนำ', 'Tips'], [cause, tip]);
    this.tab(screen, ['บันทึกผล', 'Save'], [cloud]);
  }

  setLanguage(language: Language): void {
    this.language = language;
    for (const [element, label] of this.labels) element.textContent = this.text(label);
    this.renderGuides();
    this.paginateReading();
  }

  private renderGuides(): void {
    this.guideBodies.forEach((body, i) => {
      const index = this.guidePositions[i]!;
      const [key, th, en] = controls[index]!;
      const title = document.createElement('h3');
      title.textContent = key;
      const text = document.createElement('p');
      text.textContent = this.language === 'th' ? th : en;
      body.replaceChildren(title, text);
      this.guideCounters[i]!.textContent = `${index + 1} / ${controls.length}`;
    });
  }

  private paginateReading(): void {
    if (this.reader.clientHeight === 0 || this.reader.clientWidth === 0) return;
    const text = this.reading.textContent ?? '';
    this.readingPages = textPages(text, candidate => {
      this.readerText.textContent = candidate;
      return this.readerText.scrollHeight <= this.reader.clientHeight;
    });
    this.readingPage = Math.min(this.readingPage, this.readingPages.length - 1);
    this.renderReading();
  }

  private renderReading(): void {
    this.readerText.textContent = this.readingPages[this.readingPage] ?? '';
    this.readerCounter.textContent = `${this.readingPage + 1} / ${Math.max(1, this.readingPages.length)}`;
    this.readerPrevious.disabled = this.readingPage <= 0;
    this.readerNext.disabled = this.readingPage >= this.readingPages.length - 1;
  }

  dispose(): void {
    this.events.abort();
    this.readerObserver.disconnect();
    this.resizeObserver.disconnect();
  }
}
