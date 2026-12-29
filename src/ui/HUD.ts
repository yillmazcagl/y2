import {
  CHARACTERS,
  CharacterId,
  COLOR_SEQUENCE_PALETTE,
  GameMode,
  GameOutcome,
  LEVELS,
  SYMBOL_LIST,
} from '../config/constants';
import { formatTimeMMSS, getPuzzleProgress, PuzzleData } from '../game/rules';

export interface HUDCallbacks {
  onStart: (charId: CharacterId, startLevel: number) => void;
  onSelectChar: (charId: CharacterId) => void;
  onToggleMute: () => void;
  onPauseToggle: () => void;
  onRestartLevel: () => void;
  onReturnTitle: () => void;
  onNextLevel: () => void;
  onKeypadSubmit: (attempt: string) => boolean;
  onSymbolSubmit: (attempt: string[]) => boolean;
  onColorSubmit: (attempt: string[]) => boolean;
  onTouchAction: (action: 'jump' | 'interact' | 'fire' | 'sprint', pressed: boolean) => void;
}

export interface MobileInputState {
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
}

export class GameHUD {
  private readonly root: HTMLElement;
  private readonly cb: HUDCallbacks;
  private selectedChar: CharacterId = 'yilmaz';
  private selectedLevel = 1;
  private highestUnlocked = 7; // Allow jumping straight to any chapter or starting from B1 Dannio Fabrikası!
  private mode: GameMode = 'title';

  // Fast DOM refs updated directly outside full re-renders
  private staminaFill!: HTMLElement;
  private waterAlertEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private stunBarWrap!: HTMLElement;
  private stunBarFill!: HTMLElement;
  private stunTextEl!: HTMLElement;
  private objTextEl!: HTMLElement;
  private objCountEl!: HTMLElement;
  private objFillEl!: HTMLElement;
  private ammoEl!: HTMLElement;
  private timerEl!: HTMLElement;
  private levelTagEl!: HTMLElement;
  private partnerStatusEl!: HTMLElement;
  private oglusBubbleEl!: HTMLElement;
  private oglusTextEl!: HTMLElement;
  private oglusBadgeEl!: HTMLElement;
  private puzzleOverlay!: HTMLElement;
  private pauseModal!: HTMLElement;
  private endModal!: HTMLElement;
  private muteBtn!: HTMLButtonElement;
  private playHud!: HTMLElement;
  private titleOverlay!: HTMLElement;
  private mobileControls!: HTMLElement;
  private joyKnob!: HTMLElement;

  private oglusHideTimer = 0;
  private puzzleOpen = false;
  readonly mobileInput: MobileInputState = { moveX: 0, moveY: 0, lookDeltaX: 0, lookDeltaY: 0 };
  private joyPointerId: number | null = null;
  private joyCenter = { x: 0, y: 0 };
  private lookPointerId: number | null = null;
  private lastLook = { x: 0, y: 0 };

