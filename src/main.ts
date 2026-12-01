import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createEnemyManager } from './game/enemies';
import { createPlayer, type SkinId, type WeaponType } from './game/player';
import { saveManager, SKIN_PRICES } from './game/saveData';
import { soundManager } from './game/sound';
import { createWorld } from './game/world';
import './pwa';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister().catch(() => {});
    }
  });
  if ('caches' in window) {
    caches.keys().then((keys) => {
      for (const key of keys) {
        if (key.includes('workbox') || key.includes('threejs')) {
          caches.delete(key).catch(() => {});
        }
      }
    });
  }
}

// =========================================================================
// 1. 離線狀態與 PWA 新版本一鍵更新通知
// =========================================================================
const offlineBanner = document.getElementById('offline-banner') as HTMLElement;
function syncOnlineStatus(): void {
  offlineBanner.classList.toggle('visible', !navigator.onLine);
}
window.addEventListener('online', syncOnlineStatus);
window.addEventListener('offline', syncOnlineStatus);
syncOnlineStatus();

const updateBanner = document.getElementById('update-banner') as HTMLElement;
const btnApplyUpdate = document.getElementById('btn-apply-update') as HTMLButtonElement;
const btnDismissUpdate = document.getElementById('btn-dismiss-update') as HTMLButtonElement;

window.addEventListener('pwa:update-available', () => {
  updateBanner.classList.add('visible');
});

btnApplyUpdate.addEventListener('click', () => {
  btnApplyUpdate.textContent = '更新中…';
  btnApplyUpdate.disabled = true;
  window.dispatchEvent(new CustomEvent('pwa:apply-update'));
});

btnDismissUpdate.addEventListener('click', () => {
  updateBanner.classList.remove('visible');
});

// =========================================================================
// 2. 首次觸碰畫面自動解鎖 iOS Safari Web Audio
// =========================================================================
(['touchstart', 'pointerdown', 'keydown'] as const).forEach((evt) => {
  window.addEventListener(evt, () => soundManager.unlock(), { once: true, passive: true });
});

// =========================================================================
// 3. WebGL Renderer & Software WebGL Guard (iPhone 15 Retina 最佳化)
// =========================================================================
const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
const loadingStatus = document.getElementById('loading-status') as HTMLElement;

const isSoftwareGl = (() => {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return true;
  const ext = probe.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
  const gpu = String(probe.getParameter(param));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const container = document.getElementById('game-container') as HTMLElement;
const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  loadingStatus.textContent = 'WebGL 畫面已暫停，正在恢復渲染…';
  loadingOverlay.classList.remove('hidden');
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  loadingOverlay.classList.add('hidden');
});

// =========================================================================
// 4. 場景初始化、環境反射與獨立場景模組 (./game/world)
// =========================================================================
const scene = new THREE.Scene();

const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.36;
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 140);
const world = createWorld(scene);

// =========================================================================
// 6. 載入獨立主角模組 (./game/player)、存檔造型與怪物管理器 (./game/enemies)
// =========================================================================
const player = createPlayer(scene);
let saveData = saveManager.load();
player.setSkin(saveData.equippedSkin);

const enemyManager = createEnemyManager(scene, {
  camera,
  obstacles: world.getObstacles(),
});

// =========================================================================
// 7. 粒子特效系統
// =========================================================================
interface BurstParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}
const particles: BurstParticle[] = [];
const particleGeo = new THREE.OctahedronGeometry(0.08, 0);

function spawnBurst(
  x: number,
  y: number,
  z: number,
  colorHex: number,
  count = 12,
  speed = 5.5,
  life = 0.45
): void {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.position.set(x, y, z);
    const theta = Math.random() * Math.PI * 2;
    const up = 0.35 + Math.random() * 0.9;
    const spd = speed * (0.45 + Math.random() * 0.75);
    scene.add(mesh);
    particles.push({
      mesh,
      vx: Math.cos(theta) * spd,
      vy: up * spd * 0.75,
      vz: Math.sin(theta) * spd,
      life,
      maxLife: life,
      gravity: 11,
    });
  }
}

