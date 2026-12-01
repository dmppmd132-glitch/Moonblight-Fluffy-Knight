import * as THREE from 'three';
import { alignLimbCylinder, buildRabbitModel, type SkinId, type WeaponType } from './rabbitModel';

export type CampfireCameraMode = 'menu' | 'wardrobe';

export interface CampfireSceneOptions {
  /** 初始套用的角色造型（預設 'moonlight_knight'） */
  initialSkin?: SkinId;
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
  /** 切換雙模式鏡頭：'menu'（主選單中遠景）或 'wardrobe'（衣櫃正面特寫） */
  setCameraMode: (mode: CampfireCameraMode) => void;
  /** 即時切換兔子造型 */
  setSkin: (skinId: SkinId) => void;
  /** 即時切換展示武器並同步調整坐姿手部握持 */
  setWeapon: (weapon: WeaponType) => void;
  /** 每幀更新火焰閃爍、火星飄升、兔子休息呼吸與平滑鏡頭插值 */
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

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

/**
 * 動態生成「長滿青苔的古老石砌營地」紋理（Albedo + BumpMap）
 */
function createMossyStoneTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#141a22';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, size, size);

  // 同心環形古老石板拼接
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rings = 7;
  for (let r = rings; r >= 1; r--) {
    const outerR = (r / rings) * (size * 0.48);
    const innerR = ((r - 1) / rings) * (size * 0.48);
    const slices = Math.max(6, r * 5);

    for (let s = 0; s < slices; s++) {
      const a0 = (s / slices) * Math.PI * 2 + (r % 2) * 0.14;
      const a1 = ((s + 1) / slices) * Math.PI * 2 + (r % 2) * 0.14;

      const shade = 24 + ((r * 13 + s * 7) % 16);
      aCtx.beginPath();
      aCtx.arc(cx, cy, outerR - 2, a0, a1);
      aCtx.arc(cx, cy, Math.max(2, innerR + 2), a1, a0, true);
      aCtx.closePath();
      aCtx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 12})`;
      aCtx.fill();
      aCtx.strokeStyle = '#0a0f14';
      aCtx.lineWidth = 3;
      aCtx.stroke();

      const bVal = 128 + ((r * 17 + s * 11) % 52);
      bCtx.beginPath();
      bCtx.arc(cx, cy, outerR - 2, a0, a1);
      bCtx.arc(cx, cy, Math.max(2, innerR + 2), a1, a0, true);
      bCtx.closePath();
      bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      bCtx.fill();
      bCtx.strokeStyle = '#1e1e1e';
      bCtx.lineWidth = 4;
      bCtx.stroke();
    }
  }

  // 在石縫與營地外圍疊加暗夜青苔斑塊
  for (let i = 0; i < 180; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radiusBias = Math.pow(Math.random(), 0.65);
    const dist = (0.18 + radiusBias * 0.78) * (size * 0.46);
    const mx = cx + Math.cos(angle) * dist;
    const my = cy + Math.sin(angle) * dist;
    const mr = 8 + Math.random() * 24;

    const grad = aCtx.createRadialGradient(mx, my, 1, mx, my, mr);
    grad.addColorStop(0, 'rgba(34, 68, 44, 0.76)');
    grad.addColorStop(0.55, 'rgba(24, 52, 36, 0.42)');
    grad.addColorStop(1, 'rgba(20, 40, 30, 0)');
    aCtx.fillStyle = grad;
    aCtx.beginPath();
    aCtx.arc(mx, my, mr, 0, Math.PI * 2);
    aCtx.fill();

    const bGrad = bCtx.createRadialGradient(mx, my, 1, mx, my, mr);
    bGrad.addColorStop(0, 'rgba(200, 200, 200, 0.28)');
    bGrad.addColorStop(1, 'rgba(200, 200, 200, 0)');
    bCtx.fillStyle = bGrad;
    bCtx.beginPath();
    bCtx.arc(mx, my, mr, 0, Math.PI * 2);
    bCtx.fill();
  }

  // 細微石材顆粒噪點
  const aImg = aCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < aImg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    aImg.data[i] = Math.max(0, Math.min(255, aImg.data[i] + n));
    aImg.data[i + 1] = Math.max(0, Math.min(255, aImg.data[i + 1] + n));
    aImg.data[i + 2] = Math.max(0, Math.min(255, aImg.data[i + 2] + n + 2));

    const bn = (Math.random() - 0.5) * 30;
    bImg.data[i] = Math.max(0, Math.min(255, bImg.data[i] + bn));
    bImg.data[i + 1] = bImg.data[i];
    bImg.data[i + 2] = bImg.data[i];
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  return { map, bumpMap };
}

/**
 * 生成圓形發光粒子紋理（供火星與月光微塵使用）
 */
function createGlowParticleTexture(innerCss: string, midCss: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5);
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
 * 建立《月蝕之刃：絨毛騎士》3D 月光篝火主選單與衣櫃預覽獨立場景
 */
export function createCampfireScene(
  options: CampfireSceneOptions = {}
): CampfireSceneController {
  const initialSkin: SkinId = options.initialSkin ?? 'moonlight_knight';
  let currentWeapon: WeaponType = options.initialWeapon ?? 'greatsword';
  let cameraMode: CampfireCameraMode = options.initialMode ?? 'menu';

  const aspect =
    options.aspect ??
    (typeof window !== 'undefined' && window.innerHeight > 0
      ? window.innerWidth / window.innerHeight
      : 16 / 9);

  const scene = new THREE.Scene();
  const FOG_COLOR = 0x060a15;
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.048);

  const camera = new THREE.PerspectiveCamera(44, aspect, 0.1, 100);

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
  // 1. 月夜冷光與營地篝火暖光源
  // =========================================================================
  const moonLight = addObj(new THREE.DirectionalLight(0x9bbcff, 1.85));
  moonLight.position.set(-10, 16, -9);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 45;
  const shadowSpan = 10;
  moonLight.shadow.camera.left = -shadowSpan;
  moonLight.shadow.camera.right = shadowSpan;
  moonLight.shadow.camera.top = shadowSpan;
  moonLight.shadow.camera.bottom = -shadowSpan;
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.normalBias = 0.02;

  const hemiLight = addObj(new THREE.HemisphereLight(0x2f4370, 0x090e16, 0.62));
  const ambientLight = addObj(new THREE.AmbientLight(0x131b2e, 0.32));

  const BONFIRE_POS = new THREE.Vector3(-0.65, 0, -0.15);
  const fireLight = addObj(new THREE.PointLight(0xff7722, 4.4, 13.5, 1.55));
  fireLight.position.set(BONFIRE_POS.x, 0.68, BONFIRE_POS.z);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(512, 512);
  fireLight.shadow.bias = -0.0012;

  // =========================================================================
  // 2. 長滿青苔的圓形古老石砌營地地面 & 外圍草地石柱
  // =========================================================================
  const campTextures = createMossyStoneTextures();
  trackTex(campTextures.map);
  trackTex(campTextures.bumpMap);

  const outerGroundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0d1418,
      roughness: 0.95,
      metalness: 0.04,
    })
  );
  const outerGround = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(36, 48)), outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.02;
  outerGround.receiveShadow = true;
  addObj(outerGround);

  const campStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: campTextures.map,
      bumpMap: campTextures.bumpMap,
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.08,
    })
  );
  const campPlatform = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(5.6, 5.9, 0.14, 48)),
    campStoneMat
  );
  campPlatform.position.y = -0.07;
  campPlatform.receiveShadow = true;
  addObj(campPlatform);

  // 營地外緣青苔土坡與點綴草叢小石
  const mossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d3826,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const pillarStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x242b38,
      roughness: 0.86,
      metalness: 0.1,
    })
  );

  const mossTuftGeo = trackGeo(new THREE.SphereGeometry(0.28, 10, 8));
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.15;
    const rad = 2.6 + (i % 5) * 0.72;
    // 避開兔子正坐的位置附近過高遮擋
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (Math.hypot(tx - 1.15, tz - 0.85) < 0.75) continue;

    const tuft = new THREE.Mesh(mossTuftGeo, mossMat);
    tuft.position.set(tx, 0.02, tz);
    tuft.scale.set(1.2 + (i % 3) * 0.35, 0.22 + (i % 2) * 0.08, 1.0 + (i % 4) * 0.25);
    tuft.receiveShadow = true;
    addObj(tuft);
  }

  // 遠處迷霧古老遺跡石柱群
  const ruinPlinthGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.45, 1.5));
  const ruinShaftGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.54, 4.4, 8));
  const ruinCapGeo = trackGeo(new THREE.ConeGeometry(0.48, 0.95, 6));

  const ruinPlacements: Array<{ x: number; z: number; scaleY: number; broken: boolean }> = [
    { x: -5.4, z: -5.8, scaleY: 1.15, broken: false },
    { x: -1.8, z: -7.8, scaleY: 0.88, broken: true },
    { x: 2.8, z: -8.6, scaleY: 1.25, broken: false },
    { x: 6.4, z: -6.2, scaleY: 0.92, broken: true },
    { x: -8.5, z: -1.6, scaleY: 1.05, broken: true },
    { x: -6.8, z: 3.4, scaleY: 0.82, broken: false },
    { x: 7.8, z: 1.6, scaleY: 1.1, broken: true },
  ];

  for (let i = 0; i < ruinPlacements.length; i++) {
    const p = ruinPlacements[i];
    const grp = new THREE.Group();
    grp.position.set(p.x, 0, p.z);
    grp.rotation.y = i * 0.85;

    const plinth = new THREE.Mesh(ruinPlinthGeo, pillarStoneMat);
    plinth.position.y = 0.225;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    grp.add(plinth);

    const shaft = new THREE.Mesh(ruinShaftGeo, pillarStoneMat);
    shaft.scale.y = p.scaleY;
    shaft.position.y = 0.45 + 2.2 * p.scaleY;
    if (p.broken) shaft.rotation.z = 0.05;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    grp.add(shaft);

    if (p.broken) {
      const tip = new THREE.Mesh(ruinCapGeo, pillarStoneMat);
      tip.position.set(-0.08, 0.45 + 4.4 * p.scaleY + 0.35, 0);
      tip.rotation.z = 0.22;
      tip.castShadow = true;
      grp.add(tip);
    }

    addObj(grp);
  }

  // =========================================================================
  // 3. 魂系篝火：焦黑石環、餘燼炭堆、斜插殘破古劍、動態火焰與火星粒子
  // =========================================================================
  const bonfireGroup = addObj(new THREE.Group());
  bonfireGroup.position.copy(BONFIRE_POS);

  const charredStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1e26,
      roughness: 0.92,
      metalness: 0.08,
    })
  );
  const charcoalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16100e,
      emissive: 0x9a2406,
      emissiveIntensity: 0.85,
      roughness: 0.85,
    })
  );
  const emberBedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0xff3b00,
      emissiveIntensity: 2.6,
      roughness: 0.45,
    })
  );
  const boneSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5362,
      metalness: 0.88,
      roughness: 0.36,
    })
  );

  // 外圍一圈焦黑石塊
  const ringStoneGeo = trackGeo(new THREE.DodecahedronGeometry(0.16, 0));
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const rad = 0.56 + (i % 2) * 0.05;
    const stone = new THREE.Mesh(ringStoneGeo, charredStoneMat);
    stone.position.set(Math.cos(ang) * rad, 0.08, Math.sin(ang) * rad);
    stone.rotation.set(i * 0.7, ang, i * 0.4);
    stone.scale.set(1.15, 0.72 + (i % 3) * 0.14, 0.95);
    stone.castShadow = true;
    stone.receiveShadow = true;
    bonfireGroup.add(stone);
  }

  // 中央餘燼炭床與交叉焦黑木炭
  const emberBed = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.38, 0.48, 0.09, 14)),
    emberBedMat
  );
  emberBed.position.y = 0.045;
  bonfireGroup.add(emberBed);

  const coalGeo = trackGeo(new THREE.DodecahedronGeometry(0.085, 0));
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + 0.3;
    const r = 0.12 + (i % 3) * 0.1;
    const coal = new THREE.Mesh(coalGeo, charcoalMat);
    coal.position.set(Math.cos(ang) * r, 0.1, Math.sin(ang) * r);
    coal.scale.set(1.2, 0.65, 0.9);
    coal.rotation.set(i, ang, 0.3);
    bonfireGroup.add(coal);
  }

  const logGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.065, 0.72, 8));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI + 0.25;
    const log = new THREE.Mesh(logGeo, charcoalMat);
    log.position.set(Math.cos(ang) * 0.14, 0.14, Math.sin(ang) * 0.14);
    log.rotation.set(Math.PI * 0.38, ang, (i % 2 === 0 ? 1 : -1) * 0.22);
    log.castShadow = true;
    bonfireGroup.add(log);
  }

  // 斜插在火堆中央的殘破古劍（Bonfire Coiled Sword）
  const bonfireSword = new THREE.Group();
  bonfireSword.position.set(0.02, 0.06, -0.02);
  bonfireSword.rotation.set(0.14, 0.42, -0.18);
  bonfireGroup.add(bonfireSword);

  const brokenBladeShape = new THREE.Shape();
  brokenBladeShape.moveTo(-0.048, 0);
  brokenBladeShape.lineTo(0.048, 0);
  brokenBladeShape.lineTo(0.042, 0.45);
  brokenBladeShape.lineTo(0.024, 0.56); // 戰損缺口
  brokenBladeShape.lineTo(0.036, 0.68);
  brokenBladeShape.lineTo(0.032, 0.82);
  brokenBladeShape.lineTo(-0.032, 0.82);
  brokenBladeShape.lineTo(-0.038, 0.52);
  brokenBladeShape.lineTo(-0.022, 0.38);
  brokenBladeShape.lineTo(-0.042, 0.28);
  brokenBladeShape.closePath();

  const brokenBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(brokenBladeShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  brokenBladeGeo.translate(0, 0, -0.011);

  const swordBlade = new THREE.Mesh(brokenBladeGeo, boneSteelMat);
  swordBlade.castShadow = true;
  bonfireSword.add(swordBlade);

  const swordGuard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.038, 0.056)),
    boneSteelMat
  );
  swordGuard.position.y = 0.83;
  swordGuard.rotation.z = 0.06;
  swordGuard.castShadow = true;
  bonfireSword.add(swordGuard);

  const swordHilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 8)),
    charredStoneMat
  );
  swordHilt.position.y = 0.95;
  bonfireSword.add(swordHilt);

  const swordPommel = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.038, 0)),
    boneSteelMat
  );
  swordPommel.position.y = 1.08;
  bonfireSword.add(swordPommel);

  // 動態火焰幾何體（內外層發光橘紅錐體群）
  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffcc4d,
      transparent: true,
      opacity: 0.88,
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

  // 向上飄升的篝火火星粒子（Points）
  const sparkTex = trackTex(createGlowParticleTexture('rgba(255, 244, 214, 1)', 'rgba(255, 115, 29, 0.85)'));
  const sparkCount = 46;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparks: EmberSpark[] = [];

  function resetSpark(s: EmberSpark, randomStartHeight = false): void {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.random() * 0.28;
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
      size: 0.12,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  bonfireGroup.add(sparkPoints);

  // 飄浮月光微塵
  const moonMoteTex = trackTex(createGlowParticleTexture('rgba(224, 242, 254, 1)', 'rgba(56, 189, 248, 0.55)'));
  const moonMoteCount = 90;
  const moonMotePos = new Float32Array(moonMoteCount * 3);
  for (let i = 0; i < moonMoteCount; i++) {
    moonMotePos[i * 3] = (Math.random() - 0.5) * 18;
    moonMotePos[i * 3 + 1] = 0.35 + Math.random() * 4.8;
    moonMotePos[i * 3 + 2] = (Math.random() - 0.5) * 18;
  }
  const moonMoteGeo = trackGeo(new THREE.BufferGeometry());
  moonMoteGeo.setAttribute('position', new THREE.BufferAttribute(moonMotePos, 3));
  const moonMoteMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xbae6fd,
      map: moonMoteTex,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const moonMotes = new THREE.Points(moonMoteGeo, moonMoteMat);
  addObj(moonMotes);

  // =========================================================================
  // 4. 複用主角兔子模型並擺出「坐在草地上休息」的可愛姿態
  // =========================================================================
  const rabbit = buildRabbitModel(scene, initialSkin);

  // 將兔子擺在篝火右側（面對火堆與鏡頭方向約 45 度角）
  const RABBIT_POS = new THREE.Vector3(1.18, 0, 0.88);
  rabbit.root.position.copy(RABBIT_POS);
  rabbit.root.rotation.y = -1.08;

  const REST_BODY_Y = -0.115;
  rabbit.bodyPivot.position.y = REST_BODY_Y;
  rabbit.bodyPivot.rotation.x = -0.05;
  rabbit.contactShadow.scale.setScalar(1.12);

  // 雙腳向前伸展呈現坐姿
  rabbit.footL.position.set(0.18, 0.175, 0.24);
  rabbit.footL.rotation.set(-0.34, 0.26, 0.06);
  rabbit.footR.position.set(-0.18, 0.175, 0.24);
  rabbit.footR.rotation.set(-0.34, -0.26, -0.06);

  function applyRestingPoseForWeapon(weapon: WeaponType): void {
    currentWeapon = weapon;
    rabbit.setWeaponVisual(weapon);

    if (weapon === 'twinblades') {
      rabbit.weaponPivot.position.set(-0.31, 0.49, 0.31);
      rabbit.weaponPivot.rotation.set(0.42, -0.18, 0.34);

      rabbit.leftHand.position.set(0.31, 0.49, 0.31);
      rabbit.leftHand.rotation.set(0.42, 0.18, -0.34);

      alignLimbCylinder(rabbit.rightArmMesh, rabbit.rightShoulderLocal, rabbit.weaponPivot.position);
      _vecB
        .copy(rabbit.leftShoulderLocal)
        .lerp(rabbit.leftHand.position, 0.45)
        .lerp(rabbit.leftElbowHint, 0.65);
      alignLimbCylinder(rabbit.leftUpperArm, rabbit.leftShoulderLocal, _vecB);
      alignLimbCylinder(rabbit.leftForearm, _vecB, rabbit.leftHand.position);
    } else {
      rabbit.weaponPivot.position.set(-0.32, 0.59, 0.33);
      rabbit.weaponPivot.rotation.set(0.32, -0.24, 0.44);
      rabbit.leftHand.rotation.set(0, 0, 0);

      alignLimbCylinder(rabbit.rightArmMesh, rabbit.rightShoulderLocal, rabbit.weaponPivot.position);
      rabbit.root.updateMatrixWorld(true);
      rabbit.lowerGripAnchor.getWorldPosition(_vecA);
      rabbit.bodyPivot.worldToLocal(_vecA);
      rabbit.leftHand.position.copy(_vecA);

      _vecB
        .copy(rabbit.leftShoulderLocal)
        .lerp(rabbit.leftHand.position, 0.45)
        .lerp(rabbit.leftElbowHint, 0.72);
      alignLimbCylinder(rabbit.leftUpperArm, rabbit.leftShoulderLocal, _vecB);
      alignLimbCylinder(rabbit.leftForearm, _vecB, rabbit.leftHand.position);
    }
  }

  applyRestingPoseForWeapon(currentWeapon);

  // =========================================================================
  // 5. 雙模式平滑鏡頭運鏡（主選單中遠景 vs 衣櫃正面特寫）
  // =========================================================================
  const MENU_CAM_POS = new THREE.Vector3(2.45, 1.82, 4.15);
  const MENU_LOOK_AT = new THREE.Vector3(1.38, 0.76, -0.28);

  const WARDROBE_CAM_POS = new THREE.Vector3(-0.78, 0.96, 2.15);
  const WARDROBE_LOOK_AT = new THREE.Vector3(1.16, 0.62, 0.86);

  const currentCamPos = new THREE.Vector3().copy(
    cameraMode === 'wardrobe' ? WARDROBE_CAM_POS : MENU_CAM_POS
  );
  const currentLookAt = new THREE.Vector3().copy(
    cameraMode === 'wardrobe' ? WARDROBE_LOOK_AT : MENU_LOOK_AT
  );
  camera.position.copy(currentCamPos);
  camera.lookAt(currentLookAt);

  let elapsed = 0;

  function setCameraMode(mode: CampfireCameraMode): void {
    cameraMode = mode;
  }

  function setSkin(skinId: SkinId): void {
    rabbit.applySkin(skinId);
  }

  function setWeapon(weapon: WeaponType): void {
    applyRestingPoseForWeapon(weapon);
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

    // 1. 篝火暖橘火光自然閃爍（正弦波疊加隨機噪點）
    const flickerWave =
      Math.sin(elapsed * 7.3) * 0.42 +
      Math.sin(elapsed * 16.9 + 1.1) * 0.22 +
      (Math.random() - 0.5) * 0.28;
    fireLight.intensity = 4.3 + flickerWave;
    fireLight.position.set(
      BONFIRE_POS.x + Math.sin(elapsed * 9.5) * 0.022,
      0.68 + Math.sin(elapsed * 11.2) * 0.025,
      BONFIRE_POS.z + Math.cos(elapsed * 8.4) * 0.022
    );
    emberBedMat.emissiveIntensity = 2.4 + Math.sin(elapsed * 5.2) * 0.35;

    // 2. 動態火焰幾何體搖曳
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const pulse = Math.sin(elapsed * f.speed + f.phase);
      const sway = Math.cos(elapsed * (f.speed * 0.72) + f.phase);
      f.mesh.scale.set(
        f.baseScaleX * (1 + sway * 0.09),
        f.baseScaleY * (1 + pulse * 0.18),
        f.baseScaleZ * (1 - sway * 0.09)
      );
      f.mesh.rotation.z = sway * 0.12;
      f.mesh.rotation.x = pulse * 0.08;
      f.mesh.position.x = f.baseX + sway * 0.015;
      f.mesh.position.z = f.baseZ + pulse * 0.015;
    }

    // 3. 火星粒子上升漂移
    for (let i = 0; i < sparkCount; i++) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        resetSpark(s, false);
      } else {
        const swirl = elapsed * 2.4 + s.swirlPhase;
        s.x += (s.vx + Math.cos(swirl) * 0.22) * dt;
        s.y += s.vy * dt;
        s.z += (s.vz + Math.sin(swirl) * 0.22) * dt;
      }
      sparkAttr.setXYZ(i, s.x, s.y, s.z);
    }
    sparkAttr.needsUpdate = true;
    sparkMat.opacity = 0.82 + Math.sin(elapsed * 6.5) * 0.12;

    // 4. 月光微塵緩慢旋轉
    moonMotes.rotation.y = elapsed * 0.03;
    moonMotes.position.y = Math.sin(elapsed * 0.55) * 0.14;

    // 5. 兔子坐姿呼吸、耳朵柔和微動與披風夜風擺動
    rabbit.bodyPivot.position.y = REST_BODY_Y + Math.sin(elapsed * 1.75) * 0.012;
    rabbit.headPivot.rotation.x = 0.05 + Math.sin(elapsed * 1.35) * 0.025;
    rabbit.headPivot.rotation.y = Math.sin(elapsed * 0.68) * 0.055;
    rabbit.earL.rotation.x = -0.08 + Math.sin(elapsed * 1.75 - 0.5) * 0.045;
    rabbit.earR.rotation.x = -0.08 + Math.sin(elapsed * 1.75 - 0.85) * 0.045;
    rabbit.earL.rotation.z = -0.14 + Math.cos(elapsed * 1.2) * 0.025;
    rabbit.earR.rotation.z = 0.14 - Math.cos(elapsed * 1.2) * 0.025;
    rabbit.cape.rotation.x = 0.34 + Math.sin(elapsed * 2.2) * 0.028;
    rabbit.updateVisuals(elapsed);

    // 6. 雙模式鏡頭平滑插值（Lerp）
    const targetCamPos = cameraMode === 'wardrobe' ? WARDROBE_CAM_POS : MENU_CAM_POS;
    const targetLookAt = cameraMode === 'wardrobe' ? WARDROBE_LOOK_AT : MENU_LOOK_AT;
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
    hemiLight.dispose();
    ambientLight.dispose();
    fireLight.dispose();
  }

  return {
    scene,
    camera,
    setCameraMode,
    setSkin,
    setWeapon,
    update,
    resize,
    dispose,
  };
}
