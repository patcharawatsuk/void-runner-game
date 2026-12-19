import type { CloudScores, CloudStatus, LeaderboardEntry } from './CloudScores';
import type { Language } from './Localization';

const messages: Record<CloudStatus, [string, string]> = {
  unconfigured: ['ยังไม่ได้ตั้งค่า Supabase · คะแนนเก็บเฉพาะเครื่อง และไม่นับในยอดออนไลน์', 'Supabase not configured · Scores stay local; plays are not counted online'],
  loading: ['กำลังโหลดคะแนนและจำนวนครั้ง…', 'Loading scores and play count…'],
  ready: ['ไม่ต้องล็อกอิน · ชื่อ ประเทศ และคะแนนจะแสดงต่อสาธารณะ', 'No sign-in · Your name, country and score will be public'],
  starting: ['กำลังเริ่มรอบออนไลน์…', 'Starting an online run…'],
  saving: ['กำลังบันทึกคะแนนและนับรอบ…', 'Saving score and counting this run…'],
  saved: ['บันทึกคะแนนแล้ว · นับรอบนี้ 1 ครั้ง', 'Score saved · This run counted once'],
  offline: ['เชื่อมต่อไม่ได้ · รอบฝึกไม่บันทึกคะแนนหรือเพิ่มยอดออนไลน์', 'Connection unavailable · Practice runs do not update online scores or play count'],
  rejected: ['ยังบันทึกไม่ได้ · กดส่งอีกครั้ง หรือทิ้งผลรอบนี้ก่อนเริ่มรอบใหม่', 'Result not saved · Retry sending, or discard it before a new run'],
};
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class LeaderboardPanel {
  private language: Language = 'th';
  private readonly events = new AbortController();
  private readonly unsubscribe: () => void;
  private readonly cloud: CloudScores;
  private entries: LeaderboardEntry[] = [];
  private totalPlayers = 0;
  private offset = 0;
  private request = 0;
  private loading = false;
  private failed = false;

  constructor(cloud: CloudScores) {
    this.cloud = cloud;
    el<HTMLInputElement>('player-name').value = cloud.player?.name ?? '';
    const options = { signal: this.events.signal };
    el('show-leaderboard').addEventListener('click', () => { this.offset = 0; el<HTMLDialogElement>('leaderboard').showModal(); void this.load(); void this.cloud.loadBest(); }, options);
    el('close-leaderboard').addEventListener('click', () => el<HTMLDialogElement>('leaderboard').close(), options);
    el('leaderboard-prev').addEventListener('click', () => { this.offset = Math.max(0, this.offset - 20); void this.load(); }, options);
    el('leaderboard-next').addEventListener('click', () => { this.offset += 20; void this.load(); }, options);
    el('leaderboard-refresh').addEventListener('click', () => { void this.load(); }, options);
    el('leaderboard').addEventListener('close', () => { this.request++; this.loading = false; el('show-leaderboard').focus(); }, options);
    el('leaderboard').addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); el<HTMLDialogElement>('leaderboard').close(); }
    }, options);
    for (const id of ['retry-save', 'result-retry-save']) el(id).addEventListener('click', () => { void cloud.retrySave(); }, options);
    for (const id of ['discard-result', 'result-discard']) el(id).addEventListener('click', () => cloud.discardPending(), options);
    this.unsubscribe = cloud.subscribe(() => this.render());
  }

  prepareRun(): boolean {
    const input = el<HTMLInputElement>('player-name');
    if (!input.reportValidity()) { input.scrollIntoView({ block: 'center' }); return false; }
    if (!this.cloud.setName(input.value)) {
      if (!this.cloud.client) return true;
      el('cloud-status').textContent = this.text('ต้องอนุญาตพื้นที่จัดเก็บในเบราว์เซอร์และใช้ชื่อ 1–24 ตัวอักษร', 'Allow browser storage and use a name of 1–24 characters');
      input.focus(); return false;
    }
    return true;
  }

  setLanguage(language: Language): void { this.language = language; this.render(); this.renderRows(); }
  private text(th: string, en: string): string { return this.language === 'th' ? th : en; }

  private countryHint(): string {
    const country = this.cloud.player?.country ?? 'ZZ';
    if (this.cloud.countryDetecting) {
      return this.text(`ประเทศ: กำลังตรวจสอบจาก IP… (ค่าสำรอง: ${country})`, `Country: Detecting from IP… (fallback: ${country})`);
    }
    switch (this.cloud.countrySource) {
      case 'ip':
        return this.text(`ประเทศจาก IP: ${country} · อาจต่างหากใช้ VPN หรือ proxy`, `Country from IP: ${country} · May differ if using a VPN or proxy`);
      case 'timezone':
        return this.text(`ประเทศจากเขตเวลา: ${country} · ค่าสำรองเมื่อตรวจจาก IP ไม่ได้`, `Country from timezone: ${country} · Fallback when IP lookup is unavailable`);
      case 'locale':
        return this.text(`ประเทศจากภาษาเบราว์เซอร์: ${country} · ค่าสำรองเมื่อตรวจจาก IP ไม่ได้`, `Country from browser locale: ${country} · Fallback when IP lookup is unavailable`);
      default:
        return this.text('ประเทศ: ไม่ทราบ (ZZ)', 'Country: Unknown (ZZ)');
    }
  }

  render(): void {
    el('player-title').textContent = this.text('ชื่อผู้เล่น · ไม่ต้องล็อกอิน', 'PLAYER NAME · NO SIGN-IN');
    el('name-label').textContent = this.text('ชื่อที่แสดงบนอันดับ (1–24 ตัวอักษร)', 'Public display name (1–24 characters)');
    el('country-hint').textContent = this.countryHint();
    const status = this.text(...messages[this.cloud.status]);
    el('cloud-status').textContent = status; el('result-cloud-status').textContent = status;
    el('total-plays').textContent = `${this.text('จำนวนรอบที่เล่นรวม', 'TOTAL COMPLETED PLAYS')}: ${this.cloud.totalPlays?.toLocaleString(this.language) ?? '—'}`;
    el('show-leaderboard').textContent = this.text('ดูอันดับผู้เล่นทั้งหมด', 'View all player scores');
    el('leaderboard-title').textContent = this.text('อันดับคะแนนสูงสุด', 'LEADERBOARD');
    el('leaderboard-note').textContent = this.text('เรียงคะแนนสูงสุดก่อน · ชื่อซ้ำได้ · ประเทศตรวจจาก IP (สำรองเขตเวลา/ภาษา)', 'Highest scores first · Names may repeat · Country detected from IP (timezone/locale fallback)');
    el('close-leaderboard').textContent = this.text('ปิด', 'Close');
    el('leaderboard-prev').textContent = this.text('ก่อนหน้า', 'Previous');
    el('leaderboard-next').textContent = this.text('ถัดไป', 'Next');
    el('leaderboard-refresh').textContent = this.text('โหลดใหม่', 'Refresh');
    ['อันดับ', 'ชื่อ', 'คะแนนสูงสุด', 'ประเทศ', 'เล่นล่าสุด'].forEach((label, index) => {
      const header = el('leaderboard').querySelectorAll('th')[index];
      if (header) header.textContent = this.text(label, ['Rank', 'Name', 'Best score', 'Country', 'Last played'][index]!);
    });
    el<HTMLButtonElement>('show-leaderboard').disabled = !this.cloud.client;
    for (const id of ['retry-save', 'result-retry-save']) { el(id).hidden = !this.cloud.hasPending; el(id).textContent = this.text('ส่งผลอีกครั้ง', 'Retry save'); el<HTMLButtonElement>(id).disabled = this.cloud.busy; }
    for (const id of ['discard-result', 'result-discard']) { el(id).hidden = !this.cloud.hasPending; el(id).textContent = this.text('ทิ้งผลที่ค้าง (ไม่ส่งซ้ำ)', 'Discard pending result (do not retry)'); el<HTMLButtonElement>(id).disabled = this.cloud.busy; }
    this.renderBoardStatus();
  }

  private async load(): Promise<void> {
    const request = ++this.request;
    this.loading = true; this.failed = false;
    el('leaderboard-highlights').hidden = true;
    el('leaderboard-rows').replaceChildren();
    this.renderBoardStatus();
    try {
      const result = await this.cloud.leaderboard(this.offset);
      if (request !== this.request) return;
      this.entries = result.entries; this.totalPlayers = result.totalPlayers;
    } catch { if (request === this.request) { this.failed = true; this.entries = []; } }
    finally { if (request === this.request) { this.loading = false; this.renderRows(); this.renderBoardStatus(); } }
  }

  private renderBoardStatus(): void {
    el('leaderboard-status').textContent = this.loading ? this.text('กำลังโหลด…', 'Loading…') : this.failed ? this.text('โหลดไม่ได้ โปรดลองใหม่', 'Unable to load. Please retry') : this.totalPlayers === 0 ? this.text('ยังไม่มีคะแนนที่บันทึก', 'No completed scores yet') : `${this.offset + 1}–${this.offset + this.entries.length} / ${this.totalPlayers}`;
    el<HTMLButtonElement>('leaderboard-prev').disabled = this.loading || this.offset === 0;
    el<HTMLButtonElement>('leaderboard-next').disabled = this.loading || this.offset + 20 >= this.totalPlayers;
    el<HTMLButtonElement>('leaderboard-refresh').disabled = this.loading;
  }

  private renderRows(): void {
    const highlights = el('leaderboard-highlights');
    highlights.hidden = this.offset !== 0 || this.entries.length === 0 || this.failed || this.loading;
    highlights.setAttribute('aria-label', this.text('สามอันดับคะแนนสูงสุด', 'Top three scores'));
    highlights.replaceChildren(...this.entries.slice(0, 3).map((entry, index) => {
      const card = document.createElement('li');
      const rank = document.createElement('span'); rank.className = 'highlight-rank'; rank.textContent = `0${index + 1}`;
      const name = document.createElement('h3'); name.textContent = entry.name;
      const country = document.createElement('span'); country.className = 'highlight-country'; country.textContent = entry.country === 'ZZ' ? this.text('ไม่ระบุประเทศ', 'Country unknown') : entry.country;
      const score = document.createElement('strong'); score.textContent = entry.bestscore.toLocaleString(this.language);
      const unit = document.createElement('span'); unit.textContent = this.text('คะแนนสูงสุด', 'BEST SCORE'); unit.className = 'highlight-unit';
      card.append(rank, name, country, score, unit);
      return card;
    }));
    const rows = this.entries.map((entry, index) => {
      const row = document.createElement('tr');
      const date = new Date(entry.played_at);
      const values = [String(this.offset + index + 1), entry.name, entry.bestscore.toLocaleString(this.language), entry.country === 'ZZ' ? '—' : entry.country, Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString(this.language)];
      for (const value of values) { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); }
      return row;
    });
    el('leaderboard-rows').replaceChildren(...rows);
  }

  dispose(): void { this.request++; this.events.abort(); this.unsubscribe(); el<HTMLDialogElement>('leaderboard').close(); }
}
