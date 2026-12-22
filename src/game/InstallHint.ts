interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export class InstallHint {
  private readonly root = document.createElement('aside');
  private readonly title = document.createElement('strong');
  private readonly description = document.createElement('p');
  private readonly install = document.createElement('button');
  private readonly close = document.createElement('button');
  private readonly events = new AbortController();
  private readonly observer: MutationObserver;
  private readonly standalone = matchMedia('(display-mode: standalone)');
  private readonly touch = matchMedia('(pointer: coarse)');
  private prompt: InstallPromptEvent | null = null;
  private dismissed = false;
  private installed = false;
  private busy = false;
  private disposed = false;

  constructor() {
    try { this.dismissed = sessionStorage.getItem('voidrunner.install-dismissed') === '1'; } catch { /* Memory-only dismissal when storage is blocked. */ }
    this.root.id = 'install-hint';
    this.root.setAttribute('aria-labelledby', 'install-hint-title');
    this.title.id = 'install-hint-title';
    this.install.type = this.close.type = 'button';
    this.install.id = 'install-app';
    this.close.id = 'dismiss-install';
    this.close.textContent = '×';
    this.root.append(this.title, this.close, this.description, this.install);
    document.body.append(this.root);
    const options = { signal: this.events.signal };
    this.close.addEventListener('click', () => this.dismiss(), options);
    this.install.addEventListener('click', () => { void this.requestInstall(); }, options);
    window.addEventListener('beforeinstallprompt', event => {
      if (!this.touch.matches) return;
      event.preventDefault();
      this.prompt = event as InstallPromptEvent;
      this.render();
    }, options);
    window.addEventListener('appinstalled', () => {
      this.installed = true;
      this.prompt = null;
      this.render();
    }, options);
    this.standalone.addEventListener('change', () => this.render(), options);
    this.touch.addEventListener('change', () => this.render(), options);
    this.observer = new MutationObserver(() => this.render());
    this.observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    const cover = document.getElementById('cover-screen');
    if (cover) this.observer.observe(cover, { attributes: true, attributeFilter: ['hidden'] });
    this.render();
  }

  private dismiss(): void {
    this.dismissed = true;
    try { sessionStorage.setItem('voidrunner.install-dismissed', '1'); } catch { /* Do not interrupt play. */ }
    this.render();
    document.getElementById('enter-menu')?.focus({ preventScroll: true });
  }

  private async requestInstall(): Promise<void> {
    if (!this.prompt || this.busy) return;
    const prompt = this.prompt;
    this.prompt = null;
    this.busy = true;
    this.render();
    try {
      const choice = await prompt.prompt();
      if (!this.disposed && choice.outcome === 'accepted') this.dismiss();
    } catch { /* Keep manual instructions if the native prompt fails. */ }
    finally {
      this.busy = false;
      if (!this.disposed) this.render();
    }
  }

  private render(): void {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = this.standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    const cover = document.getElementById('cover-screen');
    this.root.hidden = this.dismissed || this.installed || !!standalone || !this.touch.matches || !cover || cover.hidden;
    const thai = document.documentElement.lang === 'th';
    this.title.textContent = thai ? 'เพิ่ม VOIDRUNNER ลงหน้าจอหลัก' : 'Add VOIDRUNNER to your home screen';
    this.close.setAttribute('aria-label', thai ? 'ปิดคำแนะนำการติดตั้ง' : 'Dismiss installation hint');
    this.description.textContent = this.prompt
      ? (thai ? 'เปิดเกมจากไอคอนได้สะดวก · ยังต้องใช้อินเทอร์เน็ต' : 'Launch from an app icon · Internet connection required')
      : ios
        ? (thai ? 'ใน Safari แตะ แชร์ → เพิ่มไปยังหน้าจอโฮม · ยังต้องใช้อินเทอร์เน็ต' : 'In Safari, tap Share → Add to Home Screen · Internet connection required')
        : (thai ? 'เปิดเมนูเบราว์เซอร์ ⋮ → ติดตั้งแอป หรือ เพิ่มลงหน้าจอหลัก (หากมี) · ยังต้องใช้อินเทอร์เน็ต' : 'Open the browser menu ⋮ → Install app or Add to Home screen (if available) · Internet connection required');
    this.install.textContent = thai ? 'เพิ่มลงหน้าจอหลัก' : 'Install app';
    this.install.hidden = !this.prompt;
    this.install.disabled = this.busy;
  }

  dispose(): void {
    this.disposed = true;
    this.events.abort();
    this.observer.disconnect();
    this.root.remove();
    this.prompt = null;
  }
}
