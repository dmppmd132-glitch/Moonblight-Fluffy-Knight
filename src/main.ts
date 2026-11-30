import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createPlayer } from './game/player';
import { soundManager } from './game/sound';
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
// 4. 黑暗奇幻遺跡場景、指數霧、環境反射與冷冽月光
// =========================================================================
const scene = new THREE.Scene();
const FOG_COLOR = 0x090d17;
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.031);

const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.36;
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 140);

const moonLight = new THREE.DirectionalLight(0xaec8ff, 2.25);
moonLight.position.set(-16, 26, -14);
moonLight.castShadow = !isSoftwareGl;
moonLight.shadow.mapSize.set(1024, 1024);
moonLight.shadow.camera.near = 2;
moonLight.shadow.camera.far = 70;
const dShadow = 24;
moonLight.shadow.camera.left = -dShadow;
moonLight.shadow.camera.right = dShadow;
moonLight.shadow.camera.top = dShadow;
moonLight.shadow.camera.bottom = -dShadow;
moonLight.shadow.bias = -0.0005;
moonLight.shadow.normalBias = 0.025;
scene.add(moonLight);
scene.add(moonLight.target);

scene.add(new THREE.HemisphereLight(0x3b4d78, 0x10131c, 0.72));
scene.add(new THREE.AmbientLight(0x192033, 0.35));