function updateParticles(dt: number): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      particles.splice(i, 1);
      continue;
    }
    p.vy -= p.gravity * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y = Math.max(0.04, p.mesh.position.y + p.vy * dt);
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += 7 * dt;
    p.mesh.rotation.y += 6 * dt;
    const t = p.life / p.maxLife;
    p.mesh.scale.setScalar(t);
    p.mesh.material.opacity = t;
  }
}

// =========================================================================
// 8. HUD、戰鬥狀態、虛擬搖桿、攝影機環繞與按鈕綁定
// =========================================================================
const hudState = {
  hp: 100,
  maxHp: 100,
  kills: 0,
  playerHurtInvuln: 0,
  hitstopTimer: 0,
};

const cameraState = {
  yaw: 0,
  pitch: 0.42,
  distance: 6.4,
  targetX: 0,
  targetY: 0.9,
  targetZ: 4.5,
  shakeTimer: 0,
  shakeDuration: 0.1,
  shakeIntensity: 0,
};

const playerHpFill = document.getElementById('player-hp-fill') as HTMLElement;
const playerHpText = document.getElementById('player-hp-text') as HTMLElement;
const killCounterEl = document.getElementById('kill-counter') as HTMLElement;
const dodgeCooldownMask = document.getElementById('dodge-cooldown-mask') as HTMLElement;
const damageVignette = document.getElementById('damage-vignette') as HTMLElement;

function updatePlayerHud(): void {
  const pct = Math.max(0, Math.min(100, (hudState.hp / hudState.maxHp) * 100));
  playerHpFill.style.width = `${pct}%`;
  playerHpText.textContent = `${Math.ceil(hudState.hp)} / ${hudState.maxHp}`;
  killCounterEl.textContent = `討伐 ${hudState.kills}`;
}
updatePlayerHud();

function flashDamageVignette(): void {
  damageVignette.style.opacity = '1';
  window.setTimeout(() => {
    damageVignette.style.opacity = '0';
  }, 160);
}

// 虛擬移動搖桿
const joyState = {
  pointerId: null as number | null,
  centerX: 0,
  centerY: 0,
  maxRadius: 44,
  moveX: 0,
  moveY: 0,
};

const joystickZone = document.getElementById('joystick-zone') as HTMLElement;
const joystickBase = document.getElementById('joystick-base') as HTMLElement;
const joystickKnob = document.getElementById('joystick-knob') as HTMLElement;

function updateJoystickFromPointer(clientX: number, clientY: number): void {
  const dx = clientX - joyState.centerX;
  const dy = clientY - joyState.centerY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, joyState.maxRadius);
  const angle = Math.atan2(dy, dx);
  const kx = Math.cos(angle) * clamped;
  const ky = Math.sin(angle) * clamped;

  joystickKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
  if (dist < 6) {
    joyState.moveX = 0;
    joyState.moveY = 0;
  } else {
    joyState.moveX = kx / joyState.maxRadius;
    joyState.moveY = ky / joyState.maxRadius;
  }
}

joystickZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  soundManager.unlock();
  if (joyState.pointerId !== null) return;
  joyState.pointerId = e.pointerId;
  joystickZone.setPointerCapture(e.pointerId);
  const rect = joystickBase.getBoundingClientRect();
  joyState.centerX = rect.left + rect.width / 2;
  joyState.centerY = rect.top + rect.height / 2;
  joystickZone.classList.add('active');
  updateJoystickFromPointer(e.clientX, e.clientY);
});

joystickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyState.pointerId) return;
  e.preventDefault();
  updateJoystickFromPointer(e.clientX, e.clientY);
});

function resetJoystick(e: PointerEvent): void {
  if (e.pointerId !== joyState.pointerId) return;
  joyState.pointerId = null;
  joyState.moveX = 0;
  joyState.moveY = 0;
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
}
joystickZone.addEventListener('pointerup', resetJoystick);
joystickZone.addEventListener('pointercancel', resetJoystick);

// 右半邊攝影機觸控旋轉
const camTouch = {
  pointerId: null as number | null,
  lastX: 0,
  lastY: 0,
};
const cameraOrbitZone = document.getElementById('camera-orbit-zone') as HTMLElement;

cameraOrbitZone.addEventListener('pointerdown', (e) => {
  soundManager.unlock();
  if (camTouch.pointerId !== null) return;
  camTouch.pointerId = e.pointerId;
  camTouch.lastX = e.clientX;
  camTouch.lastY = e.clientY;
  cameraOrbitZone.setPointerCapture(e.pointerId);
});

cameraOrbitZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== camTouch.pointerId) return;
  const dx = e.clientX - camTouch.lastX;
  const dy = e.clientY - camTouch.lastY;
  camTouch.lastX = e.clientX;
  camTouch.lastY = e.clientY;

  cameraState.yaw -= dx * 0.0062;
  cameraState.pitch = THREE.MathUtils.clamp(cameraState.pitch + dy * 0.0048, 0.18, 1.08);
});

const endCamTouch = (e: PointerEvent) => {
  if (e.pointerId === camTouch.pointerId) {
    camTouch.pointerId = null;
  }
};
cameraOrbitZone.addEventListener('pointerup', endCamTouch);
cameraOrbitZone.addEventListener('pointercancel', endCamTouch);

// 右下角戰鬥按鈕：攻擊 / 閃避 / 跳躍 / 切換武器
let weaponType: WeaponType = 'greatsword';
const btnSwitchWeapon = document.getElementById('btn-switch-weapon') as HTMLElement;
const switchWeaponLabel = document.getElementById('switch-weapon-label') as HTMLElement;

function setWeaponType(next: WeaponType): void {
  weaponType = next;
  const isTwin = weaponType === 'twinblades';
  switchWeaponLabel.textContent = isTwin ? '雙刀' : '大劍';
  btnSwitchWeapon.classList.toggle('twin-mode', isTwin);
}

function handleSwitchWeapon(): void {
  soundManager.unlock();
  const next = player.switchWeapon();
  setWeaponType(next);
  const pos = player.mesh.position;
  spawnBurst(pos.x, 0.8, pos.z, next === 'twinblades' ? 0x38bdf8 : 0x94a3b8, 8, 3.2, 0.28);
}

function handleAttack(): void {
  soundManager.unlock();
  player.triggerAttack();
}

function handleJump(): void {
  soundManager.unlock();
  if (player.triggerJump()) {
    const pos = player.mesh.position;
    spawnBurst(pos.x, 0.08, pos.z, 0x94a3b8, 6, 2.2, 0.28);
  }
}

function handleDodge(): void {
  soundManager.unlock();
  if (player.triggerDodge()) {
    const pos = player.mesh.position;
    spawnBurst(pos.x, 0.45, pos.z, 0x38bdf8, 10, 3.8, 0.32);
  }
}

function bindActionBtn(id: string, fn: () => void): void {
  const btn = document.getElementById(id) as HTMLElement;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.classList.add('pressed');
    fn();
  });
  const release = (e: PointerEvent) => {
    e.stopPropagation();
    btn.classList.remove('pressed');
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('pointerleave', release);
}

bindActionBtn('btn-attack', handleAttack);
bindActionBtn('btn-jump', handleJump);
bindActionBtn('btn-dodge', handleDodge);
bindActionBtn('btn-switch-weapon', handleSwitchWeapon);

