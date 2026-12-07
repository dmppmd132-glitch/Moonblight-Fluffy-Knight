import * as THREE from 'three';
import { soundManager } from './sound';
import type { SwordHitbox } from './player';
import { spawnBreakPopup, spawnDamagePopup } from './combatPopups';

export type BossType = 'direwolf' | 'executioner' | 'warden';
export type BossAttackType = 'slam' | 'cleave' | 'charge' | 'execution';

export interface BossObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface BossOptions {
  /** 首領類型（預設 'warden'；第 1 關 'direwolf'、第 2 關 'executioner'） */
  bossType?: BossType;
  /** 初始生成座標（預設位於競技場深處 x: 0, z: -10.5） */
  spawnPosition?: { x: number; y?: number; z: number };
  /** 可選的場地障礙物清單 */
  obstacles?: readonly BossObstacle[];
  /** 可選的地形高度查詢函式 */
  getGroundHeight?: (x: number, z: number) => number;
  /** 可選的世界邊界與障礙物碰撞解算函式 */
  resolveWorldCollision?: (position: THREE.Vector3, radius: number) => void;
  /** 是否於建立後立即啟用（預熱時可先設為 true 編譯再 setActive(false)） */
  initiallyActive?: boolean;
}

export interface BossUpdateResult {
  didHitBoss: boolean;
  didHeavyHit: boolean;
  didCritHit: boolean;
  didUltHit: boolean;
  didUltFinaleHit: boolean;
  bossPoiseBroken: boolean;
  bossKilled: boolean;
  playerDamaged: number;
  attackerPos: THREE.Vector3 | null;
  knockbackSpeed?: number;
  cameraShake?: { duration: number; intensity: number };
  collectedShards: number;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggered: boolean;
  name: string;
}

export interface BossStateSnapshot {
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggered: boolean;
  name: string;
  alive: boolean;
  dying: boolean;
  currentAttack: BossAttackType | null;
}

export interface BossController {
  readonly root: THREE.Group;
  update: (
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    playerInvulnerable?: boolean
  ) => BossUpdateResult;
  getState: () => BossStateSnapshot;
  getImminentAttackOrigin: (playerPos: THREE.Vector3) => THREE.Vector3 | null;
  setObstacles: (obstacles: readonly BossObstacle[]) => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

interface BossSpark {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface BossShockwave {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface BossCrystalEruption {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  active: boolean;
  life: number;
  maxLife: number;
  targetScaleY: number;
}

interface BossDroppedShard {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  grounded: boolean;
  magnetized: boolean;
  pullSpeed: number;
}

type BossPhaseState =
  | 'idle_chase'
  | 'telegraph'
  | 'execute'
  | 'recover'
  | 'staggered'
  | 'dying'
  | 'dead';

// 第 3 關「日蝕重裝巨像」數值
const WARDEN_NAME = '日蝕重裝巨像';
const WARDEN_MAX_HP = 650;
const WARDEN_SHARD_DROP_COUNT = 35;

const WARDEN_SLAM_CHARGE_TIME = 1.3;
const WARDEN_SLAM_RADIUS = 4.6;
const WARDEN_SLAM_DAMAGE = 32;

const WARDEN_CLEAVE_CHARGE_TIME = 0.9;
const WARDEN_CLEAVE_RADIUS = 5.4;
const WARDEN_CLEAVE_ARC_RAD = Math.PI * 0.78;
const WARDEN_CLEAVE_DAMAGE = 24;

const WARDEN_CHARGE_CHARGE_TIME = 1.0;
const WARDEN_CHARGE_LENGTH = 14.0;
const WARDEN_CHARGE_WIDTH = 2.8;
const WARDEN_CHARGE_DASH_DURATION = 0.62;
const WARDEN_CHARGE_DASH_SPEED = 21.5;
const WARDEN_CHARGE_DAMAGE = 28;

// 第 1 關「月光腐化巨狼」數值
const DIREWOLF_NAME = '月光腐化巨狼 · MOONBLIGHT DIREWOLF';
const DIREWOLF_MAX_HP = 320;
const DIREWOLF_SHARD_DROP_COUNT = 20;

const DIREWOLF_CHARGE_CHARGE_TIME = 0.85;
const DIREWOLF_CHARGE_WIDTH = 1.8;
const DIREWOLF_CHARGE_LENGTH = 7.5;
const DIREWOLF_CHARGE_DASH_DURATION = 0.34;
const DIREWOLF_CHARGE_DASH_SPEED = 22.0;
const DIREWOLF_CHARGE_DAMAGE = 20;

const DIREWOLF_SLAM_CHARGE_TIME = 1.0;
const DIREWOLF_SLAM_RADIUS = 3.4;
const DIREWOLF_SLAM_DAMAGE = 24;

// 第 2 關「猩紅處刑者」數值
const EXECUTIONER_NAME = '猩紅處刑者 · CRIMSON EXECUTIONER';
const EXECUTIONER_MAX_HP = 480;
const EXECUTIONER_SHARD_DROP_COUNT = 28;

const EXECUTIONER_SLAM_CHARGE_TIME = 1.15;
const EXECUTIONER_SLAM_RADIUS = 4.2;
const EXECUTIONER_SLAM_DAMAGE = 28;

const EXECUTIONER_CLEAVE_CHARGE_TIME = 0.85;
const EXECUTIONER_CLEAVE_RADIUS = 4.9;
const EXECUTIONER_CLEAVE_ARC_RAD = Math.PI * 0.82;
const EXECUTIONER_CLEAVE_DAMAGE = 24;

const EXECUTIONER_CHARGE_CHARGE_TIME = 0.95;
const EXECUTIONER_CHARGE_LENGTH = 11.5;
const EXECUTIONER_CHARGE_WIDTH = 2.4;
const EXECUTIONER_CHARGE_DASH_DURATION = 0.52;
const EXECUTIONER_CHARGE_DASH_SPEED = 21.0;
const EXECUTIONER_CHARGE_DAMAGE = 25;

// 猩紅處刑者大招：猩紅斷頭處決（地面動態填充紅圈預警 + 巨斧重劈）
const EXECUTIONER_ULT_CHARGE_TIME = 1.5;
const EXECUTIONER_ULT_RADIUS = 6.0;
const EXECUTIONER_ULT_DAMAGE = 42;
const EXECUTIONER_ULT_KNOCKBACK = 14.5;
const EXECUTIONER_ULT_COOLDOWN = 9.5;
const EXECUTIONER_ULT_HP_THRESHOLD = 0.72;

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

/**
 * 建立尖銳六角柱狀水晶幾何體（底部在 y=0，尖峰在 y=height）
 */
function createHexCrystalGeometry(radius: number, height: number): THREE.BufferGeometry {
  const shaftH = height * 0.62;
  const sides = 6;
  const positions: number[] = [];

  const ringBase: THREE.Vector3[] = [];
  const ringShoulder: THREE.Vector3[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ringBase.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius * 0.88));
    ringShoulder.push(
      new THREE.Vector3(Math.cos(a) * radius * 0.82, shaftH, Math.sin(a) * radius * 0.72)
    );
  }
  const apex = new THREE.Vector3(0, height, 0);

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    pushTri(ringBase[i], ringShoulder[i], ringBase[next]);
    pushTri(ringBase[next], ringShoulder[i], ringShoulder[next]);
    pushTri(ringShoulder[i], apex, ringShoulder[next]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立新月形立體浮雕幾何體（用於巨狼胸甲正面新月紋章）
 */
function createCrescentReliefGeometry(outerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, -Math.PI * 0.56, Math.PI * 0.68, false);
  shape.absarc(outerR * 0.4, outerR * 0.06, outerR * 0.72, Math.PI * 0.6, -Math.PI * 0.5, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.3,
    bevelSize: depth * 0.25,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 建立巨狼正面盾型戰損胸甲幾何體
 */
function createWolfChestplateGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, 0.34);
  shape.lineTo(-0.14, 0.26);
  shape.lineTo(0.14, 0.26);
  shape.lineTo(0.34, 0.34);
  shape.lineTo(0.38, 0.04);
  shape.lineTo(0.24, -0.24);
  shape.lineTo(0.0, -0.44);
  shape.lineTo(-0.24, -0.24);
  shape.lineTo(-0.38, 0.04);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.022);

  // 微微沿 X 軸向後彎曲，自然貼合巨狼胸廓
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 0.72 - Math.max(0, -y) * 0.14);
  }
  pos.needsUpdate = true;

  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  return flat;
}

/**
 * 建立巨狼肩甲斜披甲片（含戰損缺口下緣）
 */
function createWolfPauldronPlateGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.28, 0.26);
  shape.lineTo(0.24, 0.28);
  shape.lineTo(0.34, -0.04);
  shape.lineTo(0.2, -0.26);
  shape.lineTo(0.08, -0.18);
  shape.lineTo(-0.04, -0.32);
  shape.lineTo(-0.18, -0.2);
  shape.lineTo(-0.34, -0.06);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.018);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - x * x * 0.52 - y * y * 0.28);
  }
  pos.needsUpdate = true;

  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  return flat;
}

/**
 * 動態生成「猩紅處刑者」胸甲腐化岩漿裂紋貼圖（Albedo + EmissiveMap）
 */
function createExecutionerChestCrackTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 256;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const aCtx = albedo.getContext('2d')!;

  const emissive = document.createElement('canvas');
  emissive.width = size;
  emissive.height = size;
  const eCtx = emissive.getContext('2d')!;

  // 暗鐵黑重甲底色
  aCtx.fillStyle = '#2a2628';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // 裝甲刻痕與拼接縫線
  aCtx.strokeStyle = 'rgba(18, 14, 16, 0.72)';
  aCtx.lineWidth = 3;
  for (let y = 44; y < size; y += 52) {
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();
  }

  // 腐化岩漿裂紋路徑（正面、側面胸腹分布）
  const crackPaths: Array<Array<[number, number]>> = [
    [
      [112, 52],
      [126, 78],
      [118, 108],
      [136, 134],
      [124, 166],
      [138, 198],
    ],
    [
      [126, 78],
      [154, 68],
      [176, 84],
      [194, 72],
    ],
    [
      [118, 108],
      [90, 96],
      [68, 112],
      [48, 102],
    ],
    [
      [136, 134],
      [164, 142],
      [182, 162],
    ],
    [
      [124, 166],
      [96, 174],
      [74, 192],
    ],
    [
      [212, 92],
      [228, 122],
      [218, 152],
    ],
    [
      [34, 132],
      [20, 158],
      [32, 184],
    ],
  ];

  const drawCracks = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pts of crackPaths) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
    }
  };

  drawCracks(aCtx, 'rgba(130, 18, 28, 0.9)', 8);
  drawCracks(aCtx, '#ff2a3c', 3.5);

  drawCracks(eCtx, 'rgba(180, 20, 34, 0.75)', 7);
  drawCracks(eCtx, '#ff2a3c', 3.4);
  drawCracks(eCtx, '#ff9aa4', 1.4);

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emissive);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * 建立「猩紅處刑者」短版鋸齒破敗戰裙甲片（頂邊在 y=0，鋸齒下擺在 -height）
 */
function createExecutionerSkirtTabardGeometry(
  topHalfW: number,
  botHalfW: number,
  height: number,
  depth = 0.032
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-topHalfW, 0);
  shape.lineTo(topHalfW, 0);
  shape.lineTo(botHalfW, -height * 0.72);
  shape.lineTo(botHalfW * 0.62, -height * 0.98);
  shape.lineTo(botHalfW * 0.34, -height * 0.68);
  shape.lineTo(botHalfW * 0.08, -height);
  shape.lineTo(-botHalfW * 0.2, -height * 0.66);
  shape.lineTo(-botHalfW * 0.56, -height * 0.95);
  shape.lineTo(-botHalfW, -height * 0.7);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 建立微彎牛角狀頭盔側角幾何體（沿曲線漸縮至尖端）
 */
function createExecutionerBullHornGeometry(side: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.14, 0.05, 0.01),
    new THREE.Vector3(side * 0.24, 0.2, 0.04),
    new THREE.Vector3(side * 0.2, 0.42, 0.08),
  ]);

  const segments = 10;
  const radialSegs = 7;
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const pt = curve.getPointAt(u);
    const radius = Math.max(0.008, 0.088 * (1 - Math.pow(u, 0.85)));
    const N = frames.normals[i];
    const B = frames.binormals[i];

    for (let j = 0; j < radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      positions.push(
        pt.x + (N.x * cosA + B.x * sinA) * radius,
        pt.y + (N.y * cosA + B.y * sinA) * radius,
        pt.z + (N.z * cosA + B.z * sinA) * radius
      );
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const nextJ = (j + 1) % radialSegs;
      const a = i * radialSegs + j;
      const b = (i + 1) * radialSegs + j;
      const c = (i + 1) * radialSegs + nextJ;
      const d = i * radialSegs + nextJ;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立猩紅處刑巨斧の不對稱雙向新月形巨斧刃幾何體（含暗鐵本體與發光猩紅結晶刃緣）
 */
function createExecutionerGreataxeGeometries(): {
  coreGeo: THREE.BufferGeometry;
  edgeCrystalGeo: THREE.BufferGeometry;
} {
  // 暗鐵內核斧身
  const coreShape = new THREE.Shape();
  coreShape.moveTo(0.08, -0.2);
  coreShape.quadraticCurveTo(0.42, -0.4, 0.68, -0.78);
  coreShape.quadraticCurveTo(0.84, -0.22, 0.86, 0.14);
  coreShape.quadraticCurveTo(0.76, 0.44, 0.56, 0.64);
  coreShape.quadraticCurveTo(0.32, 0.36, 0.08, 0.2);
  coreShape.closePath();

  const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  coreGeo.translate(0, 0, -0.045);

  // 外側發光半透明猩紅結晶斧刃（覆蓋新月切刃與雙尖鉤）
  const edgeShape = new THREE.Shape();
  edgeShape.moveTo(0.56, -0.72);
  edgeShape.quadraticCurveTo(0.72, -0.88, 0.82, -1.0);
  edgeShape.quadraticCurveTo(1.18, -0.18, 0.94, 0.56);
  edgeShape.quadraticCurveTo(0.76, 0.78, 0.52, 0.76);
  edgeShape.quadraticCurveTo(0.68, 0.48, 0.76, 0.12);
  edgeShape.quadraticCurveTo(0.76, -0.32, 0.56, -0.72);
  edgeShape.closePath();

  const edgeCrystalGeo = new THREE.ExtrudeGeometry(edgeShape, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 1,
  });
  edgeCrystalGeo.translate(0, 0, -0.028);

  return { coreGeo, edgeCrystalGeo };
}

/**
 * 建立關卡守關 Boss：
 * - `'direwolf'`: 第 1 關「月光腐化巨狼（Moonblight Direwolf）」
 * - `'executioner'`: 第 2 關「猩紅處刑者（Crimson Executioner）」
 * - `'warden'`: 第 3 關「日蝕重裝巨像（Eclipse Colossal Warden）」
 */
