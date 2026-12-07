/**
 * 《月蝕之刃：絨毛騎士》純 Web Audio API 戰鬥音效合成模組
 * 無需任何外部音效檔案或第三方套件，針對 iOS Safari (iPhone 15) 觸控解鎖最佳化。
 */

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

// 模組層級單例快取白噪音與靜音解鎖緩衝區，避免每次觸發或點擊重複運算阻塞主執行緒
const NOISE_DURATION_SEC = 1.0;
let sharedNoiseBuffer: AudioBuffer | null = null;
let sharedNoiseBufferCtx: AudioContext | null = null;
let sharedSilentBuffer: AudioBuffer | null = null;
let sharedSilentBufferCtx: AudioContext | null = null;

function getSharedNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBufferCtx === ctx) {
    return sharedNoiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_DURATION_SEC));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channelData = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    channelData[i] = Math.random() * 2 - 1;
  }
  sharedNoiseBuffer = buffer;
  sharedNoiseBufferCtx = ctx;
  return buffer;
}

function getSharedSilentBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedSilentBuffer && sharedSilentBufferCtx === ctx) {
    return sharedSilentBuffer;
  }
  const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
  sharedSilentBuffer = buffer;
  sharedSilentBufferCtx = ctx;
  return buffer;
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private listenersBound = false;
  private resumeInFlight: Promise<void> | null = null;
  private lastSilentPulseMs = 0;

  constructor() {
    this.bindAudioLifecycleListeners();
  }

  private isSuspendedOrInterrupted(ctx: AudioContext): boolean {
    const state = ctx.state as string;
    return state === 'suspended' || state === 'interrupted';
  }

  private bindAudioLifecycleListeners(): void {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;

    const handleGestureUnlock = () => {
      this.unlockAudio();
    };

    const handleForegroundResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (!this.ctx) return;
      this.ensureAudioReady();
    };

    window.addEventListener('pointerdown', handleGestureUnlock, { passive: true, capture: true });
    window.addEventListener('touchstart', handleGestureUnlock, { passive: true, capture: true });
    window.addEventListener('keydown', handleGestureUnlock, { passive: true, capture: true });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleForegroundResume);
    }
    window.addEventListener('pageshow', handleForegroundResume);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (this.ctx && (this.ctx.state as string) === 'closed') {
      this.ctx = null;
      this.masterGain = null;
      this.limiter = null;
      this.noiseBuffer = null;
      this.unlocked = false;
      this.resumeInFlight = null;
    }

    if (!this.ctx) {
      const win = window as WebkitWindow;
      const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      ctx.onstatechange = () => {
        if (this.ctx !== ctx) return;
        const state = ctx.state as string;
        if (state === 'suspended' || state === 'interrupted' || state === 'closed') {
          this.unlocked = false;
        } else if (state === 'running') {
          this.unlocked = true;
        }
      };

      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.92, ctx.currentTime);

      // 主輸出防破音壓限器：保護連續多段閃斬與破防音效疊加時不爆音失真
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.setValueAtTime(-10, ctx.currentTime);
      this.limiter.knee.setValueAtTime(12, ctx.currentTime);
      this.limiter.ratio.setValueAtTime(8, ctx.currentTime);
      this.limiter.attack.setValueAtTime(0.002, ctx.currentTime);
      this.limiter.release.setValueAtTime(0.12, ctx.currentTime);

      this.masterGain.connect(this.limiter);
      this.limiter.connect(ctx.destination);
      this.noiseBuffer = getSharedNoiseBuffer(ctx);
    } else if (!this.noiseBuffer) {
      this.noiseBuffer = getSharedNoiseBuffer(this.ctx);
    }

    return this.ctx;
  }

  /**
   * 播放極短無聲緩衝並經由極低增益節點輸出，確保 iOS WebKit 音訊管線完整解鎖。
   */
  private playSilentUnlockPulse(ctx: AudioContext): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastSilentPulseMs < 60) return;
    this.lastSilentPulseMs = nowMs;

    try {
      const silentSource = ctx.createBufferSource();
      silentSource.buffer = getSharedSilentBuffer(ctx);
      const silentGain = ctx.createGain();
      silentGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      silentSource.connect(silentGain).connect(ctx.destination);
      silentSource.start(0);
      silentSource.stop(ctx.currentTime + 0.001);
    } catch {
      // 忽略瀏覽器尚未允許播放時的暫時錯誤，待下次互動重試
    }
  }

  /**
   * 統一音訊就緒與背景恢復入口：偵測 suspended / interrupted 狀態並安全喚醒。
   */
  public ensureAudioReady(): boolean {
    this.bindAudioLifecycleListeners();
    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (this.isSuspendedOrInterrupted(ctx)) {
      this.unlocked = false;
      this.playSilentUnlockPulse(ctx);

      if (!this.resumeInFlight) {
        try {
          const resumePromise = ctx.resume();
          if (resumePromise && typeof resumePromise.then === 'function') {
            this.resumeInFlight = resumePromise
              .then(() => {
                if (this.ctx === ctx && (ctx.state as string) === 'running') {
                  this.unlocked = true;
                  this.playSilentUnlockPulse(ctx);
                }
              })
              .catch(() => {
                // 忽略非使用者手勢或背景限制導致的 resume 拒絕，避免中斷主迴圈
              })
              .finally(() => {
                this.resumeInFlight = null;
              });
          }
        } catch {
          this.resumeInFlight = null;
        }
      }
      return false;
    }

    if ((ctx.state as string) === 'running') {
      if (!this.unlocked) {
        this.playSilentUnlockPulse(ctx);
        this.unlocked = true;
      }
      return true;
    }

    return false;
  }

  /**
   * 在使用者手勢觸發時解鎖或重新喚醒 AudioContext，確保 iPhone 15 Safari / PWA 正常發聲。
   */
  public unlockAudio(): void {
    if (this.unlocked && this.ctx && (this.ctx.state as string) === 'running') return;
    this.ensureAudioReady();
  }

  /**
   * 向下相容別名：對應 unlockAudio()
   */
  public unlock(): void {
    this.unlockAudio();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.92, this.ctx.currentTime, 0.015);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private getReadyNodes(): { ctx: AudioContext; out: GainNode; now: number } | null {
    if (this.muted) return null;
    this.ensureAudioReady();
    if (!this.ctx || !this.masterGain) return null;

    return { ctx: this.ctx, out: this.masterGain, now: this.ctx.currentTime };
  }

  /**
   * 揮劍破風聲：白噪音通過帶通濾波器並快速掃頻下滑
   * - comboStep = 1: 清脆橫掃
   * - comboStep = 2: 較快反手斜撩
   * - comboStep = 3: 跳躍重劈（加入低頻轟鳴）
   */
  public playSlash(comboStep = 1): void {
    const ready = this.getReadyNodes();
    if (!ready || !this.noiseBuffer) return;

    const { ctx, out, now } = ready;
    const step = comboStep === 2 ? 2 : comboStep >= 3 ? 3 : 1;

    const duration = step === 1 ? 0.17 : step === 2 ? 0.13 : 0.25;
    const startFreq = step === 1 ? 2100 : step === 2 ? 2650 : 1450;
    const endFreq = step === 1 ? 260 : step === 2 ? 340 : 130;
    const filterQ = step === 1 ? 2.6 : step === 2 ? 3.0 : 1.9;
    const peakGain = step === 1 ? 0.3 : step === 2 ? 0.28 : 0.38;

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.Q.setValueAtTime(filterQ, now);
    bandpass.frequency.setValueAtTime(startFreq, now);
    bandpass.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(peakGain, now + 0.016);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noiseSource.connect(bandpass).connect(noiseGain).connect(out);
    noiseSource.start(now);
    noiseSource.stop(now + duration + 0.01);

    // 第 3 擊重劈加入低頻氣壓轟鳴
    if (step === 3) {
      const rumbleOsc = ctx.createOscillator();
      const rumbleGain = ctx.createGain();
      rumbleOsc.type = 'sawtooth';
      rumbleOsc.frequency.setValueAtTime(135, now);
      rumbleOsc.frequency.exponentialRampToValueAtTime(42, now + duration);

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(240, now);

      rumbleGain.gain.setValueAtTime(0.001, now);
      rumbleGain.gain.linearRampToValueAtTime(0.22, now + 0.02);
      rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      rumbleOsc.connect(lowpass).connect(rumbleGain).connect(out);
      rumbleOsc.start(now);
      rumbleOsc.stop(now + duration + 0.01);
    }
  }

  /**
   * 擊中怪物音效：低頻正弦波重擊感 + 高頻三角波符文大劍共鳴聲
   */
  public playHit(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 1. 瞬間下滑的低頻正弦波（肉體重擊感）
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(175, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(36, now + 0.14);

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.36, now + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    bodyOsc.connect(bodyGain).connect(out);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.16);

    // 2. 高頻金屬三角波（符文大劍清脆共鳴聲）
    const chimeFrequencies = [1220, 1840];
    for (let i = 0; i < chimeFrequencies.length; i++) {
      const metalOsc = ctx.createOscillator();
      const metalGain = ctx.createGain();
      const baseFreq = chimeFrequencies[i];

      metalOsc.type = 'triangle';
      metalOsc.frequency.setValueAtTime(baseFreq, now);
      metalOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.84, now + 0.13);

      metalGain.gain.setValueAtTime(0.001, now);
      metalGain.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.08, now + 0.004);
      metalGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);

      metalOsc.connect(metalGain).connect(out);
      metalOsc.start(now);
      metalOsc.stop(now + 0.14);
    }
  }

  /**
   * 閃避衝刺聲：短促的氣流噴射聲
   */
  public playDodge(): void {
    const ready = this.getReadyNodes();
    if (!ready || !this.noiseBuffer) return;

    const { ctx, out, now } = ready;
    const duration = 0.14;

    const jetNoise = ctx.createBufferSource();
    jetNoise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.5, now);
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + 0.035);
    filter.frequency.exponentialRampToValueAtTime(650, now + duration);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.26, now + 0.012);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    jetNoise.connect(filter).connect(noiseGain).connect(out);
    jetNoise.start(now);
    jetNoise.stop(now + duration + 0.01);

    const airOsc = ctx.createOscillator();
    const airGain = ctx.createGain();
    airOsc.type = 'sine';
    airOsc.frequency.setValueAtTime(380, now);
    airOsc.frequency.exponentialRampToValueAtTime(110, now + duration);

    airGain.gain.setValueAtTime(0.09, now);
    airGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    airOsc.connect(airGain).connect(out);
    airOsc.start(now);
    airOsc.stop(now + duration + 0.01);
  }

  /**
   * 跳躍音效：輕快的低頻彈跳聲
   */
  public playJump(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const duration = 0.12;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(355, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /**
   * 月光雙刀揮砍音效：音調更高、極短促（約 0.08 秒），濾波器頻率從 2400Hz 快速滑落至 800Hz
   */
  public playTwinSlash(comboStep = 1): void {
    const ready = this.getReadyNodes();
    if (!ready || !this.noiseBuffer) return;

    const { ctx, out, now } = ready;
    const step = comboStep === 2 ? 2 : comboStep >= 3 ? 3 : 1;

    const triggerBladeWhoosh = (offsetSec: number, startHz: number, endHz: number, peak: number) => {
      const t0 = now + offsetSec;
      const duration = 0.08;

      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = this.noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.Q.setValueAtTime(3.2, t0);
      bandpass.frequency.setValueAtTime(startHz, t0);
      bandpass.frequency.exponentialRampToValueAtTime(endHz, t0 + duration);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, t0);
      noiseGain.gain.linearRampToValueAtTime(peak, t0 + 0.009);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

      noiseSource.connect(bandpass).connect(noiseGain).connect(out);
      noiseSource.start(t0);
      noiseSource.stop(t0 + duration + 0.01);
    };

    if (step === 1) {
      triggerBladeWhoosh(0, 2400, 800, 0.28);
    } else if (step === 2) {
      triggerBladeWhoosh(0, 2600, 860, 0.27);
    } else {
      // 第 3 擊雙刀交叉連斬：兩道緊密錯開的高頻短促破風
      triggerBladeWhoosh(0, 2400, 800, 0.26);
      triggerBladeWhoosh(0.032, 2800, 920, 0.26);
    }
  }

  /**
   * 切換武器音效：兩個快速上升的高頻三角波，呈現清脆金屬拔刀與符文共鳴感
   */
  public playSwitchWeapon(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    const chimes: Array<{ delay: number; startHz: number; endHz: number; dur: number; vol: number }> = [
      { delay: 0, startHz: 920, endHz: 1840, dur: 0.075, vol: 0.14 },
      { delay: 0.03, startHz: 1380, endHz: 2760, dur: 0.11, vol: 0.12 },
    ];

    for (let i = 0; i < chimes.length; i++) {
      const c = chimes[i];
      const t0 = now + c.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(c.startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(c.endHz, t0 + c.dur);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(c.vol, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + c.dur);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + c.dur + 0.01);
    }
  }

  /**
   * 衣櫃／選單清脆 UI 點擊音效
   */
  public playUiClick(pitchScale = 1): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const baseHz = Math.max(420, 1280 * pitchScale);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.32, now + 0.045);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.065);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /**
   * 尚未達成解鎖條件的鎖定提示微震短音
   */
  public playUiLocked(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /**
   * 拾取微光碎片音效：高頻正弦波 1100Hz 快速跳升至 1650Hz，帶短促水晶回音感
   */
  public playPickupShard(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 主水晶叮噹聲（1100Hz -> 1650Hz）
    const mainOsc = ctx.createOscillator();
    const mainGain = ctx.createGain();
    mainOsc.type = 'sine';
    mainOsc.frequency.setValueAtTime(1100, now);
    mainOsc.frequency.exponentialRampToValueAtTime(1650, now + 0.048);

    mainGain.gain.setValueAtTime(0.001, now);
    mainGain.gain.linearRampToValueAtTime(0.18, now + 0.008);
    mainGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);

    mainOsc.connect(mainGain).connect(out);
    mainOsc.start(now);
    mainOsc.stop(now + 0.21);

    // 短促清亮回音餘韻（延遲 60ms 輕聲重現 1650Hz）
    const echoTime = now + 0.06;
    const echoOsc = ctx.createOscillator();
    const echoGain = ctx.createGain();
    echoOsc.type = 'sine';
    echoOsc.frequency.setValueAtTime(1650, echoTime);
    echoOsc.frequency.exponentialRampToValueAtTime(1680, echoTime + 0.16);

    echoGain.gain.setValueAtTime(0.001, echoTime);
    echoGain.gain.linearRampToValueAtTime(0.075, echoTime + 0.01);
    echoGain.gain.exponentialRampToValueAtTime(0.0006, echoTime + 0.22);

    echoOsc.connect(echoGain).connect(out);
    echoOsc.start(echoTime);
    echoOsc.stop(echoTime + 0.23);
  }

  /**
   * 解鎖新造型神聖和弦音效：連續三個快速上升的清亮音階 C6 -> E6 -> G6
   */
  public playUnlockSkin(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    // C6 (1046.50 Hz), E6 (1318.51 Hz), G6 (1567.98 Hz)
    const notes: Array<{ delay: number; freq: number; dur: number; peak: number }> = [
      { delay: 0, freq: 1046.5, dur: 0.34, peak: 0.14 },
      { delay: 0.07, freq: 1318.51, dur: 0.36, peak: 0.15 },
      { delay: 0.14, freq: 1567.98, dur: 0.48, peak: 0.17 },
    ];

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const t0 = now + n.delay;

      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(n.freq, t0);

      bodyGain.gain.setValueAtTime(0.001, t0);
      bodyGain.gain.linearRampToValueAtTime(n.peak, t0 + 0.014);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, t0 + n.dur);

      bodyOsc.connect(bodyGain).connect(out);
      bodyOsc.start(t0);
      bodyOsc.stop(t0 + n.dur + 0.01);

      // 疊加輕柔三角波泛音提升神聖共鳴感
      const shimmerOsc = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmerOsc.type = 'triangle';
      shimmerOsc.frequency.setValueAtTime(n.freq * 2, t0);

      shimmerGain.gain.setValueAtTime(0.001, t0);
      shimmerGain.gain.linearRampToValueAtTime(n.peak * 0.22, t0 + 0.01);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0005, t0 + n.dur * 0.72);

      shimmerOsc.connect(shimmerGain).connect(out);
      shimmerOsc.start(t0);
      shimmerOsc.stop(t0 + n.dur * 0.75);
    }
  }

  /**
   * 主角受傷音效：低沉鋸齒波從 180Hz 快速下墜至 55Hz，搭配短促白噪音衝擊
   */
  public playPlayerHurt(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const hurtDur = 0.24;

    // 1. 低沉鋸齒波下墜警告感 (180Hz -> 55Hz)
    const sawOsc = ctx.createOscillator();
    const lowpass = ctx.createBiquadFilter();
    const sawGain = ctx.createGain();

    sawOsc.type = 'sawtooth';
    sawOsc.frequency.setValueAtTime(180, now);
    sawOsc.frequency.exponentialRampToValueAtTime(55, now + 0.21);

    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(920, now);
    lowpass.frequency.exponentialRampToValueAtTime(220, now + hurtDur);

    sawGain.gain.setValueAtTime(0.001, now);
    sawGain.gain.linearRampToValueAtTime(0.28, now + 0.008);
    sawGain.gain.exponentialRampToValueAtTime(0.0008, now + hurtDur);

    sawOsc.connect(lowpass).connect(sawGain).connect(out);
    sawOsc.start(now);
    sawOsc.stop(now + hurtDur + 0.01);

    // 2. 短促白噪音衝擊感
    if (this.noiseBuffer) {
      const noiseDur = 0.09;
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = this.noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.Q.setValueAtTime(1.2, now);
      bandpass.frequency.setValueAtTime(1400, now);
      bandpass.frequency.exponentialRampToValueAtTime(320, now + noiseDur);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(0.26, now + 0.005);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDur);

      noiseSource.connect(bandpass).connect(noiseGain).connect(out);
      noiseSource.start(now);
      noiseSource.stop(now + noiseDur + 0.01);
    }
  }

  /**
   * 月光治療藥水音效：柔和帶有光澤的雙正弦波和弦（523Hz 與 784Hz）緩慢上升
   */
  public playHeal(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const duration = 0.62;
    const baseFrequencies = [523, 784];

    for (let i = 0; i < baseFrequencies.length; i++) {
      const startFreq = baseFrequencies[i];
      const endFreq = startFreq * 1.122; // 溫柔緩慢上揚一個全音，營造治癒升騰感

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.88);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.13, now + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + duration);

      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + duration + 0.01);

      // 輕微高八度光澤泛音，呈現月光藥水透亮質感
      const shimmerStart = now + 0.06;
      const shimmerDur = 0.52;
      const shimmerOsc = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmerOsc.type = 'sine';
      shimmerOsc.frequency.setValueAtTime(startFreq * 2, shimmerStart);
      shimmerOsc.frequency.exponentialRampToValueAtTime(endFreq * 2, shimmerStart + shimmerDur);

      shimmerGain.gain.setValueAtTime(0.001, shimmerStart);
      shimmerGain.gain.linearRampToValueAtTime(0.045, shimmerStart + 0.1);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0004, shimmerStart + shimmerDur);

      shimmerOsc.connect(shimmerGain).connect(out);
      shimmerOsc.start(shimmerStart);
      shimmerOsc.stop(shimmerStart + shimmerDur + 0.01);
    }
  }

  /**
   * 營地彩蛋：摸兔子的軟萌叫聲（正弦波從 620Hz 滑升至 980Hz 再微降，約 0.12 秒）
   */
  public playRabbitSqueak(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const duration = 0.12;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.065);
    osc.frequency.exponentialRampToValueAtTime(830, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration + 0.008);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /**
   * 營地彩蛋：金屬提燈晃動聲（高頻三角波 1480Hz 與 1960Hz 交疊的清脆金屬風鈴聲）
   */
  public playLanternChime(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const chimes: Array<{ delay: number; freq: number; dur: number; peak: number }> = [
      { delay: 0, freq: 1480, dur: 0.42, peak: 0.13 },
      { delay: 0.032, freq: 1960, dur: 0.48, peak: 0.11 },
      { delay: 0.11, freq: 1480, dur: 0.34, peak: 0.055 },
    ];

    for (let i = 0; i < chimes.length; i++) {
      const c = chimes[i];
      const t0 = now + c.delay;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(c.freq, t0);
      osc.frequency.exponentialRampToValueAtTime(c.freq * 0.985, t0 + c.dur);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(c.peak, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0006, t0 + c.dur);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + c.dur + 0.01);
    }
  }

  /**
   * 營地彩蛋：撥旺營火聲（短促的低通白噪音爆裂聲 ＋ 低頻溫暖轟鳴）
   */
  public playFireCrack(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 1. 低頻溫暖火焰轟鳴 (118Hz -> 48Hz)
    const rumbleDur = 0.28;
    const rumbleOsc = ctx.createOscillator();
    const rumbleFilter = ctx.createBiquadFilter();
    const rumbleGain = ctx.createGain();

    rumbleOsc.type = 'triangle';
    rumbleOsc.frequency.setValueAtTime(118, now);
    rumbleOsc.frequency.exponentialRampToValueAtTime(48, now + rumbleDur);

    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(220, now);

    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.24, now + 0.025);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0008, now + rumbleDur);

    rumbleOsc.connect(rumbleFilter).connect(rumbleGain).connect(out);
    rumbleOsc.start(now);
    rumbleOsc.stop(now + rumbleDur + 0.01);

    // 2. 短促低通白噪音火花爆裂聲
    if (this.noiseBuffer) {
      const crackOffsets = [0, 0.055];
      for (let i = 0; i < crackOffsets.length; i++) {
        const t0 = now + crackOffsets[i];
        const dur = i === 0 ? 0.14 : 0.09;

        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = this.noiseBuffer;

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(i === 0 ? 1050 : 1450, t0);
        lowpass.frequency.exponentialRampToValueAtTime(340, t0 + dur);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.001, t0);
        noiseGain.gain.linearRampToValueAtTime(i === 0 ? 0.28 : 0.18, t0 + 0.006);
        noiseGain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);

        noiseSrc.connect(lowpass).connect(noiseGain).connect(out);
        noiseSrc.start(t0);
        noiseSrc.stop(t0 + dur + 0.01);
      }
    }
  }

  /**
   * 營地彩蛋：觸碰蘑菇的 Q 彈音效（正弦波快速上下顫音 400Hz -> 750Hz -> 500Hz）
   */
  public playMushroomBoing(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const duration = 0.24;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, now);
    osc.frequency.exponentialRampToValueAtTime(750, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(500, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(635, now + 0.175);
    osc.frequency.exponentialRampToValueAtTime(505, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /**
   * 巨型 Boss 專屬音效：登場／蓄力咆哮（低頻鋸齒波 95Hz -> 42Hz ＋ 低通濾波 ＋ 微弱白噪音氣流，約 0.65 秒）
   */
  public playBossRoar(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const duration = 0.65;

    // 1. 低頻鋸齒波深沉低吼 (95Hz 緩慢下潛至 42Hz)
    const roarOsc = ctx.createOscillator();
    const lowpass = ctx.createBiquadFilter();
    const roarGain = ctx.createGain();

    roarOsc.type = 'sawtooth';
    roarOsc.frequency.setValueAtTime(95, now);
    roarOsc.frequency.exponentialRampToValueAtTime(42, now + duration);

    lowpass.type = 'lowpass';
    lowpass.Q.setValueAtTime(2.6, now);
    lowpass.frequency.setValueAtTime(460, now);
    lowpass.frequency.exponentialRampToValueAtTime(145, now + duration);

    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    roarGain.gain.setValueAtTime(0.29, now + 0.32);
    roarGain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    roarOsc.connect(lowpass).connect(roarGain).connect(out);
    roarOsc.start(now);
    roarOsc.stop(now + duration + 0.02);

    // 2. 微弱白噪音氣流共鳴，增加重裝巨像厚重呼吸壓迫感
    if (this.noiseBuffer) {
      const airSrc = ctx.createBufferSource();
      airSrc.buffer = this.noiseBuffer;
      airSrc.loop = true;

      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'lowpass';
      airFilter.Q.setValueAtTime(1.1, now);
      airFilter.frequency.setValueAtTime(680, now);
      airFilter.frequency.exponentialRampToValueAtTime(210, now + duration);

      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.001, now);
      airGain.gain.linearRampToValueAtTime(0.09, now + 0.09);
      airGain.gain.exponentialRampToValueAtTime(0.0006, now + duration);

      airSrc.connect(airFilter).connect(airGain).connect(out);
      airSrc.start(now);
      airSrc.stop(now + duration + 0.02);
    }
  }

  /**
   * 巨型 Boss 專屬音效：震地重劈砸地（極低頻正弦波 110Hz 瞬間下墜至 28Hz ＋ 爆裂白噪音震波）
   */
  public playBossSlam(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 1. 極低頻正弦波重擊衝擊 (110Hz 瞬間下墜至 28Hz)
    const impactDur = 0.45;
    const impactOsc = ctx.createOscillator();
    const impactGain = ctx.createGain();

    impactOsc.type = 'sine';
    impactOsc.frequency.setValueAtTime(110, now);
    impactOsc.frequency.exponentialRampToValueAtTime(28, now + 0.095);

    impactGain.gain.setValueAtTime(0.001, now);
    impactGain.gain.linearRampToValueAtTime(0.48, now + 0.006);
    impactGain.gain.exponentialRampToValueAtTime(0.0008, now + impactDur);

    impactOsc.connect(impactGain).connect(out);
    impactOsc.start(now);
    impactOsc.stop(now + impactDur + 0.02);

    // 2. 爆裂白噪音震波，表現重錘砸碎石板的崩裂震撼感
    if (this.noiseBuffer) {
      const shockDur = 0.38;
      const shockSrc = ctx.createBufferSource();
      shockSrc.buffer = this.noiseBuffer;

      const shockFilter = ctx.createBiquadFilter();
      shockFilter.type = 'lowpass';
      shockFilter.Q.setValueAtTime(1.4, now);
      shockFilter.frequency.setValueAtTime(2200, now);
      shockFilter.frequency.exponentialRampToValueAtTime(150, now + shockDur);

      const shockGain = ctx.createGain();
      shockGain.gain.setValueAtTime(0.001, now);
      shockGain.gain.linearRampToValueAtTime(0.36, now + 0.005);
      shockGain.gain.exponentialRampToValueAtTime(0.0008, now + shockDur);

      shockSrc.connect(shockFilter).connect(shockGain).connect(out);
      shockSrc.start(now);
      shockSrc.stop(now + shockDur + 0.02);
    }
  }

  /**
   * 聖光月輪法杖：紫藍追蹤魔法光彈發射音效
   */
  public playMagicCast(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);

    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.19);

    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(1320, now + 0.02);
    chime.frequency.exponentialRampToValueAtTime(1960, now + 0.16);

    chimeGain.gain.setValueAtTime(0.001, now + 0.02);
    chimeGain.gain.linearRampToValueAtTime(0.08, now + 0.032);
    chimeGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.17);

    chime.connect(chimeGain).connect(out);
    chime.start(now + 0.02);
    chime.stop(now + 0.18);
  }

  /**
   * 星辰獵月弓：清脆彈弦與高速光箭破空聲
   */
  public playBowShoot(volumeScale = 1): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const v = Math.max(0.2, Math.min(1, volumeScale));

    // 弓弦回彈震動
    const stringOsc = ctx.createOscillator();
    const stringGain = ctx.createGain();
    stringOsc.type = 'triangle';
    stringOsc.frequency.setValueAtTime(360, now);
    stringOsc.frequency.exponentialRampToValueAtTime(125, now + 0.09);

    stringGain.gain.setValueAtTime(0.001, now);
    stringGain.gain.linearRampToValueAtTime(0.22 * v, now + 0.005);
    stringGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.1);

    stringOsc.connect(stringGain).connect(out);
    stringOsc.start(now);
    stringOsc.stop(now + 0.11);

    // 高速破空箭嘯
    if (this.noiseBuffer) {
      const dur = 0.085;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.Q.setValueAtTime(2.8, now);
      bandpass.frequency.setValueAtTime(3400, now);
      bandpass.frequency.exponentialRampToValueAtTime(980, now + dur);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.linearRampToValueAtTime(0.22 * v, now + 0.006);
      noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      noiseSrc.connect(bandpass).connect(noiseGain).connect(out);
      noiseSrc.start(now);
      noiseSrc.stop(now + dur + 0.01);
    }
  }

  /**
   * 五把武器專屬主動戰技施放共鳴聲
   */
  public playSkillBurst(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const sweepOsc = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweepOsc.type = 'sawtooth';
    sweepOsc.frequency.setValueAtTime(180, now);
    sweepOsc.frequency.exponentialRampToValueAtTime(740, now + 0.14);
    sweepOsc.frequency.exponentialRampToValueAtTime(320, now + 0.34);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.34);

    sweepGain.gain.setValueAtTime(0.001, now);
    sweepGain.gain.linearRampToValueAtTime(0.24, now + 0.018);
    sweepGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.35);

    sweepOsc.connect(filter).connect(sweepGain).connect(out);
    sweepOsc.start(now);
    sweepOsc.stop(now + 0.36);

    if (this.noiseBuffer) {
      const burstSrc = ctx.createBufferSource();
      burstSrc.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.8, now);
      bp.frequency.setValueAtTime(1800, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.28);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.28, now + 0.012);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.29);

      burstSrc.connect(bp).connect(nGain).connect(out);
      burstSrc.start(now);
      burstSrc.stop(now + 0.3);
    }
  }

  /**
   * 月光鍛造打鐵音效：模擬鐵鎚敲擊月光鐵砧的清脆金屬共鳴聲
   * 結合 1320Hz ＋ 2640Hz 高頻金屬三角波泛音與短促清亮回響，持續約 0.35 秒
   */
  public playForgeUpgrade(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const totalDuration = 0.35;

    // 1. 鐵鎚敲擊鐵砧瞬間衝擊（短促低中頻敲擊感 + 金屬火花噪音）
    const strikeOsc = ctx.createOscillator();
    const strikeGain = ctx.createGain();
    strikeOsc.type = 'sine';
    strikeOsc.frequency.setValueAtTime(290, now);
    strikeOsc.frequency.exponentialRampToValueAtTime(92, now + 0.055);

    strikeGain.gain.setValueAtTime(0.001, now);
    strikeGain.gain.linearRampToValueAtTime(0.28, now + 0.004);
    strikeGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);

    strikeOsc.connect(strikeGain).connect(out);
    strikeOsc.start(now);
    strikeOsc.stop(now + 0.075);

    if (this.noiseBuffer) {
      const sparkSrc = ctx.createBufferSource();
      sparkSrc.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(3.2, now);
      bp.frequency.setValueAtTime(3200, now);
      bp.frequency.exponentialRampToValueAtTime(1100, now + 0.045);

      const sparkGain = ctx.createGain();
      sparkGain.gain.setValueAtTime(0.001, now);
      sparkGain.gain.linearRampToValueAtTime(0.22, now + 0.003);
      sparkGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.048);

      sparkSrc.connect(bp).connect(sparkGain).connect(out);
      sparkSrc.start(now);
      sparkSrc.stop(now + 0.055);
    }

    // 2. 高頻金屬三角波 1320Hz ＋ 2640Hz 泛音主共鳴
    const harmonics: Array<{ freq: number; peak: number; dur: number }> = [
      { freq: 1320, peak: 0.22, dur: totalDuration },
      { freq: 2640, peak: 0.14, dur: 0.27 },
    ];

    for (let i = 0; i < harmonics.length; i++) {
      const h = harmonics[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(h.freq, now);
      osc.frequency.exponentialRampToValueAtTime(h.freq * 0.992, now + h.dur);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(h.peak, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0007, now + h.dur);

      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + h.dur + 0.01);
    }

    // 3. 短促清亮回響餘韻（延遲 65ms 重現輕脆泛音）
    const echoTime = now + 0.065;
    const echoDur = totalDuration - 0.065;
    const echoFreqs = [1320, 2640];
    for (let i = 0; i < echoFreqs.length; i++) {
      const echoOsc = ctx.createOscillator();
      const echoGain = ctx.createGain();

      echoOsc.type = 'triangle';
      echoOsc.frequency.setValueAtTime(echoFreqs[i], echoTime);

      echoGain.gain.setValueAtTime(0.001, echoTime);
      echoGain.gain.linearRampToValueAtTime(i === 0 ? 0.075 : 0.048, echoTime + 0.008);
      echoGain.gain.exponentialRampToValueAtTime(0.0006, echoTime + echoDur);

      echoOsc.connect(echoGain).connect(out);
      echoOsc.start(echoTime);
      echoOsc.stop(echoTime + echoDur + 0.01);
    }
  }

  /**
   * 黑蝕水晶柱碎裂音效：高頻晶體清脆炸裂聲 + 紫金能量衝擊波低頻震響
   */
  public playCrystalShatter(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 1. 低中頻晶柱崩解衝擊波
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = 'triangle';
    boomOsc.frequency.setValueAtTime(165, now);
    boomOsc.frequency.exponentialRampToValueAtTime(48, now + 0.24);

    boomGain.gain.setValueAtTime(0.001, now);
    boomGain.gain.linearRampToValueAtTime(0.32, now + 0.008);
    boomGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.25);

    boomOsc.connect(boomGain).connect(out);
    boomOsc.start(now);
    boomOsc.stop(now + 0.26);

    // 2. 清脆玻璃/水晶高頻碎片飛濺噪音
    if (this.noiseBuffer) {
      const shatterSrc = ctx.createBufferSource();
      shatterSrc.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600, now);
      hp.Q.setValueAtTime(1.4, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.3, now + 0.005);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);

      shatterSrc.connect(hp).connect(nGain).connect(out);
      shatterSrc.start(now);
      shatterSrc.stop(now + 0.23);
    }

    // 3. 多聲道高頻晶體碎音泛音（模擬水晶碎片散落叮噹共鳴）
    const chimes: Array<{ freqStart: number; freqEnd: number; delay: number; peak: number; dur: number }> = [
      { freqStart: 2280, freqEnd: 1580, delay: 0.0, peak: 0.16, dur: 0.34 },
      { freqStart: 3180, freqEnd: 2420, delay: 0.025, peak: 0.12, dur: 0.28 },
      { freqStart: 2740, freqEnd: 1960, delay: 0.07, peak: 0.09, dur: 0.26 },
    ];

    for (let i = 0; i < chimes.length; i++) {
      const c = chimes[i];
      const t0 = now + c.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(c.freqStart, t0);
      osc.frequency.exponentialRampToValueAtTime(c.freqEnd, t0 + c.dur);

      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(c.peak, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + c.dur);

      osc.connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + c.dur + 0.01);
    }
  }

  /**
   * 精英怪破防音效：清脆金屬架勢崩碎共鳴 + 重擊震盪
   */
  public playGuardBreak(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(140, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.34, now + 0.006);
    thumpGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.23);
    thump.connect(thumpGain).connect(out);
    thump.start(now);
    thump.stop(now + 0.24);

    const freqs = [987.77, 1479.98, 2217.46];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], now + i * 0.015);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.88, now + 0.34);
      gain.gain.setValueAtTime(0.001, now + i * 0.015);
      gain.gain.linearRampToValueAtTime(0.18 - i * 0.03, now + i * 0.015 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0007, now + 0.35);
      osc.connect(gain).connect(out);
      osc.start(now + i * 0.015);
      osc.stop(now + 0.36);
    }
  }

  /**
   * 完美閃避極限共鳴音效：清亮星月鐘鳴與時間凝滯氣流
   */
  public playPerfectDodge(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 時間慢動作低頻下潛感
    const warp = ctx.createOscillator();
    const warpGain = ctx.createGain();
    warp.type = 'sine';
    warp.frequency.setValueAtTime(280, now);
    warp.frequency.exponentialRampToValueAtTime(64, now + 0.32);
    warpGain.gain.setValueAtTime(0.001, now);
    warpGain.gain.linearRampToValueAtTime(0.24, now + 0.01);
    warpGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
    warp.connect(warpGain).connect(out);
    warp.start(now);
    warp.stop(now + 0.35);

    // 雙音星月共鳴鐘響
    const notes = [1046.5, 1567.98, 2093.0];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.16 - i * 0.025, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.38);
      osc.connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.39);
    }
  }

  /**
   * 緋紅太刀拔刀／納刀「鏘」聲：清脆高頻鋼刃共鳴＋短促出鞘摩擦聲
   */
  public playKatanaDraw(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 1. 刀鍔扣合短促低沉咔響
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(210, now);
    clickOsc.frequency.exponentialRampToValueAtTime(62, now + 0.045);
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(0.24, now + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);
    clickOsc.connect(clickGain).connect(out);
    clickOsc.start(now);
    clickOsc.stop(now + 0.055);

    // 2. 清脆金屬刀身出鞘共鳴泛音（「鏘——」）
    const rings: Array<{ startHz: number; endHz: number; delay: number; dur: number; peak: number }> = [
      { startHz: 2140, endHz: 2460, delay: 0.012, dur: 0.24, peak: 0.16 },
      { startHz: 3280, endHz: 3560, delay: 0.018, dur: 0.2, peak: 0.11 },
      { startHz: 4320, endHz: 4180, delay: 0.024, dur: 0.16, peak: 0.07 },
    ];
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const t0 = now + r.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(r.startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(r.endHz, t0 + r.dur);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(r.peak, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + r.dur);
      osc.connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + r.dur + 0.01);
    }

    // 3. 銳利刀刃滑過鯉口的高頻擦風
    if (this.noiseBuffer) {
      const slideDur = 0.075;
      const slideSrc = ctx.createBufferSource();
      slideSrc.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(4.2, now);
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(5200, now + slideDur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.18, now + 0.008);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + slideDur);

      slideSrc.connect(bp).connect(nGain).connect(out);
      slideSrc.start(now);
      slideSrc.stop(now + slideDur + 0.01);
    }
  }

  /**
   * 緋紅太刀銳利破空揮砍聲：高速利刃破風掃頻 ＋ 短促鋼刃嘯鳴
   */
  public playKatanaSlash(comboStep = 1): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const step = Math.max(1, Math.min(4, comboStep));
    const dur = step >= 3 ? 0.125 : 0.095;

    if (this.noiseBuffer) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(3.6, now);
      bp.frequency.setValueAtTime(step === 2 ? 3600 : 3200, now);
      bp.frequency.exponentialRampToValueAtTime(step >= 3 ? 520 : 680, now + dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(step >= 3 ? 0.34 : 0.28, now + 0.007);
      nGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      noiseSrc.connect(bp).connect(nGain).connect(out);
      noiseSrc.start(now);
      noiseSrc.stop(now + dur + 0.01);
    }

    // 細刃高速揮斬高頻劍嘯
    const edgeOsc = ctx.createOscillator();
    const edgeGain = ctx.createGain();
    edgeOsc.type = 'triangle';
    edgeOsc.frequency.setValueAtTime(1650 + step * 140, now);
    edgeOsc.frequency.exponentialRampToValueAtTime(760, now + 0.075);

    edgeGain.gain.setValueAtTime(0.001, now);
    edgeGain.gain.linearRampToValueAtTime(0.11, now + 0.005);
    edgeGain.gain.exponentialRampToValueAtTime(0.0007, now + 0.08);

    edgeOsc.connect(edgeGain).connect(out);
    edgeOsc.start(now);
    edgeOsc.stop(now + 0.085);
  }

  /**
   * 太刀無雙「居合連續閃斬」高頻劍鳴：瞬閃撕裂空間的高音刃鳴與俐落衝擊（含動態餘裕防破音）
   */
  public playKatanaUltFlash(flashIndex = 0): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const isFinale = flashIndex >= 7;
    const basePitch = 2360 + (flashIndex % 6) * 155;

    const pingOsc = ctx.createOscillator();
    const pingGain = ctx.createGain();
    pingOsc.type = 'sine';
    pingOsc.frequency.setValueAtTime(basePitch, now);
    pingOsc.frequency.exponentialRampToValueAtTime(basePitch * 1.38, now + 0.042);
    pingOsc.frequency.exponentialRampToValueAtTime(basePitch * 0.9, now + 0.145);
    pingGain.gain.setValueAtTime(0.001, now);
    pingGain.gain.linearRampToValueAtTime(isFinale ? 0.16 : 0.12, now + 0.004);
    pingGain.gain.exponentialRampToValueAtTime(0.0007, now + 0.155);
    pingOsc.connect(pingGain).connect(out);
    pingOsc.start(now);
    pingOsc.stop(now + 0.165);

    const overtoneOsc = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    overtoneOsc.type = 'triangle';
    overtoneOsc.frequency.setValueAtTime(basePitch * 1.48, now);
    overtoneOsc.frequency.exponentialRampToValueAtTime(basePitch * 1.15, now + 0.1);
    overtoneGain.gain.setValueAtTime(0.001, now);
    overtoneGain.gain.linearRampToValueAtTime(isFinale ? 0.085 : 0.062, now + 0.003);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.11);
    overtoneOsc.connect(overtoneGain).connect(out);
    overtoneOsc.start(now);
    overtoneOsc.stop(now + 0.12);

    if (this.noiseBuffer) {
      const sliceDur = isFinale ? 0.095 : 0.068;
      const sliceSrc = ctx.createBufferSource();
      sliceSrc.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.Q.setValueAtTime(3.6, now);
      hp.frequency.setValueAtTime(4100, now);
      hp.frequency.exponentialRampToValueAtTime(1050, now + sliceDur);

      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.001, now);
      sGain.gain.linearRampToValueAtTime(isFinale ? 0.22 : 0.16, now + 0.004);
      sGain.gain.exponentialRampToValueAtTime(0.0008, now + sliceDur);

      sliceSrc.connect(hp).connect(sGain).connect(out);
      sliceSrc.start(now);
      sliceSrc.stop(now + sliceDur + 0.01);
    }
  }

  /**
   * 蒼白聖女專屬：空靈詠唱蓄力音（柔和歌聲諧波和弦 ＋ 飄渺月風濾波氣流，約 0.8 秒）
   */
  public playSaintessChant(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const dur = 0.82;
    const choirNotes: Array<{ startHz: number; endHz: number; type: OscillatorType; peak: number; delay: number }> = [
      { startHz: 440, endHz: 493.88, type: 'sine', peak: 0.12, delay: 0 },
      { startHz: 659.25, endHz: 739.99, type: 'sine', peak: 0.1, delay: 0.04 },
      { startHz: 1174.66, endHz: 1318.51, type: 'triangle', peak: 0.055, delay: 0.09 },
    ];

    for (let i = 0; i < choirNotes.length; i++) {
      const n = choirNotes[i];
      const t0 = now + n.delay;
      const noteDur = dur - n.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(n.endHz, t0 + noteDur * 0.88);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(n.peak, t0 + 0.16);
      gain.gain.setValueAtTime(n.peak * 0.85, t0 + noteDur * 0.56);
      gain.gain.exponentialRampToValueAtTime(0.0006, t0 + noteDur);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + noteDur + 0.02);
    }

    if (this.noiseBuffer) {
      const airSrc = ctx.createBufferSource();
      airSrc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(4.2, now);
      bp.frequency.setValueAtTime(980, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.075, now + 0.18);
      nGain.gain.exponentialRampToValueAtTime(0.0006, now + dur);

      airSrc.connect(bp).connect(nGain).connect(out);
      airSrc.start(now);
      airSrc.stop(now + dur + 0.02);
    }
  }

  /**
   * 蒼白聖女專屬：高能幻影月光射線發射聲（穿透高頻光束掃頻 ＋ 厚實能量震波）
   */
  public playSaintessBeam(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;
    const dur = 0.48;

    const beamOsc = ctx.createOscillator();
    const beamFilter = ctx.createBiquadFilter();
    const beamGain = ctx.createGain();
    beamOsc.type = 'sawtooth';
    beamOsc.frequency.setValueAtTime(860, now);
    beamOsc.frequency.exponentialRampToValueAtTime(145, now + dur);

    beamFilter.type = 'bandpass';
    beamFilter.Q.setValueAtTime(2.8, now);
    beamFilter.frequency.setValueAtTime(2800, now);
    beamFilter.frequency.exponentialRampToValueAtTime(420, now + dur);

    beamGain.gain.setValueAtTime(0.001, now);
    beamGain.gain.linearRampToValueAtTime(0.32, now + 0.014);
    beamGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    beamOsc.connect(beamFilter).connect(beamGain).connect(out);
    beamOsc.start(now);
    beamOsc.stop(now + dur + 0.02);

    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(160, now);
    subOsc.frequency.exponentialRampToValueAtTime(42, now + 0.32);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.36, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

    subOsc.connect(subGain).connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.35);

    if (this.noiseBuffer) {
      const plasmaSrc = ctx.createBufferSource();
      plasmaSrc.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.Q.setValueAtTime(1.8, now);
      hp.frequency.setValueAtTime(3400, now);
      hp.frequency.exponentialRampToValueAtTime(760, now + 0.38);

      const pGain = ctx.createGain();
      pGain.gain.setValueAtTime(0.001, now);
      pGain.gain.linearRampToValueAtTime(0.28, now + 0.01);
      pGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.39);

      plasmaSrc.connect(hp).connect(pGain).connect(out);
      plasmaSrc.start(now);
      plasmaSrc.stop(now + 0.4);
    }
  }

  /**
   * 蒼白聖女專屬：護盾破碎／共鳴晶石爆裂音效（清脆玻璃高頻碎響 ＋ 多層水晶叮噹飛濺）
   */
  public playShieldBreak(): void {
    const ready = this.getReadyNodes();
    if (!ready) return;

    const { ctx, out, now } = ready;

    // 1. 護盾能量罩爆裂瞬震
    const burstOsc = ctx.createOscillator();
    const burstGain = ctx.createGain();
    burstOsc.type = 'triangle';
    burstOsc.frequency.setValueAtTime(220, now);
    burstOsc.frequency.exponentialRampToValueAtTime(48, now + 0.28);
    burstGain.gain.setValueAtTime(0.001, now);
    burstGain.gain.linearRampToValueAtTime(0.34, now + 0.006);
    burstGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.29);
    burstOsc.connect(burstGain).connect(out);
    burstOsc.start(now);
    burstOsc.stop(now + 0.3);

    // 2. 清脆玻璃／水晶爆裂高頻碎片噪音
    if (this.noiseBuffer) {
      const glassSrc = ctx.createBufferSource();
      glassSrc.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, now);
      hp.Q.setValueAtTime(1.7, now);

      const gGain = ctx.createGain();
      gGain.gain.setValueAtTime(0.001, now);
      gGain.gain.linearRampToValueAtTime(0.36, now + 0.004);
      gGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

      glassSrc.connect(hp).connect(gGain).connect(out);
      glassSrc.start(now);
      glassSrc.stop(now + 0.29);
    }

    // 3. 多層水晶碎片星散清脆餘音
    const shards: Array<{ startHz: number; endHz: number; delay: number; dur: number; peak: number }> = [
      { startHz: 2860, endHz: 2120, delay: 0.0, dur: 0.36, peak: 0.16 },
      { startHz: 3920, endHz: 3040, delay: 0.022, dur: 0.32, peak: 0.13 },
      { startHz: 4680, endHz: 3520, delay: 0.048, dur: 0.28, peak: 0.1 },
      { startHz: 2340, endHz: 1760, delay: 0.095, dur: 0.3, peak: 0.085 },
    ];
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      const t0 = now + s.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(s.startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(s.endHz, t0 + s.dur);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(s.peak, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + s.dur);
      osc.connect(g).connect(out);
      osc.start(t0);
      osc.stop(t0 + s.dur + 0.01);
    }
  }
}

export const soundManager = new SoundManager();
export const ensureAudioReady = (): boolean => soundManager.ensureAudioReady();
export const unlockAudio = (): void => soundManager.unlockAudio();
export default soundManager;