// 桌面鍵盤輔助操作
const keys: Record<string, boolean> = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') {
    e.preventDefault();
    handleJump();
  } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    handleDodge();
  } else if (e.code === 'KeyJ' || e.code === 'KeyK' || e.code === 'Enter') {
    handleAttack();
  } else if (e.code === 'KeyQ' || e.code === 'Tab') {
    e.preventDefault();
    handleSwitchWeapon();
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// 右上角音效開關、說明視窗與 PWA 安裝引導
const btnAudio = document.getElementById('btn-audio') as HTMLElement;
const audioLabel = document.getElementById('audio-label') as HTMLElement;
const audioWave = document.getElementById('audio-wave') as HTMLElement;
const audioMuteLine = document.getElementById('audio-mute-line') as HTMLElement;

btnAudio.addEventListener('click', () => {
  soundManager.unlock();
  const nextMuted = !soundManager.isMuted();
  soundManager.setMuted(nextMuted);
  audioLabel.textContent = nextMuted ? '靜音' : '音效';
  audioWave.style.opacity = nextMuted ? '0.18' : '1';
  audioMuteLine.style.display = nextMuted ? 'block' : 'none';
});

const shardCountEl = document.getElementById('shard-count') as HTMLElement;
const btnSwitchSkin = document.getElementById('btn-switch-skin') as HTMLElement;
const skinLabel = document.getElementById('skin-label') as HTMLElement;

function syncSaveHud(): void {
  shardCountEl.textContent = String(saveData.shards);
  const shadowUnlocked = saveData.unlockedSkins.includes('shadow_assassin');

  if (!shadowUnlocked) {
    btnSwitchSkin.classList.remove('shadow-mode');
    btnSwitchSkin.classList.toggle('unlock-ready', saveData.shards >= SKIN_PRICES.shadow_assassin);
    skinLabel.textContent = `解鎖暗影黑兔 (💎${SKIN_PRICES.shadow_assassin})`;
  } else {
    btnSwitchSkin.classList.remove('unlock-ready');
    const isShadow = saveData.equippedSkin === 'shadow_assassin';
    btnSwitchSkin.classList.toggle('shadow-mode', isShadow);
    skinLabel.textContent = isShadow ? '暗影黑兔' : '月光騎士';
  }
}
syncSaveHud();

btnSwitchSkin.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  soundManager.unlock();

  const shadowUnlocked = saveData.unlockedSkins.includes('shadow_assassin');
  if (!shadowUnlocked) {
    const result = saveManager.unlockAndEquipSkin('shadow_assassin');
    saveData = result.data;
    if (result.success) {
      soundManager.playUnlockSkin();
      player.setSkin('shadow_assassin');
      const pos = player.mesh.position;
      spawnBurst(pos.x, 0.9, pos.z, 0xfacc15, 16, 4.5, 0.42);
    }
    syncSaveHud();
    return;
  }

  const nextSkin: SkinId =
    saveData.equippedSkin === 'moonlight_knight' ? 'shadow_assassin' : 'moonlight_knight';
  const result = saveManager.unlockAndEquipSkin(nextSkin);
  saveData = result.data;
  player.setSkin(saveData.equippedSkin);
  const isShadow = saveData.equippedSkin === 'shadow_assassin';
  const pos = player.mesh.position;
  spawnBurst(pos.x, 0.9, pos.z, isShadow ? 0xfacc15 : 0x38bdf8, 10, 3.6, 0.32);
  syncSaveHud();
});

const helpModal = document.getElementById('help-modal') as HTMLElement;
document.getElementById('btn-help')?.addEventListener('click', () => helpModal.classList.add('open'));
document
  .getElementById('close-help-modal')
  ?.addEventListener('click', () => helpModal.classList.remove('open'));

const portraitBanner = document.getElementById('portrait-banner') as HTMLElement;
document
  .getElementById('dismiss-portrait')
  ?.addEventListener('click', () => portraitBanner.classList.remove('visible'));

const btnPwaInstall = document.getElementById('btn-pwa-install') as HTMLElement;
const iosPwaModal = document.getElementById('ios-pwa-modal') as HTMLElement;
document
  .getElementById('close-ios-modal')
  ?.addEventListener('click', () => iosPwaModal.classList.remove('open'));

const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
let deferredInstallPrompt: (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null =
  null;

if (!isStandalone) {
  if (isIOS) {
    btnPwaInstall.style.display = 'inline-flex';
    const label = document.getElementById('pwa-btn-label');
    if (label) label.textContent = '主畫面';
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as typeof deferredInstallPrompt;
    btnPwaInstall.style.display = 'inline-flex';
    const label = document.getElementById('pwa-btn-label');
    if (label) label.textContent = '安裝';
  });
  btnPwaInstall.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        btnPwaInstall.style.display = 'none';
      }
      deferredInstallPrompt = null;
    } else if (isIOS) {
      iosPwaModal.classList.add('open');
    }
  });
}

// =========================================================================
// 9. 戰鬥回饋與主迴圈
// =========================================================================
const _moveInput = { x: 0, y: 0 };

