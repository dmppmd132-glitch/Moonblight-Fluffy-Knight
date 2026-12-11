import * as THREE from 'three';
import {
  alignLimbCylinder,
  buildRabbitModel,
  type CloakId,
  type EquippedCosmetics,
  type SkinId,
  type WeaponType,
} from './rabbitModel';
import { soundManager } from './sound';

export type CampfireCameraMode = 'menu' | 'main' | 'wardrobe' | 'forge';
export type CampfireInteractType = 'rabbit' | 'lantern' | 'fire' | 'mushroom' | 'anvil';

export interface CampfireSceneOptions {
  /** 初始套用的角色造型（預設 'moonlight_knight'） */
  initialSkin?: SkinId;
  /** 初始套用的短版肩披風（預設 'moonlight_short_cape'） */
  initialCloak?: CloakId;
  /** 初始套用的豪華版多部位外觀搭配 */
  initialCosmetics?: EquippedCosmetics;
  /** 初始展示的武器類型（預設 'greatsword'） */
  initialWeapon?: WeaponType;
  /** 初始鏡頭模式（預設 'menu'） */
  initialMode?: CampfireCameraMode;
  /** 初始攝影機長寬比（預設 window.innerWidth / window.innerHeight 或 16 / 9） */
  aspect?: number;
}

export interface CampfireSceneController {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly moonLight: THREE.DirectionalLight;
  readonly fireLight: THREE.PointLight;
  /** 切換多模式鏡頭：'menu'/'main'（主選單庇護所全景）、'wardrobe'（衣櫃正面特寫）或 'forge'（月光鍛造特寫） */
  setCameraMode: (mode: CampfireCameraMode) => void;
  /** 即時切換兔子造型 */
  setSkin: (skinId: SkinId) => void;
  /** 即時切換短版肩披風 */
  setCloak: (cloakId: CloakId) => void;
  /** 即時切換豪華版頭飾／背飾／毛色／刀光搭配 */
  setCustomCosmetics: (loadout: EquippedCosmetics) => void;
  /** 即時切換展示武器（動態切換圓木旁斜插的發光武器） */
  setWeapon: (weapon: WeaponType) => void;
  /** 套用月蝕熔煉等階（0~3），強化展示騎士武器的靈光強度 */
  setWeaponRefinementTier: (tier: number) => void;
  /** 衣櫃預覽 360 度水平旋轉（依拖曳增量調整角度並施加慣性速度） */
  rotateWardrobePreview: (deltaYaw: number, impulseVel?: number) => void;
  /** 衣櫃預覽一鍵轉向背面／正面（180° 平滑翻轉） */
  flipWardrobePreview: () => void;
  /** 重置衣櫃預覽角度回到正面展示 */
  resetWardrobePreview: () => void;
  /** iPhone 15 觸控互動彩蛋：Raycaster 偵測點擊兔子、提燈、篝火或發光蘑菇 */
  handleTap: (
    clientX: number,
    clientY: number,
    domElement: HTMLElement
  ) => CampfireInteractType | null;
  /** 每幀更新火焰閃爍、提燈輕晃、火星飄升、兔子打瞌睡呼吸、互動物理與平滑鏡頭插值 */
  update: (delta: number) => void;
  /** 視窗尺寸變更時同步更新攝影機長寬比 */
  resize: (aspect: number) => void;
  /** 徹底釋放所有幾何體、材質、貼圖、光源與角色模型資源 */
  dispose: () => void;
}

interface EmberSpark {
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number;
  vz: number;
  life: number;
  maxLife: number;
  swirlPhase: number;
}

interface FlameTongue {
  mesh: THREE.Mesh;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
  baseX: number;
  baseZ: number;
  speed: number;
  phase: number;
}

const _vecB = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

/**
 * 動態生成「森林青苔泥土地」紋理（Albedo + BumpMap）
 */
function createForestGroundTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const aCtx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  // 外圍暗夜森藍苔地底色
  aCtx.fillStyle = '#111b1e';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;

  // 中央營火周圍的暖褐色夯實泥土圈
  const dirtGrad = aCtx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.28);
  dirtGrad.addColorStop(0.0, 'rgba(68, 46, 30, 0.92)');
  dirtGrad.addColorStop(0.55, 'rgba(48, 36, 26, 0.72)');
  dirtGrad.addColorStop(1.0, 'rgba(20, 30, 26, 0)');
  aCtx.fillStyle = dirtGrad;
  aCtx.beginPath();
  aCtx.arc(cx, cy, size * 0.28, 0, Math.PI * 2);
  aCtx.fill();

  // 散落於營地與樹根旁的翠綠／深綠青苔斑塊
  for (let i = 0; i < 210; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = (0.14 + Math.pow(Math.random(), 0.72) * 0.36) * size;
    const mx = cx + Math.cos(ang) * dist;
    const my = cy + Math.sin(ang) * dist;
    const mr = 8 + Math.random() * 26;

    const mossGrad = aCtx.createRadialGradient(mx, my, 1, mx, my, mr);
    mossGrad.addColorStop(0, i % 3 === 0 ? 'rgba(46, 88, 48, 0.75)' : 'rgba(28, 58, 42, 0.68)');
    mossGrad.addColorStop(0.6, 'rgba(22, 44, 34, 0.36)');
    mossGrad.addColorStop(1, 'rgba(18, 30, 28, 0)');
    aCtx.fillStyle = mossGrad;
    aCtx.beginPath();
    aCtx.arc(mx, my, mr, 0, Math.PI * 2);
    aCtx.fill();

    const bGrad = bCtx.createRadialGradient(mx, my, 1, mx, my, mr);
    bGrad.addColorStop(0, 'rgba(210, 210, 210, 0.26)');
    bGrad.addColorStop(1, 'rgba(210, 210, 210, 0)');
    bCtx.fillStyle = bGrad;
    bCtx.beginPath();
    bCtx.arc(mx, my, mr, 0, Math.PI * 2);
    bCtx.fill();
  }

  const aImg = aCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < aImg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    aImg.data[i] = Math.max(0, Math.min(255, aImg.data[i] + n));
    aImg.data[i + 1] = Math.max(0, Math.min(255, aImg.data[i + 1] + n));
    aImg.data[i + 2] = Math.max(0, Math.min(255, aImg.data[i + 2] + n));

    const bn = (Math.random() - 0.5) * 32;
    const bv = Math.max(0, Math.min(255, bImg.data[i] + bn));
    bImg.data[i] = bv;
    bImg.data[i + 1] = bv;
    bImg.data[i + 2] = bv;
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bump);
  return { map, bumpMap };
}

/**
 * 動態生成「古樹深棕樹皮」紋理（Albedo + BumpMap）
 */
function createBarkTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;
  const albedo = document.createElement('canvas');
  albedo.width = w;
  albedo.height = h;
  const aCtx = albedo.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  aCtx.fillStyle = '#2b1e17';
  aCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#7a7a7a';
  bCtx.fillRect(0, 0, w, h);

  // 縱向樹皮深溝與斑駁脊線
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const segH = 30 + Math.random() * 110;
    const lineW = 1.5 + Math.random() * 4.5;
    const dark = i % 2 === 0;

    aCtx.strokeStyle = dark ? 'rgba(20, 13, 10, 0.72)' : 'rgba(68, 48, 36, 0.55)';
    aCtx.lineWidth = lineW;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.bezierCurveTo(
      x + (Math.random() - 0.5) * 14,
      y + segH * 0.35,
      x + (Math.random() - 0.5) * 14,
      y + segH * 0.7,
      x + (Math.random() - 0.5) * 8,
      y + segH
    );
    aCtx.stroke();

    bCtx.strokeStyle = dark ? 'rgba(30, 30, 30, 0.78)' : 'rgba(220, 220, 220, 0.62)';
    bCtx.lineWidth = lineW;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + (Math.random() - 0.5) * 8, y + segH);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

/**
 * 動態生成「木箱木板紋理」與「帳篷帆布紋理」
 */
function createWoodPlankTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4e3524';
  ctx.fillRect(0, 0, size, size);

  const planks = 4;
  const step = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (i % 2 === 0 ? 6 : -6) + (Math.random() - 0.5) * 8;
    ctx.fillStyle = `rgb(${78 + shade}, ${53 + shade}, ${36 + shade})`;
    ctx.fillRect(0, i * step + 2, size, step - 4);
    ctx.fillStyle = '#24170f';
    ctx.fillRect(0, (i + 1) * step - 2, size, 3);
  }

  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(32, 18, 10, 0.28)' : 'rgba(116, 82, 56, 0.22)';
    ctx.lineWidth = 1 + Math.random() * 1.5;
    const y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (Math.random() - 0.5) * 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTentCanvasTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#313d2c';
  ctx.fillRect(0, 0, size, size);

  // 帆布編織微粒
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(18, 24, 16, 0.22)' : 'rgba(84, 98, 72, 0.16)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 3 + Math.random() * 8, 2);
  }

  // 右側縫補布塊細節
  ctx.fillStyle = '#3b4734';
  ctx.fillRect(142, 118, 56, 48);
  ctx.strokeStyle = '#1b2218';
  ctx.lineWidth = 2;
  ctx.strokeRect(142, 118, 56, 48);
  for (let s = 0; s < 5; s++) {
    ctx.beginPath();
    ctx.moveTo(148 + s * 11, 114);
    ctx.lineTo(148 + s * 11, 122);
    ctx.moveTo(148 + s * 11, 162);
    ctx.lineTo(148 + s * 11, 170);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 生成圓形發光粒子紋理（火星與月光微塵）
 */
function createGlowParticleTexture(innerCss: string, midCss: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    0,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0.0, innerCss);
  grad.addColorStop(0.35, midCss);
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 生成月光鐵砧頂面發光符文陣紋理
 */
function createAnvilRuneTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // 外圈發光線條
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
  ctx.lineWidth = 5;
  ctx.strokeRect(20, 44, size - 40, size - 88);

  // 中央雙圓符文環
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 月牙與十字星芒符號
  ctx.beginPath();
  ctx.moveTo(cx, cy - 42);
  ctx.lineTo(cx, cy + 42);
  ctx.moveTo(cx - 42, cy);
  ctx.lineTo(cx + 42, cy);
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.95)';
  ctx.lineWidth = 3;
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 66, cy + Math.sin(a) * 38, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(103, 232, 249, 0.95)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 建立「森林古樹樹洞庇護所」3D 月光篝火主選單與衣櫃預覽獨立場景
 */