export function createBoss(
  scene: THREE.Scene,
  bossType?: BossType,
  options?: BossOptions
): BossController;
export function createBoss(
  scene: THREE.Scene,
  options?: BossOptions
): BossController;
export function createBoss(
  scene: THREE.Scene,
  bossTypeOrOptions: BossType | BossOptions = 'warden',
  maybeOptions: BossOptions = {}
): BossController {
  const options: BossOptions =
    typeof bossTypeOrOptions === 'string' ? maybeOptions : bossTypeOrOptions;
  const bossType: BossType =
    typeof bossTypeOrOptions === 'string'
      ? bossTypeOrOptions
      : bossTypeOrOptions.bossType ?? 'warden';

  const isDirewolf = bossType === 'direwolf';
  const isExecutioner = bossType === 'executioner';
  const BOSS_NAME = isDirewolf
    ? DIREWOLF_NAME
    : isExecutioner
      ? EXECUTIONER_NAME
      : WARDEN_NAME;
  const BOSS_MAX_HP = isDirewolf
    ? DIREWOLF_MAX_HP
    : isExecutioner
      ? EXECUTIONER_MAX_HP
      : WARDEN_MAX_HP;
  const BOSS_MAX_POISE = isDirewolf ? 120 : isExecutioner ? 165 : 210;
  const BOSS_SHARD_DROP_COUNT = isDirewolf
    ? DIREWOLF_SHARD_DROP_COUNT
    : isExecutioner
      ? EXECUTIONER_SHARD_DROP_COUNT
      : WARDEN_SHARD_DROP_COUNT;

  const SLAM_CHARGE_TIME = isDirewolf
    ? DIREWOLF_SLAM_CHARGE_TIME
    : isExecutioner
      ? EXECUTIONER_SLAM_CHARGE_TIME
      : WARDEN_SLAM_CHARGE_TIME;
  const SLAM_RADIUS = isDirewolf
    ? DIREWOLF_SLAM_RADIUS
    : isExecutioner
      ? EXECUTIONER_SLAM_RADIUS
      : WARDEN_SLAM_RADIUS;
  const SLAM_DAMAGE = isDirewolf
    ? DIREWOLF_SLAM_DAMAGE
    : isExecutioner
      ? EXECUTIONER_SLAM_DAMAGE
      : WARDEN_SLAM_DAMAGE;

  const CLEAVE_CHARGE_TIME = isExecutioner
    ? EXECUTIONER_CLEAVE_CHARGE_TIME
    : WARDEN_CLEAVE_CHARGE_TIME;
  const CLEAVE_RADIUS = isExecutioner ? EXECUTIONER_CLEAVE_RADIUS : WARDEN_CLEAVE_RADIUS;
  const CLEAVE_ARC_RAD = isExecutioner ? EXECUTIONER_CLEAVE_ARC_RAD : WARDEN_CLEAVE_ARC_RAD;
  const CLEAVE_DAMAGE = isExecutioner ? EXECUTIONER_CLEAVE_DAMAGE : WARDEN_CLEAVE_DAMAGE;

  const CHARGE_CHARGE_TIME = isDirewolf
    ? DIREWOLF_CHARGE_CHARGE_TIME
    : isExecutioner
      ? EXECUTIONER_CHARGE_CHARGE_TIME
      : WARDEN_CHARGE_CHARGE_TIME;
  const CHARGE_LENGTH = isDirewolf
    ? DIREWOLF_CHARGE_LENGTH
    : isExecutioner
      ? EXECUTIONER_CHARGE_LENGTH
      : WARDEN_CHARGE_LENGTH;
  const CHARGE_WIDTH = isDirewolf
    ? DIREWOLF_CHARGE_WIDTH
    : isExecutioner
      ? EXECUTIONER_CHARGE_WIDTH
      : WARDEN_CHARGE_WIDTH;
  const CHARGE_DASH_DURATION = isDirewolf
    ? DIREWOLF_CHARGE_DASH_DURATION
    : isExecutioner
      ? EXECUTIONER_CHARGE_DASH_DURATION
      : WARDEN_CHARGE_DASH_DURATION;
  const CHARGE_DASH_SPEED = isDirewolf
    ? DIREWOLF_CHARGE_DASH_SPEED
    : isExecutioner
      ? EXECUTIONER_CHARGE_DASH_SPEED
      : WARDEN_CHARGE_DASH_SPEED;
  const CHARGE_DAMAGE = isDirewolf
    ? DIREWOLF_CHARGE_DAMAGE
    : isExecutioner
      ? EXECUTIONER_CHARGE_DAMAGE
      : WARDEN_CHARGE_DAMAGE;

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

  let worldObstacles: readonly BossObstacle[] = options.obstacles ?? [];
  const sampleGroundY = options.getGroundHeight ?? (() => spawnYBase);
  const resolveWorldCollision = options.resolveWorldCollision;

  const root = addObj(new THREE.Group());
  const spawnX = options.spawnPosition?.x ?? 0;
  const spawnZ = options.spawnPosition?.z ?? -10.5;
  const spawnYBase = options.spawnPosition?.y ?? options.getGroundHeight?.(spawnX, spawnZ) ?? 0;
  root.position.set(spawnX, spawnYBase, spawnZ);

  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(isDirewolf ? 1.55 : isExecutioner ? 1.48 : 1.75, 28)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x030408,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  if (isDirewolf) {
    contactShadow.scale.set(0.86, 1.38, 1);
  }
  root.add(contactShadow);

  const bodyRig = new THREE.Group();
  root.add(bodyRig);

  // =========================================================================
  // 1A. 若為「日蝕重裝巨像 (warden)」或「猩紅處刑者 (executioner)」：人形重甲關節引用
  // =========================================================================
  let wardenParts: {
    obsidianMat: THREE.MeshStandardMaterial;
    goldTrimMat: THREE.MeshStandardMaterial;
    chestArmorMat?: THREE.MeshStandardMaterial;
    eclipseCoreMat: THREE.MeshStandardMaterial;
    axeEdgeCrystalMat?: THREE.MeshStandardMaterial;
    coreLight: THREE.PointLight;
    torsoPivot: THREE.Group;
    headPivot: THREE.Group;
    legPivots: THREE.Group[];
    floatingPauldrons: THREE.Group[];
    eclipseCoreMesh?: THREE.Mesh;
    coreOrbitRingA?: THREE.Mesh;
    coreOrbitRingB?: THREE.Mesh;
    armPivotR: THREE.Group;
    armPivotL: THREE.Group;
    weaponGroup: THREE.Group;
    baseArmorEmissiveHex: number;
    baseArmorEmissiveIntensity: number;
    baseAccentEmissiveHex: number;
    baseAccentEmissiveIntensity: number;
    coreBaseIntensity: number;
  } | null = null;

  // =========================================================================
  // 1B. 若為「月光腐化巨狼 (direwolf)」：Low-Poly 巨狼模型與水晶簇
  // =========================================================================
  let wolfParts: {
    furMat: THREE.MeshStandardMaterial;
    armorMat: THREE.MeshStandardMaterial;
    crystalMat: THREE.MeshStandardMaterial;
    backLight: THREE.PointLight;
    torsoGroup: THREE.Group;
    headPivot: THREE.Group;
    tailPivot: THREE.Group;
    tailMidPivot: THREE.Group;
    legs: Array<{ hip: THREE.Group; knee: THREE.Group; isFront: boolean; phaseSign: number }>;
    spineCrystals: THREE.Mesh[];
  } | null = null;

  if (!isDirewolf && !isExecutioner) {
    const obsidianMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1b1f29,
        metalness: 0.9,
        roughness: 0.3,
      })
    );
    const darkIronMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x11141c,
        metalness: 0.86,
        roughness: 0.42,
      })
    );
    const goldTrimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd6a63e,
        emissive: 0x6d4206,
        emissiveIntensity: 0.55,
        metalness: 0.92,
        roughness: 0.24,
      })
    );
    const eclipseCoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 3.3,
        roughness: 0.14,
        metalness: 0.18,
      })
    );
    const visorGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xff8c00,
        emissiveIntensity: 3.8,
        roughness: 0.1,
      })
    );
    const axeEdgeGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfcd34d,
        emissive: 0xd97706,
        emissiveIntensity: 2.2,
        metalness: 0.35,
        roughness: 0.18,
      })
    );

    const legPivots: THREE.Group[] = [];
    const sabatonGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.28, 0.86));
    const greaveGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.92, 8));
    const kneeGuardGeo = trackGeo(new THREE.OctahedronGeometry(0.24, 0));
    const thighGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.29, 0.62, 8));

    for (let side = -1; side <= 1; side += 2) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.54, 1.38, 0);

      const thigh = new THREE.Mesh(thighGeo, darkIronMat);
      thigh.position.y = -0.28;
      thigh.castShadow = true;
      leg.add(thigh);

      const knee = new THREE.Mesh(kneeGuardGeo, goldTrimMat);
      knee.position.set(0, -0.54, 0.26);
      knee.scale.set(1.0, 1.15, 0.72);
      knee.castShadow = true;
      leg.add(knee);

      const greave = new THREE.Mesh(greaveGeo, obsidianMat);
      greave.position.y = -0.94;
      greave.castShadow = true;
      leg.add(greave);

      const shinBand = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.42, 0.1, 0.52)),
        goldTrimMat
      );
      shinBand.position.set(0, -0.96, 0.14);
      leg.add(shinBand);

      const sabaton = new THREE.Mesh(sabatonGeo, obsidianMat);
      sabaton.position.set(0, -1.24, 0.14);
      sabaton.castShadow = true;
      leg.add(sabaton);

      bodyRig.add(leg);
      legPivots.push(leg);
    }

    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 1.42, 0);
    bodyRig.add(torsoPivot);

    const waistBlock = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.68, 0.62, 0.44, 8)),
      darkIronMat
    );
    waistBlock.position.y = 0.18;
    waistBlock.castShadow = true;
    torsoPivot.add(waistBlock);

    const beltTrim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.69, 0.048, 8, 12)),
      goldTrimMat
    );
    beltTrim.rotation.x = Math.PI / 2;
    beltTrim.position.y = 0.34;
    torsoPivot.add(beltTrim);

    for (let side = -1; side <= 1; side += 2) {
      const tasset = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.54, 0.56, 0.14)),
        obsidianMat
      );
      tasset.position.set(side * 0.54, 0.02, 0.44);
      tasset.rotation.set(-0.22, side * 0.25, 0);
      tasset.castShadow = true;
      torsoPivot.add(tasset);
    }

    const chestCore = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.96, 0.7, 1.24, 8)),
      obsidianMat
    );
    chestCore.position.y = 0.96;
    chestCore.scale.set(1.08, 1, 0.84);
    chestCore.castShadow = true;
    chestCore.receiveShadow = true;
    torsoPivot.add(chestCore);

    const chestPlateFrame = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.46, 0.055, 10, 24)),
      goldTrimMat
    );
    chestPlateFrame.position.set(0, 1.02, 0.72);
    torsoPivot.add(chestPlateFrame);

    const eclipseCoreMesh = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.3, 20, 16)),
      eclipseCoreMat
    );
    eclipseCoreMesh.position.set(0, 1.02, 0.74);
    torsoPivot.add(eclipseCoreMesh);

    const coreOrbitRingA = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.39, 0.026, 8, 28)),
      goldTrimMat
    );
    coreOrbitRingA.position.set(0, 1.02, 0.76);
    torsoPivot.add(coreOrbitRingA);

    const coreOrbitRingB = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.44, 0.02, 8, 28)),
      eclipseCoreMat
    );
    coreOrbitRingB.position.set(0, 1.02, 0.76);
    coreOrbitRingB.rotation.x = Math.PI * 0.35;
    torsoPivot.add(coreOrbitRingB);

    const coreLight = new THREE.PointLight(0xf59e0b, 2.6, 8.5, 1.8);
    coreLight.position.set(0, 1.02, 1.1);
    torsoPivot.add(coreLight);

    for (let side = -1; side <= 1; side += 2) {
      const chestRib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.55, 0.1, 0.14)),
        goldTrimMat
      );
      chestRib.position.set(side * 0.56, 1.24, 0.68);
      chestRib.rotation.z = side * 0.34;
      torsoPivot.add(chestRib);
    }

    const floatingPauldrons: THREE.Group[] = [];
    const upperPauldronGeo = trackGeo(new THREE.DodecahedronGeometry(0.56, 0));
    const lowerPauldronGeo = trackGeo(new THREE.CylinderGeometry(0.58, 0.68, 0.24, 6));
    const pauldronSpikeGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.58, 5));

    for (let side = -1; side <= 1; side += 2) {
      const pGroup = new THREE.Group();
      pGroup.position.set(side * 1.28, 1.54, 0);
      pGroup.rotation.z = -side * 0.24;

      const upperShell = new THREE.Mesh(upperPauldronGeo, obsidianMat);
      upperShell.scale.set(1.15, 0.78, 1.05);
      upperShell.position.y = 0.16;
      upperShell.castShadow = true;
      pGroup.add(upperShell);

      const trimRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.52, 0.04, 6, 12)),
        goldTrimMat
      );
      trimRing.rotation.x = Math.PI / 2;
      trimRing.position.y = 0.04;
      pGroup.add(trimRing);

      const lowerPlate = new THREE.Mesh(lowerPauldronGeo, obsidianMat);
      lowerPlate.position.y = -0.18;
      lowerPlate.castShadow = true;
      pGroup.add(lowerPlate);

      const spike = new THREE.Mesh(pauldronSpikeGeo, goldTrimMat);
      spike.position.set(side * 0.16, 0.58, 0);
      spike.rotation.z = -side * 0.26;
      pGroup.add(spike);

      torsoPivot.add(pGroup);
      floatingPauldrons.push(pGroup);
    }

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.72, 0.06);
    torsoPivot.add(headPivot);

    const helmBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.39, 0.45, 0.84, 8)),
      obsidianMat
    );
    helmBody.position.y = 0.44;
    helmBody.castShadow = true;
    headPivot.add(helmBody);

    const helmCrown = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.41, 0.34, 8)),
      goldTrimMat
    );
    helmCrown.position.y = 1.02;
    helmCrown.castShadow = true;
    headPivot.add(helmCrown);

    const maskPlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.64, 0.68, 0.16)),
      darkIronMat
    );
    maskPlate.position.set(0, 0.42, 0.38);
    maskPlate.castShadow = true;
    headPivot.add(maskPlate);

    const visorHBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.48, 0.068, 0.06)),
      visorGlowMat
    );
    visorHBar.position.set(0, 0.48, 0.46);
    headPivot.add(visorHBar);

    const visorVBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.068, 0.42, 0.06)),
      visorGlowMat
    );
    visorVBar.position.set(0, 0.42, 0.46);
    headPivot.add(visorVBar);

    const browTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 0.08, 0.18)),
      goldTrimMat
    );
    browTrim.position.set(0, 0.74, 0.38);
    headPivot.add(browTrim);

    for (let side = -1; side <= 1; side += 2) {
      const horn = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.1, 0.56, 6)),
        goldTrimMat
      );
      horn.position.set(side * 0.42, 0.82, 0.04);
      horn.rotation.z = -side * 0.42;
      horn.rotation.x = -0.15;
      headPivot.add(horn);
    }

    const armPivotR = new THREE.Group();
    armPivotR.position.set(-1.12, 1.36, 0.08);
    torsoPivot.add(armPivotR);

    const armUpperR = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.21, 0.72, 8)),
      darkIronMat
    );
    armUpperR.position.y = -0.34;
    armUpperR.castShadow = true;
    armPivotR.add(armUpperR);

    const gauntletR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.4, 0.66, 0.42)),
      obsidianMat
    );
    gauntletR.position.set(0, -0.92, 0.1);
    gauntletR.castShadow = true;
    armPivotR.add(gauntletR);

    const armPivotL = new THREE.Group();
    armPivotL.position.set(1.12, 1.36, 0.08);
    torsoPivot.add(armPivotL);

    const armUpperL = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.21, 0.72, 8)),
      darkIronMat
    );
    armUpperL.position.y = -0.34;
    armUpperL.castShadow = true;
    armPivotL.add(armUpperL);

    const gauntletL = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.4, 0.66, 0.42)),
      obsidianMat
    );
    gauntletL.position.set(0, -0.92, 0.1);
    gauntletL.castShadow = true;
    armPivotL.add(gauntletL);

    const gauntletGoldL = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.44, 0.12, 0.46)),
      goldTrimMat
    );
    gauntletGoldL.position.set(0, -0.66, 0.1);
    armPivotL.add(gauntletGoldL);

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0, -1.12, 0.16);
    weaponPivot.rotation.set(Math.PI * 0.42, 0, 0);
    armPivotR.add(weaponPivot);

    const haft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.065, 0.08, 3.45, 10)),
      darkIronMat
    );
    haft.position.y = 1.05;
    haft.castShadow = true;
    weaponPivot.add(haft);

    const pommel = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.16, 0)),
      goldTrimMat
    );
    pommel.position.y = -0.68;
    weaponPivot.add(pommel);

    const weaponHead = new THREE.Group();
    weaponHead.position.y = 2.48;
    weaponPivot.add(weaponHead);

    const headHub = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 0.56, 0.42)),
      goldTrimMat
    );
    headHub.castShadow = true;
    weaponHead.add(headHub);

    const axeShape = new THREE.Shape();
    axeShape.moveTo(0, -0.24);
    axeShape.quadraticCurveTo(0.55, -0.45, 0.88, -0.78);
    axeShape.quadraticCurveTo(1.16, 0.0, 0.88, 0.82);
    axeShape.quadraticCurveTo(0.55, 0.48, 0, 0.24);
    axeShape.closePath();

    const axeBladeGeo = trackGeo(
      new THREE.ExtrudeGeometry(axeShape, {
        depth: 0.1,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
      })
    );
    axeBladeGeo.translate(0, 0, -0.05);

    const axeBlade = new THREE.Mesh(axeBladeGeo, obsidianMat);
    axeBlade.rotation.y = -Math.PI / 2;
    axeBlade.position.z = 0.1;
    axeBlade.castShadow = true;
    weaponHead.add(axeBlade);

    const axeGlowRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.84, 0.036, 8, 18, Math.PI * 0.72)),
      axeEdgeGlowMat
    );
    axeGlowRim.rotation.y = -Math.PI / 2;
    axeGlowRim.rotation.z = -Math.PI * 0.36;
    axeGlowRim.position.z = 0.14;
    weaponHead.add(axeGlowRim);

    const hammerBlock = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.52, 0.58)),
      obsidianMat
    );
    hammerBlock.position.z = -0.38;
    hammerBlock.castShadow = true;
    weaponHead.add(hammerBlock);

    const hammerFace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.5, 0.56, 0.1)),
      goldTrimMat
    );
    hammerFace.position.z = -0.68;
    weaponHead.add(hammerFace);

    wardenParts = {
      obsidianMat,
      goldTrimMat,
      eclipseCoreMat,
      coreLight,
      torsoPivot,
      headPivot,
      legPivots,
      floatingPauldrons,
      eclipseCoreMesh,
      coreOrbitRingA,
      coreOrbitRingB,
      armPivotR,
      armPivotL,
      weaponGroup: weaponPivot,
      baseArmorEmissiveHex: 0x000000,
      baseArmorEmissiveIntensity: 0,
      baseAccentEmissiveHex: 0x6d4206,
      baseAccentEmissiveIntensity: 0.55,
      coreBaseIntensity: 3.3,
    };
  } else if (isExecutioner) {
    // =========================================================================
    // 猩紅處刑者（Crimson Executioner）純 Three.js 程序化 3D 幾何模型（約玩家兔子 2.2 倍高）
    // =========================================================================
    const darkIronMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a2628,
        metalness: 0.7,
        roughness: 0.4,
      })
    );
    const bloodArmorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7a1c24,
        metalness: 0.5,
        roughness: 0.44,
        emissive: 0x1c0407,
        emissiveIntensity: 0.22,
      })
    );
    const chainmailMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b383c,
        metalness: 0.82,
        roughness: 0.52,
        side: THREE.DoubleSide,
      })
    );
    const beltLeatherMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x432824,
        metalness: 0.22,
        roughness: 0.76,
      })
    );
    const tatteredSkirtMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7a1c24,
        metalness: 0.14,
        roughness: 0.84,
        emissive: 0x140305,
        emissiveIntensity: 0.15,
        side: THREE.DoubleSide,
      })
    );
    const crimsonCoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5566,
        emissive: 0xff2a3c,
        emissiveIntensity: 2.35,
        roughness: 0.16,
        metalness: 0.18,
      })
    );
    const axeEdgeCrystalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xff2233,
        emissiveIntensity: 1.95,
        transparent: true,
        opacity: 0.86,
        roughness: 0.14,
        metalness: 0.25,
        side: THREE.DoubleSide,
      })
    );

    const crackTextures = createExecutionerChestCrackTextures();
    trackTex(crackTextures.map);
    trackTex(crackTextures.emissiveMap);

    const chestArmorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: crackTextures.map,
        emissiveMap: crackTextures.emissiveMap,
        emissive: 0xff2a3c,
        emissiveIntensity: 1.95,
        metalness: 0.7,
        roughness: 0.4,
      })
    );

    // 1) 粗壯暗鐵重甲雙腿與戰靴（knee/greave 完整露出，底部嚴格貼齊 y=0）
    const legPivots: THREE.Group[] = [];
    const thighGeo = trackGeo(new THREE.CylinderGeometry(0.23, 0.2, 0.38, 8));
    const kneeGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    const greaveGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.23, 0.44, 8));
    const shinRidgeGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.38, 0.12));
    const sabatonGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.18, 0.54));

    for (let side = -1; side <= 1; side += 2) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.4, 0.9, 0);

      const thigh = new THREE.Mesh(thighGeo, darkIronMat);
      thigh.position.y = -0.19;
      thigh.castShadow = true;
      leg.add(thigh);

      const knee = new THREE.Mesh(kneeGeo, darkIronMat);
      knee.position.set(0, -0.4, 0.18);
      knee.scale.set(1.08, 1.16, 0.72);
      knee.castShadow = true;
      leg.add(knee);

      const greave = new THREE.Mesh(greaveGeo, darkIronMat);
      greave.position.y = -0.62;
      greave.castShadow = true;
      leg.add(greave);

      const shinRidge = new THREE.Mesh(shinRidgeGeo, bloodArmorMat);
      shinRidge.position.set(0, -0.62, 0.17);
      leg.add(shinRidge);

      const sabaton = new THREE.Mesh(sabatonGeo, darkIronMat);
      sabaton.position.set(0, -0.81, 0.08);
      sabaton.castShadow = true;
      leg.add(sabaton);

      bodyRig.add(leg);
      legPivots.push(leg);
    }

    // 2) 軀幹主體、腐化岩漿裂紋重甲與短版鋸齒破敗暗紅戰裙（不拖地防穿模）
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.92, 0);
    bodyRig.add(torsoPivot);

    const waistBlock = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.5, 0.46, 0.28, 8)),
      darkIronMat
    );
    waistBlock.position.y = 0.1;
    waistBlock.castShadow = true;
    torsoPivot.add(waistBlock);

    const chainmailSkirt = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.51, 0.57, 0.24, 12, 1, true)),
      chainmailMat
    );
    chainmailSkirt.position.y = -0.05;
    torsoPivot.add(chainmailSkirt);

    const waistBelt = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.51, 0.052, 8, 16)),
      beltLeatherMat
    );
    waistBelt.rotation.x = Math.PI / 2;
    waistBelt.scale.set(1.06, 0.88, 1);
    waistBelt.position.y = 0.08;
    torsoPivot.add(waistBelt);

    const beltBuckle = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.075, 6)),
      darkIronMat
    );
    beltBuckle.rotation.x = Math.PI / 2;
    beltBuckle.position.set(0, 0.08, 0.46);
    torsoPivot.add(beltBuckle);

    // 短版鋸齒破敗暗紅戰裙（下緣止於 y_world ≈ 0.58，遠高於地面紅圈與膝關節）
    const frontTabardGeo = trackGeo(createExecutionerSkirtTabardGeometry(0.24, 0.3, 0.36));
    const frontTabard = new THREE.Mesh(frontTabardGeo, tatteredSkirtMat);
    frontTabard.position.set(0, 0.04, 0.48);
    frontTabard.rotation.x = -0.15;
    frontTabard.castShadow = true;
    torsoPivot.add(frontTabard);

    const backTabardGeo = trackGeo(createExecutionerSkirtTabardGeometry(0.28, 0.36, 0.35));
    const backTabard = new THREE.Mesh(backTabardGeo, tatteredSkirtMat);
    backTabard.position.set(0, 0.04, -0.46);
    backTabard.rotation.x = 0.16;
    backTabard.castShadow = true;
    torsoPivot.add(backTabard);

    const sideSkirtGeo = trackGeo(createExecutionerSkirtTabardGeometry(0.2, 0.25, 0.3));
    for (let side = -1; side <= 1; side += 2) {
      const sideFlap = new THREE.Mesh(sideSkirtGeo, tatteredSkirtMat);
      sideFlap.position.set(side * 0.52, 0.04, 0);
      sideFlap.rotation.y = side * (Math.PI * 0.5);
      sideFlap.rotation.x = -0.18;
      sideFlap.castShadow = true;
      torsoPivot.add(sideFlap);
    }

    // 寬厚腐化裂紋重甲胸廓 + 3D 發光猩紅岩漿裂紋立體紋理
    const chestCore = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.7, 0.5, 0.86, 12)),
      chestArmorMat
    );
    chestCore.position.y = 0.58;
    chestCore.scale.set(1.12, 1, 0.84);
    chestCore.castShadow = true;
    chestCore.receiveShadow = true;
    torsoPivot.add(chestCore);

    for (let side = -1; side <= 1; side += 2) {
      const pecPlate = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.42, 0.34, 0.14)),
        darkIronMat
      );
      pecPlate.position.set(side * 0.26, 0.72, 0.49);
      pecPlate.rotation.set(-0.16, side * 0.26, side * -0.1);
      pecPlate.castShadow = true;
      torsoPivot.add(pecPlate);

      const magmaRib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.28, 0.03, 0.036)),
        crimsonCoreMat
      );
      magmaRib.position.set(side * 0.27, 0.62, 0.56);
      magmaRib.rotation.set(-0.12, side * 0.26, side * 0.36);
      torsoPivot.add(magmaRib);
    }

    const backPlate = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.52, 0)),
      darkIronMat
    );
    backPlate.position.set(0, 0.68, -0.26);
    backPlate.scale.set(1.18, 0.92, 0.68);
    backPlate.castShadow = true;
    torsoPivot.add(backPlate);

    const gorgetCollar = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.41, 0.075, 8, 14)),
      darkIronMat
    );
    gorgetCollar.rotation.x = Math.PI / 2;
    gorgetCollar.position.y = 1.02;
    torsoPivot.add(gorgetCollar);

    const coreLight = new THREE.PointLight(0xff2a3c, 1.9, 7.2, 1.8);
    coreLight.position.set(0, 0.68, 0.82);
    torsoPivot.add(coreLight);

    // 3) 頭部：尖頂十字重盔（中央主尖刺 + 兩側微彎牛角狀尖刺 + 猩紅發光十字眼縫）
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.05, 0.02);
    torsoPivot.add(headPivot);

    const helmBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.35, 0.39, 0.62, 12)),
      darkIronMat
    );
    helmBody.position.y = 0.33;
    helmBody.castShadow = true;
    headPivot.add(helmBody);

    const helmDomeCap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.36, 0.22, 12)),
      darkIronMat
    );
    helmDomeCap.position.y = 0.75;
    helmDomeCap.castShadow = true;
    headPivot.add(helmDomeCap);

    const helmCenterSpike = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.082, 0.34, 6)),
      darkIronMat
    );
    helmCenterSpike.position.y = 0.97;
    helmCenterSpike.castShadow = true;
    headPivot.add(helmCenterSpike);

    for (let side = -1; side <= 1; side += 2) {
      const hornGeo = trackGeo(createExecutionerBullHornGeometry(side));
      const horn = new THREE.Mesh(hornGeo, darkIronMat);
      horn.position.set(side * 0.32, 0.56, 0.0);
      horn.castShadow = true;
      headPivot.add(horn);
    }

    const helmFacePlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.48, 0.12)),
      darkIronMat
    );
    helmFacePlate.position.set(0, 0.32, 0.33);
    helmFacePlate.castShadow = true;
    headPivot.add(helmFacePlate);

    const visorHBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 0.056, 0.04)),
      crimsonCoreMat
    );
    visorHBar.position.set(0, 0.38, 0.39);
    headPivot.add(visorHBar);

    const visorVBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.34, 0.04)),
      crimsonCoreMat
    );
    visorVBar.position.set(0, 0.31, 0.39);
    headPivot.add(visorVBar);

    // 4) 不對稱雙肩甲（核心視覺特徵）
    const floatingPauldrons: THREE.Group[] = [];

    // 左肩（+X，圖中畫面右側/角色左肩）：大型暗紅多層次弧形護肩 + 4 根明顯暗紅圓錐尖刺
    const leftPauldronGroup = new THREE.Group();
    leftPauldronGroup.position.set(0.82, 0.93, 0.02);
    leftPauldronGroup.rotation.z = -0.22;
    torsoPivot.add(leftPauldronGroup);

    const leftPauldronUpper = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.43, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      bloodArmorMat
    );
    leftPauldronUpper.scale.set(1.08, 0.86, 1.06);
    leftPauldronUpper.position.y = 0.02;
    leftPauldronUpper.castShadow = true;
    leftPauldronGroup.add(leftPauldronUpper);

    const leftPauldronLower = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.42, 0.5, 0.2, 10)),
      bloodArmorMat
    );
    leftPauldronLower.position.set(0.04, -0.1, 0);
    leftPauldronLower.rotation.z = -0.18;
    leftPauldronLower.castShadow = true;
    leftPauldronGroup.add(leftPauldronLower);

    const leftPauldronTrim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.44, 0.036, 6, 14)),
      darkIronMat
    );
    leftPauldronTrim.rotation.x = Math.PI / 2;
    leftPauldronTrim.position.y = -0.02;
    leftPauldronGroup.add(leftPauldronTrim);

    const leftSpikeSpecs: Array<{
      x: number;
      y: number;
      z: number;
      rx: number;
      rz: number;
      r: number;
      h: number;
    }> = [
      { x: 0.14, y: 0.44, z: 0.0, rx: 0, rz: -0.34, r: 0.09, h: 0.46 },
      { x: 0.34, y: 0.24, z: 0.16, rx: 0.32, rz: -0.92, r: 0.075, h: 0.34 },
      { x: 0.34, y: 0.22, z: -0.16, rx: -0.32, rz: -0.92, r: 0.075, h: 0.34 },
      { x: 0.42, y: 0.04, z: 0.0, rx: 0, rz: -1.18, r: 0.068, h: 0.28 },
    ];
    for (const sp of leftSpikeSpecs) {
      const spike = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(sp.r, sp.h, 6)),
        bloodArmorMat
      );
      spike.position.set(sp.x, sp.y, sp.z);
      spike.rotation.set(sp.rx, 0, sp.rz);
      spike.castShadow = true;
      leftPauldronGroup.add(spike);
    }

    // 右肩（-X，圖中畫面左側/角色右肩）：厚重暗鐵圓弧護肩 + 外側金屬圓環裝飾
    const rightPauldronGroup = new THREE.Group();
    rightPauldronGroup.position.set(-0.82, 0.93, 0.02);
    rightPauldronGroup.rotation.z = 0.22;
    torsoPivot.add(rightPauldronGroup);

    const rightPauldronUpper = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.4, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      darkIronMat
    );
    rightPauldronUpper.scale.set(1.06, 0.84, 1.04);
    rightPauldronUpper.position.y = 0.02;
    rightPauldronUpper.castShadow = true;
    rightPauldronGroup.add(rightPauldronUpper);

    const rightPauldronRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.4, 0.044, 6, 14)),
      darkIronMat
    );
    rightPauldronRim.rotation.x = Math.PI / 2;
    rightPauldronRim.position.y = -0.02;
    rightPauldronGroup.add(rightPauldronRim);

    const rightPauldronStud = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.055, 0.14, 5)),
      darkIronMat
    );
    rightPauldronStud.position.set(-0.14, 0.34, 0);
    rightPauldronStud.rotation.z = 0.42;
    rightPauldronGroup.add(rightPauldronStud);

    const ringMount = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.08)),
      darkIronMat
    );
    ringMount.position.set(-0.34, 0.1, 0.14);
    rightPauldronGroup.add(ringMount);

    const shoulderIronRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.11, 0.024, 8, 16)),
      chainmailMat
    );
    shoulderIronRing.position.set(-0.4, 0.04, 0.16);
    shoulderIronRing.rotation.set(0.24, Math.PI * 0.36, 0.15);
    shoulderIronRing.castShadow = true;
    rightPauldronGroup.add(shoulderIronRing);

    // 5) 左右重甲雙臂與臂鎧（綁定 armPivotR / armPivotL）
    const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.15, 0.36, 8));
    const vambraceGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.16, 0.42, 8));
    const gauntletGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.3));
    const cuffTrimGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.075, 0.33));

    const buildExecutionerArm = (side: -1 | 1): THREE.Group => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.82, 0.86, 0.04);
      torsoPivot.add(armPivot);

      const upper = new THREE.Mesh(upperArmGeo, chainmailMat);
      upper.position.y = -0.22;
      upper.castShadow = true;
      armPivot.add(upper);

      const vambrace = new THREE.Mesh(vambraceGeo, darkIronMat);
      vambrace.position.set(0, -0.58, 0.05);
      vambrace.castShadow = true;
      armPivot.add(vambrace);

      const cuff = new THREE.Mesh(cuffTrimGeo, bloodArmorMat);
      cuff.position.set(0, -0.44, 0.05);
      armPivot.add(cuff);

      const gauntlet = new THREE.Mesh(gauntletGeo, darkIronMat);
      gauntlet.position.set(0, -0.86, 0.08);
      gauntlet.castShadow = true;
      armPivot.add(gauntlet);

      return armPivot;
    };

    const armPivotR = buildExecutionerArm(-1);
    const armPivotL = buildExecutionerArm(1);

    // 6) 武器：猩紅雙刃處刑巨斧（Crimson Greataxe）
    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0, -0.92, 0.12);
    weaponPivot.rotation.set(Math.PI * 0.38, 0.18, 0);
    armPivotR.add(weaponPivot);

    const axeHaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.05, 0.058, 2.38, 10)),
      darkIronMat
    );
    axeHaft.position.y = 0.68;
    axeHaft.castShadow = true;
    weaponPivot.add(axeHaft);

    // 斧桿猩紅能量條紋
    for (let s = 0; s < 3; s++) {
      const energyStripe = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.032, 0.36, 0.118)),
        crimsonCoreMat
      );
      energyStripe.position.y = 0.42 + s * 0.42;
      energyStripe.rotation.y = s * 0.45;
      weaponPivot.add(energyStripe);
    }

    // 斧桿尾部尖刺配重
    const pommelCollar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.085, 0.07, 0.14, 6)),
      darkIronMat
    );
    pommelCollar.position.y = -0.52;
    weaponPivot.add(pommelCollar);

    const pommelSpike = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.075, 0.24, 5)),
      bloodArmorMat
    );
    pommelSpike.rotation.x = Math.PI;
    pommelSpike.position.y = -0.7;
    weaponPivot.add(pommelSpike);

    // 斧頭主體與不對稱新月形猩紅結晶巨斧刃
    const weaponHead = new THREE.Group();
    weaponHead.position.y = 1.66;
    weaponPivot.add(weaponHead);

    const axeHub = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.34, 0.28)),
      darkIronMat
    );
    axeHub.castShadow = true;
    weaponHead.add(axeHub);

    const hubCoreGem = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.085, 0)),
      crimsonCoreMat
    );
    hubCoreGem.scale.set(1.4, 0.8, 1.0);
    hubCoreGem.position.set(0, 0, 0.04);
    weaponHead.add(hubCoreGem);

    const axeTopSpike = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.085, 0.38, 4)),
      bloodArmorMat
    );
    axeTopSpike.position.y = 0.35;
    axeTopSpike.castShadow = true;
    weaponHead.add(axeTopSpike);

    const axeRearSpike = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.065, 0.24, 4)),
      bloodArmorMat
    );
    axeRearSpike.rotation.x = -Math.PI / 2;
    axeRearSpike.position.set(0, 0.02, -0.24);
    weaponHead.add(axeRearSpike);

    const { coreGeo: exeBladeCoreGeo, edgeCrystalGeo: exeBladeCrystalGeo } =
      createExecutionerGreataxeGeometries();
    trackGeo(exeBladeCoreGeo);
    trackGeo(exeBladeCrystalGeo);

    const exeBladeCore = new THREE.Mesh(exeBladeCoreGeo, darkIronMat);
    exeBladeCore.rotation.y = -Math.PI / 2;
    exeBladeCore.position.z = 0.06;
    exeBladeCore.castShadow = true;
    weaponHead.add(exeBladeCore);

    const exeBladeCrystal = new THREE.Mesh(exeBladeCrystalGeo, axeEdgeCrystalMat);
    exeBladeCrystal.rotation.y = -Math.PI / 2;
    exeBladeCrystal.position.z = 0.06;
    weaponHead.add(exeBladeCrystal);

    wardenParts = {
      obsidianMat: darkIronMat,
      goldTrimMat: bloodArmorMat,
      chestArmorMat,
      eclipseCoreMat: crimsonCoreMat,
      axeEdgeCrystalMat,
      coreLight,
      torsoPivot,
      headPivot,
      legPivots,
      floatingPauldrons,
      armPivotR,
      armPivotL,
      weaponGroup: weaponPivot,
      baseArmorEmissiveHex: 0x000000,
      baseArmorEmissiveIntensity: 0,
      baseAccentEmissiveHex: 0x1c0407,
      baseAccentEmissiveIntensity: 0.22,
      coreBaseIntensity: 2.35,
    };
  } else {
    // =========================================================================
    // 月光腐化巨狼（Moonblight Direwolf）純程式碼幾何建構（體長 ~3.2，肩高 ~1.9）
    // =========================================================================
    const furMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x232730,
        roughness: 0.84,
        metalness: 0.08,
        flatShading: true,
      })
    );
    const darkMaskMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x161920,
        roughness: 0.86,
        metalness: 0.08,
        flatShading: true,
      })
    );
    const underFurMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x353c4a,
        roughness: 0.88,
        metalness: 0.04,
        flatShading: true,
      })
    );
    const armorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5d6775,
        metalness: 0.82,
        roughness: 0.42,
        flatShading: true,
        side: THREE.DoubleSide,
      })
    );
    const chainmailMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x47505e,
        metalness: 0.84,
        roughness: 0.48,
        flatShading: true,
      })
    );
    const rustChainMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7c4628,
        metalness: 0.62,
        roughness: 0.64,
        flatShading: true,
      })
    );
    const tatteredClothMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x42332a,
        roughness: 0.92,
        metalness: 0.04,
        flatShading: true,
        side: THREE.DoubleSide,
      })
    );
    const wolfEyeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfca5a5,
        emissive: 0xef4444,
        emissiveIntensity: 3.6,
        roughness: 0.12,
      })
    );
    const crystalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 2.55,
        roughness: 0.16,
        metalness: 0.22,
        flatShading: true,
      })
    );

    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 1.32, 0);
    bodyRig.add(torsoGroup);

    // 1. 巨狼健壯前胸廓、腰腹與後臀（Low-Poly 多面體）
    const ribcageMesh = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.56, 0)),
      furMat
    );
    ribcageMesh.scale.set(0.84, 0.86, 1.18);
    ribcageMesh.position.set(0, 0.04, 0.46);
    ribcageMesh.castShadow = true;
    ribcageMesh.receiveShadow = true;
    torsoGroup.add(ribcageMesh);

    const waistMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.41, 0.36, 0.72, 7)),
      furMat
    );
    waistMesh.rotation.x = Math.PI * 0.5;
    waistMesh.scale.set(0.92, 1.0, 0.88);
    waistMesh.position.set(0, -0.02, -0.14);
    waistMesh.castShadow = true;
    torsoGroup.add(waistMesh);

    const rumpMesh = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.45, 0)),
      furMat
    );
    rumpMesh.scale.set(0.86, 0.82, 1.04);
    rumpMesh.position.set(0, 0.02, -0.58);
    rumpMesh.castShadow = true;
    torsoGroup.add(rumpMesh);

    const neckMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 0.58, 7)),
      furMat
    );
    neckMesh.position.set(0, 0.32, 0.82);
    neckMesh.rotation.x = 0.52;
    neckMesh.castShadow = true;
    torsoGroup.add(neckMesh);

    // 2. 正面戰損暗銀胸甲（含立體新月浮雕與破布下擺）
    const chestplateMesh = new THREE.Mesh(
      trackGeo(createWolfChestplateGeometry()),
      armorMat
    );
    chestplateMesh.position.set(0, -0.02, 1.03);
    chestplateMesh.rotation.x = -0.34;
    chestplateMesh.castShadow = true;
    torsoGroup.add(chestplateMesh);

    const chestCrescent = new THREE.Mesh(
      trackGeo(createCrescentReliefGeometry(0.14, 0.028)),
      armorMat
    );
    chestCrescent.position.set(0.015, -0.01, 1.06);
    chestCrescent.rotation.set(-0.34, 0, -0.16);
    torsoGroup.add(chestCrescent);

    const tatteredSkirtShape = new THREE.Shape();
    tatteredSkirtShape.moveTo(-0.22, 0.02);
    tatteredSkirtShape.lineTo(0.22, 0.02);
    tatteredSkirtShape.lineTo(0.24, -0.22);
    tatteredSkirtShape.lineTo(0.1, -0.14);
    tatteredSkirtShape.lineTo(0.0, -0.28);
    tatteredSkirtShape.lineTo(-0.1, -0.15);
    tatteredSkirtShape.lineTo(-0.24, -0.23);
    tatteredSkirtShape.closePath();

    const tatteredSkirtGeo = trackGeo(
      new THREE.ExtrudeGeometry(tatteredSkirtShape, { depth: 0.02, bevelEnabled: false })
    );
    const tatteredSkirt = new THREE.Mesh(tatteredSkirtGeo, tatteredClothMat);
    tatteredSkirt.position.set(0, -0.36, 0.92);
    tatteredSkirt.rotation.x = -0.18;
    torsoGroup.add(tatteredSkirt);

    // 3. 上背與雙肩舊化暗銀護甲 + 邊緣鎖子甲垂飾
    const backCollarArmor = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.45, 0.54, 0.62, 8, 1, true, -Math.PI * 0.42, Math.PI * 0.84)),
      armorMat
    );
    backCollarArmor.rotation.x = Math.PI * 0.52;
    backCollarArmor.rotation.y = Math.PI;
    backCollarArmor.position.set(0, 0.14, 0.44);
    backCollarArmor.scale.set(1.02, 1.0, 0.86);
    backCollarArmor.castShadow = true;
    torsoGroup.add(backCollarArmor);

    const pauldronGeo = trackGeo(createWolfPauldronPlateGeometry());
    const chainRingGeo = trackGeo(new THREE.TorusGeometry(0.032, 0.011, 6, 10));
    const mailRingGeo = trackGeo(new THREE.TorusGeometry(0.022, 0.006, 5, 8));

    for (let side = -1; side <= 1; side += 2) {
      const shoulderArmor = new THREE.Group();
      shoulderArmor.position.set(side * 0.44, 0.12, 0.54);
      shoulderArmor.rotation.set(0.08, side * Math.PI * 0.46, side * 0.14);

      const plate = new THREE.Mesh(pauldronGeo, armorMat);
      plate.castShadow = true;
      shoulderArmor.add(plate);

      // 肩甲下緣垂掛細小鎖子甲裝飾（交錯金屬環鏈垂簾）
      for (let c = -3; c <= 3; c++) {
        const dropCount = 3 - Math.abs(c % 2);
        for (let r = 0; r < dropCount; r++) {
          const mailRing = new THREE.Mesh(mailRingGeo, chainmailMat);
          mailRing.position.set(c * 0.044, -0.22 - r * 0.036, 0.018);
          mailRing.rotation.y = (r % 2) * (Math.PI * 0.35);
          shoulderArmor.add(mailRing);
        }
      }

      torsoGroup.add(shoulderArmor);
    }

    // 4. 深棕銅色生鏽鐵鍊（環繞脖頸、胸肩與腹帶）
    function addRustyChainCurve(points: THREE.Vector3[], linkCount: number): void {
      const curve = new THREE.CatmullRomCurve3(points);
      const tangent = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < linkCount; i++) {
        const u = i / Math.max(1, linkCount - 1);
        const pt = curve.getPointAt(u);
        curve.getTangentAt(u, tangent);
        const link = new THREE.Mesh(chainRingGeo, rustChainMat);
        link.position.copy(pt);
        link.quaternion.setFromUnitVectors(up, tangent);
        link.rotateY((i % 2) * (Math.PI * 0.5));
        link.castShadow = true;
        torsoGroup.add(link);
      }
    }

    // 脖頸環繞鐵鍊
    addRustyChainCurve(
      [
        new THREE.Vector3(0.0, 0.34, 1.02),
        new THREE.Vector3(0.32, 0.38, 0.9),
        new THREE.Vector3(0.28, 0.54, 0.62),
        new THREE.Vector3(0.0, 0.58, 0.54),
        new THREE.Vector3(-0.28, 0.54, 0.62),
        new THREE.Vector3(-0.32, 0.38, 0.9),
        new THREE.Vector3(0.0, 0.34, 1.02),
      ],
      22
    );

    // 胸前斜掛至雙肩鐵鍊
    for (let side = -1; side <= 1; side += 2) {
      addRustyChainCurve(
        [
          new THREE.Vector3(side * 0.2, 0.24, 0.96),
          new THREE.Vector3(side * 0.44, 0.2, 0.78),
          new THREE.Vector3(side * 0.49, 0.14, 0.48),
          new THREE.Vector3(side * 0.42, 0.08, 0.26),
        ],
        10
      );

      // 側面繞過腹部的垂直鐵鍊
      addRustyChainCurve(
        [
          new THREE.Vector3(side * 0.38, 0.18, 0.24),
          new THREE.Vector3(side * 0.42, -0.08, 0.24),
          new THREE.Vector3(side * 0.24, -0.34, 0.22),
          new THREE.Vector3(0, -0.37, 0.22),
        ],
        11
      );
    }

    // 5. 尖耳狼頭、面甲額紋與猩紅雙眼
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.52, 0.94);
    torsoGroup.add(headPivot);

    const skullMesh = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.32, 0)),
      furMat
    );
    skullMesh.scale.set(1.06, 0.94, 1.12);
    skullMesh.castShadow = true;
    headPivot.add(skullMesh);

    const browMaskMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.28)),
      darkMaskMat
    );
    browMaskMesh.position.set(0, 0.09, 0.2);
    browMaskMesh.rotation.x = 0.24;
    headPivot.add(browMaskMesh);

    const upperSnout = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.11, 0.2, 0.48, 6)),
      furMat
    );
    upperSnout.rotation.x = Math.PI * 0.5 + 0.08;
    upperSnout.scale.set(1.0, 1.0, 0.74);
    upperSnout.position.set(0, -0.05, 0.45);
    upperSnout.castShadow = true;
    headPivot.add(upperSnout);

    const lowerJaw = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.14, 0.36, 6)),
      darkMaskMat
    );
    lowerJaw.rotation.x = Math.PI * 0.5 + 0.16;
    lowerJaw.scale.set(0.95, 1.0, 0.62);
    lowerJaw.position.set(0, -0.15, 0.39);
    headPivot.add(lowerJaw);

    const noseTip = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.068, 0)),
      darkMaskMat
    );
    noseTip.scale.set(1.1, 0.75, 0.9);
    noseTip.position.set(0, -0.04, 0.7);
    headPivot.add(noseTip);

    // 猩紅發光狼眼
    const wolfEyeGeo = trackGeo(new THREE.OctahedronGeometry(0.052, 0));
    for (let side = -1; side <= 1; side += 2) {
      const eye = new THREE.Mesh(wolfEyeGeo, wolfEyeMat);
      eye.scale.set(1.25, 0.55, 0.65);
      eye.position.set(side * 0.15, 0.04, 0.3);
      eye.rotation.set(0.12, side * 0.36, side * -0.32);
      headPivot.add(eye);
    }

    // 雙側頰毛刺與尖立狼耳
    const cheekTuftGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.24, 5));
    const earOuterGeo = trackGeo(new THREE.ConeGeometry(0.12, 0.38, 5));
    const earInnerGeo = trackGeo(new THREE.ConeGeometry(0.065, 0.26, 4));
    for (let side = -1; side <= 1; side += 2) {
      const ear = new THREE.Group();
      ear.position.set(side * 0.19, 0.26, -0.02);
      ear.rotation.set(-0.14, side * 0.18, -side * 0.16);
      const eOut = new THREE.Mesh(earOuterGeo, furMat);
      eOut.position.y = 0.16;
      eOut.scale.set(0.95, 1, 0.65);
      eOut.castShadow = true;
      ear.add(eOut);
      const eIn = new THREE.Mesh(earInnerGeo, darkMaskMat);
      eIn.position.set(0, 0.13, 0.045);
      eIn.scale.set(0.85, 1, 0.38);
      ear.add(eIn);
      headPivot.add(ear);

      for (let t = 0; t < 2; t++) {
        const tuft = new THREE.Mesh(cheekTuftGeo, furMat);
        tuft.position.set(side * (0.29 + t * 0.04), -0.03 - t * 0.08, 0.02 - t * 0.05);
        tuft.rotation.z = -side * (1.28 + t * 0.25);
        tuft.rotation.y = -side * 0.35;
        headPivot.add(tuft);
      }
    }

    // 6. 發光青藍背脊水晶列 + 左右雙肩水晶簇
    const spineCrystals: THREE.Mesh[] = [];
    const spineSpecs: Array<{ y: number; z: number; r: number; h: number; rx: number }> = [
      { y: 0.44, z: 0.94, r: 0.052, h: 0.2, rx: -0.45 },
      { y: 0.56, z: 0.78, r: 0.068, h: 0.29, rx: -0.62 },
      { y: 0.46, z: 0.56, r: 0.085, h: 0.4, rx: -0.68 },
      { y: 0.39, z: 0.34, r: 0.078, h: 0.36, rx: -0.72 },
      { y: 0.35, z: 0.12, r: 0.066, h: 0.28, rx: -0.74 },
      { y: 0.32, z: -0.1, r: 0.058, h: 0.24, rx: -0.76 },
      { y: 0.29, z: -0.32, r: 0.052, h: 0.2, rx: -0.8 },
      { y: 0.25, z: -0.54, r: 0.045, h: 0.17, rx: -0.84 },
      { y: 0.21, z: -0.74, r: 0.038, h: 0.14, rx: -0.9 },
    ];
    for (const spec of spineSpecs) {
      const crystal = new THREE.Mesh(
        trackGeo(createHexCrystalGeometry(spec.r, spec.h)),
        crystalMat
      );
      crystal.position.set(0, spec.y, spec.z);
      crystal.rotation.x = spec.rx;
      torsoGroup.add(crystal);
      spineCrystals.push(crystal);
    }

    // 左右肩甲各長出 4 根向外斜張的青藍水晶簇
    const shoulderClusterSpecs: Array<{
      dx: number;
      dy: number;
      dz: number;
      r: number;
      h: number;
      rx: number;
      rz: number;
    }> = [
      { dx: 0.02, dy: 0.05, dz: 0.02, r: 0.085, h: 0.46, rx: -0.16, rz: -0.44 },
      { dx: 0.08, dy: 0.0, dz: -0.08, r: 0.072, h: 0.38, rx: -0.38, rz: -0.68 },
      { dx: 0.06, dy: -0.02, dz: 0.11, r: 0.062, h: 0.31, rx: 0.22, rz: -0.62 },
      { dx: 0.11, dy: -0.06, dz: 0.01, r: 0.052, h: 0.24, rx: -0.05, rz: -0.95 },
    ];
    for (let side = -1; side <= 1; side += 2) {
      for (const cs of shoulderClusterSpecs) {
        const c = new THREE.Mesh(
          trackGeo(createHexCrystalGeometry(cs.r, cs.h)),
          crystalMat
        );
        c.position.set(side * (0.46 + cs.dx), 0.24 + cs.dy, 0.5 + cs.dz);
        c.rotation.set(cs.rx, 0, side * cs.rz);
        torsoGroup.add(c);
        spineCrystals.push(c);
      }
    }

    const backLight = new THREE.PointLight(0x38bdf8, 2.3, 8.0, 1.7);
    backLight.position.set(0, 0.9, 0.35);
    torsoGroup.add(backLight);

    // 7. 蓬鬆多節低面數狼尾
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.06, -0.82);
    tailPivot.rotation.x = 0.65;
    torsoGroup.add(tailPivot);

    const tailBaseSeg = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.11, 0.19, 0.56, 7)),
      furMat
    );
    tailBaseSeg.rotation.x = -Math.PI * 0.5;
    tailBaseSeg.position.set(0, 0, -0.26);
    tailBaseSeg.castShadow = true;
    tailPivot.add(tailBaseSeg);

    const tailMidPivot = new THREE.Group();
    tailMidPivot.position.set(0, 0, -0.52);
    tailMidPivot.rotation.x = 0.22;
    tailPivot.add(tailMidPivot);

    const tailMidSeg = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.16, 0.21, 0.52, 7)),
      underFurMat
    );
    tailMidSeg.rotation.x = -Math.PI * 0.5;
    tailMidSeg.position.set(0, 0, -0.24);
    tailMidSeg.castShadow = true;
    tailMidPivot.add(tailMidSeg);

    const tailTip = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.16, 0.44, 6)),
      furMat
    );
    tailTip.rotation.x = -Math.PI * 0.5;
    tailTip.position.set(0, 0, -0.66);
    tailTip.castShadow = true;
    tailMidPivot.add(tailTip);

    // 8. 修長四足與狼爪（前肢 FL/FR + 後肢 BL/BR）
    const legs: Array<{ hip: THREE.Group; knee: THREE.Group; isFront: boolean; phaseSign: number }> = [];
    const upperFrontGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.125, 0.68, 7));
    const lowerFrontGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.088, 0.66, 7));
    const upperBackGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.135, 0.66, 7));
    const lowerBackGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.085, 0.68, 7));
    const pawGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.1, 0.28));
    const clawGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.1, 4));

    function makeWolfLeg(isFront: boolean, side: number, phaseSign: number): void {
      const hip = new THREE.Group();
      hip.position.set(side * (isFront ? 0.34 : 0.32), 1.24, isFront ? 0.58 : -0.58);

      const upperMesh = new THREE.Mesh(
        isFront ? upperFrontGeo : upperBackGeo,
        furMat
      );
      upperMesh.position.set(0, -0.3, isFront ? 0.02 : -0.05);
      upperMesh.rotation.x = isFront ? 0.08 : -0.26;
      upperMesh.castShadow = true;
      hip.add(upperMesh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.6, isFront ? 0.05 : -0.14);
      hip.add(knee);

      const lowerMesh = new THREE.Mesh(
        isFront ? lowerFrontGeo : lowerBackGeo,
        furMat
      );
      lowerMesh.position.set(0, -0.3, isFront ? 0.0 : 0.06);
      lowerMesh.rotation.x = isFront ? -0.06 : 0.22;
      lowerMesh.castShadow = true;
      knee.add(lowerMesh);

      const paw = new THREE.Mesh(pawGeo, furMat);
      paw.position.set(0, -0.59, isFront ? 0.07 : 0.18);
      paw.castShadow = true;
      knee.add(paw);

      for (let c = -1; c <= 1; c++) {
        const claw = new THREE.Mesh(clawGeo, darkMaskMat);
        claw.rotation.x = Math.PI * 0.5;
        claw.position.set(c * 0.055, -0.61, (isFront ? 0.07 : 0.18) + 0.16);
        knee.add(claw);
      }

      bodyRig.add(hip);
      legs.push({ hip, knee, isFront, phaseSign });
    }

    makeWolfLeg(true, 1, 1);   // Front Left
    makeWolfLeg(true, -1, -1); // Front Right
    makeWolfLeg(false, 1, -1); // Back Left
    makeWolfLeg(false, -1, 1); // Back Right

    wolfParts = {
      furMat,
      armorMat,
      crystalMat,
      backLight,
      torsoGroup,
      headPivot,
      tailPivot,
      tailMidPivot,
      legs,
      spineCrystals,
    };
  }

  // =========================================================================
  // 2. 動態填充地面紅圈／直線紅毯預警系統（隨 Boss 類型自動套用對應尺寸）
  // =========================================================================
  const telegraphRoot = addObj(new THREE.Group());
  telegraphRoot.position.y = root.position.y + 0.06;

  const borderMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2e4c,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const baseDangerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const fillDangerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // --- 2A. 圓形紅圈預警（Warden 4.6 / Executioner 4.2 / Direwolf 3.4） ---
  const slamTelegraphGroup = new THREE.Group();
  slamTelegraphGroup.visible = false;
  telegraphRoot.add(slamTelegraphGroup);

  const slamOuterRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SLAM_RADIUS - 0.16, SLAM_RADIUS, 64)),
    borderMat
  );
  slamOuterRing.rotation.x = -Math.PI / 2;
  slamTelegraphGroup.add(slamOuterRing);

  const slamBaseCircle = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(SLAM_RADIUS, 64)),
    baseDangerMat
  );
  slamBaseCircle.rotation.x = -Math.PI / 2;
  slamTelegraphGroup.add(slamBaseCircle);

  const slamFillCircle = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(SLAM_RADIUS, 64)),
    fillDangerMat
  );
  slamFillCircle.rotation.x = -Math.PI / 2;
  slamFillCircle.position.y = 0.02;
  slamTelegraphGroup.add(slamFillCircle);

  // --- 2B. 巨斧橫掃前方扇形紅區（Warden / Executioner） ---
  const cleaveTelegraphGroup = new THREE.Group();
  cleaveTelegraphGroup.visible = false;
  telegraphRoot.add(cleaveTelegraphGroup);

  const cleaveThetaStart = -Math.PI / 2 - CLEAVE_ARC_RAD * 0.5;
  const cleaveOuterArc = new THREE.Mesh(
    trackGeo(
      new THREE.RingGeometry(
        CLEAVE_RADIUS - 0.16,
        CLEAVE_RADIUS,
        48,
        1,
        cleaveThetaStart,
        CLEAVE_ARC_RAD
      )
    ),
    borderMat
  );
  cleaveOuterArc.rotation.x = -Math.PI / 2;
  cleaveTelegraphGroup.add(cleaveOuterArc);

  const cleaveBaseSector = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(CLEAVE_RADIUS, 48, cleaveThetaStart, CLEAVE_ARC_RAD)),
    baseDangerMat
  );
  cleaveBaseSector.rotation.x = -Math.PI / 2;
  cleaveTelegraphGroup.add(cleaveBaseSector);

  const cleaveFillSector = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(CLEAVE_RADIUS, 48, cleaveThetaStart, CLEAVE_ARC_RAD)),
    fillDangerMat
  );
  cleaveFillSector.rotation.x = -Math.PI / 2;
  cleaveFillSector.position.y = 0.02;
  cleaveTelegraphGroup.add(cleaveFillSector);

  const sideEdgeGeo = trackGeo(new THREE.PlaneGeometry(0.14, CLEAVE_RADIUS));
  for (let side = -1; side <= 1; side += 2) {
    const angle = side * (CLEAVE_ARC_RAD * 0.5);
    const edge = new THREE.Mesh(sideEdgeGeo, borderMat);
    edge.rotation.x = -Math.PI / 2;
    edge.rotation.z = angle;
    edge.position.set(
      Math.sin(angle) * (CLEAVE_RADIUS * 0.5),
      0.02,
      Math.cos(angle) * (CLEAVE_RADIUS * 0.5)
    );
    cleaveTelegraphGroup.add(edge);
  }

  // --- 2C. 直線衝鋒／撲咬紅毯預警 ---
  const chargeTelegraphGroup = new THREE.Group();
  chargeTelegraphGroup.visible = false;
  telegraphRoot.add(chargeTelegraphGroup);

  const chargeBaseRect = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(CHARGE_WIDTH, CHARGE_LENGTH)),
    baseDangerMat
  );
  chargeBaseRect.rotation.x = -Math.PI / 2;
  chargeBaseRect.position.set(0, 0, CHARGE_LENGTH * 0.5);
  chargeTelegraphGroup.add(chargeBaseRect);

  const chargeFillRect = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(CHARGE_WIDTH, CHARGE_LENGTH)),
    fillDangerMat
  );
  chargeFillRect.rotation.x = -Math.PI / 2;
  chargeFillRect.position.set(0, 0.02, CHARGE_LENGTH * 0.5);
  chargeTelegraphGroup.add(chargeFillRect);

  const chargeSideGeo = trackGeo(new THREE.PlaneGeometry(0.14, CHARGE_LENGTH));
  const chargeEndGeo = trackGeo(new THREE.PlaneGeometry(CHARGE_WIDTH, 0.14));
  for (let side = -1; side <= 1; side += 2) {
    const borderSide = new THREE.Mesh(chargeSideGeo, borderMat);
    borderSide.rotation.x = -Math.PI / 2;
    borderSide.position.set(side * (CHARGE_WIDTH * 0.5), 0.02, CHARGE_LENGTH * 0.5);
    chargeTelegraphGroup.add(borderSide);
  }
  const chargeFrontCap = new THREE.Mesh(chargeEndGeo, borderMat);
  chargeFrontCap.rotation.x = -Math.PI / 2;
  chargeFrontCap.position.set(0, 0.02, CHARGE_LENGTH);
  chargeTelegraphGroup.add(chargeFrontCap);

  const chargeBackCap = new THREE.Mesh(chargeEndGeo, borderMat);
  chargeBackCap.rotation.x = -Math.PI / 2;
  chargeBackCap.position.set(0, 0.02, 0);
  chargeTelegraphGroup.add(chargeBackCap);

  // --- 2D. 猩紅處刑者專屬大招動態紅圈預警（y + 0.06 外框 / y + 0.08 動態填充，結束立即移除釋放） ---
  interface ExecutionUltTelegraph {
    group: THREE.Group;
    outerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
    baseCircle: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
    fillCircle: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
    innerRuneRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  }
  let activeExecutionUltTelegraph: ExecutionUltTelegraph | null = null;

  function clearExecutionTelegraph(): void {
    if (!activeExecutionUltTelegraph) return;
    const t = activeExecutionUltTelegraph;
    scene.remove(t.group);
    t.outerRing.geometry.dispose();
    t.outerRing.material.dispose();
    t.baseCircle.geometry.dispose();
    t.baseCircle.material.dispose();
    t.fillCircle.geometry.dispose();
    t.fillCircle.material.dispose();
    t.innerRuneRing.geometry.dispose();
    t.innerRuneRing.material.dispose();
    activeExecutionUltTelegraph = null;
  }

  function spawnExecutionTelegraph(cx: number, cy: number, cz: number): void {
    clearExecutionTelegraph();

    const group = new THREE.Group();
    group.position.set(cx, cy, cz);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xff1e38,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(EXECUTIONER_ULT_RADIUS - 0.22, EXECUTIONER_ULT_RADIUS, 64),
      outerRingMat
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.06;
    group.add(outerRing);

    const baseCircleMat = new THREE.MeshBasicMaterial({
      color: 0x991b1b,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const baseCircle = new THREE.Mesh(
      new THREE.CircleGeometry(EXECUTIONER_ULT_RADIUS, 64),
      baseCircleMat
    );
    baseCircle.rotation.x = -Math.PI / 2;
    baseCircle.position.y = 0.06;
    group.add(baseCircle);

    const fillCircleMat = new THREE.MeshBasicMaterial({
      color: 0xff2a3c,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const fillCircle = new THREE.Mesh(
      new THREE.CircleGeometry(EXECUTIONER_ULT_RADIUS, 64),
      fillCircleMat
    );
    fillCircle.rotation.x = -Math.PI / 2;
    fillCircle.position.y = 0.08;
    fillCircle.scale.set(0.01, 0.01, 1);
    group.add(fillCircle);

    const innerRuneMat = new THREE.MeshBasicMaterial({
      color: 0xff6b7a,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const innerRuneRing = new THREE.Mesh(
      new THREE.RingGeometry(EXECUTIONER_ULT_RADIUS * 0.42, EXECUTIONER_ULT_RADIUS * 0.48, 8),
      innerRuneMat
    );
    innerRuneRing.rotation.x = -Math.PI / 2;
    innerRuneRing.position.y = 0.08;
    group.add(innerRuneRing);

    scene.add(group);
    activeExecutionUltTelegraph = {
      group,
      outerRing,
      baseCircle,
      fillCircle,
      innerRuneRing,
    };
  }

  // =========================================================================
  // 3. 特效粒子、衝擊波、晶刺噴發與死亡微光碎片掉落
  // =========================================================================
  const sharedSparkGeo = trackGeo(new THREE.OctahedronGeometry(0.1, 0));
  const sharedShardGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));
  const sharedShockGeo = trackGeo(new THREE.RingGeometry(0.68, 1.0, 48));
  const sharedSpikeEruptGeo = trackGeo(createHexCrystalGeometry(0.14, 1.0));
  const lootShardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isDirewolf ? 0x7dd3fc : isExecutioner ? 0xfca5a5 : 0xfde68a,
      emissive: isDirewolf ? 0x0ea5e9 : isExecutioner ? 0xff2a3c : 0xf59e0b,
      emissiveIntensity: 2.8,
      roughness: 0.14,
      metalness: 0.25,
    })
  );

  const BOSS_SPARK_POOL_SIZE = 64;
  const BOSS_SHOCKWAVE_POOL_SIZE = 10;
  const BOSS_CRYSTAL_POOL_SIZE = 16;

  const sparks: BossSpark[] = [];
  for (let i = 0; i < BOSS_SPARK_POOL_SIZE; i++) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })
    );
    const mesh = addObj(new THREE.Mesh(sharedSparkGeo, mat));
    mesh.visible = false;
    sparks.push({
      mesh,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.4,
      gravity: 13.5,
    });
  }

  const shockwaves: BossShockwave[] = [];
  for (let i = 0; i < BOSS_SHOCKWAVE_POOL_SIZE; i++) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const mesh = addObj(new THREE.Mesh(sharedShockGeo, mat));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    shockwaves.push({
      mesh,
      active: false,
      life: 0,
      maxLife: 0.45,
      maxScale: 1,
    });
  }

  const crystalEruptions: BossCrystalEruption[] = [];
  if (isDirewolf) {
    for (let i = 0; i < BOSS_CRYSTAL_POOL_SIZE; i++) {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 3.0,
          roughness: 0.16,
          metalness: 0.2,
          flatShading: true,
          transparent: true,
          opacity: 1,
        })
      );
      const mesh = addObj(new THREE.Mesh(sharedSpikeEruptGeo, mat));
      mesh.visible = false;
      crystalEruptions.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 0.48,
        targetScaleY: 1,
      });
    }
  }

  const droppedShards: BossDroppedShard[] = [];
  let sparkPoolCursor = 0;
  let shockwavePoolCursor = 0;
  let crystalPoolCursor = 0;

  function allocSparkSlot(): BossSpark {
    for (let i = 0; i < sparks.length; i++) {
      const idx = (sparkPoolCursor + i) % sparks.length;
      if (!sparks[idx].active) {
        sparkPoolCursor = (idx + 1) % sparks.length;
        return sparks[idx];
      }
    }
    const slot = sparks[sparkPoolCursor];
    sparkPoolCursor = (sparkPoolCursor + 1) % sparks.length;
    return slot;
  }

  function spawnSparks(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life: number
  ): void {
    for (let i = 0; i < count; i++) {
      const s = allocSparkSlot();
      s.active = true;
      s.mesh.visible = true;
      s.mesh.position.set(x, y, z);
      s.mesh.scale.setScalar(1);
      s.mesh.material.color.setHex(colorHex);
      s.mesh.material.opacity = 1;
      const theta = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.95;
      const spd = speed * (0.45 + Math.random() * 0.8);
      s.vx = Math.cos(theta) * spd;
      s.vy = up * spd * 0.8;
      s.vz = Math.sin(theta) * spd;
      s.life = life;
      s.maxLife = life;
      s.gravity = 13.5;
    }
  }

  function spawnShockwave(x: number, z: number, colorHex: number, maxScale: number): void {
    let sw: BossShockwave | null = null;
    for (let i = 0; i < shockwaves.length; i++) {
      const idx = (shockwavePoolCursor + i) % shockwaves.length;
      if (!shockwaves[idx].active) {
        shockwavePoolCursor = (idx + 1) % shockwaves.length;
        sw = shockwaves[idx];
        break;
      }
    }
    if (!sw) {
      sw = shockwaves[shockwavePoolCursor];
      shockwavePoolCursor = (shockwavePoolCursor + 1) % shockwaves.length;
    }
    sw.active = true;
    sw.mesh.visible = true;
    sw.mesh.position.set(x, sampleGroundY(x, z) + 0.08, z);
    sw.mesh.scale.setScalar(0.6);
    sw.mesh.material.color.setHex(colorHex);
    sw.mesh.material.opacity = 0.9;
    sw.life = 0.45;
    sw.maxLife = 0.45;
    sw.maxScale = maxScale;
  }

  function spawnCrystalEruptionRing(cx: number, cz: number, radius: number): void {
    if (crystalEruptions.length === 0) return;
    const spikeCount = 14;
    for (let i = 0; i < spikeCount; i++) {
      let ce: BossCrystalEruption | null = null;
      for (let j = 0; j < crystalEruptions.length; j++) {
        const idx = (crystalPoolCursor + j) % crystalEruptions.length;
        if (!crystalEruptions[idx].active) {
          crystalPoolCursor = (idx + 1) % crystalEruptions.length;
          ce = crystalEruptions[idx];
          break;
        }
      }
      if (!ce) {
        ce = crystalEruptions[crystalPoolCursor];
        crystalPoolCursor = (crystalPoolCursor + 1) % crystalEruptions.length;
      }

      const ang = (i / spikeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const r = radius * (0.35 + Math.random() * 0.6);
      const sx = cx + Math.cos(ang) * r;
      const sz = cz + Math.sin(ang) * r;
      ce.active = true;
      ce.mesh.visible = true;
      ce.mesh.position.set(sx, sampleGroundY(sx, sz), sz);
      ce.mesh.rotation.set(
        (Math.random() - 0.5) * 0.32,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.32
      );
      ce.mesh.scale.set(0.9, 0.08, 0.9);
      ce.mesh.material.opacity = 1;
      ce.targetScaleY = 0.75 + Math.random() * 0.65;
      ce.life = 0.48;
      ce.maxLife = 0.48;
    }
  }

  function spawnBossLootExplosion(x: number, z: number): void {
    const baseY = sampleGroundY(x, z);
    for (let i = 0; i < BOSS_SHARD_DROP_COUNT; i++) {
      const mesh = new THREE.Mesh(sharedShardGeo, lootShardMat);
      mesh.position.set(x, baseY + 1.2 + Math.random() * 0.5, z);
      mesh.scale.set(0.9, 1.45, 0.9);
      mesh.rotation.set(Math.random() * 0.5, Math.random() * Math.PI * 2, Math.random() * 0.5);
      scene.add(mesh);

      const angle = (i / BOSS_SHARD_DROP_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const outSpeed = 3.2 + Math.random() * 4.8;
      droppedShards.push({
        mesh,
        vx: Math.cos(angle) * outSpeed,
        vy: 4.5 + Math.random() * 3.8,
        vz: Math.sin(angle) * outSpeed,
        phase: Math.random() * Math.PI * 2,
        grounded: false,
        magnetized: false,
        pullSpeed: 6.5,
      });
    }
  }

  // =========================================================================
  // 4. Boss 戰鬥 AI、招式循環與霸體受擊狀態
  // =========================================================================
  let hp = BOSS_MAX_HP;
  let poise = BOSS_MAX_POISE;
  let staggerTimer = 0;
  let poiseRegenDelay = 0;
  let elapsed = 0;
  const hitAttackIds = new Set<number>();
  let flashTimer = 0;

  let phaseState: BossPhaseState = 'idle_chase';
  let currentAttack: BossAttackType | null = null;
  let stateTimer = 0;
  let stateDuration = 0;
  let attackCooldown = isDirewolf ? 1.15 : isExecutioner ? 1.25 : 1.4;
  let deathTimer = 0;

  let lockedOriginX = spawnX;
  let lockedOriginZ = spawnZ;
  let lockedYaw = 0;
  let chargeHitDealt = false;
  let swingPatternIndex = 0;

  let executionUltCooldown = isExecutioner ? 6.0 : 999;
  let executionPhaseTriggered = false;
  let ultTargetX = spawnX;
  let ultTargetZ = spawnZ;
  let ultTargetY = spawnYBase;
  const tmpUltPos = new THREE.Vector3();
  let pendingCameraShake: { duration: number; intensity: number } | undefined;
  let pendingKnockbackSpeed: number | undefined;

  soundManager.playBossRoar();

  function hideAllTelegraphs(): void {
    slamTelegraphGroup.visible = false;
    cleaveTelegraphGroup.visible = false;
    chargeTelegraphGroup.visible = false;
    clearExecutionTelegraph();
  }

  function resolveBossCollisions(): void {
    const bossRadius = isDirewolf ? 1.15 : isExecutioner ? 1.25 : 1.35;
    if (resolveWorldCollision) {
      resolveWorldCollision(root.position, bossRadius);
    } else {
      const maxArenaRadius = 16.8;
      const dxC = root.position.x - spawnX;
      const dzC = root.position.z - spawnZ;
      const r = Math.hypot(dxC, dzC);
      if (r > maxArenaRadius && r > 0.0001) {
        const s = maxArenaRadius / r;
        root.position.x = spawnX + dxC * s;
        root.position.z = spawnZ + dzC * s;
      }

      for (let i = 0; i < worldObstacles.length; i++) {
        const ob = worldObstacles[i];
        const dx = root.position.x - ob.x;
        const dz = root.position.z - ob.z;
        const dist = Math.hypot(dx, dz);
        const minDist = ob.radius + bossRadius;
        if (dist < minDist && dist > 0.0001) {
          const push = (minDist - dist) / dist;
          root.position.x += dx * push;
          root.position.z += dz * push;
        }
      }
    }
    root.position.y = sampleGroundY(root.position.x, root.position.z);
    telegraphRoot.position.y = root.position.y + 0.06;
  }

  function beginAttackTelegraph(type: BossAttackType, playerPos: THREE.Vector3): void {
    telegraphRoot.position.y = root.position.y + 0.06;
    currentAttack = type;
    phaseState = 'telegraph';
    stateTimer = 0;

    const dx = playerPos.x - root.position.x;
    const dz = playerPos.z - root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      lockedYaw = Math.atan2(dx, dz);
      root.rotation.y = lockedYaw;
    } else {
      lockedYaw = root.rotation.y;
    }
    lockedOriginX = root.position.x;
    lockedOriginZ = root.position.z;

    hideAllTelegraphs();

    if (type === 'slam') {
      stateDuration = SLAM_CHARGE_TIME;
      slamTelegraphGroup.visible = true;
      slamTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      slamFillCircle.scale.set(0.01, 0.01, 1);
      if (isDirewolf) {
        soundManager.playBossRoar();
      }
    } else if (type === 'cleave') {
      stateDuration = CLEAVE_CHARGE_TIME;
      cleaveTelegraphGroup.visible = true;
      cleaveTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      cleaveTelegraphGroup.rotation.y = lockedYaw;
      cleaveFillSector.scale.set(0.01, 0.01, 1);
    } else if (type === 'execution') {
      stateDuration = EXECUTIONER_ULT_CHARGE_TIME;
      executionUltCooldown = EXECUTIONER_ULT_COOLDOWN;
      const forwardReach = Math.min(Math.max(dist, 1.8), 4.6);
      tmpUltPos.set(
        lockedOriginX + Math.sin(lockedYaw) * forwardReach,
        root.position.y,
        lockedOriginZ + Math.cos(lockedYaw) * forwardReach
      );
      if (resolveWorldCollision) {
        resolveWorldCollision(tmpUltPos, 1.2);
      }
      ultTargetX = tmpUltPos.x;
      ultTargetZ = tmpUltPos.z;
      ultTargetY = sampleGroundY(ultTargetX, ultTargetZ);
      spawnExecutionTelegraph(ultTargetX, ultTargetY, ultTargetZ);
      soundManager.playBossRoar();
    } else {
      stateDuration = CHARGE_CHARGE_TIME;
      chargeHitDealt = false;
      chargeTelegraphGroup.visible = true;
      chargeTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      chargeTelegraphGroup.rotation.y = lockedYaw;
      chargeFillRect.scale.set(1, 0.01, 1);
      chargeFillRect.position.z = 0.01;
      soundManager.playBossRoar();
    }
  }

  function applyFlashWhite(): void {
    flashTimer = 0.11;
    if (wardenParts) {
      wardenParts.obsidianMat.emissive.setHex(0xffffff);
      wardenParts.obsidianMat.emissiveIntensity = 1.8;
      wardenParts.goldTrimMat.emissive.setHex(0xffffff);
      wardenParts.goldTrimMat.emissiveIntensity = 2.0;
      if (wardenParts.chestArmorMat) {
        wardenParts.chestArmorMat.emissive.setHex(0xffffff);
        wardenParts.chestArmorMat.emissiveIntensity = 1.6;
      }
    }
    if (wolfParts) {
      wolfParts.furMat.emissive.setHex(0xffffff);
      wolfParts.furMat.emissiveIntensity = 1.6;
      wolfParts.armorMat.emissive.setHex(0xffffff);
      wolfParts.armorMat.emissiveIntensity = 1.8;
    }
  }

  function restoreMaterials(): void {
    if (wardenParts) {
      wardenParts.obsidianMat.emissive.setHex(wardenParts.baseArmorEmissiveHex);
      wardenParts.obsidianMat.emissiveIntensity = wardenParts.baseArmorEmissiveIntensity;
      wardenParts.goldTrimMat.emissive.setHex(wardenParts.baseAccentEmissiveHex);
      wardenParts.goldTrimMat.emissiveIntensity = wardenParts.baseAccentEmissiveIntensity;
      if (wardenParts.chestArmorMat) {
        wardenParts.chestArmorMat.emissive.setHex(0xff2a3c);
        wardenParts.chestArmorMat.emissiveIntensity = 1.95;
      }
    }
    if (wolfParts) {
      wolfParts.furMat.emissive.setHex(0x000000);
      wolfParts.furMat.emissiveIntensity = 0;
      wolfParts.armorMat.emissive.setHex(0x000000);
      wolfParts.armorMat.emissiveIntensity = 0;
    }
  }

  function checkBossSwordHit(
    swordHitbox: SwordHitbox | readonly SwordHitbox[]
  ): {
    didHit: boolean;
    didHeavyHit: boolean;
    didCritHit: boolean;
    didUltHit: boolean;
    didUltFinaleHit: boolean;
    poiseBroken: boolean;
    killed: boolean;
  } {
    if (phaseState === 'dying' || phaseState === 'dead') {
      return {
        didHit: false,
        didHeavyHit: false,
        didCritHit: false,
        didUltHit: false,
        didUltFinaleHit: false,
        poiseBroken: false,
        killed: false,
      };
    }

    const hitboxes: readonly SwordHitbox[] = Array.isArray(swordHitbox)
      ? swordHitbox
      : [swordHitbox];

    let didHitAny = false;
    let didHeavyHit = false;
    let didCritHit = false;
    let didUltHit = false;
    let didUltFinaleHit = false;
    let poiseBroken = false;
    let killed = false;
    const bx = root.position.x;
    const bz = root.position.z;

    for (let h = 0; h < hitboxes.length; h++) {
      const hb = hitboxes[h];
      if (!hb.active || hitAttackIds.has(hb.attackId)) {
        continue;
      }

      const dx = bx - hb.origin.x;
      const dz = bz - hb.origin.z;
      const dist = Math.hypot(dx, dz);

      const bladeDist = distanceToSegmentXZ(
        bx,
        bz,
        hb.bladeBase.x,
        hb.bladeBase.z,
        hb.bladeTip.x,
        hb.bladeTip.z
      );
      const dot =
        dist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / dist : 1;
      const hitByArc =
        hb.reach > 0 && dist < hb.reach + 0.9 && (hb.isRadial ? true : dot > -0.25);
      const hitByBlade =
        bladeDist < hb.radius + (isDirewolf ? 1.18 : isExecutioner ? 1.24 : 1.3);

      if (!hitByArc && !hitByBlade) {
        continue;
      }

      if (hitAttackIds.size > 64) {
        const oldest = hitAttackIds.values().next().value;
        if (oldest !== undefined) {
          hitAttackIds.delete(oldest);
        }
      }
      hitAttackIds.add(hb.attackId);
      hb.onHit?.(bx, bz);
      const dealtDamage =
        phaseState === 'staggered' ? Math.round(hb.damage * 1.25) : hb.damage;
      hp = Math.max(0, hp - dealtDamage);
      didHitAny = true;
      if (hb.isHeavyOrUlt) {
        didHeavyHit = true;
      }
      if (hb.isCrit) {
        didCritHit = true;
      }
      if (hb.isUlt) {
        didUltHit = true;
      }
      if (hb.isUltFinale) {
        didUltFinaleHit = true;
      }
      applyFlashWhite();

      const hitY = root.position.y + (isDirewolf ? 1.85 : isExecutioner ? 2.25 : 2.55);
      spawnDamagePopup(
        bx,
        hitY,
        bz,
        dealtDamage,
        hb.isCrit ? 'crit' : hb.isUlt ? 'ult' : 'normal'
      );

      if (hp > 0 && phaseState !== 'staggered') {
        const poiseDmg =
          (hb.poiseDamage ?? 18) * (hb.shieldBreakMult && hb.shieldBreakMult > 1 ? 1.2 : 1);
        poise = Math.max(0, poise - poiseDmg);
        poiseRegenDelay = 4.2;
        if (poise <= 0) {
          phaseState = 'staggered';
          currentAttack = null;
          staggerTimer = 2.2;
          hideAllTelegraphs();
          poiseBroken = true;
          soundManager.playGuardBreak();
          spawnBreakPopup(bx, hitY + 0.3, bz);
          spawnShockwave(bx, bz, 0xfacc15, 3.6);
          spawnSparks(
            bx,
            root.position.y + (isDirewolf ? 1.2 : 1.5),
            bz,
            0xfacc15,
            24,
            8.2,
            0.46
          );
        }
      }

      const sparkX = bx - (dist > 0.01 ? (dx / dist) * 0.7 : 0);
      const sparkZ = bz - (dist > 0.01 ? (dz / dist) * 0.7 : 0);
      spawnSparks(
        sparkX,
        root.position.y + (isDirewolf ? 1.35 : isExecutioner ? 1.6 : 1.85),
        sparkZ,
        isDirewolf ? 0x38bdf8 : isExecutioner ? 0xff2a3c : 0xfbbf24,
        16,
        6.8,
        0.36
      );
      soundManager.playHit();

      if (hp <= 0) {
        phaseState = 'dying';
        currentAttack = null;
        deathTimer = 1.15;
        hideAllTelegraphs();
        const deathColor = isDirewolf ? 0x38bdf8 : isExecutioner ? 0xff2a3c : 0xf59e0b;
        spawnSparks(
          bx,
          root.position.y + (isDirewolf ? 1.45 : isExecutioner ? 1.7 : 2.0),
          bz,
          deathColor,
          38,
          9.5,
          0.72
        );
        spawnShockwave(
          bx,
          bz,
          isDirewolf ? 0x7dd3fc : isExecutioner ? 0xff4d6d : 0xfbbf24,
          isDirewolf ? 5.6 : isExecutioner ? 6.4 : 7.2
        );
        spawnBossLootExplosion(bx, bz);
        soundManager.playUnlockSkin();
        killed = true;
        break;
      }
    }

    return {
      didHit: didHitAny,
      didHeavyHit,
      didCritHit,
      didUltHit,
      didUltFinaleHit,
      poiseBroken,
      killed,
    };
  }

  function updateVfxAndLoot(dt: number, playerPos: THREE.Vector3): number {
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vy -= s.gravity * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(
        sampleGroundY(s.mesh.position.x, s.mesh.position.z) + 0.05,
        s.mesh.position.y + s.vy * dt
      );
      s.mesh.position.z += s.vz * dt;
      const t = s.life / s.maxLife;
      s.mesh.scale.setScalar(t);
      s.mesh.material.opacity = t;
    }

    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const scale = THREE.MathUtils.lerp(0.6, sw.maxScale, 1 - Math.pow(1 - p, 2));
      sw.mesh.scale.setScalar(scale);
      sw.mesh.material.opacity = (1 - p) * 0.88;
    }

    for (let i = 0; i < crystalEruptions.length; i++) {
      const ce = crystalEruptions[i];
      if (!ce.active) continue;
      ce.life -= dt;
      if (ce.life <= 0) {
        ce.active = false;
        ce.mesh.visible = false;
        continue;
      }
      const p = 1 - ce.life / ce.maxLife;
      const rise = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
      ce.mesh.scale.set(0.95, Math.max(0.05, ce.targetScaleY * rise), 0.95);
      ce.mesh.material.opacity = Math.max(0, 1 - Math.pow(p, 1.8));
    }

    let collected = 0;
    const chestX = playerPos.x;
    const chestY = playerPos.y + 0.55;
    const chestZ = playerPos.z;
    const groundY = 0.28;
    const gravity = 14.0;

    for (let i = droppedShards.length - 1; i >= 0; i--) {
      const d = droppedShards[i];
      const pos = d.mesh.position;

      const distToPlayer = pos.distanceTo(playerPos);
      const dx = chestX - pos.x;
      const dy = chestY - pos.y;
      const dz = chestZ - pos.z;
      const distToChest = Math.hypot(dx, dy, dz);

      if (!d.magnetized && (distToPlayer < 4.2 || distToChest < 4.2)) {
        d.magnetized = true;
      }

      if (d.magnetized) {
        if (distToChest < 0.7 || distToPlayer < 0.7) {
          scene.remove(d.mesh);
          droppedShards.splice(i, 1);
          soundManager.playPickupShard();
          collected += 1;
          continue;
        }
        d.pullSpeed = Math.min(26, d.pullSpeed + 42 * dt);
        const step = Math.min(distToChest, d.pullSpeed * dt);
        const invDist = distToChest > 0.0001 ? 1 / distToChest : 0;
        pos.x += dx * invDist * step;
        pos.y += dy * invDist * step;
        pos.z += dz * invDist * step;
        d.mesh.rotation.y += 8.0 * dt;
      } else if (!d.grounded) {
        d.vy -= gravity * dt;
        pos.x += d.vx * dt;
        pos.y += d.vy * dt;
        pos.z += d.vz * dt;
        d.mesh.rotation.y += 4.5 * dt;

        if (resolveWorldCollision) {
          resolveWorldCollision(pos, 0.25);
        } else {
          const r = Math.hypot(pos.x - spawnX, pos.z - spawnZ);
          if (r > 17.4) {
            const clampScale = 17.4 / r;
            pos.x = spawnX + (pos.x - spawnX) * clampScale;
            pos.z = spawnZ + (pos.z - spawnZ) * clampScale;
            d.vx *= -0.45;
            d.vz *= -0.45;
          }
        }

        const shardFloorY = sampleGroundY(pos.x, pos.z) + groundY;
        if (pos.y <= shardFloorY) {
          pos.y = shardFloorY;
          if (Math.abs(d.vy) > 1.8) {
            d.vy = -d.vy * 0.36;
            d.vx *= 0.58;
            d.vz *= 0.58;
          } else {
            d.vy = 0;
            d.vx = 0;
            d.vz = 0;
            d.grounded = true;
          }
        }
      } else {
        const shardFloorY = sampleGroundY(pos.x, pos.z) + groundY;
        pos.y = shardFloorY + Math.sin(elapsed * 3.8 + d.phase) * 0.09;
        d.mesh.rotation.y += 2.8 * dt;
      }
    }

    return collected;
  }

  function updateDirewolfBehavior(
    dt: number,
    playerPos: THREE.Vector3,
    playerInvulnerable: boolean
  ): { playerDamaged: number; attackerPos: THREE.Vector3 | null } {
    if (!wolfParts) {
      return { playerDamaged: 0, attackerPos: null };
    }

    const wp = wolfParts;
    let playerDamaged = 0;
    let attackerPos: THREE.Vector3 | null = null;

    // 狼背脊水晶脈動發光
    if (phaseState !== 'telegraph') {
      wp.crystalMat.emissiveIntensity = 2.4 + Math.sin(elapsed * 3.2) * 0.45;
      wp.backLight.intensity = 2.2 + Math.sin(elapsed * 3.2) * 0.35;
    }

    if (phaseState === 'dying') {
      deathTimer -= dt;
      const ratio = Math.max(0, deathTimer / 1.15);
      bodyRig.position.y = -(1 - ratio) * 0.9;
      wp.torsoGroup.rotation.z = (1 - ratio) * 0.65;
      root.scale.setScalar(0.35 + ratio * 0.65);

      if (deathTimer <= 0) {
        phaseState = 'dead';
        root.visible = false;
      }
      return { playerDamaged, attackerPos };
    }

    if (phaseState === 'dead') {
      return { playerDamaged, attackerPos };
    }

    const dx = playerPos.x - root.position.x;
    const dz = playerPos.z - root.position.z;
    const dist = Math.hypot(dx, dz);

    if (phaseState === 'idle_chase') {
      attackCooldown = Math.max(0, attackCooldown - dt);

      if (dist > 0.05) {
        const targetYaw = Math.atan2(dx, dz);
        root.rotation.y = lerpAngle(root.rotation.y, targetYaw, 1 - Math.exp(-7.2 * dt));
      }

      // 巨狼靈敏快速奔跑逼近（速度 4.1 單位/秒）
      const moveSpeed = dist > 2.8 ? 4.1 : 0;
      if (moveSpeed > 0) {
        root.position.x += (dx / dist) * moveSpeed * dt;
        root.position.z += (dz / dist) * moveSpeed * dt;

        const runPhase = elapsed * 10.5;
        for (let i = 0; i < wp.legs.length; i++) {
          const leg = wp.legs[i];
          const swing = Math.sin(runPhase) * 0.56 * leg.phaseSign;
          leg.hip.rotation.x = swing;
          leg.knee.rotation.x = Math.max(-0.45, -swing * 0.55);
        }
        bodyRig.position.y = Math.abs(Math.sin(runPhase)) * 0.1;
        wp.torsoGroup.rotation.x = Math.cos(runPhase) * 0.05;
        wp.headPivot.rotation.x = -0.05 + Math.sin(runPhase) * 0.06;
        wp.tailPivot.rotation.y = Math.sin(elapsed * 7.5) * 0.24;
        wp.tailMidPivot.rotation.y = Math.sin(elapsed * 7.5 - 0.6) * 0.18;
      } else {
        for (let i = 0; i < wp.legs.length; i++) {
          const leg = wp.legs[i];
          leg.hip.rotation.x = THREE.MathUtils.lerp(leg.hip.rotation.x, 0, 10 * dt);
          leg.knee.rotation.x = THREE.MathUtils.lerp(leg.knee.rotation.x, 0, 10 * dt);
        }
        bodyRig.position.y = Math.sin(elapsed * 2.6) * 0.03;
        wp.torsoGroup.rotation.x = THREE.MathUtils.lerp(wp.torsoGroup.rotation.x, 0, 8 * dt);
        wp.headPivot.rotation.x = THREE.MathUtils.lerp(wp.headPivot.rotation.x, 0, 8 * dt);
        wp.tailPivot.rotation.y = Math.sin(elapsed * 3.0) * 0.16;
        wp.tailMidPivot.rotation.y = Math.sin(elapsed * 3.0 - 0.5) * 0.12;
      }

      // 依距離選擇第 1 關兩大預警招式：4~9 單位撲咬 / 近距離結晶震波
      if (attackCooldown <= 0) {
        if (dist >= 4.0 && dist <= 9.0) {
          beginAttackTelegraph('charge', playerPos);
        } else if (dist < 4.0) {
          const chosen: BossAttackType = swingPatternIndex % 3 === 2 ? 'charge' : 'slam';
          swingPatternIndex += 1;
          beginAttackTelegraph(chosen, playerPos);
        }
      }
    } else if (phaseState === 'telegraph') {
      stateTimer += dt;
      const progress = Math.min(1, stateTimer / Math.max(0.01, stateDuration));

      if (currentAttack === 'charge') {
        chargeFillRect.scale.set(1, progress, 1);
        chargeFillRect.position.z = (CHARGE_LENGTH * 0.5) * progress;

        // 低伏蓄力準備撲咬：壓低身體、背脊水晶亮度飆升
        bodyRig.position.y = THREE.MathUtils.lerp(0, -0.26, progress);
        wp.torsoGroup.rotation.x = THREE.MathUtils.lerp(0, 0.22, progress);
        wp.headPivot.rotation.x = THREE.MathUtils.lerp(0, -0.25, progress);
        for (let i = 0; i < wp.legs.length; i++) {
          const leg = wp.legs[i];
          leg.hip.rotation.x = leg.isFront ? -0.45 * progress : 0.42 * progress;
          leg.knee.rotation.x = 0.55 * progress;
        }
        wp.crystalMat.emissiveIntensity = 2.6 + progress * 4.4;
        wp.backLight.intensity = 2.4 + progress * 3.2;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = CHARGE_DASH_DURATION;
          chargeHitDealt = false;
          soundManager.playDodge();
        }
      } else if (currentAttack === 'slam') {
        slamFillCircle.scale.set(progress, progress, 1);

        // 仰頭蓄力震波
        bodyRig.position.y = THREE.MathUtils.lerp(0, 0.08, progress);
        wp.torsoGroup.rotation.x = THREE.MathUtils.lerp(0, -0.22, progress);
        wp.headPivot.rotation.x = THREE.MathUtils.lerp(0, -0.52, progress);
        for (let i = 0; i < wp.legs.length; i++) {
          const leg = wp.legs[i];
          if (leg.isFront) {
            leg.hip.rotation.x = THREE.MathUtils.lerp(0, -0.78, progress);
            leg.knee.rotation.x = THREE.MathUtils.lerp(0, 0.65, progress);
          }
        }
        wp.crystalMat.emissiveIntensity = 2.6 + progress * 4.2;
        wp.backLight.intensity = 2.4 + progress * 3.0;

        if (stateTimer >= stateDuration) {
          // 蓄力滿後重踏地面，圈內噴發青藍色結晶震波
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = 0.3;

          bodyRig.position.y = -0.14;
          wp.torsoGroup.rotation.x = 0.24;
          wp.headPivot.rotation.x = 0.22;
          for (let i = 0; i < wp.legs.length; i++) {
            const leg = wp.legs[i];
            if (leg.isFront) {
              leg.hip.rotation.x = 0.28;
              leg.knee.rotation.x = 0.1;
            }
          }

          spawnShockwave(lockedOriginX, lockedOriginZ, 0x38bdf8, SLAM_RADIUS * 1.08);
          spawnCrystalEruptionRing(lockedOriginX, lockedOriginZ, SLAM_RADIUS);
          spawnSparks(lockedOriginX, root.position.y + 0.35, lockedOriginZ, 0x38bdf8, 30, 8.8, 0.5);
          soundManager.playBossSlam();

          const distToCenter = Math.hypot(
            playerPos.x - lockedOriginX,
            playerPos.z - lockedOriginZ
          );
          if (
            !playerInvulnerable &&
            distToCenter <= SLAM_RADIUS &&
            playerPos.y - root.position.y < 1.25
          ) {
            playerDamaged += SLAM_DAMAGE;
            attackerPos = root.position.clone();
          }
        }
      }
    } else if (phaseState === 'execute') {
      stateTimer += dt;
      if (currentAttack === 'charge') {
        const dirX = Math.sin(lockedYaw);
        const dirZ = Math.cos(lockedYaw);
        root.position.x += dirX * CHARGE_DASH_SPEED * dt;
        root.position.z += dirZ * CHARGE_DASH_SPEED * dt;

        // 飛撲躍起姿態與殘影粒子
        const leapArc = Math.sin((stateTimer / Math.max(0.01, stateDuration)) * Math.PI);
        bodyRig.position.y = leapArc * 0.42;
        wp.torsoGroup.rotation.x = -0.16 + (stateTimer / Math.max(0.01, stateDuration)) * 0.32;
        for (let i = 0; i < wp.legs.length; i++) {
          const leg = wp.legs[i];
          leg.hip.rotation.x = leg.isFront ? -0.65 : 0.65;
          leg.knee.rotation.x = 0.2;
        }

        if (Math.random() < 0.75) {
          spawnSparks(
            root.position.x,
            root.position.y + 0.65,
            root.position.z,
            0x38bdf8,
            2,
            4.5,
            0.24
          );
        }

        const hitDist = Math.hypot(
          playerPos.x - root.position.x,
          playerPos.z - root.position.z
        );
        if (
          !chargeHitDealt &&
          !playerInvulnerable &&
          hitDist < 1.55 &&
          playerPos.y - root.position.y < 1.4
        ) {
          chargeHitDealt = true;
          playerDamaged += CHARGE_DAMAGE;
          attackerPos = root.position.clone();
          soundManager.playHit();
        }

        const maxChargeBound = resolveWorldCollision ? 23.5 : 16.4;
        if (Math.hypot(root.position.x - spawnX, root.position.z - spawnZ) > maxChargeBound) {
          stateTimer = stateDuration;
        }
      }

      if (stateTimer >= stateDuration) {
        phaseState = 'recover';
        stateTimer = 0;
        stateDuration = currentAttack === 'slam' ? 0.85 : 0.68;
      }
    } else if (phaseState === 'recover') {
      stateTimer += dt;
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, 0, 8 * dt);
      wp.torsoGroup.rotation.x = THREE.MathUtils.lerp(wp.torsoGroup.rotation.x, 0, 8 * dt);
      wp.headPivot.rotation.x = THREE.MathUtils.lerp(wp.headPivot.rotation.x, 0, 8 * dt);
      for (let i = 0; i < wp.legs.length; i++) {
        const leg = wp.legs[i];
        leg.hip.rotation.x = THREE.MathUtils.lerp(leg.hip.rotation.x, 0, 8 * dt);
        leg.knee.rotation.x = THREE.MathUtils.lerp(leg.knee.rotation.x, 0, 8 * dt);
      }

      if (stateTimer >= stateDuration) {
        phaseState = 'idle_chase';
        currentAttack = null;
        attackCooldown = 1.05;
      }
    } else if (phaseState === 'staggered') {
      staggerTimer -= dt;
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, -0.22, 10 * dt);
      wp.torsoGroup.rotation.x = THREE.MathUtils.lerp(wp.torsoGroup.rotation.x, 0.24, 10 * dt);
      wp.torsoGroup.rotation.z = Math.sin(elapsed * 26) * 0.05;
      wp.headPivot.rotation.x = THREE.MathUtils.lerp(wp.headPivot.rotation.x, 0.36, 10 * dt);
      for (let i = 0; i < wp.legs.length; i++) {
        const leg = wp.legs[i];
        leg.hip.rotation.x = THREE.MathUtils.lerp(leg.hip.rotation.x, 0.35, 10 * dt);
        leg.knee.rotation.x = THREE.MathUtils.lerp(leg.knee.rotation.x, -0.45, 10 * dt);
      }
      if (staggerTimer <= 0) {
        wp.torsoGroup.rotation.z = 0;
        poise = BOSS_MAX_POISE;
        phaseState = 'idle_chase';
        currentAttack = null;
        attackCooldown = 0.85;
      }
    }

    resolveBossCollisions();
    return { playerDamaged, attackerPos };
  }

  function updateWardenBehavior(
    dt: number,
    playerPos: THREE.Vector3,
    playerInvulnerable: boolean
  ): { playerDamaged: number; attackerPos: THREE.Vector3 | null } {
    if (!wardenParts) {
      return { playerDamaged: 0, attackerPos: null };
    }

    const wp = wardenParts;
    let playerDamaged = 0;
    let attackerPos: THREE.Vector3 | null = null;

    if (wp.eclipseCoreMesh) {
      wp.eclipseCoreMesh.rotation.y += dt * 1.8;
    }
    if (wp.coreOrbitRingA) {
      wp.coreOrbitRingA.rotation.z += dt * 1.4;
    }
    if (wp.coreOrbitRingB) {
      wp.coreOrbitRingB.rotation.y -= dt * 2.1;
    }
    const coreWave = Math.sin(elapsed * 3.5);
    wp.eclipseCoreMat.emissiveIntensity = wp.coreBaseIntensity + coreWave * 0.45;
    if (wp.axeEdgeCrystalMat) {
      wp.axeEdgeCrystalMat.emissiveIntensity = 1.85 + coreWave * 0.35;
    }
    if (wp.chestArmorMat && flashTimer <= 0) {
      wp.chestArmorMat.emissiveIntensity = 1.85 + coreWave * 0.4;
    }
    wp.coreLight.intensity = (isExecutioner ? 1.85 : 2.4) + coreWave * 0.35;

    for (let i = 0; i < wp.floatingPauldrons.length; i++) {
      wp.floatingPauldrons[i].position.y = 1.54 + Math.sin(elapsed * 2.4 + i * 1.2) * 0.055;
    }

    wp.headPivot.rotation.x = THREE.MathUtils.lerp(
      wp.headPivot.rotation.x,
      Math.sin(elapsed * 2.1) * 0.04,
      6 * dt
    );

    if (phaseState === 'dying') {
      deathTimer -= dt;
      const ratio = Math.max(0, deathTimer / 1.15);
      bodyRig.position.y = -(1 - ratio) * 1.1;
      wp.torsoPivot.rotation.x = (1 - ratio) * 0.65;
      root.scale.setScalar(0.35 + ratio * 0.65);

      if (deathTimer <= 0) {
        phaseState = 'dead';
        root.visible = false;
      }
      return { playerDamaged, attackerPos };
    }

    if (phaseState === 'dead') {
      return { playerDamaged, attackerPos };
    }

    const dx = playerPos.x - root.position.x;
    const dz = playerPos.z - root.position.z;
    const dist = Math.hypot(dx, dz);

    if (phaseState === 'idle_chase') {
      attackCooldown = Math.max(0, attackCooldown - dt);
      if (isExecutioner) {
        executionUltCooldown = Math.max(0, executionUltCooldown - dt);
      }

      if (dist > 0.05) {
        const targetYaw = Math.atan2(dx, dz);
        root.rotation.y = lerpAngle(root.rotation.y, targetYaw, 1 - Math.exp(-4.5 * dt));
      }

      const moveSpeed = dist > 3.6 ? 2.45 : 0;
      if (moveSpeed > 0) {
        root.position.x += (dx / dist) * moveSpeed * dt;
        root.position.z += (dz / dist) * moveSpeed * dt;
        const stepPhase = elapsed * 5.2;
        wp.legPivots[0].rotation.x = Math.sin(stepPhase) * 0.28;
        wp.legPivots[1].rotation.x = -Math.sin(stepPhase) * 0.28;
        bodyRig.position.y = Math.abs(Math.sin(stepPhase)) * 0.08;
      } else {
        wp.legPivots[0].rotation.x = THREE.MathUtils.lerp(wp.legPivots[0].rotation.x, 0, 8 * dt);
        wp.legPivots[1].rotation.x = THREE.MathUtils.lerp(wp.legPivots[1].rotation.x, 0, 8 * dt);
        bodyRig.position.y = Math.sin(elapsed * 2.0) * 0.03;
      }

      wp.torsoPivot.rotation.x = THREE.MathUtils.lerp(wp.torsoPivot.rotation.x, 0.05, 6 * dt);
      wp.torsoPivot.rotation.y = THREE.MathUtils.lerp(wp.torsoPivot.rotation.y, 0, 6 * dt);
      wp.armPivotR.rotation.set(
        THREE.MathUtils.lerp(wp.armPivotR.rotation.x, -0.35, 6 * dt),
        THREE.MathUtils.lerp(wp.armPivotR.rotation.y, 0, 6 * dt),
        THREE.MathUtils.lerp(wp.armPivotR.rotation.z, -0.18, 6 * dt)
      );
      wp.armPivotL.rotation.set(
        THREE.MathUtils.lerp(wp.armPivotL.rotation.x, -0.25, 6 * dt),
        THREE.MathUtils.lerp(wp.armPivotL.rotation.y, 0, 6 * dt),
        THREE.MathUtils.lerp(wp.armPivotL.rotation.z, 0.16, 6 * dt)
      );

      if (isExecutioner && !executionPhaseTriggered && hp <= BOSS_MAX_HP * EXECUTIONER_ULT_HP_THRESHOLD) {
        executionPhaseTriggered = true;
        beginAttackTelegraph('execution', playerPos);
      } else if (attackCooldown <= 0) {
        let chosen: BossAttackType;
        if (isExecutioner && executionUltCooldown <= 0 && dist <= 7.8) {
          chosen = 'execution';
        } else if (dist >= 7.2) {
          chosen = 'charge';
        } else if (dist <= 4.3) {
          chosen = swingPatternIndex % 2 === 0 ? 'slam' : 'cleave';
          swingPatternIndex += 1;
        } else {
          chosen = swingPatternIndex % 3 === 2 ? 'charge' : 'slam';
          swingPatternIndex += 1;
        }
        beginAttackTelegraph(chosen, playerPos);
      }
    } else if (phaseState === 'telegraph') {
      stateTimer += dt;
      const progress = Math.min(1, stateTimer / Math.max(0.01, stateDuration));

      if (currentAttack === 'execution') {
        if (activeExecutionUltTelegraph) {
          const fillScale = Math.max(0.01, progress);
          activeExecutionUltTelegraph.fillCircle.scale.set(fillScale, fillScale, 1);
          activeExecutionUltTelegraph.fillCircle.material.opacity = 0.36 + progress * 0.26;
          activeExecutionUltTelegraph.outerRing.material.opacity =
            0.78 + Math.sin(progress * Math.PI * 10) * 0.16;
          activeExecutionUltTelegraph.innerRuneRing.rotation.z += dt * (2.2 + progress * 4.5);
        }

        // 高舉猩紅雙刃處刑巨斧蓄力躍起姿勢
        bodyRig.position.y = Math.sin(progress * Math.PI * 0.5) * 0.34;
        wp.torsoPivot.rotation.x = THREE.MathUtils.lerp(0.05, -0.4, progress);
        wp.armPivotR.rotation.set(
          THREE.MathUtils.lerp(-0.35, -2.78, progress),
          THREE.MathUtils.lerp(0, 0.14, progress),
          THREE.MathUtils.lerp(-0.18, 0.22, progress)
        );
        wp.armPivotL.rotation.set(
          THREE.MathUtils.lerp(-0.25, -2.65, progress),
          THREE.MathUtils.lerp(0, -0.14, progress),
          THREE.MathUtils.lerp(0.16, -0.22, progress)
        );
        wp.eclipseCoreMat.emissiveIntensity = wp.coreBaseIntensity + progress * 3.8;
        if (wp.axeEdgeCrystalMat) {
          wp.axeEdgeCrystalMat.emissiveIntensity = 2.0 + progress * 3.6;
        }

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = 0.34;

          root.position.x = THREE.MathUtils.lerp(lockedOriginX, ultTargetX, 0.48);
          root.position.z = THREE.MathUtils.lerp(lockedOriginZ, ultTargetZ, 0.48);
          bodyRig.position.y = 0;
          wp.torsoPivot.rotation.x = 0.48;
          wp.armPivotR.rotation.set(0.08, 0, -0.12);
          wp.armPivotL.rotation.set(-0.04, 0, 0.12);

          spawnShockwave(ultTargetX, ultTargetZ, 0xff1e38, EXECUTIONER_ULT_RADIUS * 1.12);
          spawnShockwave(ultTargetX, ultTargetZ, 0xff8fa3, EXECUTIONER_ULT_RADIUS * 0.72);
          spawnSparks(
            ultTargetX,
            ultTargetY + 0.35,
            ultTargetZ,
            0xff2a3c,
            44,
            11.5,
            0.62
          );
          soundManager.playBossSlam();
          soundManager.playBossRoar();
          pendingCameraShake = { duration: 0.44, intensity: 0.52 };

          const distToTarget = Math.hypot(playerPos.x - ultTargetX, playerPos.z - ultTargetZ);
          if (
            !playerInvulnerable &&
            distToTarget <= EXECUTIONER_ULT_RADIUS &&
            playerPos.y - ultTargetY < 1.35
          ) {
            playerDamaged += EXECUTIONER_ULT_DAMAGE;
            attackerPos = new THREE.Vector3(ultTargetX, ultTargetY, ultTargetZ);
            pendingKnockbackSpeed = EXECUTIONER_ULT_KNOCKBACK;
          }
        }
      } else if (currentAttack === 'slam') {
        slamFillCircle.scale.set(progress, progress, 1);
        wp.torsoPivot.rotation.x = THREE.MathUtils.lerp(0.05, -0.26, progress);
        wp.armPivotR.rotation.x = THREE.MathUtils.lerp(-0.35, -2.55, progress);
        wp.armPivotR.rotation.z = THREE.MathUtils.lerp(-0.18, 0.25, progress);
        wp.armPivotL.rotation.x = THREE.MathUtils.lerp(-0.25, -2.45, progress);
        wp.armPivotL.rotation.z = THREE.MathUtils.lerp(0.16, -0.25, progress);
        wp.eclipseCoreMat.emissiveIntensity = 3.3 + progress * 3.5;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = 0.26;
          wp.torsoPivot.rotation.x = 0.34;
          wp.armPivotR.rotation.x = -0.05;
          wp.armPivotL.rotation.x = -0.15;

          const impactX = root.position.x + Math.sin(lockedYaw) * 1.4;
          const impactZ = root.position.z + Math.cos(lockedYaw) * 1.4;
          spawnShockwave(
            root.position.x,
            root.position.z,
            isExecutioner ? 0xff2a3c : 0xfbbf24,
            SLAM_RADIUS * 1.1
          );
          spawnSparks(
            impactX,
            root.position.y + 0.25,
            impactZ,
            isExecutioner ? 0xff4d6d : 0xf59e0b,
            32,
            9.5,
            0.55
          );
          soundManager.playBossSlam();

          const distToCenter = Math.hypot(
            playerPos.x - lockedOriginX,
            playerPos.z - lockedOriginZ
          );
          if (
            !playerInvulnerable &&
            distToCenter <= SLAM_RADIUS &&
            playerPos.y - root.position.y < 1.25
          ) {
            playerDamaged += SLAM_DAMAGE;
            attackerPos = root.position.clone();
          }
        }
      } else if (currentAttack === 'cleave') {
        cleaveFillSector.scale.set(progress, progress, 1);
        wp.torsoPivot.rotation.y = THREE.MathUtils.lerp(0, -0.78, progress);
        wp.armPivotR.rotation.set(
          THREE.MathUtils.lerp(-0.35, -1.15, progress),
          THREE.MathUtils.lerp(0, -0.95, progress),
          THREE.MathUtils.lerp(-0.18, -0.82, progress)
        );
        wp.eclipseCoreMat.emissiveIntensity = 3.3 + progress * 2.8;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = 0.22;

          wp.torsoPivot.rotation.y = 0.92;
          wp.armPivotR.rotation.set(-1.1, 1.15, -0.9);
          const sweepX = root.position.x + Math.sin(lockedYaw) * 2.4;
          const sweepZ = root.position.z + Math.cos(lockedYaw) * 2.4;
          spawnSparks(
            sweepX,
            root.position.y + 1.1,
            sweepZ,
            isExecutioner ? 0xff4d6d : 0xfcd34d,
            22,
            8.2,
            0.42
          );
          soundManager.playSlash(3);

          const pdx = playerPos.x - lockedOriginX;
          const pdz = playerPos.z - lockedOriginZ;
          const pDist = Math.hypot(pdx, pdz);
          const forwardX = Math.sin(lockedYaw);
          const forwardZ = Math.cos(lockedYaw);
          const dot = pDist > 0.01 ? (pdx * forwardX + pdz * forwardZ) / pDist : 1;

          if (
            !playerInvulnerable &&
            pDist <= CLEAVE_RADIUS &&
            dot >= Math.cos(CLEAVE_ARC_RAD * 0.5) &&
            playerPos.y - root.position.y < 1.3
          ) {
            playerDamaged += CLEAVE_DAMAGE;
            attackerPos = root.position.clone();
          }
        }
      } else if (currentAttack === 'charge') {
        chargeFillRect.scale.set(1, progress, 1);
        chargeFillRect.position.z = (CHARGE_LENGTH * 0.5) * progress;

        wp.torsoPivot.rotation.x = THREE.MathUtils.lerp(0.05, 0.32, progress);
        wp.armPivotR.rotation.set(-0.6, 0.2, -0.45);
        wp.armPivotL.rotation.set(-0.7, -0.2, 0.35);
        wp.eclipseCoreMat.emissiveIntensity = 3.5 + progress * 3.5;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = CHARGE_DASH_DURATION;
          chargeHitDealt = false;
          soundManager.playDodge();
        }
      }
    } else if (phaseState === 'execute') {
      stateTimer += dt;
      if (currentAttack === 'charge') {
        const dirX = Math.sin(lockedYaw);
        const dirZ = Math.cos(lockedYaw);
        root.position.x += dirX * CHARGE_DASH_SPEED * dt;
        root.position.z += dirZ * CHARGE_DASH_SPEED * dt;

        const runWave = elapsed * 14;
        wp.legPivots[0].rotation.x = Math.sin(runWave) * 0.45;
        wp.legPivots[1].rotation.x = -Math.sin(runWave) * 0.45;

        if (Math.random() < 0.65) {
          spawnSparks(
            root.position.x,
            root.position.y + 0.3,
            root.position.z,
            isExecutioner ? 0xff2a3c : 0xf59e0b,
            2,
            4.2,
            0.24
          );
        }

        const hitDist = Math.hypot(
          playerPos.x - root.position.x,
          playerPos.z - root.position.z
        );
        if (
          !chargeHitDealt &&
          !playerInvulnerable &&
          hitDist < 1.65 &&
          playerPos.y - root.position.y < 1.45
        ) {
          chargeHitDealt = true;
          playerDamaged += CHARGE_DAMAGE;
          attackerPos = root.position.clone();
          soundManager.playHit();
        }

        const maxChargeBound = resolveWorldCollision ? 23.5 : 16.4;
        if (Math.hypot(root.position.x - spawnX, root.position.z - spawnZ) > maxChargeBound) {
          stateTimer = stateDuration;
        }
      }

      if (stateTimer >= stateDuration) {
        phaseState = 'recover';
        stateTimer = 0;
        stateDuration = currentAttack === 'execution' ? 0.95 : currentAttack === 'slam' ? 0.95 : 0.72;
      }
    } else if (phaseState === 'recover') {
      stateTimer += dt;
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, 0, 8 * dt);
      wp.torsoPivot.rotation.x = THREE.MathUtils.lerp(wp.torsoPivot.rotation.x, 0.08, 6 * dt);
      wp.torsoPivot.rotation.y = THREE.MathUtils.lerp(wp.torsoPivot.rotation.y, 0, 6 * dt);
      wp.armPivotR.rotation.x = THREE.MathUtils.lerp(wp.armPivotR.rotation.x, -0.35, 6 * dt);
      wp.armPivotL.rotation.x = THREE.MathUtils.lerp(wp.armPivotL.rotation.x, -0.25, 6 * dt);
      wp.legPivots[0].rotation.x = THREE.MathUtils.lerp(wp.legPivots[0].rotation.x, 0, 8 * dt);
      wp.legPivots[1].rotation.x = THREE.MathUtils.lerp(wp.legPivots[1].rotation.x, 0, 8 * dt);

      if (stateTimer >= stateDuration) {
        phaseState = 'idle_chase';
        currentAttack = null;
        attackCooldown = 1.15;
      }
    } else if (phaseState === 'staggered') {
      staggerTimer -= dt;
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, -0.28, 10 * dt);
      wp.torsoPivot.rotation.x = THREE.MathUtils.lerp(wp.torsoPivot.rotation.x, 0.38, 10 * dt);
      wp.torsoPivot.rotation.y = Math.sin(elapsed * 24) * 0.05;
      wp.armPivotR.rotation.x = THREE.MathUtils.lerp(wp.armPivotR.rotation.x, 0.25, 8 * dt);
      wp.armPivotL.rotation.x = THREE.MathUtils.lerp(wp.armPivotL.rotation.x, 0.2, 8 * dt);
      if (staggerTimer <= 0) {
        poise = BOSS_MAX_POISE;
        phaseState = 'idle_chase';
        currentAttack = null;
        attackCooldown = 0.9;
      }
    }

    resolveBossCollisions();
    return { playerDamaged, attackerPos };
  }

  let bossActive = options.initiallyActive ?? true;
  const bossCoreLightBaseIntensity = isExecutioner ? 1.9 : 2.6;
  const bossBackLightBaseIntensity = 2.3;

  function setActive(nextActive: boolean): void {
    bossActive = nextActive;
    contactShadow.visible = nextActive;
    bodyRig.visible = nextActive;
    telegraphRoot.visible = nextActive;
    if (!nextActive) {
      clearExecutionTelegraph();
      slamTelegraphGroup.visible = false;
      cleaveTelegraphGroup.visible = false;
      chargeTelegraphGroup.visible = false;
      if (wardenParts) wardenParts.coreLight.intensity = 0;
      if (wolfParts) wolfParts.backLight.intensity = 0;
    } else {
      if (wardenParts) wardenParts.coreLight.intensity = bossCoreLightBaseIntensity;
      if (wolfParts) wolfParts.backLight.intensity = bossBackLightBaseIntensity;
      elapsed = 0;
      poise = BOSS_MAX_POISE;
      staggerTimer = 0;
      poiseRegenDelay = 0;
      phaseState = 'idle_chase';
      currentAttack = null;
      stateTimer = 0;
      attackCooldown = isDirewolf ? 1.15 : isExecutioner ? 1.25 : 1.4;
      hitAttackIds.clear();
    }
  }

  if (!bossActive) {
    setActive(false);
  }

  function update(
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    playerInvulnerable = false
  ): BossUpdateResult {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (!bossActive || dt <= 0) {
      return {
        didHitBoss: false,
        didHeavyHit: false,
        didCritHit: false,
        didUltHit: false,
        didUltFinaleHit: false,
        bossPoiseBroken: false,
        bossKilled: false,
        playerDamaged: 0,
        attackerPos: null,
        collectedShards: 0,
        hp,
        maxHp: BOSS_MAX_HP,
        poise,
        maxPoise: BOSS_MAX_POISE,
        staggered: phaseState === 'staggered',
        name: BOSS_NAME,
      };
    }

    elapsed += dt;
    pendingCameraShake = undefined;
    pendingKnockbackSpeed = undefined;

    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) {
        restoreMaterials();
      }
    }

    const hitRes = checkBossSwordHit(swordHitbox);
    if (phaseState !== 'staggered' && phaseState !== 'dying' && phaseState !== 'dead') {
      if (poiseRegenDelay > 0) {
        poiseRegenDelay = Math.max(0, poiseRegenDelay - dt);
      } else if (poise < BOSS_MAX_POISE) {
        poise = Math.min(BOSS_MAX_POISE, poise + 8 * dt);
      }
    }
    const combatRes = isDirewolf
      ? updateDirewolfBehavior(dt, playerPos, playerInvulnerable)
      : updateWardenBehavior(dt, playerPos, playerInvulnerable);

    const collectedShards = updateVfxAndLoot(dt, playerPos);

    return {
      didHitBoss: hitRes.didHit,
      didHeavyHit: hitRes.didHeavyHit,
      didCritHit: hitRes.didCritHit,
      didUltHit: hitRes.didUltHit,
      didUltFinaleHit: hitRes.didUltFinaleHit,
      bossPoiseBroken: hitRes.poiseBroken,
      bossKilled: hitRes.killed,
      playerDamaged: combatRes.playerDamaged,
      attackerPos: combatRes.attackerPos,
      knockbackSpeed: pendingKnockbackSpeed,
      cameraShake: pendingCameraShake,
      collectedShards,
      hp,
      maxHp: BOSS_MAX_HP,
      poise,
      maxPoise: BOSS_MAX_POISE,
      staggered: phaseState === 'staggered',
      name: BOSS_NAME,
    };
  }

  function getImminentAttackOrigin(playerPos: THREE.Vector3): THREE.Vector3 | null {
    if (phaseState === 'dying' || phaseState === 'dead') return null;

    const remaining = stateDuration - stateTimer;
    if (phaseState === 'telegraph' && remaining <= 0.28) {
      if (currentAttack === 'execution') {
        if (Math.hypot(playerPos.x - ultTargetX, playerPos.z - ultTargetZ) <= EXECUTIONER_ULT_RADIUS + 0.9) {
          return new THREE.Vector3(ultTargetX, ultTargetY, ultTargetZ);
        }
      } else if (currentAttack === 'slam') {
        if (Math.hypot(playerPos.x - lockedOriginX, playerPos.z - lockedOriginZ) <= SLAM_RADIUS + 0.9) {
          return root.position.clone();
        }
      } else if (currentAttack === 'cleave') {
        if (Math.hypot(playerPos.x - lockedOriginX, playerPos.z - lockedOriginZ) <= CLEAVE_RADIUS + 0.9) {
          return root.position.clone();
        }
      } else if (currentAttack === 'charge') {
        if (Math.hypot(playerPos.x - root.position.x, playerPos.z - root.position.z) <= 8.2) {
          return root.position.clone();
        }
      }
    } else if (phaseState === 'execute' && currentAttack === 'charge') {
      if (Math.hypot(playerPos.x - root.position.x, playerPos.z - root.position.z) <= 4.4) {
        return root.position.clone();
      }
    }

    return null;
  }

  function dispose(): void {
    clearExecutionTelegraph();

    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;
    sparks.length = 0;
    shockwaves.length = 0;
    crystalEruptions.length = 0;

    for (let i = 0; i < droppedShards.length; i++) {
      scene.remove(droppedShards[i].mesh);
    }
    droppedShards.length = 0;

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

    wardenParts?.coreLight.dispose();
    wolfParts?.backLight.dispose();
  }

  return {
    root,
    update,
    getState: () => ({
      hp,
      maxHp: BOSS_MAX_HP,
      poise,
      maxPoise: BOSS_MAX_POISE,
      staggered: phaseState === 'staggered',
      name: BOSS_NAME,
      alive: phaseState !== 'dead' && phaseState !== 'dying',
      dying: phaseState === 'dying',
      currentAttack,
    }),
    getImminentAttackOrigin,
    setObstacles: (obstacles: readonly BossObstacle[]) => {
      worldObstacles = obstacles;
    },
    setActive,
    dispose,
  };
}