  constructor(root: HTMLElement, cb: HUDCallbacks) {
    this.root = root;
    this.cb = cb;
    this.renderShell();
    this.bindControls();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <!-- TITLE SCREEN (Live World Camera Tour behind calm left-third scrim) -->
      <div id="title-overlay" class="title-overlay">
        <div class="title-left">
          <div class="title-emblem" aria-hidden="true">
            <svg viewBox="0 0 460 132" class="title-svg" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="8" y="8" width="444" height="116" rx="8" fill="rgba(7,26,24,0.88)" stroke="#5eead4" stroke-width="2.5"/>
              <line x1="20" y1="88" x2="440" y2="88" stroke="#f6c879" stroke-width="2.5" opacity="0.85"/>
              <path d="M28 44 Q38 30 48 44 Q58 58 68 44 Q78 30 88 44" stroke="#5eead4" stroke-width="4" stroke-linecap="round"/>
              <path d="M28 62 Q38 48 48 62 Q58 76 68 62 Q78 48 88 62" stroke="#f6c879" stroke-width="3.5" stroke-linecap="round"/>
              <text x="108" y="38" fill="#a7f3d0" font-family="Segoe UI, sans-serif" font-weight="700" font-size="13" letter-spacing="3.5">POOLROOMS · BÖLÜM 1–7</text>
              <text x="108" y="72" fill="#ffffff" font-family="Segoe UI, sans-serif" font-weight="900" font-size="30" letter-spacing="1.2">YILMAZ &amp; FADİME</text>
              <text x="230" y="109" text-anchor="middle" fill="#ffd166" font-family="Segoe UI, sans-serif" font-weight="800" font-size="13.5" letter-spacing="2.4">OĞLUŞ'U KURTARMA OPERASYONU</text>
            </svg>
          </div>

          <div class="char-select" role="group" aria-label="Karakter Seçimi">
            <button type="button" class="char-card active" data-char="yilmaz">
              <span class="char-avatar char-y">Y</span>
              <span class="char-meta">
                <strong>Yılmaz</strong>
                <small>Soğuk Fener · 6200K</small>
              </span>
            </button>
            <button type="button" class="char-card" data-char="fadime">
              <span class="char-avatar char-f">F</span>
              <span class="char-meta">
                <strong>Fadime</strong>
                <small>Sıcak Fener · 4800K</small>
              </span>
            </button>
          </div>

          <div class="level-strip" role="group" aria-label="Bölüm Seçimi">
            ${LEVELS.map(
              (l) => `
              <button type="button" class="lvl-btn ${l.level === 1 ? 'active' : ''}" data-level="${l.level}" title="Bölüm ${l.level}: ${l.title}">
                ${l.level}
              </button>`,
            ).join('')}
          </div>
          <div id="title-level-caption" class="title-level-caption">
            Bölüm 1: Dannio Fabrikası &amp; Giriş Havuzu
          </div>

          <div class="title-cta-row">
            <button type="button" id="start-btn" class="start-cta" data-start="true">
              OYUNA BAŞLA
            </button>
          </div>

          <div class="control-hint-flat">
            WASD Yürü · Shift Koş · Space Zıpla · E Etkileşim · F Şok · Esc Duraklat
          </div>
        </div>
      </div>

      <!-- PLAYING HUD (>=85% unobstructed center viewport) -->
      <div id="play-hud" class="play-hud hidden">
        <!-- Red vignette warning on water touch -->
        <div id="water-alert" class="water-alert hidden">
          <div class="water-alert-banner">SUYA DEĞDİN! CANAVAR GELİYOR!</div>
        </div>

        <!-- Top-Left Compact Chapter & Objective Progress Bar (Video 2 inspired) -->
        <div class="hud-top-left">
          <div class="hud-level-row">
            <span id="hud-level-tag" class="hud-level-tag">B1 · DANNİO FABRİKASI</span>
            <span id="hud-timer" class="hud-timer tabular-nums">00:00</span>
          </div>
          <div class="hud-obj-bar">
            <div class="hud-obj-labels">
              <span id="hud-obj-text">Anahtar Kartı Bul</span>
              <strong id="hud-obj-count" class="tabular-nums">0/1</strong>
            </div>
            <div class="hud-obj-track">
              <div id="hud-obj-fill" class="hud-obj-fill" style="width: 0%"></div>
            </div>
          </div>
          <div id="hud-partner-status" class="hud-partner-status">Eş: Fadime (4800K)</div>
        </div>

        <!-- Top-Center Stun Gun Countdown Bar -->
        <div id="stun-bar-wrap" class="stun-bar-wrap hidden">
          <div id="stun-text" class="stun-text">CANAVAR UYUŞTU: 6.0s</div>
          <div class="stun-track">
            <div id="stun-bar-fill" class="stun-bar-fill" style="width: 100%"></div>
          </div>
        </div>

        <!-- Top-Right Utility Controls -->
        <div class="hud-top-right">
          <div id="hud-ammo" class="hud-ammo hidden tabular-nums" aria-label="Şok Tabancası Mermi">
            <svg viewBox="0 0 24 24" width="18" height="18"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill="#38bdf8" stroke="#08242e" stroke-width="1.5"/></svg>
            <span id="hud-ammo-val">0</span>
          </div>
          <button type="button" id="mute-btn" class="util-btn" aria-label="Sesi Aç/Kapat" tabindex="-1">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7"/></svg>
          </button>
          <button type="button" id="restart-btn" class="util-btn" aria-label="Bölümü Yeniden Başlat" tabindex="-1">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
          </button>
          <button type="button" id="pause-btn" class="util-btn" aria-label="Duraklat" tabindex="-1">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
          </button>
        </div>

        <!-- Oğluş non-blocking speech bubble (top-right, pointer-events: none, NO crying audio, NO anne/baba) -->
        <div id="oglus-bubble" class="oglus-bubble" aria-live="polite">
          <div id="oglus-avatar" class="oglus-avatar">O</div>
          <div class="oglus-bubble-body">
            <span class="oglus-name">OĞLUŞ</span>
            <p id="oglus-text">Neredesiniz? Beni kurtarmaya gelin...</p>
          </div>
        </div>

        <!-- Center Crosshair & Contextual Prompt -->
        <div class="crosshair" aria-hidden="true"></div>
        <div id="interact-prompt" class="interact-prompt hidden"></div>

        <!-- Bottom-Center Slim Stamina Bar (Video 2 inspired) -->
        <div class="stamina-wrap">
          <span class="stamina-label">DAYANIKLILIK</span>
          <div class="stamina-track">
            <div id="stamina-fill" class="stamina-fill" style="width: 100%"></div>
          </div>
        </div>

        <!-- Mobile Multi-Touch Landscape Controls (auto-shown on touch devices) -->
        <div id="mobile-controls" class="mobile-controls">
          <div id="joy-zone" class="joy-zone">
            <div class="joy-base">
              <div id="joy-knob" class="joy-knob"></div>
            </div>
          </div>
          <div id="look-zone" class="look-zone"></div>
          <div class="mobile-actions">
            <button type="button" id="m-btn-fire" class="m-btn m-btn-fire hidden" aria-label="Ateş Et">ŞOK</button>
            <button type="button" id="m-btn-interact" class="m-btn m-btn-act" aria-label="Etkileşim">E</button>
            <button type="button" id="m-btn-sprint" class="m-btn m-btn-sprint" aria-label="Koş">KOŞ</button>
            <button type="button" id="m-btn-jump" class="m-btn m-btn-jump" aria-label="Zıpla">ZIPLA</button>
          </div>
        </div>
      </div>

      <!-- PUZZLE MODAL (Wall Code / Symbols / Color Sequence) -->
      <div id="puzzle-overlay" class="modal-backdrop hidden"></div>

      <!-- PAUSE MODAL -->
      <div id="pause-modal" class="modal-backdrop hidden">
        <div class="status-card">
          <h2>OYUN DURAKLATILDI</h2>
          <p class="status-sub">Kaldığın yerden devam et veya bölümü yeniden dene.</p>
          <div class="modal-actions">
            <button type="button" id="resume-btn" class="cta-primary">DEVAM ET</button>
            <button type="button" id="pause-restart-btn" class="cta-secondary">YENİDEN BAŞLAT</button>
            <button type="button" id="pause-title-btn" class="cta-secondary">ANA MENÜ</button>
          </div>
        </div>
      </div>

      <!-- GAME OVER / VICTORY MODAL -->
      <div id="end-modal" class="modal-backdrop hidden"></div>
    `;

    this.titleOverlay = this.root.querySelector('#title-overlay')!;
    this.playHud = this.root.querySelector('#play-hud')!;
    this.staminaFill = this.root.querySelector('#stamina-fill')!;
    this.waterAlertEl = this.root.querySelector('#water-alert')!;
    this.promptEl = this.root.querySelector('#interact-prompt')!;
    this.stunBarWrap = this.root.querySelector('#stun-bar-wrap')!;
    this.stunBarFill = this.root.querySelector('#stun-bar-fill')!;
    this.stunTextEl = this.root.querySelector('#stun-text')!;
    this.objTextEl = this.root.querySelector('#hud-obj-text')!;
    this.objCountEl = this.root.querySelector('#hud-obj-count')!;
    this.objFillEl = this.root.querySelector('#hud-obj-fill')!;
    this.ammoEl = this.root.querySelector('#hud-ammo')!;
    this.timerEl = this.root.querySelector('#hud-timer')!;
    this.levelTagEl = this.root.querySelector('#hud-level-tag')!;
    this.partnerStatusEl = this.root.querySelector('#hud-partner-status')!;
    this.oglusBubbleEl = this.root.querySelector('#oglus-bubble')!;
    this.oglusTextEl = this.root.querySelector('#oglus-text')!;
    this.oglusBadgeEl = this.root.querySelector('#oglus-avatar')!;
    this.puzzleOverlay = this.root.querySelector('#puzzle-overlay')!;
    this.pauseModal = this.root.querySelector('#pause-modal')!;
    this.endModal = this.root.querySelector('#end-modal')!;
    this.muteBtn = this.root.querySelector('#mute-btn')!;
    this.mobileControls = this.root.querySelector('#mobile-controls')!;
    this.joyKnob = this.root.querySelector('#joy-knob')!;

    if (window.matchMedia('(pointer: coarse)').matches) {
      this.mobileControls.classList.add('touch-enabled');
    }
  }

  private bindControls(): void {
    // Character selection
    this.root.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.char as CharacterId;
        this.selectedChar = cid;
        this.root.querySelectorAll('[data-char]').forEach((el) => el.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onSelectChar(cid);
      });
    });

    // Level selection
    const caption = this.root.querySelector('#title-level-caption')!;
    this.root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lvl = Number(btn.dataset.level);
        if (lvl > this.highestUnlocked) return;
        this.selectedLevel = lvl;
        this.root.querySelectorAll('[data-level]').forEach((el) => el.classList.remove('active'));
        btn.classList.add('active');
        const spec = LEVELS[lvl - 1];
        caption.textContent = `Bölüm ${spec.level}: ${spec.title}`;
      });
    });

    // Start CTA
    this.root.querySelector('#start-btn')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.cb.onStart(this.selectedChar, this.selectedLevel);
    });

    // Utility buttons
    this.muteBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.cb.onToggleMute();
    });
    this.root.querySelector('#restart-btn')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.cb.onRestartLevel();
    });
    this.root.querySelector('#pause-btn')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.cb.onPauseToggle();
    });

    // Pause modal actions
    this.root.querySelector('#resume-btn')!.addEventListener('click', () => this.cb.onPauseToggle());
    this.root.querySelector('#pause-restart-btn')!.addEventListener('click', () => this.cb.onRestartLevel());
    this.root.querySelector('#pause-title-btn')!.addEventListener('click', () => this.cb.onReturnTitle());

    // Mobile virtual joystick
    const joyZone = this.root.querySelector('#joy-zone') as HTMLElement;
    joyZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      this.joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      joyZone.setPointerCapture(e.pointerId);
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      const dx = e.clientX - this.joyCenter.x;
      const dy = e.clientY - this.joyCenter.y;
      const maxR = 46;
      const len = Math.hypot(dx, dy);
      const scale = len > maxR ? maxR / len : 1;
      const nx = (dx * scale) / maxR;
      const ny = (dy * scale) / maxR;
      this.mobileInput.moveX = Math.abs(nx) < 0.1 ? 0 : nx;
      this.mobileInput.moveY = Math.abs(ny) < 0.1 ? 0 : ny;
      this.joyKnob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    });
    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.mobileInput.moveX = 0;
      this.mobileInput.moveY = 0;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
    };
    joyZone.addEventListener('pointerup', endJoy);
    joyZone.addEventListener('pointercancel', endJoy);

    // Mobile camera look pad
    const lookZone = this.root.querySelector('#look-zone') as HTMLElement;
    lookZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.lookPointerId = e.pointerId;
      this.lastLook = { x: e.clientX, y: e.clientY };
      lookZone.setPointerCapture(e.pointerId);
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.mobileInput.lookDeltaX += e.clientX - this.lastLook.x;
      this.mobileInput.lookDeltaY += e.clientY - this.lastLook.y;
      this.lastLook = { x: e.clientX, y: e.clientY };
    });
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) this.lookPointerId = null;
    };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);

    const bindMobileBtn = (id: string, action: 'jump' | 'interact' | 'fire' | 'sprint') => {
      const btn = this.root.querySelector(id) as HTMLElement;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.cb.onTouchAction(action, true);
      });
      btn.addEventListener('pointerup', () => this.cb.onTouchAction(action, false));
      btn.addEventListener('pointercancel', () => this.cb.onTouchAction(action, false));
    };
    bindMobileBtn('#m-btn-jump', 'jump');
    bindMobileBtn('#m-btn-interact', 'interact');
    bindMobileBtn('#m-btn-fire', 'fire');
    bindMobileBtn('#m-btn-sprint', 'sprint');
  }

  getSelectedChar(): CharacterId {
    return this.selectedChar;
  }

  getSelectedLevel(): number {
    return this.selectedLevel;
  }

  setMode(mode: GameMode, outcome: GameOutcome = 'none', stats?: { time: number; level: number; deaths: number; stuns: number }): void {
    this.mode = mode;
    document.body.dataset.state = mode;

    this.titleOverlay.classList.toggle('hidden', mode !== 'title');
    this.playHud.classList.toggle('hidden', mode !== 'playing');
    this.pauseModal.classList.toggle('hidden', mode !== 'paused');
    this.endModal.classList.toggle('hidden', mode !== 'gameover');

    if (mode !== 'playing') {
      this.closePuzzleModal();
    }

    if (mode === 'gameover' && stats) {
      if (outcome === 'caught') {
        this.endModal.innerHTML = `
          <div class="status-card defeat-card">
            <div class="status-kicker">YAKALANDIN</div>
            <h2>BÖLÜM ${stats.level} TEKRAR BAŞLIYOR</h2>
            <p class="status-sub">Suya değdiğinde canavar hızla yerini bulur. Sarı platformlarda kal ve şok tabancasını hazır tut.</p>
            <div class="stat-grid">
              <div class="stat-tile"><small>BÖLÜM</small><strong class="tabular-nums">${stats.level}/7</strong></div>
              <div class="stat-tile"><small>SÜRE</small><strong class="tabular-nums">${formatTimeMMSS(stats.time)}</strong></div>
              <div class="stat-tile"><small>DENEME</small><strong class="tabular-nums">${stats.deaths}</strong></div>
            </div>
            <div class="modal-actions">
              <button type="button" id="end-retry-btn" class="cta-primary" data-start="true">TEKRAR DENE</button>
              <button type="button" id="end-title-btn" class="cta-secondary">ANA MENÜ</button>
            </div>
          </div>
        `;
        this.endModal.querySelector('#end-retry-btn')!.addEventListener('click', () => this.cb.onRestartLevel());
        this.endModal.querySelector('#end-title-btn')!.addEventListener('click', () => this.cb.onReturnTitle());
      } else {
        this.endModal.innerHTML = `
          <div class="status-card victory-card">
            <div class="status-kicker victory-kicker">KURTARMA TAMAMLANDI</div>
            <h2>OĞLUŞ KURTARILDI!</h2>
            <p class="status-sub">Yılmaz ve Fadime 7 bölümü de aşarak Dannio Fabrikası'ndan Oğluş ile birlikte çıkmayı başardı!</p>
            <div class="stat-grid">
              <div class="stat-tile"><small>TOPLAM SÜRE</small><strong class="tabular-nums">${formatTimeMMSS(stats.time)}</strong></div>
              <div class="stat-tile"><small>YAKALANMA</small><strong class="tabular-nums">${stats.deaths}</strong></div>
              <div class="stat-tile"><small>ŞOK İSABETİ</small><strong class="tabular-nums">${stats.stuns}</strong></div>
            </div>
            <div class="modal-actions">
              <button type="button" id="end-replay-btn" class="cta-primary" data-start="true">TEKRAR OYNA</button>
              <button type="button" id="end-title-btn" class="cta-secondary">ANA MENÜ</button>
            </div>
          </div>
        `;
        this.endModal.querySelector('#end-replay-btn')!.addEventListener('click', () => this.cb.onStart(this.selectedChar, 1));
        this.endModal.querySelector('#end-title-btn')!.addEventListener('click', () => this.cb.onReturnTitle());
      }
    }
  }

  isPuzzleOpen(): boolean {
    return this.puzzleOpen;
  }

  openKeypadPuzzle(puzzle: PuzzleData): void {
    this.puzzleOpen = true;
    document.exitPointerLock?.();
    let entry = '';
    const render = (err = false) => {
      this.puzzleOverlay.innerHTML = `
        <div class="status-card puzzle-card ${err ? 'shake' : ''}">
          <div class="status-kicker">BÖLÜM 3 · GÜVENLİK PANELİ</div>
          <h2>4 HANELİ DUVAR ŞİFRESİ</h2>
          <p class="status-sub">İpucu: 4 duvar plakalarındaki sıra numaralarına bak (${puzzle.wallCode})</p>
          <div class="code-display tabular-nums">${entry.padEnd(4, '_').split('').join(' ')}</div>
          <div class="keypad-grid">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button type="button" class="kp-btn" data-d="${d}">${d}</button>`).join('')}
            <button type="button" class="kp-btn kp-util" data-act="clear">SİL</button>
            <button type="button" class="kp-btn" data-d="0">0</button>
            <button type="button" class="kp-btn kp-ok" data-act="ok">OK</button>
          </div>
          <button type="button" class="kp-close" data-act="close">KAPAT</button>
        </div>
      `;
      this.puzzleOverlay.classList.remove('hidden');
      this.puzzleOverlay.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) => {
        b.addEventListener('click', () => {
          if (entry.length < 4) {
            entry += b.dataset.d!;
            render(false);
          }
        });
      });
      this.puzzleOverlay.querySelector('[data-act="clear"]')?.addEventListener('click', () => {
        entry = '';
        render(false);
      });
      this.puzzleOverlay.querySelector('[data-act="close"]')?.addEventListener('click', () => this.closePuzzleModal());
      this.puzzleOverlay.querySelector('[data-act="ok"]')?.addEventListener('click', () => {
        if (this.cb.onKeypadSubmit(entry)) {
          this.closePuzzleModal();
        } else {
          entry = '';
          render(true);
        }
      });
    };
    render(false);
  }

  openSymbolPuzzle(puzzle: PuzzleData): void {
    this.puzzleOpen = true;
    document.exitPointerLock?.();
    let entry: string[] = [];
    const render = (err = false) => {
      this.puzzleOverlay.innerHTML = `
        <div class="status-card puzzle-card ${err ? 'shake' : ''}">
          <div class="status-kicker">BÖLÜM 5 · SEMBOL EŞLEŞTİRME</div>
          <h2>3 SEMBOLÜ SIRAYLA SEÇ</h2>
          <p class="status-sub">Sütunlardaki sıra: ${puzzle.symbolTarget.join('  →  ')}</p>
          <div class="code-display">${[0, 1, 2].map((i) => entry[i] ?? '□').join('   ')}</div>
          <div class="symbol-row">
            ${SYMBOL_LIST.map((s) => `<button type="button" class="kp-btn sym-btn" data-s="${s}">${s}</button>`).join('')}
          </div>
          <div class="modal-actions">
            <button type="button" class="cta-secondary" data-act="clear">TEMİZLE</button>
            <button type="button" class="cta-primary" data-act="ok">ONAYLA</button>
            <button type="button" class="cta-secondary" data-act="close">KAPAT</button>
          </div>
        </div>
      `;
      this.puzzleOverlay.classList.remove('hidden');
      this.puzzleOverlay.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => {
        b.addEventListener('click', () => {
          if (entry.length < 3) {
            entry.push(b.dataset.s!);
            render(false);
          }
        });
      });
      this.puzzleOverlay.querySelector('[data-act="clear"]')?.addEventListener('click', () => {
        entry = [];
        render(false);
      });
      this.puzzleOverlay.querySelector('[data-act="close"]')?.addEventListener('click', () => this.closePuzzleModal());
      this.puzzleOverlay.querySelector('[data-act="ok"]')?.addEventListener('click', () => {
        if (this.cb.onSymbolSubmit(entry)) this.closePuzzleModal();
        else {
          entry = [];
          render(true);
        }
      });
    };
    render(false);
  }

  openColorPuzzle(puzzle: PuzzleData): void {
    this.puzzleOpen = true;
    document.exitPointerLock?.();
    let entry: string[] = [];
    const targetLabels = puzzle.colorTarget
      .map((id) => COLOR_SEQUENCE_PALETTE.find((c) => c.id === id)?.label ?? id)
      .join(' → ');
    const render = (err = false) => {
      this.puzzleOverlay.innerHTML = `
        <div class="status-card puzzle-card ${err ? 'shake' : ''}">
          <div class="status-kicker">BÖLÜM 6 · RENK KİLİDİ</div>
          <h2>4 RENGİ SIRAYLA GİR</h2>
          <p class="status-sub">Sol koridor ışıkları: ${targetLabels}</p>
          <div class="color-slots">
            ${[0, 1, 2, 3]
              .map((i) => {
                const c = COLOR_SEQUENCE_PALETTE.find((p) => p.id === entry[i]);
                return `<span class="color-dot" style="background:${c ? c.css : 'rgba(255,255,255,0.12)'}"></span>`;
              })
              .join('')}
          </div>
          <div class="color-btn-grid">
            ${COLOR_SEQUENCE_PALETTE.map(
              (c) => `<button type="button" class="col-btn" data-c="${c.id}" style="background:${c.css}">${c.label}</button>`,
            ).join('')}
          </div>
          <div class="modal-actions">
            <button type="button" class="cta-secondary" data-act="clear">TEMİZLE</button>
            <button type="button" class="cta-primary" data-act="ok">KİLİDİ AÇ</button>
            <button type="button" class="cta-secondary" data-act="close">KAPAT</button>
          </div>
        </div>
      `;
      this.puzzleOverlay.classList.remove('hidden');
      this.puzzleOverlay.querySelectorAll<HTMLButtonElement>('[data-c]').forEach((b) => {
        b.addEventListener('click', () => {
          if (entry.length < 4) {
            entry.push(b.dataset.c!);
            render(false);
          }
        });
      });
      this.puzzleOverlay.querySelector('[data-act="clear"]')?.addEventListener('click', () => {
        entry = [];
        render(false);
      });
      this.puzzleOverlay.querySelector('[data-act="close"]')?.addEventListener('click', () => this.closePuzzleModal());
      this.puzzleOverlay.querySelector('[data-act="ok"]')?.addEventListener('click', () => {
        if (this.cb.onColorSubmit(entry)) this.closePuzzleModal();
        else {
          entry = [];
          render(true);
        }
      });
    };
    render(false);
  }

  closePuzzleModal(): void {
    this.puzzleOpen = false;
    this.puzzleOverlay.classList.add('hidden');
  }

  showOglusBubble(levelNum: number, message: string, accentHex: string): void {
    this.oglusBadgeEl.textContent = `O${levelNum}`;
    this.oglusBadgeEl.style.borderColor = accentHex;
    this.oglusTextEl.textContent = message;
    this.oglusBubbleEl.classList.add('visible');
    this.oglusHideTimer = 4.2;
  }

  setMutedVisual(muted: boolean): void {
    this.muteBtn.classList.toggle('is-muted', muted);
  }

  update(
    dt: number,
    state: {
      level: number;
      levelTitle: string;
      elapsed: number;
      stamina: number;
      waterAlertTimer: number;
      stunTimer: number;
      prompt: string | null;
      hasGun: boolean;
      carryingOglus: boolean;
      ammo: number;
      puzzle: PuzzleData;
      partnerName: string;
      partnerTemp: string;
    },
  ): void {
    if (this.oglusHideTimer > 0) {
      this.oglusHideTimer -= dt;
      if (this.oglusHideTimer <= 0) {
        this.oglusBubbleEl.classList.remove('visible');
      }
    }

    if (this.mode !== 'playing') return;

    const shortTitle = state.levelTitle.split('&')[0].trim().toUpperCase();
    this.levelTagEl.textContent = `B${state.level} · ${shortTitle}`;
    this.timerEl.textContent = formatTimeMMSS(state.elapsed);
    this.staminaFill.style.transform = `scaleX(${Math.max(0, Math.min(1, state.stamina / 100))})`;
    this.staminaFill.style.background = state.stamina < 25 ? '#ff5252' : '#5eead4';

    const prog = getPuzzleProgress(state.puzzle);
    this.objTextEl.textContent = prog.label;
    this.objCountEl.textContent = `${prog.done}/${prog.total}`;
    this.objFillEl.style.width = `${prog.total > 0 ? Math.round((prog.done / prog.total) * 100) : 0}%`;

    this.partnerStatusEl.textContent = `Eş: ${state.partnerName} (${state.partnerTemp})`;

    const showGunHud = state.hasGun && !state.carryingOglus;
    this.ammoEl.classList.toggle('hidden', !showGunHud);
    const ammoVal = this.ammoEl.querySelector('#hud-ammo-val');
    if (ammoVal) ammoVal.textContent = String(state.ammo);
    this.root.querySelector('#m-btn-fire')?.classList.toggle('hidden', !showGunHud);

    this.waterAlertEl.classList.toggle('hidden', state.waterAlertTimer <= 0);

    if (state.stunTimer > 0) {
      this.stunBarWrap.classList.remove('hidden');
      this.stunTextEl.textContent = `CANAVAR UYUŞTU: ${state.stunTimer.toFixed(1)}s`;
      this.stunBarFill.style.width = `${Math.max(0, Math.min(100, (state.stunTimer / 6.0) * 100))}%`;
    } else {
      this.stunBarWrap.classList.add('hidden');
    }

    if (state.prompt && !this.puzzleOpen) {
      this.promptEl.textContent = state.prompt;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }
  }

  consumeLookDelta(): { dx: number; dy: number } {
    const out = { dx: this.mobileInput.lookDeltaX, dy: this.mobileInput.lookDeltaY };
    this.mobileInput.lookDeltaX = 0;
    this.mobileInput.lookDeltaY = 0;
    return out;
  }
}