export function createCampfireScene(
  options: CampfireSceneOptions = {}
): CampfireSceneController {
  const initialSkin: SkinId = options.initialSkin ?? 'moonlight_knight';
  const initialCloak: CloakId = options.initialCloak ?? 'moonlight_short_cape';
  let currentWeapon: WeaponType = options.initialWeapon ?? 'greatsword';
  let cameraMode: CampfireCameraMode = options.initialMode ?? 'menu';

  const aspect =
    options.aspect ??
    (typeof window !== 'undefined' && window.innerHeight > 0
      ? window.innerWidth / window.innerHeight
      : 16 / 9);

  const scene = new THREE.Scene();
  const FOG_COLOR = 0x091326;
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.052);

  const camera = new THREE.PerspectiveCamera(44, aspect, 0.1, 110);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];
  const sceneObjects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };
  const addObj = <T extends THREE.Object3D>(obj: T): T => {
    scene.add(obj);
    sceneObjects.push(obj);
    return obj;
  };

  // =========================================================================
  // 1. 深藍月夜冷光、朦朧滿月背景與多層暖冷光源
  // =========================================================================
  const moonLight = addObj(new THREE.DirectionalLight(0x88b4ff, 2.18));
  moonLight.position.set(-9, 15, -8);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 42;
  const shadowSpan = 9.5;
  moonLight.shadow.camera.left = -shadowSpan;
  moonLight.shadow.camera.right = shadowSpan;
  moonLight.shadow.camera.top = shadowSpan;
  moonLight.shadow.camera.bottom = -shadowSpan;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.02;

  // 衣櫃 360° 預覽與主選單冷冽月光輪廓邊光，襯托絨毛耳廓、披風與羽翼層次
  const rimLight = addObj(new THREE.DirectionalLight(0x60a5fa, 1.38));
  rimLight.position.set(3.4, 4.2, -5.2);

  const hemiLight = addObj(new THREE.HemisphereLight(0x385890, 0x0b1411, 0.78));
  const ambientLight = addObj(new THREE.AmbientLight(0x162238, 0.28));

  const BONFIRE_POS = new THREE.Vector3(-0.22, 0, 0.42);
  const fireLight = addObj(new THREE.PointLight(0xff741c, 5.25, 15.5, 1.35));
  fireLight.position.set(BONFIRE_POS.x, 0.65, BONFIRE_POS.z);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(512, 512);
  fireLight.shadow.bias = -0.0012;

  // 兔子身前（篝火方向）的柔和暖橘補光，突顯暗影黑兔的頭盔與披風輪廓細節
  const rabbitWarmFillLight = addObj(new THREE.PointLight(0xff9442, 2.35, 6.8, 1.25));
  rabbitWarmFillLight.position.set(0.58, 1.18, 1.32);

  // 遠方林間朦朧滿月剪影（位於巨樹左後方霧氣中）
  const moonGlowTex = trackTex(
    createGlowParticleTexture('rgba(226, 240, 255, 0.92)', 'rgba(120, 170, 245, 0.25)')
  );
  const moonBackdrop = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.2, 7.2)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: moonGlowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        fog: false,
      })
    )
  );
  moonBackdrop.position.set(-2.55, 3.25, -13.5);
  addObj(moonBackdrop);

  // 遠景森林樹幹剪影（隱沒在深藍濃霧中）
  const silhouetteTreeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b1526,
      roughness: 0.95,
      metalness: 0.02,
    })
  );
  const silhouetteTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.38, 11.5, 8));
  const forestSilhouettes: Array<[number, number, number]> = [
    [-7.6, -6.5, 1.15],
    [-5.8, -9.2, 0.95],
    [-4.1, -11.8, 1.25],
    [-1.4, -12.6, 0.85],
    [1.6, -11.4, 1.05],
    [4.4, -9.6, 1.2],
    [6.6, -7.8, 0.9],
    [8.2, -5.5, 1.12],
    [-9.2, -2.5, 1.0],
    [8.8, -1.8, 0.96],
  ];
  for (let i = 0; i < forestSilhouettes.length; i++) {
    const [sx, sz, sScale] = forestSilhouettes[i];
    const trunk = new THREE.Mesh(silhouetteTrunkGeo, silhouetteTreeMat);
    trunk.position.set(sx, 5.4, sz);
    trunk.scale.set(sScale, 1.0 + (i % 3) * 0.14, sScale);
    trunk.rotation.z = ((i % 2 === 0 ? 1 : -1) * 0.03);
    addObj(trunk);
  }

  // =========================================================================
  // 2. 青苔森林地面與左前方扁平青苔踏腳石
  // =========================================================================
  const groundTextures = createForestGroundTextures();
  trackTex(groundTextures.map);
  trackTex(groundTextures.bumpMap);

  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundTextures.map,
      bumpMap: groundTextures.bumpMap,
      bumpScale: 0.095,
      roughness: 0.95,
      metalness: 0.03,
      envMapIntensity: 0.48,
    })
  );
  const groundMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(32, 64)), groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = true;
  addObj(groundMesh);

  const mossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c5c32,
      roughness: 0.93,
      metalness: 0.02,
    })
  );
  const brightMossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b783c,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const steppingStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38424d,
      roughness: 0.88,
      metalness: 0.08,
    })
  );

  // 左前方幾塊扁平的青苔踏腳石
  const stepStoneGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.42, 0.11, 9));
  const stepMossPatchGeo = trackGeo(new THREE.SphereGeometry(0.18, 10, 8));
  const steppingStoneCoords: Array<[number, number, number, number]> = [
    [-2.85, 2.32, 1.15, 0.4],
    [-2.18, 2.02, 1.0, 1.2],
    [-1.48, 2.48, 0.95, 2.1],
    [-1.62, 1.72, 0.84, 0.8],
    [-0.98, 2.15, 0.78, 1.6],
  ];
  for (let i = 0; i < steppingStoneCoords.length; i++) {
    const [sx, sz, scale, rot] = steppingStoneCoords[i];
    const stoneGrp = new THREE.Group();
    stoneGrp.position.set(sx, 0, sz);
    stoneGrp.rotation.y = rot;

    const stone = new THREE.Mesh(stepStoneGeo, steppingStoneMat);
    stone.position.y = 0.04;
    stone.scale.set(scale * 1.18, 0.9, scale * 0.88);
    stone.castShadow = true;
    stone.receiveShadow = true;
    stoneGrp.add(stone);

    const mossCap = new THREE.Mesh(stepMossPatchGeo, mossMat);
    mossCap.position.set(0.08 * scale, 0.082, -0.04 * scale);
    mossCap.scale.set(1.15 * scale, 0.18, 0.85 * scale);
    mossCap.receiveShadow = true;
    stoneGrp.add(mossCap);

    addObj(stoneGrp);
  }

  // =========================================================================
  // 3. 背景巨型古樹幹、盤根錯節樹根、三角形黑暗樹洞與向右垂掛發光鐵藝提燈
  // =========================================================================
  const barkTextures = createBarkTextures();
  trackTex(barkTextures.map);
  trackTex(barkTextures.bumpMap);

  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: barkTextures.map,
      bumpMap: barkTextures.bumpMap,
      bumpScale: 0.09,
      color: 0x6e5648,
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  const darkHollowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x03050a,
      roughness: 1.0,
      metalness: 0.0,
    })
  );

  const ancientTreeGroup = addObj(new THREE.Group());
  const TREE_POS = new THREE.Vector3(-0.92, 0, -2.05);
  ancientTreeGroup.position.copy(TREE_POS);

  // 古樹主幹上段（CylinderGeometry 帶有機起伏擠壓，底部騰出三角形樹洞）
  const upperTrunkGeo = trackGeo(new THREE.CylinderGeometry(1.12, 1.48, 5.2, 20, 8));
  const trunkPosAttr = upperTrunkGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < trunkPosAttr.count; i++) {
    const vx = trunkPosAttr.getX(i);
    const vy = trunkPosAttr.getY(i);
    const vz = trunkPosAttr.getZ(i);
    const ang = Math.atan2(vz, vx);
    const ridge = Math.sin(ang * 7 + vy * 0.8) * 0.08 + Math.cos(ang * 4 - vy * 0.5) * 0.06;
    const radialScale = 1 + ridge;
    trunkPosAttr.setX(i, vx * radialScale);
    trunkPosAttr.setZ(i, vz * radialScale);
  }
  trunkPosAttr.needsUpdate = true;
  upperTrunkGeo.computeVertexNormals();

  const upperTrunk = new THREE.Mesh(upperTrunkGeo, barkMat);
  upperTrunk.position.set(0, 4.25, -0.15);
  upperTrunk.castShadow = true;
  upperTrunk.receiveShadow = true;
  ancientTreeGroup.add(upperTrunk);

  // 樹洞左右兩側支撐樹幹柱（形成明顯的三角形黑暗樹洞拱門）
  function addBarkTube(
    points: THREE.Vector3[],
    radiusStart: number,
    radiusEnd: number,
    tubularSegs = 18
  ): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = trackGeo(new THREE.TubeGeometry(curve, tubularSegs, radiusStart, 10, false));
    // 沿曲線漸變縮放管徑（從樹身向根尖/枝末收窄）
    const pAttr = geo.attributes.position as THREE.BufferAttribute;
    const radialSegs = 10;
    const ringCount = tubularSegs + 1;
    const centerPt = new THREE.Vector3();
    for (let tIdx = 0; tIdx < ringCount; tIdx++) {
      const u = tIdx / tubularSegs;
      curve.getPointAt(u, centerPt);
      const ratio = THREE.MathUtils.lerp(1.0, radiusEnd / radiusStart, u);
      for (let rIdx = 0; rIdx <= radialSegs; rIdx++) {
        const vIdx = tIdx * (radialSegs + 1) + rIdx;
        if (vIdx >= pAttr.count) continue;
        const px = pAttr.getX(vIdx) - centerPt.x;
        const py = pAttr.getY(vIdx) - centerPt.y;
        const pz = pAttr.getZ(vIdx) - centerPt.z;
        pAttr.setXYZ(
          vIdx,
          centerPt.x + px * ratio,
          centerPt.y + py * ratio,
          centerPt.z + pz * ratio
        );
      }
    }
    pAttr.needsUpdate = true;
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, barkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    ancientTreeGroup.add(mesh);
    return mesh;
  }

  // 左側樹洞邊柱（自左上斜向下延展形成三角形左邊）
  addBarkTube(
    [
      new THREE.Vector3(-0.22, 2.55, -0.15),
      new THREE.Vector3(-0.62, 1.55, 0.04),
      new THREE.Vector3(-0.98, 0.55, 0.16),
      new THREE.Vector3(-1.35, -0.08, 0.34),
    ],
    0.72,
    0.42
  );

  // 右側樹洞邊柱（自右上斜向下延展形成三角形右邊）
  addBarkTube(
    [
      new THREE.Vector3(0.28, 2.55, -0.15),
      new THREE.Vector3(0.68, 1.5, 0.08),
      new THREE.Vector3(1.02, 0.52, 0.24),
      new THREE.Vector3(1.38, -0.06, 0.42),
    ],
    0.68,
    0.4
  );

  // 樹洞後方實心樹壁與深邃三角形黑暗入口
  const backTreeWall = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.18, 1.48, 2.8, 14, 1, false, Math.PI * 0.65, Math.PI * 0.7)),
    barkMat
  );
  backTreeWall.position.set(0, 1.35, -0.25);
  backTreeWall.castShadow = true;
  backTreeWall.receiveShadow = true;
  ancientTreeGroup.add(backTreeWall);

  const hollowShape = new THREE.Shape();
  hollowShape.moveTo(-0.88, 0);
  hollowShape.lineTo(0.88, 0);
  hollowShape.lineTo(0.06, 1.72);
  hollowShape.closePath();
  const hollowMesh = new THREE.Mesh(
    trackGeo(new THREE.ShapeGeometry(hollowShape)),
    darkHollowMat
  );
  hollowMesh.position.set(0.02, 0.0, -0.18);
  ancientTreeGroup.add(hollowMesh);

  // 盤根錯節的粗大樹根向四周延伸至地面
  addBarkTube(
    [
      new THREE.Vector3(-0.88, 1.35, -0.05),
      new THREE.Vector3(-1.65, 0.65, 0.28),
      new THREE.Vector3(-2.55, 0.18, 0.42),
      new THREE.Vector3(-3.35, -0.06, 0.58),
    ],
    0.44,
    0.16
  );
  addBarkTube(
    [
      new THREE.Vector3(-1.05, 1.55, -0.35),
      new THREE.Vector3(-2.15, 0.75, -0.28),
      new THREE.Vector3(-3.2, 0.22, -0.08),
      new THREE.Vector3(-4.05, -0.06, 0.12),
    ],
    0.42,
    0.14
  );
  addBarkTube(
    [
      new THREE.Vector3(-0.72, 0.88, 0.15),
      new THREE.Vector3(-1.15, 0.34, 0.72),
      new THREE.Vector3(-1.55, 0.04, 1.28),
      new THREE.Vector3(-1.82, -0.05, 1.65),
    ],
    0.26,
    0.09
  );
  addBarkTube(
    [
      new THREE.Vector3(0.75, 1.28, 0.05),
      new THREE.Vector3(1.55, 0.62, 0.25),
      new THREE.Vector3(2.38, 0.16, 0.42),
      new THREE.Vector3(2.95, -0.06, 0.65),
    ],
    0.38,
    0.13
  );
  addBarkTube(
    [
      new THREE.Vector3(0.92, 1.48, -0.45),
      new THREE.Vector3(1.95, 0.78, -0.58),
      new THREE.Vector3(2.85, 0.18, -0.52),
    ],
    0.34,
    0.12
  );

  // 覆蓋於樹根肩部的綠意青苔塊
  const rootMossGeo = trackGeo(new THREE.SphereGeometry(0.32, 10, 8));
  const rootMossPositions: Array<[number, number, number, number, number]> = [
    [-1.42, 0.68, 0.22, 1.2, 0.42],
    [-2.35, 0.24, 0.36, 1.1, 0.36],
    [-1.88, 0.8, -0.22, 1.15, 0.38],
    [1.38, 0.64, 0.22, 1.1, 0.38],
    [2.12, 0.22, 0.36, 1.0, 0.34],
  ];
  for (let i = 0; i < rootMossPositions.length; i++) {
    const [mx, my, mz, sx, sy] = rootMossPositions[i];
    const m = new THREE.Mesh(rootMossGeo, brightMossMat);
    m.position.set(mx, my, mz);
    m.scale.set(sx, sy, sx * 0.82);
    m.receiveShadow = true;
    ancientTreeGroup.add(m);
  }

  // 向右上方伸出的粗樹枝（末端垂掛發光提燈）
  addBarkTube(
    [
      new THREE.Vector3(0.65, 2.75, -0.1),
      new THREE.Vector3(1.18, 2.72, 0.28),
      new THREE.Vector3(1.62, 2.66, 0.68),
      new THREE.Vector3(1.98, 2.62, 0.96),
    ],
    0.26,
    0.11
  );
  // 枝幹小分叉
  addBarkTube(
    [
      new THREE.Vector3(1.42, 2.68, 0.48),
      new THREE.Vector3(1.75, 2.95, 0.56),
      new THREE.Vector3(2.05, 3.18, 0.62),
    ],
    0.09,
    0.04,
    10
  );

  // 懸掛於枝幹末端的「暖黃發光六角鐵藝提燈（Lantern）」
  const ironMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d222b,
      roughness: 0.48,
      metalness: 0.82,
    })
  );
  const lanternRopeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c432d,
      roughness: 0.92,
      metalness: 0.05,
    })
  );
  const lanternGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffa826,
      emissiveIntensity: 3.4,
      roughness: 0.18,
      metalness: 0.05,
    })
  );

  const lanternAnchor = new THREE.Group();
  lanternAnchor.position.set(1.78, 2.62, 0.82);
  ancientTreeGroup.add(lanternAnchor);

  // 纏繞樹枝的掛繩圈
  const branchWrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.145, 0.022, 8, 18)),
    lanternRopeMat
  );
  branchWrap.rotation.y = Math.PI * 0.35;
  lanternAnchor.add(branchWrap);

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(0, -0.14, 0);
  lanternPivot.userData.interactType = 'lantern' satisfies CampfireInteractType;
  lanternAnchor.add(lanternPivot);

  const hitProxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const lanternHitProxy = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.42, 8, 8)),
    hitProxyMat
  );
  lanternHitProxy.position.y = -0.48;
  lanternHitProxy.userData.interactType = 'lantern' satisfies CampfireInteractType;
  lanternHitProxy.userData.interactGroup = lanternPivot;
  lanternPivot.add(lanternHitProxy);

  const ropeHang = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 8)),
    lanternRopeMat
  );
  ropeHang.position.y = -0.12;
  lanternPivot.add(ropeHang);

  const ironRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.042, 0.011, 8, 16)),
    ironMat
  );
  ironRing.position.y = -0.26;
  lanternPivot.add(ironRing);

  const lanternRoof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.19, 0.14, 6)),
    ironMat
  );
  lanternRoof.position.y = -0.36;
  lanternRoof.castShadow = true;
  lanternPivot.add(lanternRoof);

  const lanternGlass = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.11, 0.092, 0.24, 6)),
    lanternGlowMat
  );
  lanternGlass.position.y = -0.53;
  lanternPivot.add(lanternGlass);

  const lanternStrutGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.25, 0.016));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const strut = new THREE.Mesh(lanternStrutGeo, ironMat);
    strut.position.set(Math.cos(a) * 0.115, -0.53, Math.sin(a) * 0.115);
    lanternPivot.add(strut);
  }

  const lanternBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.145, 0.11, 0.045, 6)),
    ironMat
  );
  lanternBase.position.y = -0.66;
  lanternBase.castShadow = true;
  lanternPivot.add(lanternBase);

  const lanternLight = new THREE.PointLight(0xffba49, 2.9, 9.0, 1.65);
  lanternLight.position.set(0, -0.53, 0);
  lanternPivot.add(lanternLight);

  // =========================================================================
  // 4. 中央魂系篝火：深灰圓石圈、殘破古劍、跳動火焰與飄散火星粒子
  // =========================================================================
  const bonfireGroup = addObj(new THREE.Group());
  bonfireGroup.position.copy(BONFIRE_POS);
  bonfireGroup.userData.interactType = 'fire' satisfies CampfireInteractType;

  const fireHitProxy = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.68, 1.15, 10)),
    hitProxyMat
  );
  fireHitProxy.position.y = 0.56;
  fireHitProxy.userData.interactType = 'fire' satisfies CampfireInteractType;
  fireHitProxy.userData.interactGroup = bonfireGroup;
  bonfireGroup.add(fireHitProxy);

  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b34,
      roughness: 0.9,
      metalness: 0.1,
    })
  );
  const charcoalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a120f,
      emissive: 0x992606,
      emissiveIntensity: 0.85,
      roughness: 0.84,
    })
  );
  const emberBedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff621f,
      emissive: 0xff3b00,
      emissiveIntensity: 2.6,
      roughness: 0.45,
    })
  );
  const boneSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5a6374,
      metalness: 0.88,
      roughness: 0.34,
    })
  );

  const ringStoneGeo = trackGeo(new THREE.DodecahedronGeometry(0.155, 0));
  for (let i = 0; i < 11; i++) {
    const ang = (i / 11) * Math.PI * 2;
    const rad = 0.54 + (i % 2) * 0.045;
    const stone = new THREE.Mesh(ringStoneGeo, stoneMat);
    stone.position.set(Math.cos(ang) * rad, 0.08, Math.sin(ang) * rad);
    stone.rotation.set(i * 0.7, ang, i * 0.4);
    stone.scale.set(1.15, 0.72 + (i % 3) * 0.14, 0.95);
    stone.castShadow = true;
    stone.receiveShadow = true;
    bonfireGroup.add(stone);
  }

  const emberBed = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.36, 0.46, 0.09, 14)),
    emberBedMat
  );
  emberBed.position.y = 0.045;
  bonfireGroup.add(emberBed);

  const logGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.065, 0.7, 8));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI + 0.25;
    const log = new THREE.Mesh(logGeo, charcoalMat);
    log.position.set(Math.cos(ang) * 0.14, 0.13, Math.sin(ang) * 0.14);
    log.rotation.set(Math.PI * 0.38, ang, (i % 2 === 0 ? 1 : -1) * 0.22);
    log.castShadow = true;
    bonfireGroup.add(log);
  }

  // 火堆中央斜插殘破古劍
  const bonfireSword = new THREE.Group();
  bonfireSword.position.set(0.02, 0.06, -0.02);
  bonfireSword.rotation.set(0.12, 0.45, -0.18);
  bonfireGroup.add(bonfireSword);

  const brokenBladeShape = new THREE.Shape();
  brokenBladeShape.moveTo(-0.046, 0);
  brokenBladeShape.lineTo(0.046, 0);
  brokenBladeShape.lineTo(0.04, 0.44);
  brokenBladeShape.lineTo(0.024, 0.56);
  brokenBladeShape.lineTo(0.036, 0.68);
  brokenBladeShape.lineTo(0.032, 0.8);
  brokenBladeShape.lineTo(-0.032, 0.8);
  brokenBladeShape.lineTo(-0.036, 0.52);
  brokenBladeShape.lineTo(-0.022, 0.38);
  brokenBladeShape.lineTo(-0.04, 0.28);
  brokenBladeShape.closePath();

  const brokenBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(brokenBladeShape, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  brokenBladeGeo.translate(0, 0, -0.01);

  const coiledBlade = new THREE.Mesh(brokenBladeGeo, boneSteelMat);
  coiledBlade.castShadow = true;
  bonfireSword.add(coiledBlade);

  const coiledGuard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.038, 0.054)),
    boneSteelMat
  );
  coiledGuard.position.y = 0.81;
  coiledGuard.rotation.z = 0.06;
  coiledGuard.castShadow = true;
  bonfireSword.add(coiledGuard);

  const coiledHilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 8)),
    stoneMat
  );
  coiledHilt.position.y = 0.93;
  bonfireSword.add(coiledHilt);

  const coiledPommel = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.038, 0)),
    boneSteelMat
  );
  coiledPommel.position.y = 1.06;
  bonfireSword.add(coiledPommel);

  // 動態火焰幾何體
  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.74,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd052,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.56, 7));
  flameGeo.translate(0, 0.25, 0);

  const flameConfigs = [
    { x: 0, z: 0, sx: 1.25, sy: 1.15, sz: 1.25, mat: flameOuterMat, speed: 6.2, phase: 0 },
    { x: 0.08, z: 0.06, sx: 0.82, sy: 0.85, sz: 0.82, mat: flameOuterMat, speed: 7.4, phase: 1.7 },
    { x: -0.07, z: 0.05, sx: 0.78, sy: 0.9, sz: 0.78, mat: flameOuterMat, speed: 6.8, phase: 3.1 },
    { x: 0.01, z: -0.02, sx: 0.68, sy: 0.78, sz: 0.68, mat: flameInnerMat, speed: 8.5, phase: 0.9 },
  ];

  const flames: FlameTongue[] = flameConfigs.map((cfg) => {
    const mesh = new THREE.Mesh(flameGeo, cfg.mat);
    mesh.position.set(cfg.x, 0.08, cfg.z);
    mesh.scale.set(cfg.sx, cfg.sy, cfg.sz);
    bonfireGroup.add(mesh);
    return {
      mesh,
      baseScaleX: cfg.sx,
      baseScaleY: cfg.sy,
      baseScaleZ: cfg.sz,
      baseX: cfg.x,
      baseZ: cfg.z,
      speed: cfg.speed,
      phase: cfg.phase,
    };
  });

  // 火星粒子（Points）
  const sparkTex = trackTex(
    createGlowParticleTexture('rgba(255, 244, 214, 1)', 'rgba(255, 115, 29, 0.85)')
  );
  const sparkCount = 48;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparks: EmberSpark[] = [];

  function resetSpark(s: EmberSpark, randomStartHeight = false): void {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.random() * 0.26;
    s.x = Math.cos(ang) * rad;
    s.y = randomStartHeight ? 0.15 + Math.random() * 2.1 : 0.12 + Math.random() * 0.14;
    s.z = Math.sin(ang) * rad;
    s.vy = 0.65 + Math.random() * 0.85;
    s.vx = (Math.random() - 0.5) * 0.16;
    s.vz = (Math.random() - 0.5) * 0.16;
    s.maxLife = 1.4 + Math.random() * 1.4;
    s.life = randomStartHeight ? Math.random() * s.maxLife : s.maxLife;
    s.swirlPhase = Math.random() * Math.PI * 2;
  }

  for (let i = 0; i < sparkCount; i++) {
    const spark: EmberSpark = {
      x: 0,
      y: 0,
      z: 0,
      vy: 1,
      vx: 0,
      vz: 0,
      life: 1,
      maxLife: 1,
      swirlPhase: 0,
    };
    resetSpark(spark, true);
    sparks.push(spark);
    sparkPositions[i * 3] = spark.x;
    sparkPositions[i * 3 + 1] = spark.y;
    sparkPositions[i * 3 + 2] = spark.z;
  }

  const sparkGeo = trackGeo(new THREE.BufferGeometry());
  const sparkAttr = new THREE.BufferAttribute(sparkPositions, 3);
  sparkGeo.setAttribute('position', sparkAttr);
  const sparkMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xffaa44,
      map: sparkTex,
      size: 0.115,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  sparkPoints.raycast = () => {};
  bonfireGroup.add(sparkPoints);

  // 飄浮月光微塵
  const moonMoteTex = trackTex(
    createGlowParticleTexture('rgba(224, 242, 254, 1)', 'rgba(56, 189, 248, 0.55)')
  );
  const moonMoteCount = 90;
  const moonMotePos = new Float32Array(moonMoteCount * 3);
  for (let i = 0; i < moonMoteCount; i++) {
    moonMotePos[i * 3] = (Math.random() - 0.5) * 16;
    moonMotePos[i * 3 + 1] = 0.35 + Math.random() * 4.5;
    moonMotePos[i * 3 + 2] = (Math.random() - 0.5) * 14;
  }
  const moonMoteGeo = trackGeo(new THREE.BufferGeometry());
  moonMoteGeo.setAttribute('position', new THREE.BufferAttribute(moonMotePos, 3));
  const moonMoteMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xbae6fd,
      map: moonMoteTex,
      size: 0.075,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const moonMotes = new THREE.Points(moonMoteGeo, moonMoteMat);
  addObj(moonMotes);

  // =========================================================================
  // 5. 冒險者營地道具：青苔圓木長椅、對角木條補給箱、三角帆布小帳篷
  // =========================================================================
  const woodPlankTex = trackTex(createWoodPlankTexture());
  const cratePlankMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodPlankTex,
      roughness: 0.86,
      metalness: 0.05,
    })
  );
  const crateFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2618,
      roughness: 0.88,
      metalness: 0.06,
    })
  );
  const logEndMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b4b34,
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  // 5a. 青苔圓木長椅（營火右側）
  const logBenchGroup = addObj(new THREE.Group());
  const LOG_POS = new THREE.Vector3(1.48, 0, 0.54);
  logBenchGroup.position.copy(LOG_POS);
  logBenchGroup.rotation.y = -0.52;

  const benchRadius = 0.285;
  const benchLen = 1.92;
  const benchCylinder = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(benchRadius, benchRadius * 1.08, benchLen, 16)),
    barkMat
  );
  benchCylinder.rotation.z = Math.PI / 2;
  benchCylinder.position.y = 0.255;
  benchCylinder.castShadow = true;
  benchCylinder.receiveShadow = true;
  logBenchGroup.add(benchCylinder);

  // 圓木兩側木紋切面
  const endCapGeo = trackGeo(new THREE.CircleGeometry(benchRadius * 0.96, 16));
  const capL = new THREE.Mesh(endCapGeo, logEndMat);
  capL.rotation.y = -Math.PI / 2;
  capL.position.set(-benchLen * 0.5 - 0.004, 0.255, 0);
  logBenchGroup.add(capL);

  const capR = new THREE.Mesh(endCapGeo, logEndMat);
  capR.rotation.y = Math.PI / 2;
  capR.position.set(benchLen * 0.5 + 0.004, 0.255, 0);
  logBenchGroup.add(capR);

  // 長滿圓木頂部與側邊的翠綠色青苔層
  const logMossGeo = trackGeo(new THREE.SphereGeometry(0.24, 12, 10));
  const logMossSpots: Array<[number, number, number, number, number, number]> = [
    [-0.64, 0.49, 0.04, 1.35, 0.28, 0.85],
    [-0.36, 0.5, -0.05, 1.1, 0.24, 0.78],
    [0.42, 0.48, 0.05, 1.25, 0.26, 0.82],
    [0.72, 0.44, 0.02, 0.95, 0.24, 0.75],
    [-0.18, 0.28, 0.23, 0.95, 0.42, 0.36],
    [0.54, 0.26, 0.22, 0.85, 0.38, 0.34],
  ];
  for (let i = 0; i < logMossSpots.length; i++) {
    const [mx, my, mz, sx, sy, sz] = logMossSpots[i];
    const moss = new THREE.Mesh(logMossGeo, brightMossMat);
    moss.position.set(mx, my, mz);
    moss.scale.set(sx, sy, sz);
    moss.castShadow = true;
    moss.receiveShadow = true;
    logBenchGroup.add(moss);
  }

  // 5b. 冒險補給木箱（含外框條與對角斜撐木條）
  const crateBoxGeo = trackGeo(new THREE.BoxGeometry(0.64, 0.64, 0.64));
  const crateHBarGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.075, 0.075));
  const crateVBarGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.66, 0.075));
  const crateDiagGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.065, 0.04));

  function buildSupplyCrate(x: number, z: number, rotY: number, scale = 1): THREE.Group {
    const grp = addObj(new THREE.Group());
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;
    grp.scale.setScalar(scale);

    const core = new THREE.Mesh(crateBoxGeo, cratePlankMat);
    core.position.y = 0.32;
    core.castShadow = true;
    core.receiveShadow = true;
    grp.add(core);

    // 4 根立柱框條
    const corners: Array<[number, number]> = [
      [-0.31, -0.31],
      [0.31, -0.31],
      [-0.31, 0.31],
      [0.31, 0.31],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const vBar = new THREE.Mesh(crateVBarGeo, crateFrameMat);
      vBar.position.set(cx, 0.32, cz);
      vBar.castShadow = true;
      grp.add(vBar);
    }

    // 上下橫框與四面對角斜木條
    for (let s = 0; s < 4; s++) {
      const face = new THREE.Group();
      face.rotation.y = (s * Math.PI) / 2;
      face.position.y = 0.32;

      const topBar = new THREE.Mesh(crateHBarGeo, crateFrameMat);
      topBar.position.set(0, 0.295, 0.31);
      face.add(topBar);

      const botBar = new THREE.Mesh(crateHBarGeo, crateFrameMat);
      botBar.position.set(0, -0.295, 0.31);
      face.add(botBar);

      const diag = new THREE.Mesh(crateDiagGeo, crateFrameMat);
      diag.position.set(0, 0, 0.322);
      diag.rotation.z = s % 2 === 0 ? Math.PI * 0.25 : -Math.PI * 0.25;
      face.add(diag);

      grp.add(face);
    }

    return grp;
  }

  buildSupplyCrate(-2.12, -0.18, 0.35, 1.0);
  buildSupplyCrate(0.68, -0.82, -0.28, 0.88);
  buildSupplyCrate(3.72, 0.42, 0.52, 0.92);

  // 5c. 深軍綠色三角帆布小帳篷（兔子後方偏右深處，為月光鍛造區預留空間）
  const tentTex = trackTex(createTentCanvasTexture());
  const tentCanvasMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tentTex,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const tentDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x070a0d,
      roughness: 0.98,
    })
  );

  const tentGroup = addObj(new THREE.Group());
  tentGroup.position.set(3.78, 0, -1.68);
  tentGroup.rotation.y = -0.78;

  const tentW = 1.62;
  const tentH = 1.32;
  const tentL = 1.85;
  const slopeLen = Math.hypot(tentW * 0.5, tentH);
  const slopeAngle = Math.atan2(tentW * 0.5, tentH);

  // 使用局部樞紐放置兩側斜頂帆布
  const slopeHolderL = new THREE.Group();
  slopeHolderL.position.set(0, tentH, 0);
  slopeHolderL.rotation.z = slopeAngle;
  const slopeMeshL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.03, slopeLen, tentL)),
    tentCanvasMat
  );
  slopeMeshL.position.set(0, -slopeLen * 0.5, 0);
  slopeMeshL.castShadow = true;
  slopeMeshL.receiveShadow = true;
  slopeHolderL.add(slopeMeshL);
  tentGroup.add(slopeHolderL);

  const slopeHolderR = new THREE.Group();
  slopeHolderR.position.set(0, tentH, 0);
  slopeHolderR.rotation.z = -slopeAngle;
  const slopeMeshR = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.03, slopeLen, tentL)),
    tentCanvasMat
  );
  slopeMeshR.position.set(0, -slopeLen * 0.5, 0);
  slopeMeshR.castShadow = true;
  slopeMeshR.receiveShadow = true;
  slopeHolderR.add(slopeMeshR);
  tentGroup.add(slopeHolderR);

  // 帳篷內部深暗陰影與後封布
  const tentTriShape = new THREE.Shape();
  tentTriShape.moveTo(-tentW * 0.48, 0);
  tentTriShape.lineTo(tentW * 0.48, 0);
  tentTriShape.lineTo(0, tentH - 0.03);
  tentTriShape.closePath();
  const tentInnerGeo = trackGeo(new THREE.ShapeGeometry(tentTriShape));

  const tentBack = new THREE.Mesh(tentInnerGeo, tentCanvasMat);
  tentBack.position.set(0, 0, -tentL * 0.48);
  tentGroup.add(tentBack);

  const tentInnerDark = new THREE.Mesh(tentInnerGeo, tentDarkMat);
  tentInnerDark.position.set(0, 0, -tentL * 0.15);
  tentInnerDark.scale.set(0.88, 0.88, 1);
  tentGroup.add(tentInnerDark);

  // 帳篷頂部橫樑與前後交叉木樁
  const ridgePole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.032, tentL + 0.28, 8)),
    crateFrameMat
  );
  ridgePole.rotation.x = Math.PI / 2;
  ridgePole.position.set(0, tentH + 0.01, 0);
  ridgePole.castShadow = true;
  tentGroup.add(ridgePole);

  const stakeGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 1.62, 8));
  const stakeEnds = [tentL * 0.49, -tentL * 0.49];
  for (let i = 0; i < stakeEnds.length; i++) {
    const zPos = stakeEnds[i];
    const sL = new THREE.Mesh(stakeGeo, crateFrameMat);
    sL.position.set(-0.34, 0.72, zPos);
    sL.rotation.z = -0.52;
    sL.castShadow = true;
    tentGroup.add(sL);

    const sR = new THREE.Mesh(stakeGeo, crateFrameMat);
    sR.position.set(0.34, 0.72, zPos);
    sR.rotation.z = 0.52;
    sR.castShadow = true;
    tentGroup.add(sR);
  }

  // =========================================================================
  // 6. 發光青藍／青綠小蘑菇叢（左側木箱旁 + 右下角前景冷暖對比）
  // =========================================================================
  const mushroomCapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x14b8a6,
      emissiveIntensity: 2.35,
      roughness: 0.25,
      metalness: 0.05,
    })
  );
  const mushroomStemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: 0x0d9488,
      emissiveIntensity: 1.15,
      roughness: 0.45,
      metalness: 0.02,
    })
  );

  const mushroomCapProfile = [
    new THREE.Vector2(0.0, 0.14),
    new THREE.Vector2(0.08, 0.13),
    new THREE.Vector2(0.18, 0.085),
    new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.22, -0.01),
    new THREE.Vector2(0.04, 0.01),
    new THREE.Vector2(0.0, 0.01),
  ];
  const mushroomCapGeo = trackGeo(new THREE.LatheGeometry(mushroomCapProfile, 16));
  const mushroomStemGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.046, 0.24, 10));

  interface MushroomClusterState {
    group: THREE.Group;
    baseScale: number;
    jellyTimer: number;
    light: THREE.PointLight | null;
  }

  const extraLights: THREE.PointLight[] = [];
  const mushroomClusters: MushroomClusterState[] = [];
  const mushroomHitProxies: THREE.Mesh[] = [];
  const mushroomHitGeo = trackGeo(new THREE.SphereGeometry(0.42, 8, 8));

  function buildMushroomCluster(
    x: number,
    z: number,
    scale = 1,
    withLight = true
  ): THREE.Group {
    const grp = addObj(new THREE.Group());
    grp.position.set(x, 0, z);
    grp.scale.setScalar(scale);
    grp.userData.interactType = 'mushroom' satisfies CampfireInteractType;

    const hitProxy = new THREE.Mesh(mushroomHitGeo, hitProxyMat);
    hitProxy.position.y = 0.22;
    hitProxy.userData.interactType = 'mushroom' satisfies CampfireInteractType;
    hitProxy.userData.interactGroup = grp;
    grp.add(hitProxy);
    mushroomHitProxies.push(hitProxy);

    const specs: Array<{ dx: number; dz: number; h: number; capScale: number; tiltZ: number }> = [
      { dx: 0, dz: 0, h: 1.18, capScale: 1.15, tiltZ: 0.05 },
      { dx: -0.19, dz: 0.11, h: 0.76, capScale: 0.72, tiltZ: 0.16 },
      { dx: 0.18, dz: 0.09, h: 0.68, capScale: 0.64, tiltZ: -0.14 },
      { dx: 0.06, dz: -0.16, h: 0.54, capScale: 0.52, tiltZ: -0.08 },
    ];

    for (let i = 0; i < specs.length; i++) {
      const m = specs[i];
      const one = new THREE.Group();
      one.position.set(m.dx, 0, m.dz);
      one.rotation.z = m.tiltZ;

      const stem = new THREE.Mesh(mushroomStemGeo, mushroomStemMat);
      stem.scale.y = m.h;
      stem.position.y = 0.12 * m.h;
      one.add(stem);

      const cap = new THREE.Mesh(mushroomCapGeo, mushroomCapMat);
      cap.position.y = 0.22 * m.h;
      cap.scale.setScalar(m.capScale);
      one.add(cap);

      grp.add(one);
    }

    let glow: THREE.PointLight | null = null;
    if (withLight) {
      glow = new THREE.PointLight(0x2dd4bf, 1.35, 3.6, 1.8);
      glow.position.set(0, 0.36, 0);
      grp.add(glow);
      extraLights.push(glow);
    }

    mushroomClusters.push({
      group: grp,
      baseScale: scale,
      jellyTimer: 0,
      light: glow,
    });

    return grp;
  }

  buildMushroomCluster(-2.36, 0.96, 1.08, true);
  buildMushroomCluster(2.44, 2.28, 1.16, true);
  buildMushroomCluster(-3.45, -0.58, 0.72, false);

  // =========================================================================
  // 7. 坐在青苔圓木上的兔子主角 + 靠在圓木右側的發光武器（隨 setWeapon 切換）
  // =========================================================================
  const rabbit = buildRabbitModel(scene, initialSkin, initialCloak);
  rabbit.root.userData.interactType = 'rabbit' satisfies CampfireInteractType;

  const rabbitHitProxy = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.56, 8, 8)),
    hitProxyMat
  );
  rabbitHitProxy.position.set(0, 0.52, 0.04);
  rabbitHitProxy.userData.interactType = 'rabbit' satisfies CampfireInteractType;
  rabbitHitProxy.userData.interactGroup = rabbit.root;
  rabbit.root.add(rabbitHitProxy);

  // 兔子安靜地坐在圓木上休息，面向火堆與鏡頭左前方（衣櫃模式下可 360° 旋轉檢視）
  const BASE_RABBIT_YAW = -0.56;
  const WARDROBE_FRONT_YAW = 0.12;
  let wardrobeTargetYaw = WARDROBE_FRONT_YAW;
  let wardrobeCurrentYaw = cameraMode === 'wardrobe' ? WARDROBE_FRONT_YAW : BASE_RABBIT_YAW;
  let wardrobeSpinVel = 0;

  const RABBIT_LOG_POS = new THREE.Vector3(1.38, 0.52, 0.59);
  rabbit.root.position.copy(RABBIT_LOG_POS);
  rabbit.root.rotation.y = wardrobeCurrentYaw;

  // 讓身體貼合圓木頂端，雙腳微垂於圓木前緣
  const REST_BODY_Y = -0.04;
  rabbit.bodyPivot.position.y = REST_BODY_Y;
  rabbit.bodyPivot.rotation.x = -0.03;
  rabbit.contactShadow.visible = false;

  rabbit.footL.position.set(0.16, 0.08, 0.25);
  rabbit.footL.rotation.set(0.32, 0.18, 0.04);
  rabbit.footR.position.set(-0.16, 0.08, 0.25);
  rabbit.footR.rotation.set(0.32, -0.18, -0.04);

  // 雙手自然放在膝前休息（隱藏手持武器，改以圓木旁的靠放武器展示）
  rabbit.swordGroup.visible = false;
  rabbit.twinBladeR.visible = false;
  rabbit.twinBladeL.visible = false;

  rabbit.weaponPivot.position.set(-0.24, 0.45, 0.26);
  rabbit.weaponPivot.rotation.set(0.18, -0.12, 0.14);
  alignLimbCylinder(rabbit.rightArmMesh, rabbit.rightShoulderLocal, rabbit.weaponPivot.position);

  rabbit.leftHand.position.set(0.24, 0.45, 0.26);
  rabbit.leftHand.rotation.set(0.18, 0.12, -0.14);
  _vecB
    .copy(rabbit.leftShoulderLocal)
    .lerp(rabbit.leftHand.position, 0.45)
    .lerp(rabbit.leftElbowHint, 0.65);
  alignLimbCylinder(rabbit.leftUpperArm, rabbit.leftShoulderLocal, _vecB);
  alignLimbCylinder(rabbit.leftForearm, _vecB, rabbit.leftHand.position);

  // 圓木右側斜靠並插入泥土的發光武器展示組（大劍 / 雙刀）
  const leaningWeaponRoot = addObj(new THREE.Group());
  leaningWeaponRoot.position.set(2.06, 0, 0.88);
  leaningWeaponRoot.rotation.set(0.15, -0.42, -0.32);

  const darkWeaponMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2532,
      metalness: 0.9,
      roughness: 0.25,
    })
  );
  const weaponBladeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2f3b4e,
      metalness: 0.92,
      roughness: 0.2,
      emissive: 0x083344,
      emissiveIntensity: 0.55,
    })
  );
  const weaponRuneCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.7,
      roughness: 0.16,
      metalness: 0.12,
    })
  );

  // 大劍靠放模型（劍尖朝下插入土中，劍柄朝上）
  const leaningGreatsword = new THREE.Group();
  leaningWeaponRoot.add(leaningGreatsword);

  const gsBladeShape = new THREE.Shape();
  gsBladeShape.moveTo(0, 0);
  gsBladeShape.lineTo(0.068, 0.24);
  gsBladeShape.lineTo(0.095, 1.15);
  gsBladeShape.lineTo(-0.095, 1.15);
  gsBladeShape.lineTo(-0.068, 0.24);
  gsBladeShape.closePath();

  const gsBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(gsBladeShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    })
  );
  gsBladeGeo.translate(0, 0, -0.012);

  const gsBlade = new THREE.Mesh(gsBladeGeo, weaponBladeSteelMat);
  gsBlade.position.y = -0.04;
  gsBlade.castShadow = true;
  leaningGreatsword.add(gsBlade);

  const gsRuneStrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.84, 0.048)),
    weaponRuneCyanMat
  );
  gsRuneStrip.position.set(0, 0.62, 0);
  leaningGreatsword.add(gsRuneStrip);

  const gsGuard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.44, 0.064, 0.092)),
    darkWeaponMetalMat
  );
  gsGuard.position.y = 1.14;
  gsGuard.castShadow = true;
  leaningGreatsword.add(gsGuard);

  const gsHilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.3, 10)),
    crateFrameMat
  );
  gsHilt.position.y = 1.32;
  leaningGreatsword.add(gsHilt);

  const gsPommel = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.048, 0)),
    darkWeaponMetalMat
  );
  gsPommel.position.y = 1.5;
  leaningGreatsword.add(gsPommel);

  // 月光雙刀靠放模型（雙刀微張交錯插於土中）
  const leaningTwinblades = new THREE.Group();
  leaningWeaponRoot.add(leaningTwinblades);

  const twinLeanShape = new THREE.Shape();
  twinLeanShape.moveTo(0, 0);
  twinLeanShape.lineTo(0.055, 0.2);
  twinLeanShape.quadraticCurveTo(0.085, 0.48, 0.046, 0.74);
  twinLeanShape.lineTo(-0.036, 0.74);
  twinLeanShape.quadraticCurveTo(-0.052, 0.42, 0, 0);
  twinLeanShape.closePath();

  const twinLeanGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinLeanShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  twinLeanGeo.translate(0, 0, -0.007);

  for (let side = -1; side <= 1; side += 2) {
    const dagger = new THREE.Group();
    dagger.position.set(side * 0.11, -0.02, side * 0.04);
    dagger.rotation.z = side * 0.18;
    dagger.rotation.y = side * 0.22;

    const dBlade = new THREE.Mesh(twinLeanGeo, weaponBladeSteelMat);
    dBlade.castShadow = true;
    dagger.add(dBlade);

    const dEdge = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.02, 0.56, 0.03)),
      weaponRuneCyanMat
    );
    dEdge.position.set(side * 0.026, 0.42, 0);
    dagger.add(dEdge);

    const dGuard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.042, 0.06)),
      darkWeaponMetalMat
    );
    dGuard.position.y = 0.75;
    dagger.add(dGuard);

    const dHilt = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.2, 8)),
      crateFrameMat
    );
    dHilt.position.y = 0.87;
    dagger.add(dHilt);

    leaningTwinblades.add(dagger);
  }

  // 緋紅太刀靠放模型（微彎刀身斜插泥土 ＋ 緋紅刃紋微光 ＋ 圓形金邊鍔 ＋ 深色纏柄）
  const leaningKatana = new THREE.Group();
  leaningKatana.visible = false;
  leaningWeaponRoot.add(leaningKatana);

  const katanaLeanShape = new THREE.Shape();
  katanaLeanShape.moveTo(0, 0);
  katanaLeanShape.lineTo(0.025, 0.14);
  katanaLeanShape.quadraticCurveTo(0.058, 0.64, 0.024, 1.2);
  katanaLeanShape.lineTo(-0.02, 1.2);
  katanaLeanShape.quadraticCurveTo(0.012, 0.64, 0, 0);
  katanaLeanShape.closePath();

  const katanaLeanGeo = trackGeo(
    new THREE.ExtrudeGeometry(katanaLeanShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  katanaLeanGeo.translate(0, 0, -0.005);
  const leaningKatanaBlade = new THREE.Mesh(katanaLeanGeo, weaponBladeSteelMat);
  leaningKatanaBlade.position.y = -0.02;
  leaningKatanaBlade.castShadow = true;
  leaningKatana.add(leaningKatanaBlade);

  const leaningKatanaCrimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 2.5,
      roughness: 0.16,
      metalness: 0.12,
    })
  );
  const leaningKatanaGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.88,
      roughness: 0.24,
    })
  );
  const leaningHamonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.004, 0.03, 0),
    new THREE.Vector3(0.032, 0.36, 0),
    new THREE.Vector3(0.044, 0.72, 0),
    new THREE.Vector3(0.028, 1.14, 0),
  ]);
  const leaningKatanaEdge = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(leaningHamonCurve, 18, 0.0065, 6, false)),
    leaningKatanaCrimsonMat
  );
  leaningKatana.add(leaningKatanaEdge);

  const leaningKatanaTsuba = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.015, 22)),
    darkWeaponMetalMat
  );
  leaningKatanaTsuba.position.set(0.002, 1.19, 0);
  leaningKatana.add(leaningKatanaTsuba);

  const leaningKatanaTsubaRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.088, 0.007, 6, 22)),
    leaningKatanaGoldMat
  );
  leaningKatanaTsubaRim.rotation.x = Math.PI * 0.5;
  leaningKatanaTsubaRim.position.set(0.002, 1.19, 0);
  leaningKatana.add(leaningKatanaTsubaRim);

  const leaningKatanaHilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.023, 0.025, 0.35, 10)),
    crateFrameMat
  );
  leaningKatanaHilt.position.set(0.002, 1.375, 0);
  leaningKatana.add(leaningKatanaHilt);

  const leaningItoGeo = trackGeo(new THREE.TorusGeometry(0.025, 0.0045, 5, 10));
  for (let i = 0; i < 4; i++) {
    const wrap = new THREE.Mesh(leaningItoGeo, leaningKatanaCrimsonMat);
    wrap.position.set(0.002, 1.26 + i * 0.068, 0);
    wrap.rotation.x = Math.PI * 0.5 + (i % 2 === 0 ? 0.3 : -0.3);
    leaningKatana.add(wrap);
  }

  // 武器旁微弱青藍符文光點與柔和點光
  const weaponGlowLight = new THREE.PointLight(0x22d3ee, 1.35, 3.2, 1.8);
  weaponGlowLight.position.set(0, 0.55, 0.15);
  leaningWeaponRoot.add(weaponGlowLight);

  function syncLeaningWeapon(weapon: WeaponType): void {
    currentWeapon = weapon;
    const isWardrobe = cameraMode === 'wardrobe';
    leaningWeaponRoot.visible = !isWardrobe;
    leaningGreatsword.visible = !isWardrobe && weapon === 'greatsword';
    leaningTwinblades.visible = !isWardrobe && weapon === 'twinblades';
    leaningKatana.visible = !isWardrobe && weapon === 'katana';
    weaponGlowLight.color.setHex(weapon === 'katana' ? 0xe11d48 : 0x22d3ee);

    if (isWardrobe) {
      rabbit.setWeaponVisual(weapon);
    } else {
      rabbit.swordGroup.visible = false;
      rabbit.twinBladeR.visible = false;
      rabbit.twinBladeL.visible = false;
      rabbit.staffGroup.visible = false;
      rabbit.scytheGroup.visible = false;
      rabbit.bowGroup.visible = false;
      rabbit.katanaGroup.visible = false;
      rabbit.katanaScabbardGroup.visible = false;
    }
  }

  syncLeaningWeapon(currentWeapon);

  // =========================================================================
  // 7.5 月光鍛造區（石砌底座、發光月光鐵砧、懸浮火花粒子與木製武器展示架）
  // =========================================================================
  const forgeGroup = addObj(new THREE.Group());
  forgeGroup.position.set(2.82, 0, -0.55);
  forgeGroup.rotation.y = -0.52;

  const anvilStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x333c4a,
      roughness: 0.9,
      metalness: 0.08,
    })
  );
  const anvilMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263449,
      roughness: 0.28,
      metalness: 0.88,
      emissive: 0x082f49,
      emissiveIntensity: 0.35,
    })
  );
  const anvilDarkBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161e2c,
      roughness: 0.44,
      metalness: 0.82,
    })
  );
  const anvilRuneTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.16,
      metalness: 0.15,
    })
  );
  const anvilRuneTex = trackTex(createAnvilRuneTexture());
  const anvilRuneTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: anvilRuneTex,
      emissiveMap: anvilRuneTex,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.35,
      transparent: true,
      depthWrite: false,
      roughness: 0.2,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const forgeFloorRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      roughness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // 1) 石砌底座（雙層八角岩座 + 錯開高度的發光地面符文環，避免 Z-fighting）
  const forgePedestal = new THREE.Group();
  forgePedestal.position.set(0.18, 0, 0.14);
  forgeGroup.add(forgePedestal);

  const floorRuneRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.68, 0.76, 24)),
    forgeFloorRingMat
  );
  floorRuneRing.rotation.x = -Math.PI / 2;
  floorRuneRing.position.y = 0.085;
  forgePedestal.add(floorRuneRing);

  const stoneBaseLower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.6, 0.66, 0.12, 8)),
    anvilStoneMat
  );
  stoneBaseLower.position.y = 0.06;
  stoneBaseLower.castShadow = true;
  stoneBaseLower.receiveShadow = true;
  forgePedestal.add(stoneBaseLower);

  const stoneBaseUpper = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.54, 0.24, 8)),
    anvilStoneMat
  );
  stoneBaseUpper.position.y = 0.24;
  stoneBaseUpper.castShadow = true;
  stoneBaseUpper.receiveShadow = true;
  forgePedestal.add(stoneBaseUpper);

  // 2) 發光月光鐵砧（可點擊互動）
  const anvilPivot = new THREE.Group();
  anvilPivot.position.set(0, 0.36, 0);
  forgePedestal.add(anvilPivot);

  const anvilMeshGroup = new THREE.Group();
  anvilMeshGroup.userData.interactType = 'anvil' satisfies CampfireInteractType;
  anvilPivot.add(anvilMeshGroup);

  const anvilHitProxy = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.68, 8, 8)),
    hitProxyMat
  );
  anvilHitProxy.position.set(0, 0.26, 0);
  anvilHitProxy.userData.interactType = 'anvil' satisfies CampfireInteractType;
  anvilHitProxy.userData.interactGroup = anvilMeshGroup;
  anvilMeshGroup.add(anvilHitProxy);

  const anvilFoot = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.48, 0.09, 0.3)),
    anvilDarkBaseMat
  );
  anvilFoot.position.y = 0.045;
  anvilFoot.castShadow = true;
  anvilFoot.receiveShadow = true;
  anvilMeshGroup.add(anvilFoot);

  const anvilWaist = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.13, 0.19, 0.2, 6)),
    anvilDarkBaseMat
  );
  anvilWaist.scale.set(1.45, 1, 0.85);
  anvilWaist.position.y = 0.19;
  anvilWaist.castShadow = true;
  anvilMeshGroup.add(anvilWaist);

  // 經典雙角鐵砧主體（斜角塊體 + 左尖角 + 右方尾）
  const anvilBodyShape = new THREE.Shape();
  anvilBodyShape.moveTo(-0.26, 0);
  anvilBodyShape.lineTo(0.24, 0);
  anvilBodyShape.lineTo(0.32, 0.16);
  anvilBodyShape.lineTo(-0.24, 0.16);
  anvilBodyShape.closePath();

  const anvilBodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(anvilBodyShape, {
      depth: 0.25,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    })
  );
  anvilBodyGeo.translate(0, 0, -0.125);

  const anvilBody = new THREE.Mesh(anvilBodyGeo, anvilMetalMat);
  anvilBody.position.y = 0.28;
  anvilBody.castShadow = true;
  anvilBody.receiveShadow = true;
  anvilMeshGroup.add(anvilBody);

  // 左側尖錐角
  const anvilHorn = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.088, 0.32, 10)),
    anvilMetalMat
  );
  anvilHorn.rotation.z = Math.PI * 0.5;
  anvilHorn.position.set(-0.39, 0.37, 0);
  anvilHorn.castShadow = true;
  anvilMeshGroup.add(anvilHorn);

  // 右側方尾延伸台
  const anvilHeel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.22)),
    anvilMetalMat
  );
  anvilHeel.position.set(0.35, 0.4, 0);
  anvilHeel.castShadow = true;
  anvilMeshGroup.add(anvilHeel);

  // 頂面月光符文發光板與青藍色發光邊條
  const anvilRunePlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.52, 0.24)),
    anvilRuneTopMat
  );
  anvilRunePlate.rotation.x = -Math.PI / 2;
  anvilRunePlate.position.set(0.03, 0.468, 0);
  anvilMeshGroup.add(anvilRunePlate);

  const anvilEdgeGlowF = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.54, 0.018, 0.02)),
    anvilRuneTrimMat
  );
  anvilEdgeGlowF.position.set(0.03, 0.452, 0.132);
  anvilMeshGroup.add(anvilEdgeGlowF);

  const anvilEdgeGlowB = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.54, 0.018, 0.02)),
    anvilRuneTrimMat
  );
  anvilEdgeGlowB.position.set(0.03, 0.452, -0.132);
  anvilMeshGroup.add(anvilEdgeGlowB);

  const anvilLight = new THREE.PointLight(0x38bdf8, 1.65, 4.4, 1.55);
  anvilLight.position.set(0, 0.72, 0.08);
  forgePedestal.add(anvilLight);
  extraLights.push(anvilLight);

  // 3) 鐵砧上方懸浮鍛造光塵／火花小粒子（Mesh）
  interface ForgeSparkMote {
    mesh: THREE.Mesh;
    baseX: number;
    baseY: number;
    baseZ: number;
    speed: number;
    phase: number;
    orbitRadius: number;
  }

  const forgeSparkCyanMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const forgeSparkGoldMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const forgeSparkGeo = trackGeo(new THREE.OctahedronGeometry(0.024, 0));
  const forgeSparkMotes: ForgeSparkMote[] = [];

  for (let i = 0; i < 12; i++) {
    const isGold = i % 3 === 1;
    const moteMesh = new THREE.Mesh(
      forgeSparkGeo,
      isGold ? forgeSparkGoldMat : forgeSparkCyanMat
    );
    moteMesh.raycast = () => {};
    const ang = (i / 12) * Math.PI * 2;
    const rad = 0.12 + (i % 3) * 0.11;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad * 0.65;
    const by = 0.62 + (i % 4) * 0.13;
    moteMesh.position.set(bx, by, bz);
    moteMesh.scale.setScalar(0.75 + (i % 3) * 0.25);
    forgePedestal.add(moteMesh);
    forgeSparkMotes.push({
      mesh: moteMesh,
      baseX: bx,
      baseY: by,
      baseZ: bz,
      speed: 1.5 + (i % 4) * 0.45,
      phase: i * 0.85,
      orbitRadius: 0.04 + (i % 3) * 0.02,
    });
  }

  // 4) 深色木製武器展示架（斜靠純幾何大劍與法杖作為背景點綴）
  const weaponRackGroup = new THREE.Group();
  weaponRackGroup.position.set(-0.78, 0, -0.32);
  weaponRackGroup.rotation.y = 0.34;
  forgeGroup.add(weaponRackGroup);

  const rackFootGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.06, 0.42));
  const rackPostGeo = trackGeo(new THREE.BoxGeometry(0.072, 1.18, 0.072));
  const rackBracketGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.09, 0.088));
  for (let side = -1; side <= 1; side += 2) {
    const sx = side * 0.46;
    const foot = new THREE.Mesh(rackFootGeo, crateFrameMat);
    foot.position.set(sx, 0.03, 0);
    foot.castShadow = true;
    foot.receiveShadow = true;
    weaponRackGroup.add(foot);

    const post = new THREE.Mesh(rackPostGeo, cratePlankMat);
    post.position.set(sx, 0.62, -0.05);
    post.castShadow = true;
    post.receiveShadow = true;
    weaponRackGroup.add(post);

    const bracketBot = new THREE.Mesh(rackBracketGeo, ironMat);
    bracketBot.position.set(sx, 0.26, -0.05);
    weaponRackGroup.add(bracketBot);

    const bracketTop = new THREE.Mesh(rackBracketGeo, ironMat);
    bracketTop.position.set(sx, 0.96, -0.05);
    weaponRackGroup.add(bracketTop);
  }

  const rackBeamLower = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.06, 0.062, 0.068)),
    crateFrameMat
  );
  rackBeamLower.position.set(0, 0.26, 0.04);
  rackBeamLower.castShadow = true;
  weaponRackGroup.add(rackBeamLower);

  const rackBeamUpper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.06, 0.062, 0.068)),
    crateFrameMat
  );
  rackBeamUpper.position.set(0, 0.96, -0.08);
  rackBeamUpper.castShadow = true;
  weaponRackGroup.add(rackBeamUpper);

  // 架上展示大劍 1（左側：藍鋼符文大劍）
  const rackSword1 = new THREE.Group();
  rackSword1.position.set(-0.26, 0.04, 0.1);
  rackSword1.rotation.set(-0.18, 0.04, -0.04);
  const rs1Blade = new THREE.Mesh(gsBladeGeo, weaponBladeSteelMat);
  rs1Blade.scale.set(0.84, 0.88, 0.84);
  rs1Blade.castShadow = true;
  rackSword1.add(rs1Blade);
  const rs1Rune = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.7, 0.04)),
    anvilRuneTrimMat
  );
  rs1Rune.position.y = 0.56;
  rackSword1.add(rs1Rune);
  const rs1Guard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.052, 0.075)),
    darkWeaponMetalMat
  );
  rs1Guard.position.y = 1.0;
  rackSword1.add(rs1Guard);
  const rs1Hilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.24, 8)),
    crateFrameMat
  );
  rs1Hilt.position.y = 1.15;
  rackSword1.add(rs1Hilt);
  weaponRackGroup.add(rackSword1);

  // 架上展示法杖（中央：新月寶珠法杖）
  const rackStaff = new THREE.Group();
  rackStaff.position.set(0.02, 0.03, 0.11);
  rackStaff.rotation.set(-0.17, 0, 0.02);
  const staffShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 1.16, 10)),
    crateFrameMat
  );
  staffShaft.position.y = 0.58;
  staffShaft.castShadow = true;
  rackStaff.add(staffShaft);
  const staffCrescent = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.11, 0.018, 8, 16, Math.PI * 1.35)),
    anvilRuneTrimMat
  );
  staffCrescent.position.y = 1.24;
  staffCrescent.rotation.z = Math.PI * 0.82;
  rackStaff.add(staffCrescent);
  const staffOrbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0xa855f7,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    })
  );
  const staffOrb = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.052, 1)),
    staffOrbMat
  );
  staffOrb.position.y = 1.24;
  rackStaff.add(staffOrb);
  weaponRackGroup.add(rackStaff);

  // 架上展示短劍（右側：彎刃銀鋼劍）
  const rackSword2 = new THREE.Group();
  rackSword2.position.set(0.28, 0.04, 0.1);
  rackSword2.rotation.set(-0.18, -0.05, 0.05);
  const rs2Blade = new THREE.Mesh(twinLeanGeo, weaponBladeSteelMat);
  rs2Blade.scale.set(1.12, 1.08, 1.12);
  rs2Blade.castShadow = true;
  rackSword2.add(rs2Blade);
  const rs2Guard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.042, 0.06)),
    darkWeaponMetalMat
  );
  rs2Guard.position.y = 0.81;
  rackSword2.add(rs2Guard);
  const rs2Hilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.2, 8)),
    crateFrameMat
  );
  rs2Hilt.position.y = 0.93;
  rackSword2.add(rs2Hilt);
  weaponRackGroup.add(rackSword2);

  // =========================================================================
  // 8. 多模式平滑鏡頭運鏡（主選單庇護所全景 vs 衣櫃正面特寫 vs 月光鍛造特寫）
  // =========================================================================
  rabbit.root.updateMatrixWorld(true);
  const rabbitPos = new THREE.Vector3();
  rabbit.root.getWorldPosition(rabbitPos);

  const MENU_CAM_POS = new THREE.Vector3(rabbitPos.x * 0.56, 1.56, 5.35);
  const MENU_LOOK_AT = new THREE.Vector3(rabbitPos.x * 0.65, 0.95, 0);

  const WARDROBE_CAM_POS = new THREE.Vector3(
    rabbitPos.x + 0.45,
    rabbitPos.y + 1.05,
    rabbitPos.z + 3.4
  );
  const WARDROBE_LOOK_AT = new THREE.Vector3(
    rabbitPos.x + 0.65,
    rabbitPos.y + 0.65,
    rabbitPos.z
  );

  // 鍛造特寫鏡頭：位於鐵砧前左方，讓鐵砧與武器架落在畫面偏左／中央，右側留給鍛造面板
  const FORGE_CAM_POS = new THREE.Vector3(2.05, 1.36, 2.2);
  const FORGE_LOOK_AT = new THREE.Vector3(3.4, 0.72, -0.4);

  const getTargetCamPos = (mode: CampfireCameraMode): THREE.Vector3 => {
    if (mode === 'wardrobe') return WARDROBE_CAM_POS;
    if (mode === 'forge') return FORGE_CAM_POS;
    return MENU_CAM_POS;
  };
  const getTargetLookAt = (mode: CampfireCameraMode): THREE.Vector3 => {
    if (mode === 'wardrobe') return WARDROBE_LOOK_AT;
    if (mode === 'forge') return FORGE_LOOK_AT;
    return MENU_LOOK_AT;
  };

  const currentCamPos = new THREE.Vector3().copy(getTargetCamPos(cameraMode));
  const currentLookAt = new THREE.Vector3().copy(getTargetLookAt(cameraMode));
  camera.position.copy(currentCamPos);
  camera.lookAt(currentLookAt);

  // 僅針對明確可互動的低多邊形 Hit Proxy 陣列執行非遞迴 Raycast，消除觸控瞬間遍歷高模/粒子卡頓
  const interactiveObjects: THREE.Object3D[] = [
    rabbitHitProxy,
    lanternHitProxy,
    fireHitProxy,
    anvilHitProxy,
    ...mushroomHitProxies,
  ];

  // 五大營地彩蛋物理動畫狀態
  const RABBIT_HOP_DURATION = 0.64;
  const MUSHROOM_JELLY_DURATION = 0.65;
  const ANVIL_STRIKE_DURATION = 0.45;

  let elapsed = 0;
  let rabbitHopTimer = 0;
  let lanternAngleZ = 0;
  let lanternVelZ = 0;
  let lanternAngleX = 0;
  let lanternVelX = 0;
  let lanternChimeGlow = 0;
  let fireBurstTimer = 0;
  let fireBoostBlend = 0;
  let mushroomGlowBoost = 0;
  let anvilStrikeTimer = 0;
  let anvilGlowBoost = 0;

  function resolveInteractHit(obj: THREE.Object3D | null): {
    type: CampfireInteractType;
    group: THREE.Object3D;
  } | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      const tag = cur.userData?.interactType as CampfireInteractType | undefined;
      if (
        tag === 'rabbit' ||
        tag === 'lantern' ||
        tag === 'fire' ||
        tag === 'mushroom' ||
        tag === 'anvil'
      ) {
        const group = (cur.userData?.interactGroup as THREE.Object3D | undefined) ?? cur;
        return { type: tag, group };
      }
      cur = cur.parent;
    }
    return null;
  }

  function handleTap(
    clientX: number,
    clientY: number,
    domElement: HTMLElement
  ): CampfireInteractType | null {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    camera.updateMatrixWorld();
    _raycaster.setFromCamera(_pointerNdc, camera);

    const hits = _raycaster.intersectObjects(interactiveObjects, false);
    if (hits.length === 0) return null;

    let resolved: { type: CampfireInteractType; group: THREE.Object3D } | null = null;
    for (let i = 0; i < hits.length; i++) {
      const hitObj = hits[i].object;
      if (!hitObj.visible) continue;
      const candidate = resolveInteractHit(hitObj);
      if (candidate) {
        resolved = candidate;
        break;
      }
    }

    if (!resolved) return null;

    soundManager.unlock();

    switch (resolved.type) {
      case 'rabbit': {
        rabbitHopTimer = RABBIT_HOP_DURATION;
        soundManager.playRabbitSqueak();
        break;
      }
      case 'lantern': {
        const dir = lanternAngleZ >= 0 ? -1 : 1;
        lanternVelZ += dir * (3.4 + Math.random() * 0.7);
        lanternVelX += (Math.random() - 0.5) * 2.2;
        lanternChimeGlow = 1.0;
        soundManager.playLanternChime();
        break;
      }
      case 'fire': {
        fireBurstTimer = 0.8;
        soundManager.playFireCrack();
        break;
      }
      case 'mushroom': {
        mushroomGlowBoost = 1.0;
        for (let i = 0; i < mushroomClusters.length; i++) {
          if (mushroomClusters[i].group === resolved.group) {
            mushroomClusters[i].jellyTimer = MUSHROOM_JELLY_DURATION;
          }
        }
        soundManager.playMushroomBoing();
        break;
      }
      case 'anvil': {
        anvilStrikeTimer = ANVIL_STRIKE_DURATION;
        anvilGlowBoost = 1.0;
        soundManager.playForgeUpgrade();
        break;
      }
    }

    return resolved.type;
  }

  function setCameraMode(mode: CampfireCameraMode): void {
    const prevMode = cameraMode;
    cameraMode = mode;
    if (mode === 'wardrobe' && prevMode !== 'wardrobe') {
      wardrobeTargetYaw = WARDROBE_FRONT_YAW;
      wardrobeSpinVel = 0;
    } else if (mode !== 'wardrobe') {
      wardrobeSpinVel = 0;
    }
    syncLeaningWeapon(currentWeapon);
  }

  function rotateWardrobePreview(deltaYaw: number, impulseVel = 0): void {
    if (cameraMode !== 'wardrobe') return;
    if (Number.isFinite(deltaYaw)) {
      wardrobeTargetYaw += deltaYaw;
    }
    if (Number.isFinite(impulseVel)) {
      wardrobeSpinVel = THREE.MathUtils.clamp(impulseVel, -12, 12);
    }
  }

  function flipWardrobePreview(): void {
    if (cameraMode !== 'wardrobe') return;
    wardrobeSpinVel = 0;
    const rel = Math.atan2(
      Math.sin(wardrobeTargetYaw - WARDROBE_FRONT_YAW),
      Math.cos(wardrobeTargetYaw - WARDROBE_FRONT_YAW)
    );
    const isLookingAtBack = Math.abs(rel) > Math.PI * 0.5;
    wardrobeTargetYaw += isLookingAtBack ? -rel : Math.PI - rel;
  }

  function resetWardrobePreview(): void {
    if (cameraMode !== 'wardrobe') return;
    wardrobeSpinVel = 0;
    const rel = Math.atan2(
      Math.sin(wardrobeTargetYaw - WARDROBE_FRONT_YAW),
      Math.cos(wardrobeTargetYaw - WARDROBE_FRONT_YAW)
    );
    wardrobeTargetYaw -= rel;
  }

  if (options.initialCosmetics) {
    rabbit.applyCustomCosmetics(options.initialCosmetics);
  }

  function setSkin(skinId: SkinId): void {
    rabbit.applySkin(skinId);
  }

  function setCloak(cloakId: CloakId): void {
    rabbit.applyCloak(cloakId);
  }

  function setCustomCosmetics(loadout: EquippedCosmetics): void {
    rabbit.applyCustomCosmetics(loadout);
  }

  function setWeapon(weapon: WeaponType): void {
    syncLeaningWeapon(weapon);
  }

  function setWeaponRefinementTier(tier: number): void {
    rabbit.setWeaponRefinementTier(tier);
  }

  function resize(nextAspect: number): void {
    if (!Number.isFinite(nextAspect) || nextAspect <= 0) return;
    camera.aspect = nextAspect;
    camera.updateProjectionMatrix();
  }

  function update(delta: number): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (dt <= 0) return;
    elapsed += dt;

    // 1. 篝火暖橘火光（含點擊瞬間爆發至 2.2 倍並於 0.8 秒後平滑回落）與提燈鐘擺阻尼物理
    if (fireBurstTimer > 0) {
      fireBurstTimer = Math.max(0, fireBurstTimer - dt);
      fireBoostBlend = THREE.MathUtils.damp(fireBoostBlend, 1.0, 24, dt);
    } else {
      fireBoostBlend = THREE.MathUtils.damp(fireBoostBlend, 0.0, 4.4, dt);
    }

    const fireScaleBoost = 1 + fireBoostBlend * 1.2;
    const fireLightBoost = 1 + fireBoostBlend * 1.2;

    const flickerWave =
      Math.sin(elapsed * 7.3) * 0.42 +
      Math.sin(elapsed * 16.9 + 1.1) * 0.22 +
      (Math.random() - 0.5) * 0.28;
    fireLight.intensity = (5.0 + flickerWave) * fireLightBoost;
    rabbitWarmFillLight.intensity = (2.15 + flickerWave * 0.25) * (1 + fireBoostBlend * 0.45);
    fireLight.position.set(
      BONFIRE_POS.x + Math.sin(elapsed * 9.5) * 0.022,
      0.65 + Math.sin(elapsed * 11.2) * 0.025 + fireBoostBlend * 0.18,
      BONFIRE_POS.z + Math.cos(elapsed * 8.4) * 0.022
    );
    emberBedMat.emissiveIntensity =
      (2.4 + Math.sin(elapsed * 5.2) * 0.35) * (1 + fireBoostBlend * 0.9);

    // 懸掛提燈鐘擺阻尼物理
    const pendulumStiffness = 22.0;
    const pendulumDamping = 1.35;
    const accelZ = -pendulumStiffness * lanternAngleZ - pendulumDamping * lanternVelZ;
    const accelX = -pendulumStiffness * 0.85 * lanternAngleX - pendulumDamping * lanternVelX;
    lanternVelZ += accelZ * dt;
    lanternAngleZ = THREE.MathUtils.clamp(lanternAngleZ + lanternVelZ * dt, -0.68, 0.68);
    lanternVelX += accelX * dt;
    lanternAngleX = THREE.MathUtils.clamp(lanternAngleX + lanternVelX * dt, -0.48, 0.48);
    lanternChimeGlow = THREE.MathUtils.damp(lanternChimeGlow, 0, 4.5, dt);

    lanternPivot.rotation.z = Math.sin(elapsed * 1.45) * 0.055 + lanternAngleZ;
    lanternPivot.rotation.x = Math.cos(elapsed * 1.1) * 0.035 + lanternAngleX;
    lanternLight.intensity = 2.85 + Math.sin(elapsed * 4.6) * 0.24 + lanternChimeGlow * 1.4;
    lanternGlowMat.emissiveIntensity = 3.25 + Math.sin(elapsed * 4.6) * 0.3 + lanternChimeGlow * 1.6;

    // 青藍／緋紅武器符文與蘑菇 Q 彈果凍震盪 + 瞬間閃亮衰減
    const runePulse = Math.sin(elapsed * 2.4);
    weaponRuneCyanMat.emissiveIntensity = 2.55 + runePulse * 0.45;
    leaningKatanaCrimsonMat.emissiveIntensity = 2.4 + runePulse * 0.48;
    weaponGlowLight.intensity = 1.28 + runePulse * 0.22;

    mushroomGlowBoost = THREE.MathUtils.damp(mushroomGlowBoost, 0, 5.0, dt);
    mushroomCapMat.emissiveIntensity =
      2.25 + Math.sin(elapsed * 1.8) * 0.25 + mushroomGlowBoost * 3.8;
    mushroomStemMat.emissiveIntensity = 1.15 + mushroomGlowBoost * 2.1;

    for (let i = 0; i < mushroomClusters.length; i++) {
      const cluster = mushroomClusters[i];
      if (cluster.jellyTimer > 0) {
        cluster.jellyTimer = Math.max(0, cluster.jellyTimer - dt);
        const p = 1 - cluster.jellyTimer / MUSHROOM_JELLY_DURATION;
        const wobble = Math.sin(p * Math.PI * 5.0) * Math.pow(1 - p, 1.35) * 0.36;
        const sy = cluster.baseScale * (1 + wobble);
        const sxz = cluster.baseScale * (1 - wobble * 0.52);
        cluster.group.scale.set(sxz, sy, sxz);
      } else {
        cluster.group.scale.setScalar(cluster.baseScale);
      }
      if (cluster.light) {
        cluster.light.intensity = 1.35 + mushroomGlowBoost * 2.8;
      }
    }

    // 2. 動態火焰幾何體搖曳與 2.2 倍縮放爆發
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const pulse = Math.sin(elapsed * f.speed + f.phase);
      const sway = Math.cos(elapsed * (f.speed * 0.72) + f.phase);
      f.mesh.scale.set(
        f.baseScaleX * (1 + sway * 0.09) * fireScaleBoost,
        f.baseScaleY * (1 + pulse * 0.18) * fireScaleBoost,
        f.baseScaleZ * (1 - sway * 0.09) * fireScaleBoost
      );
      f.mesh.rotation.z = sway * (0.12 + fireBoostBlend * 0.08);
      f.mesh.rotation.x = pulse * (0.08 + fireBoostBlend * 0.06);
      f.mesh.position.x = f.baseX + sway * 0.015;
      f.mesh.position.z = f.baseZ + pulse * 0.015;
    }

    // 3. 火星粒子上升漂移（撥旺篝火時加快上升速度）
    const sparkSpeedBoost = 1 + fireBoostBlend * 2.2;
    for (let i = 0; i < sparkCount; i++) {
      const s = sparks[i];
      s.life -= dt * (1 + fireBoostBlend * 0.45);
      if (s.life <= 0) {
        resetSpark(s, false);
      } else {
        const swirl = elapsed * (2.4 + fireBoostBlend * 1.8) + s.swirlPhase;
        s.x += (s.vx + Math.cos(swirl) * 0.22) * (1 + fireBoostBlend * 0.6) * dt;
        s.y += s.vy * sparkSpeedBoost * dt;
        s.z += (s.vz + Math.sin(swirl) * 0.22) * (1 + fireBoostBlend * 0.6) * dt;
      }
      sparkAttr.setXYZ(i, s.x, s.y, s.z);
    }
    sparkAttr.needsUpdate = true;
    sparkMat.size = 0.115 * (1 + fireBoostBlend * 0.35);
    sparkMat.opacity = Math.min(1, 0.82 + Math.sin(elapsed * 6.5) * 0.12 + fireBoostBlend * 0.15);

    // 4. 月光微塵緩慢旋轉
    moonMotes.rotation.y = elapsed * 0.025;
    moonMotes.position.y = Math.sin(elapsed * 0.55) * 0.12;

    // 4.5 月光鐵砧受擊彈跳震動、符文爆亮與懸浮鍛造光塵粒子
    anvilGlowBoost = THREE.MathUtils.damp(anvilGlowBoost, 0, 4.2, dt);
    if (anvilStrikeTimer > 0) {
      anvilStrikeTimer = Math.max(0, anvilStrikeTimer - dt);
      const p = 1 - anvilStrikeTimer / ANVIL_STRIKE_DURATION;
      const damp = Math.pow(1 - p, 1.45);
      const vib = Math.sin(p * Math.PI * 6.0) * damp;
      anvilPivot.position.y = 0.36 + Math.abs(vib) * 0.038 - (p < 0.15 ? 0.022 : 0);
      anvilPivot.rotation.z = vib * 0.07;
      anvilPivot.rotation.x = Math.cos(p * Math.PI * 5.0) * damp * 0.045;
      const squash = 1 + vib * 0.06;
      anvilPivot.scale.set(squash, 1 - vib * 0.08, squash);
    } else {
      anvilPivot.position.y = 0.36;
      anvilPivot.rotation.set(0, 0, 0);
      anvilPivot.scale.setScalar(1);
    }

    const anvilIdlePulse = Math.sin(elapsed * 2.2) * 0.35;
    anvilRuneTopMat.emissiveIntensity = 2.25 + anvilIdlePulse + anvilGlowBoost * 4.2;
    anvilRuneTrimMat.emissiveIntensity = 2.1 + anvilIdlePulse + anvilGlowBoost * 3.8;
    forgeFloorRingMat.emissiveIntensity = 1.25 + anvilIdlePulse * 0.4 + anvilGlowBoost * 2.2;
    anvilLight.intensity = 1.65 + anvilIdlePulse * 0.25 + anvilGlowBoost * 3.2;

    for (let i = 0; i < forgeSparkMotes.length; i++) {
      const m = forgeSparkMotes[i];
      const bob = Math.sin(elapsed * m.speed + m.phase);
      const surgeY = anvilGlowBoost * (0.28 + (i % 3) * 0.12);
      m.mesh.position.set(
        m.baseX + Math.cos(elapsed * (m.speed * 0.8) + m.phase) * m.orbitRadius,
        m.baseY + bob * 0.075 + surgeY,
        m.baseZ + Math.sin(elapsed * (m.speed * 0.8) + m.phase) * m.orbitRadius
      );
      m.mesh.rotation.y = elapsed * 2.2 + m.phase;
      m.mesh.rotation.x = elapsed * 1.4;
    }

    // 5. 坐在圓木上的兔子：柔和呼吸起伏 + 點擊開心小跳躍（Squash 擠壓彈性 + 長耳擺動）
    const breath = Math.sin(elapsed * 1.85);
    const drowsyCycle = Math.pow(Math.max(0, Math.sin(elapsed * 0.62)), 3);
    const nodSnap = Math.sin(elapsed * 2.8) * 0.018;

    let hopY = 0;
    let targetScaleY = 1;
    let targetScaleXZ = 1;
    let earFlopX = 0;
    let earFlopZ = 0;
    let happyHeadTilt = 0;

    if (rabbitHopTimer > 0) {
      rabbitHopTimer = Math.max(0, rabbitHopTimer - dt);
      const p = 1 - rabbitHopTimer / RABBIT_HOP_DURATION;

      if (p < 0.14) {
        const t = p / 0.14;
        const dip = Math.sin(t * Math.PI * 0.5);
        hopY = -0.028 * dip;
        targetScaleY = 1 - 0.16 * dip;
        targetScaleXZ = 1 + 0.11 * dip;
      } else if (p < 0.68) {
        const t = (p - 0.14) / 0.54;
        const arc = Math.sin(t * Math.PI);
        hopY = arc * 0.34;
        targetScaleY = 1 + 0.14 * arc;
        targetScaleXZ = 1 - 0.08 * arc;
      } else {
        const t = (p - 0.68) / 0.32;
        const landBounce = Math.sin(t * Math.PI * 2.2) * (1 - t);
        hopY = Math.max(0, landBounce * 0.045);
        targetScaleY = 1 - Math.sin(t * Math.PI) * (1 - t) * 0.22 + landBounce * 0.08;
        targetScaleXZ = 1 + Math.sin(t * Math.PI) * (1 - t) * 0.15 - landBounce * 0.05;
      }

      const earOsc = Math.sin(p * Math.PI * 4.5) * (1 - p);
      earFlopX = earOsc * 0.44;
      earFlopZ = Math.cos(p * Math.PI * 3.5) * (1 - p) * 0.24;
      happyHeadTilt = -0.18 * Math.sin(p * Math.PI);
    }

    const scaleBlend = 1 - Math.exp(-20 * dt);
    rabbit.bodyPivot.scale.y = THREE.MathUtils.lerp(rabbit.bodyPivot.scale.y, targetScaleY, scaleBlend);
    rabbit.bodyPivot.scale.x = THREE.MathUtils.lerp(rabbit.bodyPivot.scale.x, targetScaleXZ, scaleBlend);
    rabbit.bodyPivot.scale.z = THREE.MathUtils.lerp(rabbit.bodyPivot.scale.z, targetScaleXZ, scaleBlend);

    rabbit.bodyPivot.position.y = REST_BODY_Y + breath * 0.012 + hopY;
    rabbit.headPivot.rotation.x = 0.04 + drowsyCycle * 0.14 + nodSnap + happyHeadTilt;
    rabbit.headPivot.rotation.y = Math.sin(elapsed * 0.52) * 0.045;
    rabbit.headPivot.rotation.z = Math.sin(elapsed * 0.62 + 0.8) * 0.035 + earFlopZ * 0.25;

    rabbit.earL.rotation.x =
      -0.08 + drowsyCycle * 0.09 + Math.sin(elapsed * 1.85 - 0.5) * 0.038 + earFlopX;
    rabbit.earR.rotation.x =
      -0.08 + drowsyCycle * 0.09 + Math.sin(elapsed * 1.85 - 0.85) * 0.038 - earFlopX * 0.65;
    rabbit.earL.rotation.z = -0.14 + Math.cos(elapsed * 1.2) * 0.022 - Math.abs(earFlopZ);
    rabbit.earR.rotation.z = 0.14 - Math.cos(elapsed * 1.2) * 0.022 + Math.abs(earFlopZ);
    rabbit.cape.rotation.x = 0.28 + Math.sin(elapsed * 2.1) * 0.022 + hopY * 0.55;

    // 5.5 依主選單／衣櫃模式平滑切換雙手與武器展示姿態
    const armBlend = 1 - Math.exp(-12 * dt);
    const isWardrobePreview = cameraMode === 'wardrobe';
    const isBowPreview = isWardrobePreview && currentWeapon === 'starlight_bow';
    const isKatanaPreview = isWardrobePreview && currentWeapon === 'katana';

    const targetRightX = isWardrobePreview ? (isBowPreview ? -0.18 : -0.34) : -0.24;
    const targetRightY = isWardrobePreview ? (isBowPreview ? 0.56 : isKatanaPreview ? 0.58 : 0.62) : 0.45;
    const targetRightZ = isWardrobePreview ? (isBowPreview ? 0.24 : isKatanaPreview ? 0.36 : 0.34) : 0.26;
    const targetRightRotX = isWardrobePreview ? (isKatanaPreview ? 0.22 : 0.28) : 0.18;
    const targetRightRotY = isWardrobePreview ? (isKatanaPreview ? -0.26 : -0.22) : -0.12;
    const targetRightRotZ = isWardrobePreview ? (isKatanaPreview ? 0.48 : 0.44) : 0.14;

    rabbit.weaponPivot.position.x = THREE.MathUtils.lerp(rabbit.weaponPivot.position.x, targetRightX, armBlend);
    rabbit.weaponPivot.position.y = THREE.MathUtils.lerp(rabbit.weaponPivot.position.y, targetRightY, armBlend);
    rabbit.weaponPivot.position.z = THREE.MathUtils.lerp(rabbit.weaponPivot.position.z, targetRightZ, armBlend);
    rabbit.weaponPivot.rotation.x = THREE.MathUtils.lerp(rabbit.weaponPivot.rotation.x, targetRightRotX, armBlend);
    rabbit.weaponPivot.rotation.y = THREE.MathUtils.lerp(rabbit.weaponPivot.rotation.y, targetRightRotY, armBlend);
    rabbit.weaponPivot.rotation.z = THREE.MathUtils.lerp(rabbit.weaponPivot.rotation.z, targetRightRotZ, armBlend);
    alignLimbCylinder(rabbit.rightArmMesh, rabbit.rightShoulderLocal, rabbit.weaponPivot.position);

    const targetLeftX = isWardrobePreview ? (isBowPreview ? 0.3 : isKatanaPreview ? 0.31 : 0.34) : 0.24;
    const targetLeftY = isWardrobePreview ? (isBowPreview ? 0.64 : isKatanaPreview ? 0.44 : 0.6) : 0.45;
    const targetLeftZ = isWardrobePreview ? (isBowPreview ? 0.4 : isKatanaPreview ? 0.28 : 0.32) : 0.26;
    const targetLeftRotX = isWardrobePreview ? (isBowPreview ? 0.04 : isKatanaPreview ? 0.14 : 0.32) : 0.18;
    const targetLeftRotY = isWardrobePreview ? (isBowPreview ? 0.28 : isKatanaPreview ? 0.24 : 0.22) : 0.12;
    const targetLeftRotZ = isWardrobePreview ? (isBowPreview ? 0.05 : isKatanaPreview ? -0.18 : -0.38) : -0.14;

    rabbit.leftHand.position.x = THREE.MathUtils.lerp(rabbit.leftHand.position.x, targetLeftX, armBlend);
    rabbit.leftHand.position.y = THREE.MathUtils.lerp(rabbit.leftHand.position.y, targetLeftY, armBlend);
    rabbit.leftHand.position.z = THREE.MathUtils.lerp(rabbit.leftHand.position.z, targetLeftZ, armBlend);
    rabbit.leftHand.rotation.x = THREE.MathUtils.lerp(rabbit.leftHand.rotation.x, targetLeftRotX, armBlend);
    rabbit.leftHand.rotation.y = THREE.MathUtils.lerp(rabbit.leftHand.rotation.y, targetLeftRotY, armBlend);
    rabbit.leftHand.rotation.z = THREE.MathUtils.lerp(rabbit.leftHand.rotation.z, targetLeftRotZ, armBlend);
    _vecB
      .copy(rabbit.leftShoulderLocal)
      .lerp(rabbit.leftHand.position, 0.45)
      .lerp(rabbit.leftElbowHint, 0.65);
    alignLimbCylinder(rabbit.leftUpperArm, rabbit.leftShoulderLocal, _vecB);
    alignLimbCylinder(rabbit.leftForearm, _vecB, rabbit.leftHand.position);

    rabbit.updateVisuals(elapsed);

    // 5.8 衣櫃 360° 旋轉插值與慣性減速（非衣櫃模式平滑回到面向篝火角度）
    if (cameraMode === 'wardrobe') {
      if (Math.abs(wardrobeSpinVel) > 0.002) {
        wardrobeTargetYaw += wardrobeSpinVel * dt;
        wardrobeSpinVel *= Math.exp(-6.5 * dt);
      } else {
        wardrobeSpinVel = 0;
      }
      const yawBlend = 1 - Math.exp(-18 * dt);
      wardrobeCurrentYaw = THREE.MathUtils.lerp(wardrobeCurrentYaw, wardrobeTargetYaw, yawBlend);
    } else {
      wardrobeSpinVel = 0;
      const yawBlend = 1 - Math.exp(-10 * dt);
      wardrobeCurrentYaw = THREE.MathUtils.lerp(wardrobeCurrentYaw, BASE_RABBIT_YAW, yawBlend);
    }
    rabbit.root.rotation.y = wardrobeCurrentYaw;

    // 6. 多模式鏡頭平滑插值（主選單 / 衣櫃 / 月光鍛造）
    const targetCamPos = getTargetCamPos(cameraMode);
    const targetLookAt = getTargetLookAt(cameraMode);
    const camBlend = 1 - Math.exp(-4.6 * dt);

    currentCamPos.lerp(targetCamPos, camBlend);
    currentLookAt.lerp(targetLookAt, camBlend);

    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);
  }

  function dispose(): void {
    rabbit.dispose();

    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;

    for (let i = 0; i < disposableGeometries.length; i++) {
      disposableGeometries[i].dispose();
    }
    disposableGeometries.length = 0;

    for (let i = 0; i < disposableMaterials.length; i++) {
      disposableMaterials[i].dispose();
    }
    disposableMaterials.length = 0;

    for (let i = 0; i < disposableTextures.length; i++) {
      disposableTextures[i].dispose();
    }
    disposableTextures.length = 0;

    moonLight.dispose();
    rimLight.dispose();
    hemiLight.dispose();
    ambientLight.dispose();
    fireLight.dispose();
    rabbitWarmFillLight.dispose();
    lanternLight.dispose();
    weaponGlowLight.dispose();
    for (let i = 0; i < extraLights.length; i++) {
      extraLights[i].dispose();
    }
    extraLights.length = 0;
  }

  return {
    scene,
    camera,
    moonLight,
    fireLight,
    setCameraMode,
    setSkin,
    setCloak,
    setCustomCosmetics,
    setWeapon,
    setWeaponRefinementTier,
    rotateWardrobePreview,
    flipWardrobePreview,
    resetWardrobePreview,
    handleTap,
    update,
    resize,
    dispose,
  };
}