// =========================================================================
// 5. 程序化石板紋理與遺跡結構（祭壇、石柱、月光水晶、外圍巨石）
// =========================================================================
function createStoneTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#1d222c';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset;
      const y = r * cellH;
      const shade = 26 + ((r * 7 + c * 13) & 15);
      aCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 12})`;
      aCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      const bVal = 135 + ((r * 11 + c * 5) % 45);
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      aCtx.strokeStyle = '#0b0e14';
      aCtx.lineWidth = 4;
      aCtx.strokeRect(x, y, cellW, cellH);

      bCtx.strokeStyle = '#222222';
      bCtx.lineWidth = 5;
      bCtx.strokeRect(x, y, cellW, cellH);
    }
  }

  const aImg = aCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < aImg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 20;
    aImg.data[i] = Math.max(0, Math.min(255, aImg.data[i] + n));
    aImg.data[i + 1] = Math.max(0, Math.min(255, aImg.data[i + 1] + n));
    aImg.data[i + 2] = Math.max(0, Math.min(255, aImg.data[i + 2] + n + 2));

    const bn = (Math.random() - 0.5) * 42;
    bImg.data[i] = Math.max(0, Math.min(255, bImg.data[i] + bn));
    bImg.data[i + 1] = bImg.data[i];
    bImg.data[i + 2] = bImg.data[i];
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 16);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

const stoneTextures = createStoneTextures();
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(55, 64),
  new THREE.MeshStandardMaterial({
    map: stoneTextures.map,
    bumpMap: stoneTextures.bumpMap,
    bumpScale: 0.08,
    roughness: 0.88,
    metalness: 0.08,
  })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const altarOuter = new THREE.Mesh(
  new THREE.RingGeometry(4.2, 5.2, 48),
  new THREE.MeshStandardMaterial({
    color: 0x222938,
    roughness: 0.72,
    metalness: 0.22,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
);
altarOuter.rotation.x = -Math.PI / 2;
altarOuter.position.y = 0.02;
altarOuter.receiveShadow = true;
scene.add(altarOuter);

const runeRing = new THREE.Mesh(
  new THREE.RingGeometry(4.62, 4.74, 48),
  new THREE.MeshStandardMaterial({
    color: 0x164e63,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.9,
    roughness: 0.4,
    metalness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
);
runeRing.rotation.x = -Math.PI / 2;
runeRing.position.y = 0.025;
scene.add(runeRing);

interface ObstacleCollider {
  x: number;
  z: number;
  radius: number;
}
const worldObstacles: ObstacleCollider[] = [];

const pillarStoneMat = new THREE.MeshStandardMaterial({
  color: 0x2a3140,
  bumpMap: stoneTextures.bumpMap,
  bumpScale: 0.05,
  roughness: 0.86,
  metalness: 0.1,
});
const pillarTrimMat = new THREE.MeshStandardMaterial({
  color: 0x1c222e,
  roughness: 0.55,
  metalness: 0.38,
});
const crystalMat = new THREE.MeshStandardMaterial({
  color: 0x7dd3fc,
  emissive: 0x0ea5e9,
  emissiveIntensity: 1.85,
  roughness: 0.18,
  metalness: 0.25,
});

function createAncientPillar(
  x: number,
  z: number,
  height = 4.6,
  broken = false,
  withCrystal = false
): void {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.45, 1.75), pillarTrimMat);
  plinth.position.y = 0.225;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const subBase = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.78, 0.35, 8), pillarStoneMat);
  subBase.position.y = 0.62;
  subBase.castShadow = true;
  subBase.receiveShadow = true;
  group.add(subBase);

  const shaftH = broken ? height * 0.65 : height;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, shaftH, 8), pillarStoneMat);
  shaft.position.y = 0.78 + shaftH * 0.5;
  if (broken) shaft.rotation.z = 0.06;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  group.add(shaft);

  if (!broken) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.5), pillarTrimMat);
    cap.position.y = 0.78 + shaftH + 0.21;
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(cap);
  } else {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 6), pillarStoneMat);
    shard.position.set(-0.08, 0.78 + shaftH + 0.32, 0);
    shard.rotation.z = 0.22;
    shard.castShadow = true;
    group.add(shard);
  }

  if (withCrystal) {
    const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.16, 0.85, 6), crystalMat);
    c1.position.set(0.65, 0.68, 0.55);
    c1.rotation.set(0.25, 0.4, -0.3);
    group.add(c1);

    const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.11, 0.55, 6), crystalMat);
    c2.position.set(0.45, 0.55, 0.72);
    c2.rotation.set(0.45, 0.1, -0.15);
    group.add(c2);
  }

  scene.add(group);
  worldObstacles.push({ x, z, radius: 1.05 });
}

[
  { x: -9.5, z: -8.5, h: 5.2, broken: false, crystal: true },
  { x: 9.5, z: -8.5, h: 4.4, broken: true, crystal: false },
  { x: -11.0, z: 4.5, h: 4.9, broken: true, crystal: false },
  { x: 10.5, z: 5.5, h: 5.3, broken: false, crystal: true },
  { x: -4.2, z: -13.0, h: 5.0, broken: false, crystal: false },
  { x: 4.8, z: 12.8, h: 4.2, broken: true, crystal: true },
  { x: -14.5, z: -3.2, h: 5.6, broken: false, crystal: false },
  { x: 14.8, z: -2.0, h: 4.7, broken: true, crystal: false },
].forEach((p) => createAncientPillar(p.x, p.z, p.h, p.broken, p.crystal));

function createCrystalCluster(x: number, z: number, scale = 1, addLight = false): void {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);

  const rockBase = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 * scale, 0), pillarTrimMat);
  rockBase.scale.set(1.2, 0.55, 1.1);
  rockBase.position.y = 0.2 * scale;
  rockBase.castShadow = true;
  rockBase.receiveShadow = true;
  grp.add(rockBase);

  const spikes = [
    { rx: 0.12, rz: -0.18, h: 1.55, r: 0.22, ox: 0, oz: 0 },
    { rx: -0.35, rz: 0.22, h: 1.05, r: 0.16, ox: -0.22, oz: 0.18 },
    { rx: 0.3, rz: 0.35, h: 0.9, r: 0.14, ox: 0.24, oz: 0.15 },
  ];
  spikes.forEach((s) => {
    const cry = new THREE.Mesh(new THREE.CylinderGeometry(0, s.r * scale, s.h * scale, 6), crystalMat);
    cry.position.set(s.ox * scale, (0.35 + s.h * 0.45) * scale, s.oz * scale);
    cry.rotation.set(s.rx, 0, s.rz);
    grp.add(cry);
  });

  if (addLight) {
    const pLight = new THREE.PointLight(0x38bdf8, 1.8, 11, 2);
    pLight.position.set(0, 1.4 * scale, 0);
    grp.add(pLight);
  }

  scene.add(grp);
  worldObstacles.push({ x, z, radius: 0.72 * scale });
}

createCrystalCluster(-6.8, 8.6, 1.15, true);
createCrystalCluster(7.4, -4.5, 1.05, true);
createCrystalCluster(-1.8, -10.5, 0.9, false);
createCrystalCluster(12.2, 9.5, 1.25, false);

const monolithInst = new THREE.InstancedMesh(
  new THREE.BoxGeometry(2.2, 9.5, 1.8),
  pillarStoneMat,
  22
);
const dummyObj = new THREE.Object3D();
for (let i = 0; i < 22; i++) {
  const ang = (i / 22) * Math.PI * 2 + (i % 3) * 0.08;
  const rad = 24 + (i % 4) * 3.5;
  const hScale = 0.75 + (i % 5) * 0.22;
  dummyObj.position.set(Math.cos(ang) * rad, 9.5 * hScale * 0.42, Math.sin(ang) * rad);
  dummyObj.rotation.set(((i % 3) - 1) * 0.08, ang + 0.4, ((i % 2) - 0.5) * 0.09);
  dummyObj.scale.set(0.8 + (i % 3) * 0.25, hScale, 0.8 + (i % 2) * 0.3);
  dummyObj.updateMatrix();
  monolithInst.setMatrixAt(i, dummyObj.matrix);
}
monolithInst.computeBoundingSphere();
scene.add(monolithInst);

const moteCount = 160;
const motePos = new Float32Array(moteCount * 3);
for (let i = 0; i < moteCount; i++) {
  motePos[i * 3] = (Math.random() - 0.5) * 42;
  motePos[i * 3 + 1] = 0.3 + Math.random() * 6.5;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 42;
}
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
const dustMotes = new THREE.Points(
  moteGeo,
  new THREE.PointsMaterial({
    color: 0x93c5fd,
    size: 0.09,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  })
);
scene.add(dustMotes);

// =========================================================================
// 6. 載入獨立主角模組 (./game/player)
// =========================================================================
const player = createPlayer(scene);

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
// 8. 黑蝕暗影怪 AI 與血條系統（3 隻主動追擊 + 擊殺重生）
// =========================================================================
interface EnemyEntity {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  mantlePivot: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  spikeMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  auraRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  hpWrap: HTMLDivElement;
  hpFill: HTMLDivElement;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  flashTimer: number;
  vx: number;
  vz: number;
  phase: number;
  attackCooldown: number;
  telegraphTimer: number;
}

const enemyHudLayer = document.getElementById('enemy-hud-layer') as HTMLElement;
const enemies: EnemyEntity[] = [];

function createShadowFiend(spawnX: number, spawnZ: number): EnemyEntity {
  const root = new THREE.Group();
  root.position.set(spawnX, 0, spawnZ);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 1.05;
  root.add(bodyPivot);

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x11121a,
    roughness: 0.35,
    metalness: 0.75,
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0x1c192b,
    roughness: 0.25,
    metalness: 0.88,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xff3b5c,
    emissive: 0xff1133,
    emissiveIntensity: 3.1,
    roughness: 0.15,
  });

  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 1), armorMat);
  core.castShadow = true;
  bodyPivot.add(core);

  const spikeGeo = new THREE.ConeGeometry(0.11, 0.52, 5);
  const spikeDirs: Array<[number, number, number, number, number]> = [
    [0, 0.56, 0, 0, 0],
    [-0.44, 0.34, 0, 0, 0.85],
    [0.44, 0.34, 0, 0, -0.85],
    [0, 0.34, -0.44, -0.85, 0],
    [-0.36, -0.1, -0.25, -0.4, 1.15],
    [0.36, -0.1, -0.25, -0.4, -1.15],
  ];
  spikeDirs.forEach(([px, py, pz, rx, rz]) => {
    const sp = new THREE.Mesh(spikeGeo, spikeMat);
    sp.position.set(px, py, pz);
    sp.rotation.set(rx, 0, rz);
    sp.castShadow = true;
    bodyPivot.add(sp);
  });

  const mantlePivot = new THREE.Group();
  bodyPivot.add(mantlePivot);
  const shardGeo = new THREE.ConeGeometry(0.14, 0.65, 4);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const shard = new THREE.Mesh(shardGeo, armorMat);
    shard.position.set(Math.cos(ang) * 0.52, -0.42, Math.sin(ang) * 0.52);
    shard.rotation.x = Math.PI;
    mantlePivot.add(shard);
  }

  const eyeGeo = new THREE.SphereGeometry(0.068, 10, 8);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.16, 0.08, 0.41);
  bodyPivot.add(eyeL);

  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.16, 0.08, 0.41);
  bodyPivot.add(eyeR);

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.62, 24),
    new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.022;
  root.add(auraRing);

  scene.add(root);

  const hpWrap = document.createElement('div');
  hpWrap.className = 'enemy-hp-wrap';
  hpWrap.innerHTML = `<div class="enemy-hp-track"><div class="enemy-hp-fill"></div></div>`;
  enemyHudLayer.appendChild(hpWrap);
  const hpFill = hpWrap.querySelector('.enemy-hp-fill') as HTMLDivElement;

  return {
    root,
    bodyPivot,
    mantlePivot,
    armorMat,
    spikeMat,
    eyeMat,
    auraRing,
    hpWrap,
    hpFill,
    hp: 100,
    maxHp: 100,
    alive: true,
    respawnTimer: 0,
    flashTimer: 0,
    vx: 0,
    vz: 0,
    phase: Math.random() * Math.PI * 2,
    attackCooldown: 1.2 + Math.random() * 0.8,
    telegraphTimer: 0,
  };
}

(
  [
    [-6.2, -6.5],
    [7.2, -5.8],
    [0.4, -10.5],
  ] as Array<[number, number]>
).forEach(([sx, sz]) => enemies.push(createShadowFiend(sx, sz)));

// =========================================================================
// 9. HUD、戰鬥狀態、虛擬搖桿、攝影機環繞與按鈕綁定
// =========================================================================
const hudState = {
  hp: 100,
  maxHp: 100,
  kills: 0,
  playerHurtInvuln: 0,
  hitstopTimer: 0,
  lastAttackId: -1,
  hitEnemiesThisSwing: new Set<EnemyEntity>(),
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

// 右下角戰鬥按鈕：攻擊 / 閃避 / 跳躍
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
// 10. 碰撞推擠、戰鬥判定、怪物 AI 與主迴圈
// =========================================================================
const _projVec = new THREE.Vector3();
const _moveInput = { x: 0, y: 0 };

function resolveWorldCollisions(pos: { x: number; z: number }, entityRadius: number): void {
  const maxArenaRadius = 21.5;
  const r = Math.hypot(pos.x, pos.z);
  if (r > maxArenaRadius) {
    const s = maxArenaRadius / r;
    pos.x *= s;
    pos.z *= s;
  }
  for (let i = 0; i < worldObstacles.length; i++) {
    const ob = worldObstacles[i];
    const dx = pos.x - ob.x;
    const dz = pos.z - ob.z;
    const dist = Math.hypot(dx, dz);
    const minDist = ob.radius + entityRadius;
    if (dist < minDist && dist > 0.0001) {
      const push = (minDist - dist) / dist;
      pos.x += dx * push;
      pos.z += dz * push;
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function distanceToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 0.00001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function damageEnemy(
  en: EnemyEntity,
  dmg: number,
  dx: number,
  dz: number,
  dist: number,
  comboStep: number
): void {
  en.hp = Math.max(0, en.hp - dmg);
  en.hpFill.style.width = `${(en.hp / en.maxHp) * 100}%`;

  const fwd = player.getSwordHitbox().forward;
  const nx = dist > 0.01 ? dx / dist : fwd.x;
  const nz = dist > 0.01 ? dz / dist : fwd.z;
  const knockPower = comboStep === 3 ? 13.5 : 10.0;
  en.vx = nx * knockPower;
  en.vz = nz * knockPower;
  en.telegraphTimer = 0;

  en.flashTimer = 0.13;
  en.armorMat.emissive.setHex(0xffffff);
  en.armorMat.emissiveIntensity = 2.8;
  en.spikeMat.emissive.setHex(0xffffff);
  en.spikeMat.emissiveIntensity = 2.8;

  spawnBurst(
    en.root.position.x,
    1.05,
    en.root.position.z,
    0x7dd3fc,
    comboStep === 3 ? 18 : 13,
    6.8,
    0.38
  );

  // 0.05 秒頓幀（Hitstop）與 0.1 秒鏡頭微震
  hudState.hitstopTimer = 0.05;
  cameraState.shakeTimer = 0.1;
  cameraState.shakeIntensity = comboStep === 3 ? 0.24 : 0.15;
  soundManager.playHit();

  if (en.hp <= 0) {
    en.alive = false;
    en.root.visible = false;
    en.hpWrap.style.opacity = '0';
    en.respawnTimer = 3.5;
    hudState.kills += 1;
    hudState.hp = Math.min(hudState.maxHp, hudState.hp + 10);
    updatePlayerHud();

    spawnBurst(en.root.position.x, 1.05, en.root.position.z, 0xef4444, 18, 7.2, 0.55);
    spawnBurst(en.root.position.x, 1.05, en.root.position.z, 0x1e1b4b, 12, 5.0, 0.5);
  }
}

function checkSwordHits(): void {
  const hitbox = player.getSwordHitbox();
  if (!hitbox.active) return;

  if (hitbox.attackId !== hudState.lastAttackId) {
    hudState.lastAttackId = hitbox.attackId;
    hudState.hitEnemiesThisSwing.clear();
  }

  for (let i = 0; i < enemies.length; i++) {
    const en = enemies[i];
    if (!en.alive || hudState.hitEnemiesThisSwing.has(en)) continue;

    const ex = en.root.position.x;
    const ez = en.root.position.z;
    const dx = ex - hitbox.origin.x;
    const dz = ez - hitbox.origin.z;
    const dist = Math.hypot(dx, dz);

    const bladeDist = distanceToSegmentXZ(
      ex,
      ez,
      hitbox.bladeBase.x,
      hitbox.bladeBase.z,
      hitbox.bladeTip.x,
      hitbox.bladeTip.z
    );
    const dot = dist > 0.01 ? (dx * hitbox.forward.x + dz * hitbox.forward.z) / dist : 1;
    const hitByArc = dist < hitbox.reach && dot > -0.2;
    const hitByBlade = bladeDist < hitbox.radius + 0.55;

    if (hitByArc || hitByBlade) {
      hudState.hitEnemiesThisSwing.add(en);
      damageEnemy(en, hitbox.damage, dx, dz, dist, hitbox.comboStep);
    }
  }
}

function updateEnemies(dt: number, elapsed: number): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const pPos = player.mesh.position;

  for (let i = 0; i < enemies.length; i++) {
    const en = enemies[i];

    if (!en.alive) {
      en.respawnTimer -= dt;
      if (en.respawnTimer <= 0) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 10.5 + Math.random() * 5.0;
        en.root.position.x = THREE.MathUtils.clamp(pPos.x + Math.cos(ang) * dist, -18, 18);
        en.root.position.z = THREE.MathUtils.clamp(pPos.z + Math.sin(ang) * dist, -18, 18);
        en.hp = en.maxHp;
        en.hpFill.style.width = '100%';
        en.vx = 0;
        en.vz = 0;
        en.alive = true;
        en.root.visible = true;
        spawnBurst(en.root.position.x, 0.9, en.root.position.z, 0xdc2626, 12, 4.5, 0.45);
      }
      continue;
    }

    if (en.flashTimer > 0) {
      en.flashTimer -= dt;
      if (en.flashTimer <= 0) {
        en.armorMat.emissive.setHex(0x000000);
        en.armorMat.emissiveIntensity = 0;
        en.spikeMat.emissive.setHex(0x000000);
        en.spikeMat.emissiveIntensity = 0;
      }
    }

    en.bodyPivot.position.y = 1.05 + Math.sin(elapsed * 2.6 + en.phase) * 0.16;
    en.mantlePivot.rotation.y += dt * 1.4;

    const dx = pPos.x - en.root.position.x;
    const dz = pPos.z - en.root.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 16 && dist > 0.05) {
      const targetYaw = Math.atan2(dx, dz);
      en.root.rotation.y = lerpAngle(en.root.rotation.y, targetYaw, 1 - Math.exp(-6 * dt));

      if (dist > 1.35) {
        const chaseSpeed = 2.35;
        en.root.position.x += (dx / dist) * chaseSpeed * dt;
        en.root.position.z += (dz / dist) * chaseSpeed * dt;
      }

      en.attackCooldown -= dt;
      if (dist < 1.95 && en.attackCooldown <= 0 && en.telegraphTimer <= 0) {
        en.telegraphTimer = 0.42;
      }

      if (en.telegraphTimer > 0) {
        en.telegraphTimer -= dt;
        en.eyeMat.emissiveIntensity = 5.5;
        en.auraRing.material.opacity = 0.72;
        if (en.telegraphTimer <= 0) {
          en.eyeMat.emissiveIntensity = 3.1;
          en.auraRing.material.opacity = 0.32;
          en.attackCooldown = 1.85;

          if (
            dist < 2.05 &&
            !player.isInvulnerable() &&
            hudState.playerHurtInvuln <= 0 &&
            pPos.y < 0.75
          ) {
            hudState.hp = Math.max(0, hudState.hp - 12);
            hudState.playerHurtInvuln = 0.45;
            cameraState.shakeTimer = 0.1;
            cameraState.shakeIntensity = 0.18;
            flashDamageVignette();
            soundManager.playHit();

            if (hudState.hp <= 0) {
              hudState.hp = hudState.maxHp;
              pPos.set(0, 0, 5);
              spawnBurst(pPos.x, 1, pPos.z, 0x38bdf8, 20, 6, 0.5);
            }
            updatePlayerHud();
          }
        }
      }
    }

    if (Math.abs(en.vx) > 0.05 || Math.abs(en.vz) > 0.05) {
      en.root.position.x += en.vx * dt;
      en.root.position.z += en.vz * dt;
      const damp = Math.exp(-10 * dt);
      en.vx *= damp;
      en.vz *= damp;
    }

    resolveWorldCollisions(en.root.position, 0.58);

    _projVec.set(en.root.position.x, en.bodyPivot.position.y + 1.05, en.root.position.z);
    _projVec.project(camera);

    if (_projVec.z > 1 || _projVec.z < -1) {
      en.hpWrap.style.opacity = '0';
    } else {
      const sx = (_projVec.x + 1) * 0.5 * width;
      const sy = (-_projVec.y + 1) * 0.5 * height;
      en.hpWrap.style.opacity = '1';
      en.hpWrap.style.left = `${sx.toFixed(1)}px`;
      en.hpWrap.style.top = `${sy.toFixed(1)}px`;
    }
  }
}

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

  moonLight.position.set(pPos.x - 16, 26, pPos.z - 14);
  moonLight.target.position.set(pPos.x, 0, pPos.z);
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
    dustMotes.rotation.y = elapsed * 0.025;
    dustMotes.position.y = Math.sin(elapsed * 0.5) * 0.2;

    player.update(rawDt, getCombinedMoveInput(), cameraState.yaw);
    resolveWorldCollisions(player.mesh.position, 0.45);
    dodgeCooldownMask.style.transform = `scaleY(${player.getDodgeCooldownRatio().toFixed(3)})`;

    checkSwordHits();
    updateEnemies(rawDt, elapsed);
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