function updateCamera(dt: number): void {
  const pPos = player.mesh.position;
  const followRate = 1 - Math.exp(-11 * dt);
  cameraState.targetX = THREE.MathUtils.lerp(cameraState.targetX, pPos.x, followRate);
  cameraState.targetY = THREE.MathUtils.lerp(cameraState.targetY, pPos.y + 0.92, followRate);
  cameraState.targetZ = THREE.MathUtils.lerp(cameraState.targetZ, pPos.z, followRate);

  const horizDist = Math.cos(cameraState.pitch) * cameraState.distance;
  const vertDist = Math.sin(cameraState.pitch) * cameraState.distance;

  let shakeX = 0;
  let shakeY = 0;
  if (cameraState.shakeTimer > 0) {
    cameraState.shakeTimer = Math.max(0, cameraState.shakeTimer - dt);
    const amp = (cameraState.shakeTimer / cameraState.shakeDuration) * cameraState.shakeIntensity;
    shakeX = (Math.random() - 0.5) * amp;
    shakeY = (Math.random() - 0.5) * amp;
  }

  camera.position.set(
    cameraState.targetX + Math.sin(cameraState.yaw) * horizDist + shakeX,
    cameraState.targetY + vertDist + shakeY,
    cameraState.targetZ + Math.cos(cameraState.yaw) * horizDist
  );
  camera.lookAt(cameraState.targetX, cameraState.targetY, cameraState.targetZ);
}

const clock = new THREE.Clock();
let frameId = 0;

function afterDraw(cb: () => void): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      frameId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      frameId = window.setTimeout(cb, 80);
    }
  };
  frameId = window.setTimeout(poll, 5);
}

function getCombinedMoveInput(): { x: number; y: number } {
  let ix = joyState.moveX;
  let iy = joyState.moveY;
  if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
  if (keys['KeyW'] || keys['ArrowUp']) iy -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) iy += 1;
  _moveInput.x = ix;
  _moveInput.y = iy;
  return _moveInput;
}

function tick(): void {
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (hudState.playerHurtInvuln > 0) {
    hudState.playerHurtInvuln = Math.max(0, hudState.playerHurtInvuln - rawDt);
  }

  // 0.05 秒頓幀期間凍結角色與怪物模擬，僅保留鏡頭微震
  if (hudState.hitstopTimer > 0) {
    hudState.hitstopTimer = Math.max(0, hudState.hitstopTimer - rawDt);
    updateCamera(rawDt);
  } else {
    world.update(rawDt, elapsed, player.mesh.position);

    player.update(rawDt, getCombinedMoveInput(), cameraState.yaw);
    world.resolveCollisions(player.mesh.position, 0.45);
    dodgeCooldownMask.style.transform = `scaleY(${player.getDodgeCooldownRatio().toFixed(3)})`;

    const hitbox = player.getSwordHitbox();
    const combatResult = enemyManager.update(
      rawDt,
      player.mesh.position,
      hitbox,
      camera,
      player.isInvulnerable() || hudState.playerHurtInvuln > 0
    );

    if (combatResult.didHit) {
      hudState.hitstopTimer = 0.05;
      cameraState.shakeTimer = 0.1;
      cameraState.shakeIntensity = hitbox.comboStep === 3 ? 0.24 : 0.15;
    }

    if (combatResult.killedCount > 0) {
      hudState.kills += combatResult.killedCount;
      hudState.hp = Math.min(hudState.maxHp, hudState.hp + 10 * combatResult.killedCount);
      updatePlayerHud();
    }

    if (combatResult.collectedShards > 0) {
      saveData = saveManager.addShards(combatResult.collectedShards);
      syncSaveHud();
    }

    if (combatResult.playerDamaged > 0 && hudState.playerHurtInvuln <= 0) {
      hudState.hp = Math.max(0, hudState.hp - combatResult.playerDamaged);
      hudState.playerHurtInvuln = 0.45;
      cameraState.shakeTimer = 0.1;
      cameraState.shakeIntensity = 0.18;
      flashDamageVignette();
      soundManager.playHit();

      if (hudState.hp <= 0) {
        hudState.hp = hudState.maxHp;
        player.mesh.position.set(0, 0, 5);
        spawnBurst(0, 1, 5, 0x38bdf8, 20, 6, 0.5);
      }
      updatePlayerHud();
    }

    updateParticles(rawDt);
    updateCamera(rawDt);
  }

  renderer.render(scene, camera);

  if (isSoftwareGl) afterDraw(tick);
  else frameId = requestAnimationFrame(tick);
}

function onResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));

if (!isSoftwareGl) {
  renderer.compile(scene, camera);
}
tick();

requestAnimationFrame(() => {
  loadingOverlay.classList.add('hidden');
});
