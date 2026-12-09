import * as THREE from 'three';
import { soundManager } from './sound';
import type { SwordHitbox } from './player';
import type { WeaponId } from './weapons';
import { spawnBreakPopup, spawnDamagePopup } from './combatPopups';
import {
  BOSS_ENRAGE_HP_THRESHOLDS,
  BOSS_GIANT_SCALE,
  BOSS_PART_BREAK_STAGGER_SEC,
  BOSS_SHATTER_DAMAGE_TAKEN_BONUS,
  computePartBreakBuildup,
  getBossBreakThresholds,
  HUNTING_MATERIALS,
  rollBossKillDrop,
  rollPartBreakDrops,
  type HuntingMaterialId,
  type MaterialDropEntry,
} from '../systems/bossHunt';

export type BossType = 'direwolf' | 'executioner' | 'warden';
export type BossAttackType =
  | 'slam'
  | 'cleave'
  | 'charge'
  | 'execution'
  | 'star_ring'
  | 'phantom_beam'
  | 'eclipse_nova';

export interface BossObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface BossOptions {
  /** 首領類型（預設 'warden'；第 1 關 'direwolf'、第 2 關 'executioner'、第 3 關蒼白聖女） */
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
  /** 最大生命值倍率（供《月蝕無盡試煉》各波與輪迴遞增使用，預設 1.0） */
  hpMultiplier?: number;
  /** 攻擊傷害倍率（供《月蝕無盡試煉》各波與輪迴遞增使用，預設 1.0） */
  damageMultiplier?: number;
  /** 自訂首領顯示名稱（例如加上輪迴波次標記） */
  titleOverride?: string;
  /** 是否為無盡首領連戰波次（影響部位破壞閾值與掉落稀有度） */
  isBossRushWave?: boolean;
}

export interface BossCombatContext {
  weaponId: WeaponId;
  partBreakSpeedMult?: number;
  staggerOrBackstabDamageMult?: number;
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
  collectedMaterials?: Partial<Record<HuntingMaterialId, number>>;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggered: boolean;
  shielded?: boolean;
  shieldBroken?: boolean;
  inCrystalResonance?: boolean;
  severGauge: number;
  severMax: number;
  shatterGauge: number;
  shatterMax: number;
  severBreaks: number;
  shatterBreaks: number;
  shatterVulnerable: boolean;
  enragePhase: number;
  alertMessage?: { text: string; duration?: number };
  name: string;
}

export interface BossStateSnapshot {
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggered: boolean;
  shielded?: boolean;
  severGauge: number;
  severMax: number;
  shatterGauge: number;
  shatterMax: number;
  severBreaks: number;
  shatterBreaks: number;
  shatterVulnerable: boolean;
  enragePhase: number;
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
    playerInvulnerable?: boolean,
    shardMagnetRadius?: number,
    combatContext?: BossCombatContext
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

interface BossDroppedMaterialOrb {
  group: THREE.Group;
  halo: THREE.Mesh;
  materialId: HuntingMaterialId;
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

// 第 3 關「月蝕織夢者・蒼白聖女（Pale Saintess）」數值
const SAINTESS_NAME = '月蝕織夢者・蒼白聖女';
const SAINTESS_MAX_HP = 760;
const SAINTESS_SHARD_DROP_COUNT = 85;

const SAINTESS_STAR_CHARGE_TIME = 1.45;
const SAINTESS_STAR_INNER_RADIUS = 4.2;
const SAINTESS_STAR_SAFE_OUTER = 7.8;
const SAINTESS_STAR_OUTER_RADIUS = 13.2;
const SAINTESS_STAR_DAMAGE = 28;

const SAINTESS_BEAM_CHARGE_TIME = 1.0;
const SAINTESS_BEAM_DURATION = 0.38;
const SAINTESS_BEAM_RECOVER_TIME = 1.15;
const SAINTESS_BEAM_LENGTH = 26.0;
const SAINTESS_BEAM_WIDTH = 2.5;
const SAINTESS_BEAM_DAMAGE = 30;

const SAINTESS_NOVA_CHARGE_TIME = 0.75;
const SAINTESS_NOVA_ORB_COUNT = 5;
const SAINTESS_NOVA_ORB_SPEED = 8.8;
const SAINTESS_NOVA_DAMAGE = 18;

const SAINTESS_SHIELD_HP_RATIO = 0.5;
const SAINTESS_SHIELD_BREAK_DURATION = 3.5;

// 保留非第 3 關共用的預設參數常數（供舊型態相容）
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
const DIREWOLF_SHARD_DROP_COUNT = 28;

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
const EXECUTIONER_SHARD_DROP_COUNT = 52;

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
 * - `'warden'`: 第 3 關「月蝕織夢者・蒼白聖女（Pale Saintess）」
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

  const hpMultiplier =
    typeof options.hpMultiplier === 'number' &&
    Number.isFinite(options.hpMultiplier) &&
    options.hpMultiplier > 0
      ? options.hpMultiplier
      : 1;
  const damageMultiplier =
    typeof options.damageMultiplier === 'number' &&
    Number.isFinite(options.damageMultiplier) &&
    options.damageMultiplier > 0
      ? options.damageMultiplier
      : 1;

  const isDirewolf = bossType === 'direwolf';
  const isExecutioner = bossType === 'executioner';
  const isSaintess = !isDirewolf && !isExecutioner;
  const BOSS_NAME =
    options.titleOverride ??
    (isDirewolf ? DIREWOLF_NAME : isExecutioner ? EXECUTIONER_NAME : SAINTESS_NAME);
  const baseMaxHp = isDirewolf
    ? DIREWOLF_MAX_HP
    : isExecutioner
      ? EXECUTIONER_MAX_HP
      : SAINTESS_MAX_HP;
  const BOSS_MAX_HP = Math.max(1, Math.round(baseMaxHp * hpMultiplier));
  const BOSS_MAX_POISE = isDirewolf ? 120 : isExecutioner ? 165 : 190;
  const BOSS_SHARD_DROP_COUNT = isDirewolf
    ? DIREWOLF_SHARD_DROP_COUNT
    : isExecutioner
      ? EXECUTIONER_SHARD_DROP_COUNT
      : SAINTESS_SHARD_DROP_COUNT;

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
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.082;
  if (isDirewolf) {
    contactShadow.scale.set(0.86 * BOSS_GIANT_SCALE, 1.38 * BOSS_GIANT_SCALE, 1);
  } else {
    contactShadow.scale.set(BOSS_GIANT_SCALE, BOSS_GIANT_SCALE, 1);
  }
  root.add(contactShadow);

  const bodyRig = new THREE.Group();
  bodyRig.scale.setScalar(BOSS_GIANT_SCALE);
  root.add(bodyRig);

  // =========================================================================
  // 1A. 若為「猩紅處刑者 (executioner)」：人形重甲關節引用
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
  // 1A-S. 若為第 3 關「月蝕織夢者・蒼白聖女 (Pale Saintess)」：漂浮法師與短披風／開衩短衣擺
  // =========================================================================
  let saintessParts: {
    paleClothMat: THREE.MeshStandardMaterial;
    indigoVestmentMat: THREE.MeshStandardMaterial;
    moonSilverMat: THREE.MeshStandardMaterial;
    runeGlowMat: THREE.MeshStandardMaterial;
    shieldShellMat: THREE.MeshBasicMaterial;
    shieldRingMat: THREE.MeshBasicMaterial;
    coreLight: THREE.PointLight;
    torsoPivot: THREE.Group;
    headPivot: THREE.Group;
    haloCrownGroup: THREE.Group;
    armPivotR: THREE.Group;
    armPivotL: THREE.Group;
    staffPivot: THREE.Group;
    staffStarCore: THREE.Mesh;
    legPivots: THREE.Group[];
    capePivot: THREE.Group;
    skirtFlaps: THREE.Mesh[];
    runeShardRing: THREE.Group;
    runeShards: THREE.Mesh[];
    shieldGroup: THREE.Group;
    shieldRingA: THREE.Mesh;
    shieldRingB: THREE.Mesh;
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

  if (isSaintess) {
    // 蒼白聖女（Pale Saintess）純程式碼 3D 幾何模型（修長懸浮月蝕法師，絕無拖地布料）
    const paleClothMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeff4fb,
        metalness: 0.08,
        roughness: 0.78,
        side: THREE.DoubleSide,
      })
    );
    const paleSkinMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        metalness: 0.04,
        roughness: 0.64,
      })
    );
    const indigoVestmentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e1b4b,
        metalness: 0.16,
        roughness: 0.68,
        emissive: 0x110e2e,
        emissiveIntensity: 0.22,
        side: THREE.DoubleSide,
      })
    );
    const moonSilverMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        metalness: 0.9,
        roughness: 0.2,
        emissive: 0x1e3a5f,
        emissiveIntensity: 0.25,
      })
    );
    const runeGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa5f3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 2.6,
        roughness: 0.14,
        metalness: 0.22,
      })
    );
    const violetOrbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe9d5ff,
        emissive: 0xa855f7,
        emissiveIntensity: 2.8,
        roughness: 0.12,
        metalness: 0.18,
      })
    );

    // 1) 懸浮雙腿（纖細銀甲脛鎧，完全露出於膝上開衩短衣擺下方）
    const legPivots: THREE.Group[] = [];
    const thighGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.085, 0.44, 8));
    const greaveGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.055, 0.5, 8));
    const sabatonGeo = trackGeo(new THREE.ConeGeometry(0.075, 0.26, 6));

    for (let side = -1; side <= 1; side += 2) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.18, 1.32, 0);

      const thigh = new THREE.Mesh(thighGeo, indigoVestmentMat);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      leg.add(thigh);

      const greave = new THREE.Mesh(greaveGeo, moonSilverMat);
      greave.position.y = -0.64;
      greave.castShadow = true;
      leg.add(greave);

      const sabaton = new THREE.Mesh(sabatonGeo, moonSilverMat);
      sabaton.rotation.x = Math.PI * 0.68;
      sabaton.position.set(0, -0.94, 0.08);
      sabaton.castShadow = true;
      leg.add(sabaton);

      bodyRig.add(leg);
      legPivots.push(leg);
    }

    // 2) 修長軀幹與後開衩短衣擺（下緣嚴格停在膝蓋上方，絕不拖地）
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 1.38, 0);
    bodyRig.add(torsoPivot);

    const waistCorset = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.2, 0.38, 10)),
      indigoVestmentMat
    );
    waistCorset.position.y = 0.2;
    waistCorset.castShadow = true;
    torsoPivot.add(waistCorset);

    const chestBodice = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.32, 0.24, 0.48, 10)),
      paleClothMat
    );
    chestBodice.position.y = 0.56;
    chestBodice.scale.set(1.06, 1, 0.84);
    chestBodice.castShadow = true;
    torsoPivot.add(chestBodice);

    const waistSash = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.235, 0.042, 8, 18)),
      moonSilverMat
    );
    waistSash.rotation.x = Math.PI / 2;
    waistSash.scale.set(1.06, 0.88, 1);
    waistSash.position.y = 0.08;
    torsoPivot.add(waistSash);

    const sternumSigil = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.095, 0)),
      runeGlowMat
    );
    sternumSigil.scale.set(0.85, 1.45, 0.55);
    sternumSigil.position.set(0, 0.62, 0.26);
    torsoPivot.add(sternumSigil);

    // 前側短版聖女徽帶（止於大腿中段 y_local = -0.34，距離地面 > 1.55m）
    const frontTabardShape = new THREE.Shape();
    frontTabardShape.moveTo(-0.11, 0);
    frontTabardShape.lineTo(0.11, 0);
    frontTabardShape.lineTo(0.14, -0.32);
    frontTabardShape.lineTo(0.0, -0.44);
    frontTabardShape.lineTo(-0.14, -0.32);
    frontTabardShape.closePath();

    const frontTabardGeo = trackGeo(
      new THREE.ExtrudeGeometry(frontTabardShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
      })
    );
    frontTabardGeo.translate(0, 0, -0.011);

    const frontTabard = new THREE.Mesh(frontTabardGeo, paleClothMat);
    frontTabard.position.set(0, 0.06, 0.22);
    frontTabard.rotation.x = -0.14;
    frontTabard.castShadow = true;
    torsoPivot.add(frontTabard);

    // 後開衩短衣擺（左右兩片斜張短尾擺，下緣止於膝上 y_local = -0.46，中心留出清楚開衩）
    const slitSkirtShape = new THREE.Shape();
    slitSkirtShape.moveTo(0.02, 0);
    slitSkirtShape.lineTo(0.24, 0.02);
    slitSkirtShape.lineTo(0.32, -0.36);
    slitSkirtShape.lineTo(0.14, -0.46);
    slitSkirtShape.lineTo(0.05, -0.26);
    slitSkirtShape.closePath();

    const slitSkirtGeo = trackGeo(
      new THREE.ExtrudeGeometry(slitSkirtShape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
      })
    );
    slitSkirtGeo.translate(0, 0, -0.012);

    const skirtFlaps: THREE.Mesh[] = [];
    for (let side = -1; side <= 1; side += 2) {
      const flap = new THREE.Mesh(slitSkirtGeo, indigoVestmentMat);
      flap.position.set(side * 0.04, 0.08, -0.18);
      flap.scale.x = side;
      flap.rotation.set(0.24, side * 0.28, side * -0.08);
      flap.castShadow = true;
      torsoPivot.add(flap);
      skirtFlaps.push(flap);

      const sidePanel = new THREE.Mesh(frontTabardGeo, paleClothMat);
      sidePanel.position.set(side * 0.22, 0.07, 0.02);
      sidePanel.scale.set(0.85, 0.88, 1);
      sidePanel.rotation.y = side * (Math.PI * 0.45);
      sidePanel.rotation.x = -0.18;
      sidePanel.castShadow = true;
      torsoPivot.add(sidePanel);
      skirtFlaps.push(sidePanel);
    }

    // 短版肩披風（僅包覆雙肩與上背，下緣止於腰帶上方 y_local = 0.22）
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 0.8, -0.04);
    torsoPivot.add(capePivot);

    const shoulderCollar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.34, 0.5, 0.26, 12, 1, true)),
      paleClothMat
    );
    shoulderCollar.position.y = -0.06;
    shoulderCollar.scale.set(1.16, 1, 0.88);
    shoulderCollar.castShadow = true;
    capePivot.add(shoulderCollar);

    const backCapeletShape = new THREE.Shape();
    backCapeletShape.moveTo(-0.34, 0);
    backCapeletShape.lineTo(0.34, 0);
    backCapeletShape.lineTo(0.46, -0.42);
    backCapeletShape.lineTo(0.18, -0.54);
    backCapeletShape.lineTo(0.0, -0.44);
    backCapeletShape.lineTo(-0.18, -0.54);
    backCapeletShape.lineTo(-0.46, -0.42);
    backCapeletShape.closePath();

    const backCapeletGeo = trackGeo(
      new THREE.ExtrudeGeometry(backCapeletShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
      })
    );
    backCapeletGeo.translate(0, 0, -0.011);

    const upperBackCape = new THREE.Mesh(backCapeletGeo, paleClothMat);
    upperBackCape.position.set(0, -0.02, -0.2);
    upperBackCape.rotation.x = 0.26;
    upperBackCape.castShadow = true;
    capePivot.add(upperBackCape);

    for (let side = -1; side <= 1; side += 2) {
      const shoulderPin = new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.075, 0)),
        moonSilverMat
      );
      shoulderPin.position.set(side * 0.34, -0.02, 0.16);
      capePivot.add(shoulderPin);
    }

    // 3) 蒼白聖女頭部、修女頭紗與「半月光環」
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.9, 0.02);
    torsoPivot.add(headPivot);

    const headSphere = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.22, 14, 12)),
      paleSkinMat
    );
    headSphere.position.y = 0.18;
    headSphere.scale.set(0.95, 1.08, 0.98);
    headSphere.castShadow = true;
    headPivot.add(headSphere);

    const veilHood = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.26, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65)),
      paleClothMat
    );
    veilHood.position.set(0, 0.2, -0.04);
    veilHood.rotation.x = -0.35;
    veilHood.castShadow = true;
    headPivot.add(veilHood);

    const veilNeckTrim = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.22, 0.29, 0.24, 12, 1, true, Math.PI * 0.32, Math.PI * 1.36)),
      indigoVestmentMat
    );
    veilNeckTrim.position.set(0, 0.02, -0.04);
    headPivot.add(veilNeckTrim);

    const eyeGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));
    for (let side = -1; side <= 1; side += 2) {
      const eye = new THREE.Mesh(eyeGeo, runeGlowMat);
      eye.scale.set(1.25, 0.55, 0.55);
      eye.position.set(side * 0.085, 0.18, 0.2);
      headPivot.add(eye);
    }

    // 頭頂與腦後懸浮「半月光環」
    const haloCrownGroup = new THREE.Group();
    haloCrownGroup.position.set(0, 0.44, -0.14);
    headPivot.add(haloCrownGroup);

    const crescentCrown = new THREE.Mesh(
      trackGeo(createCrescentReliefGeometry(0.48, 0.04)),
      moonSilverMat
    );
    crescentCrown.rotation.z = Math.PI * 0.5;
    haloCrownGroup.add(crescentCrown);

    const haloOuterRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.62, 0.024, 8, 36)),
      runeGlowMat
    );
    haloCrownGroup.add(haloOuterRing);

    const haloStarGem = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.095, 0)),
      violetOrbMat
    );
    haloStarGem.position.y = 0.08;
    haloCrownGroup.add(haloStarGem);

    // 4) 雙臂與「發光星月法杖」
    const sleeveUpperGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.075, 0.36, 8));
    const sleeveCuffGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.13, 0.34, 8));
    const handGeo = trackGeo(new THREE.SphereGeometry(0.07, 8, 8));

    const buildSaintessArm = (side: -1 | 1): THREE.Group => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.42, 0.68, 0.02);
      torsoPivot.add(armPivot);

      const upper = new THREE.Mesh(sleeveUpperGeo, paleClothMat);
      upper.position.y = -0.18;
      upper.castShadow = true;
      armPivot.add(upper);

      const forearm = new THREE.Mesh(sleeveCuffGeo, indigoVestmentMat);
      forearm.position.set(0, -0.48, 0.04);
      forearm.castShadow = true;
      armPivot.add(forearm);

      const hand = new THREE.Mesh(handGeo, paleSkinMat);
      hand.position.set(0, -0.68, 0.06);
      armPivot.add(hand);

      return armPivot;
    };

    const armPivotR = buildSaintessArm(-1);
    const armPivotL = buildSaintessArm(1);

    const staffPivot = new THREE.Group();
    staffPivot.position.set(0, -0.7, 0.08);
    staffPivot.rotation.set(Math.PI * 0.34, 0, -0.12);
    armPivotR.add(staffPivot);

    const staffShaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.03, 0.036, 2.52, 10)),
      moonSilverMat
    );
    staffShaft.position.y = 0.64;
    staffShaft.castShadow = true;
    staffPivot.add(staffShaft);

    const staffFinial = new THREE.Group();
    staffFinial.position.y = 1.96;
    staffPivot.add(staffFinial);

    const staffCrescent = new THREE.Mesh(
      trackGeo(createCrescentReliefGeometry(0.32, 0.042)),
      moonSilverMat
    );
    staffCrescent.rotation.z = -Math.PI * 0.25;
    staffFinial.add(staffCrescent);

    const staffStarCore = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.145, 0)),
      runeGlowMat
    );
    staffStarCore.position.set(0.06, 0.04, 0);
    staffFinial.add(staffStarCore);

    const staffHaloRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.38, 0.018, 6, 28)),
      violetOrbMat
    );
    staffHaloRing.rotation.x = Math.PI * 0.38;
    staffFinial.add(staffHaloRing);

    const coreLight = new THREE.PointLight(0x7dd3fc, 2.4, 9.5, 1.7);
    coreLight.position.set(0, 0.85, 0.75);
    torsoPivot.add(coreLight);

    // 5) 周圍緩慢旋轉的月光符文碎片（6 枚懸浮菱晶）
    const runeShardRing = new THREE.Group();
    runeShardRing.position.set(0, 0.38, 0);
    torsoPivot.add(runeShardRing);

    const runeShardGeo = trackGeo(createHexCrystalGeometry(0.075, 0.34));
    const runeShards: THREE.Mesh[] = [];
    const shardCount = 6;
    for (let i = 0; i < shardCount; i++) {
      const ang = (i / shardCount) * Math.PI * 2;
      const shard = new THREE.Mesh(runeShardGeo, i % 2 === 0 ? runeGlowMat : violetOrbMat);
      const orbitR = 1.18;
      shard.position.set(Math.cos(ang) * orbitR, (i % 2 === 0 ? 0.16 : -0.14), Math.sin(ang) * orbitR);
      shard.rotation.set(0.28, -ang, 0.22);
      runeShardRing.add(shard);
      runeShards.push(shard);
    }

    // 6) 二階段「月蝕無敵護盾」半透明球罩（開啟後才顯示）
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(0, 0.28, 0);
    shieldGroup.visible = false;
    torsoPivot.add(shieldGroup);

    const shieldShellMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const shieldShell = new THREE.Mesh(
      trackGeo(new THREE.IcosahedronGeometry(1.48, 1)),
      shieldShellMat
    );
    shieldShell.renderOrder = 4;
    shieldGroup.add(shieldShell);

    const shieldRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const shieldRingA = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.52, 0.032, 8, 42)),
      shieldRingMat
    );
    shieldRingA.rotation.x = Math.PI * 0.35;
    shieldGroup.add(shieldRingA);

    const shieldRingB = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.52, 0.026, 8, 42)),
      shieldRingMat
    );
    shieldRingB.rotation.y = Math.PI * 0.42;
    shieldGroup.add(shieldRingB);

    saintessParts = {
      paleClothMat,
      indigoVestmentMat,
      moonSilverMat,
      runeGlowMat,
      shieldShellMat,
      shieldRingMat,
      coreLight,
      torsoPivot,
      headPivot,
      haloCrownGroup,
      armPivotR,
      armPivotL,
      staffPivot,
      staffStarCore,
      legPivots,
      capePivot,
      skirtFlaps,
      runeShardRing,
      runeShards,
      shieldGroup,
      shieldRingA,
      shieldRingB,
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
  telegraphRoot.position.y = root.position.y + 0.095;

  const borderMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2e4c,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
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
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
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
  slamOuterRing.position.y = 0.035;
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
  cleaveOuterArc.position.y = 0.035;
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
      0.035,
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
    borderSide.position.set(side * (CHARGE_WIDTH * 0.5), 0.035, CHARGE_LENGTH * 0.5);
    chargeTelegraphGroup.add(borderSide);
  }
  const chargeFrontCap = new THREE.Mesh(chargeEndGeo, borderMat);
  chargeFrontCap.rotation.x = -Math.PI / 2;
  chargeFrontCap.position.set(0, 0.035, CHARGE_LENGTH);
  chargeTelegraphGroup.add(chargeFrontCap);

  const chargeBackCap = new THREE.Mesh(chargeEndGeo, borderMat);
  chargeBackCap.rotation.x = -Math.PI / 2;
  chargeBackCap.position.set(0, 0.035, 0);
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
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(EXECUTIONER_ULT_RADIUS - 0.22, EXECUTIONER_ULT_RADIUS, 64),
      outerRingMat
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.115;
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
    baseCircle.position.y = 0.095;
    group.add(baseCircle);

    const fillCircleMat = new THREE.MeshBasicMaterial({
      color: 0xff2a3c,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const fillCircle = new THREE.Mesh(
      new THREE.CircleGeometry(EXECUTIONER_ULT_RADIUS, 64),
      fillCircleMat
    );
    fillCircle.rotation.x = -Math.PI / 2;
    fillCircle.position.y = 0.135;
    fillCircle.scale.set(0.01, 0.01, 1);
    group.add(fillCircle);

    const innerRuneMat = new THREE.MeshBasicMaterial({
      color: 0xff6b7a,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const innerRuneRing = new THREE.Mesh(
      new THREE.RingGeometry(EXECUTIONER_ULT_RADIUS * 0.42, EXECUTIONER_ULT_RADIUS * 0.48, 8),
      innerRuneMat
    );
    innerRuneRing.rotation.x = -Math.PI / 2;
    innerRuneRing.position.y = 0.148;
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

  const silverBorderMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const safeRingGuideMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // --- 2E. 蒼白聖女專屬：星隕雙環預警、幻影直線射線預警與光束、月蝕新星扇形與追蹤光球、二階段共鳴晶石 ---
  const starRingTelegraphGroup = new THREE.Group();
  starRingTelegraphGroup.visible = false;
  telegraphRoot.add(starRingTelegraphGroup);

  const starInnerBorder = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SAINTESS_STAR_INNER_RADIUS - 0.16, SAINTESS_STAR_INNER_RADIUS, 64)),
    borderMat
  );
  starInnerBorder.rotation.x = -Math.PI / 2;
  starInnerBorder.position.y = 0.038;
  starRingTelegraphGroup.add(starInnerBorder);

  const starInnerBase = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(SAINTESS_STAR_INNER_RADIUS, 64)),
    baseDangerMat
  );
  starInnerBase.rotation.x = -Math.PI / 2;
  starRingTelegraphGroup.add(starInnerBase);

  const starInnerFill = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(SAINTESS_STAR_INNER_RADIUS, 64)),
    fillDangerMat
  );
  starInnerFill.rotation.x = -Math.PI / 2;
  starInnerFill.position.y = 0.025;
  starRingTelegraphGroup.add(starInnerFill);

  const starSafeGuideRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SAINTESS_STAR_INNER_RADIUS + 0.06, SAINTESS_STAR_SAFE_OUTER - 0.06, 64)),
    safeRingGuideMat
  );
  starSafeGuideRing.rotation.x = -Math.PI / 2;
  starSafeGuideRing.position.y = 0.01;
  starRingTelegraphGroup.add(starSafeGuideRing);

  const starOuterInnerBorder = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SAINTESS_STAR_SAFE_OUTER, SAINTESS_STAR_SAFE_OUTER + 0.16, 64)),
    silverBorderMat
  );
  starOuterInnerBorder.rotation.x = -Math.PI / 2;
  starOuterInnerBorder.position.y = 0.038;
  starRingTelegraphGroup.add(starOuterInnerBorder);

  const starOuterBaseRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SAINTESS_STAR_SAFE_OUTER, SAINTESS_STAR_OUTER_RADIUS, 64)),
    baseDangerMat
  );
  starOuterBaseRing.rotation.x = -Math.PI / 2;
  starRingTelegraphGroup.add(starOuterBaseRing);

  const starOuterFillMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const starOuterFillRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SAINTESS_STAR_SAFE_OUTER, SAINTESS_STAR_OUTER_RADIUS, 64)),
    starOuterFillMat
  );
  starOuterFillRing.rotation.x = -Math.PI / 2;
  starOuterFillRing.position.y = 0.025;
  starRingTelegraphGroup.add(starOuterFillRing);

  const starOuterSweepWave = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.93, 1.0, 64)),
    silverBorderMat
  );
  starOuterSweepWave.rotation.x = -Math.PI / 2;
  starOuterSweepWave.position.y = 0.052;
  starRingTelegraphGroup.add(starOuterSweepWave);

  const starOuterBorder = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(SAINTESS_STAR_OUTER_RADIUS - 0.18, SAINTESS_STAR_OUTER_RADIUS, 64)),
    borderMat
  );
  starOuterBorder.rotation.x = -Math.PI / 2;
  starOuterBorder.position.y = 0.038;
  starRingTelegraphGroup.add(starOuterBorder);

  // 幻影月光射線直線預警
  const beamTelegraphGroup = new THREE.Group();
  beamTelegraphGroup.visible = false;
  telegraphRoot.add(beamTelegraphGroup);

  const beamBaseRect = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(SAINTESS_BEAM_WIDTH, SAINTESS_BEAM_LENGTH)),
    baseDangerMat
  );
  beamBaseRect.rotation.x = -Math.PI / 2;
  beamBaseRect.position.set(0, 0, SAINTESS_BEAM_LENGTH * 0.5);
  beamTelegraphGroup.add(beamBaseRect);

  const beamFillRect = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(SAINTESS_BEAM_WIDTH, SAINTESS_BEAM_LENGTH)),
    fillDangerMat
  );
  beamFillRect.rotation.x = -Math.PI / 2;
  beamFillRect.position.set(0, 0.02, SAINTESS_BEAM_LENGTH * 0.5);
  beamTelegraphGroup.add(beamFillRect);

  const beamSideGeo = trackGeo(new THREE.PlaneGeometry(0.14, SAINTESS_BEAM_LENGTH));
  for (let side = -1; side <= 1; side += 2) {
    const bSide = new THREE.Mesh(beamSideGeo, silverBorderMat);
    bSide.rotation.x = -Math.PI / 2;
    bSide.position.set(side * (SAINTESS_BEAM_WIDTH * 0.5), 0.035, SAINTESS_BEAM_LENGTH * 0.5);
    beamTelegraphGroup.add(bSide);
  }
  const beamEndCap = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(SAINTESS_BEAM_WIDTH, 0.16)),
    borderMat
  );
  beamEndCap.rotation.x = -Math.PI / 2;
  beamEndCap.position.set(0, 0.035, SAINTESS_BEAM_LENGTH);
  beamTelegraphGroup.add(beamEndCap);

  // 幻影貫穿月光射線光束實體（預先配置並重複利用）
  const phantomBeamGroup = addObj(new THREE.Group());
  phantomBeamGroup.visible = false;
  const beamCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const beamAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const beamGroundMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const beamCoreMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.28, 0.28, SAINTESS_BEAM_LENGTH, 12)),
    beamCoreMat
  );
  beamCoreMesh.rotation.x = Math.PI / 2;
  beamCoreMesh.position.set(0, 1.15, SAINTESS_BEAM_LENGTH * 0.5);
  phantomBeamGroup.add(beamCoreMesh);

  const beamAuraMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.76, 0.76, SAINTESS_BEAM_LENGTH, 12)),
    beamAuraMat
  );
  beamAuraMesh.rotation.x = Math.PI / 2;
  beamAuraMesh.position.set(0, 1.15, SAINTESS_BEAM_LENGTH * 0.5);
  phantomBeamGroup.add(beamAuraMesh);

  const beamGroundStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(SAINTESS_BEAM_WIDTH * 0.85, SAINTESS_BEAM_LENGTH)),
    beamGroundMat
  );
  beamGroundStrip.rotation.x = -Math.PI / 2;
  beamGroundStrip.position.set(0, 0.125, SAINTESS_BEAM_LENGTH * 0.5);
  phantomBeamGroup.add(beamGroundStrip);

  // 月蝕新星扇形方向預警
  const novaTelegraphGroup = new THREE.Group();
  novaTelegraphGroup.visible = false;
  telegraphRoot.add(novaTelegraphGroup);

  const novaArcSpan = 1.24;
  const novaRadius = 6.0;
  const novaThetaStart = -Math.PI / 2 - novaArcSpan * 0.5;
  const novaSector = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(novaRadius, 32, novaThetaStart, novaArcSpan)),
    safeRingGuideMat
  );
  novaSector.rotation.x = -Math.PI / 2;
  novaTelegraphGroup.add(novaSector);

  const novaArcEdge = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(novaRadius - 0.14, novaRadius, 32, 1, novaThetaStart, novaArcSpan)),
    silverBorderMat
  );
  novaArcEdge.rotation.x = -Math.PI / 2;
  novaArcEdge.position.y = 0.025;
  novaTelegraphGroup.add(novaArcEdge);

  // 月蝕新星追蹤光球物件池
  interface SaintessNovaOrb {
    group: THREE.Group;
    coreMat: THREE.MeshBasicMaterial;
    haloMat: THREE.MeshBasicMaterial;
    active: boolean;
    x: number;
    y: number;
    z: number;
    dirX: number;
    dirZ: number;
    life: number;
    maxLife: number;
  }
  const novaOrbs: SaintessNovaOrb[] = [];
  if (isSaintess) {
    const orbCoreGeo = trackGeo(new THREE.SphereGeometry(0.26, 12, 10));
    const orbHaloGeo = trackGeo(new THREE.SphereGeometry(0.46, 10, 8));
    for (let i = 0; i < 8; i++) {
      const grp = addObj(new THREE.Group());
      grp.visible = false;
      const coreMat = trackMat(
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.96 })
      );
      const haloMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xa855f7,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      grp.add(new THREE.Mesh(orbCoreGeo, coreMat));
      grp.add(new THREE.Mesh(orbHaloGeo, haloMat));
      novaOrbs.push({
        group: grp,
        coreMat,
        haloMat,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        dirX: 0,
        dirZ: 1,
        life: 0,
        maxLife: 3.4,
      });
    }
  }

  // 二階段祭壇兩側「小型共鳴晶石」（血量 <= 50% 時升起）
  interface PhaseResonanceCrystal {
    group: THREE.Group;
    crystalMesh: THREE.Mesh;
    ringMesh: THREE.Mesh;
    groundRing: THREE.Mesh;
    crystalMat: THREE.MeshStandardMaterial;
    groundRingMat: THREE.MeshBasicMaterial;
    groundDiscMat: THREE.MeshBasicMaterial;
    x: number;
    y: number;
    z: number;
    alive: boolean;
    riseProgress: number;
    flashTimer: number;
    hitAttackIds: Set<number>;
    promptedIds: Set<number>;
  }
  const phaseCrystals: PhaseResonanceCrystal[] = [];
  if (isSaintess) {
    const cPlinthGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.82, 0.28, 6));
    const cShaftGeo = trackGeo(createHexCrystalGeometry(0.46, 1.48));
    const cOrbitGeo = trackGeo(new THREE.TorusGeometry(0.76, 0.042, 8, 24));
    const cGroundRingGeo = trackGeo(new THREE.RingGeometry(3.45, 3.85, 40));
    const cGroundDiscGeo = trackGeo(new THREE.CircleGeometry(3.45, 36));
    const cPlinthMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.55 })
    );
    const cOrbitMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.8,
        metalness: 0.7,
        roughness: 0.22,
      })
    );

    const crystalSpecs: ReadonlyArray<{ dx: number; dz: number }> = [
      { dx: -8.6, dz: 4.5 },
      { dx: 8.6, dz: 4.5 },
    ];
    for (let i = 0; i < crystalSpecs.length; i++) {
      const sp = crystalSpecs[i];
      const cx = spawnX + sp.dx;
      const cz = spawnZ + sp.dz;
      const cy = sampleGroundY(cx, cz);

      const grp = addObj(new THREE.Group());
      grp.position.set(cx, cy, cz);
      grp.visible = false;

      const plinth = new THREE.Mesh(cPlinthGeo, cPlinthMat);
      plinth.position.y = 0.14;
      grp.add(plinth);

      const crystalMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xbae6fd,
          emissive: 0x38bdf8,
          emissiveIntensity: 2.25,
          roughness: 0.16,
          metalness: 0.25,
          flatShading: true,
        })
      );
      const crystalMesh = new THREE.Mesh(cShaftGeo, crystalMat);
      crystalMesh.position.y = 0.45;
      grp.add(crystalMesh);

      const ringMesh = new THREE.Mesh(cOrbitGeo, cOrbitMat);
      ringMesh.rotation.x = Math.PI * 0.4;
      ringMesh.position.y = 1.25;
      grp.add(ringMesh);

      const groundRingMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      );
      const groundRing = new THREE.Mesh(cGroundRingGeo, groundRingMat);
      groundRing.rotation.x = -Math.PI / 2;
      groundRing.position.y = 0.12;
      grp.add(groundRing);

      const groundDiscMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      const groundDisc = new THREE.Mesh(cGroundDiscGeo, groundDiscMat);
      groundDisc.rotation.x = -Math.PI / 2;
      groundDisc.position.y = 0.095;
      grp.add(groundDisc);

      phaseCrystals.push({
        group: grp,
        crystalMesh,
        ringMesh,
        groundRing,
        crystalMat,
        groundRingMat,
        groundDiscMat,
        x: cx,
        y: cy,
        z: cz,
        alive: false,
        riseProgress: 0,
        flashTimer: 0,
        hitAttackIds: new Set<number>(),
        promptedIds: new Set<number>(),
      });
    }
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
      color: isDirewolf ? 0x7dd3fc : isExecutioner ? 0xfca5a5 : 0xdbeafe,
      emissive: isDirewolf ? 0x0ea5e9 : isExecutioner ? 0xff2a3c : 0x7dd3fc,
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
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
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
  const droppedMaterialOrbs: BossDroppedMaterialOrb[] = [];
  const sharedMaterialOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.26, 0));
  const sharedMaterialHaloGeo = trackGeo(new THREE.TorusGeometry(0.36, 0.036, 6, 20));
  const materialHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const materialOrbMats: Record<HuntingMaterialId, THREE.MeshStandardMaterial> = {
    eclipse_dragon_tail: trackMat(
      new THREE.MeshStandardMaterial({
        color: HUNTING_MATERIALS.eclipse_dragon_tail.colorHex,
        emissive: 0xf43f5e,
        emissiveIntensity: 3.1,
        roughness: 0.14,
        metalness: 0.25,
      })
    ),
    obsidian_broken_horn: trackMat(
      new THREE.MeshStandardMaterial({
        color: HUNTING_MATERIALS.obsidian_broken_horn.colorHex,
        emissive: 0xf97316,
        emissiveIntensity: 2.8,
        roughness: 0.16,
        metalness: 0.3,
      })
    ),
    starcore_carapace: trackMat(
      new THREE.MeshStandardMaterial({
        color: HUNTING_MATERIALS.starcore_carapace.colorHex,
        emissive: 0x38bdf8,
        emissiveIntensity: 3.0,
        roughness: 0.14,
        metalness: 0.25,
      })
    ),
    shattered_crystal_core: trackMat(
      new THREE.MeshStandardMaterial({
        color: HUNTING_MATERIALS.shattered_crystal_core.colorHex,
        emissive: 0xa855f7,
        emissiveIntensity: 2.9,
        roughness: 0.14,
        metalness: 0.25,
      })
    ),
  };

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
    sw.mesh.position.set(x, sampleGroundY(x, z) + 0.11, z);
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

  function spawnMaterialOrbs(
    x: number,
    z: number,
    entries: readonly MaterialDropEntry[]
  ): void {
    const baseY = sampleGroundY(x, z);
    let totalIndex = 0;
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      const mat = materialOrbMats[entry.materialId];
      for (let c = 0; c < entry.count; c++) {
        const group = new THREE.Group();
        const core = new THREE.Mesh(sharedMaterialOrbGeo, mat);
        core.scale.set(0.95, 1.35, 0.95);
        group.add(core);

        const halo = new THREE.Mesh(sharedMaterialHaloGeo, materialHaloMat);
        halo.rotation.x = Math.PI * 0.42;
        group.add(halo);

        group.position.set(x, baseY + 1.45, z);
        scene.add(group);

        const angle = totalIndex * 2.15 + Math.random() * 0.7;
        const outSpeed = 4.0 + Math.random() * 3.2;
        droppedMaterialOrbs.push({
          group,
          halo,
          materialId: entry.materialId,
          vx: Math.cos(angle) * outSpeed,
          vy: 5.8 + Math.random() * 3.0,
          vz: Math.sin(angle) * outSpeed,
          phase: Math.random() * Math.PI * 2,
          grounded: false,
          magnetized: false,
          pullSpeed: 7.4,
        });
        totalIndex += 1;
      }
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

  const isBossRushBoss = Boolean(options.isBossRushWave);
  const initialBreakThresholds = getBossBreakThresholds(BOSS_MAX_HP, isBossRushBoss);
  let severMax = initialBreakThresholds.severMax;
  let shatterMax = initialBreakThresholds.shatterMax;
  let severGauge = 0;
  let shatterGauge = 0;
  let severBreaks = 0;
  let shatterBreaks = 0;
  let shatterVulnerable = false;
  let enragePhase = 0;
  let pendingEnrageBurst = false;
  let currentAttackScale = 1.0;

  let saintessPhase2Triggered = false;
  let saintessShieldActive = false;
  let saintessShieldBrokenThisFrame = false;
  let saintessAlertCooldown = 0;
  let pendingAlertMessage: { text: string; duration?: number } | undefined;
  let beamHitDealt = false;
  let beamOriginX = spawnX;
  let beamOriginZ = spawnZ;
  let beamEndX = spawnX;
  let beamEndZ = spawnZ;

  function checkAndTriggerEnrage(): void {
    if (hp <= 0 || phaseState === 'dying' || phaseState === 'dead') return;
    const hpRatio = hp / Math.max(1, BOSS_MAX_HP);
    let targetPhase = enragePhase;
    if (hpRatio <= BOSS_ENRAGE_HP_THRESHOLDS[1] && enragePhase < 2) {
      targetPhase = 2;
    } else if (hpRatio <= BOSS_ENRAGE_HP_THRESHOLDS[0] && enragePhase < 1) {
      targetPhase = 1;
    }
    if (targetPhase <= enragePhase) return;
    enragePhase = targetPhase;
    pendingEnrageBurst = true;
    const bx = root.position.x;
    const bz = root.position.z;
    spawnShockwave(bx, bz, 0xff1e38, 6.2);
    spawnShockwave(bx, bz, 0xfb7185, 3.8);
    spawnSparks(bx, root.position.y + 1.8, bz, 0xff2a3c, 32, 9.8, 0.56);
    soundManager.playBossRoar();
    pendingCameraShake = { duration: 0.36, intensity: 0.46 };
    pendingAlertMessage = {
      text:
        enragePhase >= 2
          ? '🔥 巨獸陷入終極月蝕狂暴！狂暴範圍重擊來襲！'
          : '🔥 巨獸進入月蝕狂暴！攻擊頻率與範圍大幅提升！',
      duration: 2800,
    };
  }

  if (options.initiallyActive !== false) {
    if (isSaintess) {
      soundManager.playSaintessChant();
    } else {
      soundManager.playBossRoar();
    }
  }

  function clearSaintessOrbs(): void {
    for (let i = 0; i < novaOrbs.length; i++) {
      novaOrbs[i].active = false;
      novaOrbs[i].group.visible = false;
    }
  }

  function hideAllTelegraphs(): void {
    slamTelegraphGroup.visible = false;
    slamTelegraphGroup.scale.set(1, 1, 1);
    cleaveTelegraphGroup.visible = false;
    cleaveTelegraphGroup.scale.set(1, 1, 1);
    chargeTelegraphGroup.visible = false;
    chargeTelegraphGroup.scale.set(1, 1, 1);
    starRingTelegraphGroup.visible = false;
    beamTelegraphGroup.visible = false;
    novaTelegraphGroup.visible = false;
    phantomBeamGroup.visible = false;
    clearExecutionTelegraph();
  }

  function resolveBossCollisions(): void {
    const bossRadius = (isDirewolf ? 1.15 : isExecutioner ? 1.25 : 1.05) * 1.25;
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
    telegraphRoot.position.y = root.position.y + 0.095;
  }

  function activateSaintessPhase2(): void {
    if (!isSaintess || saintessPhase2Triggered) return;
    saintessPhase2Triggered = true;
    saintessShieldActive = true;
    if (saintessParts) {
      saintessParts.shieldGroup.visible = true;
    }
    for (let i = 0; i < phaseCrystals.length; i++) {
      const pc = phaseCrystals[i];
      pc.alive = true;
      pc.riseProgress = 0;
      pc.flashTimer = 0;
      pc.hitAttackIds.clear();
      pc.promptedIds.clear();
      pc.group.visible = true;
      pc.crystalMesh.position.y = -0.8;
    }
    spawnShockwave(root.position.x, root.position.z, 0x7dd3fc, 5.2);
    spawnSparks(root.position.x, root.position.y + 1.6, root.position.z, 0x38bdf8, 28, 8.2, 0.52);
    soundManager.playSaintessChant();
    pendingCameraShake = { duration: 0.28, intensity: 0.34 };
    pendingAlertMessage = {
      text: '🛡️ 蒼白聖女展開月蝕護盾！擊碎祭壇兩側共鳴晶石破除護盾！',
      duration: 3200,
    };
  }

  function beginAttackTelegraph(type: BossAttackType, playerPos: THREE.Vector3): void {
    telegraphRoot.position.y = root.position.y + 0.095;
    currentAttack = type;
    phaseState = 'telegraph';
    stateTimer = 0;

    if (isSaintess && type === 'phantom_beam') {
      // 瞬移至祭壇邊緣再鎖定玩家發射射線
      const awayX = root.position.x - playerPos.x;
      const awayZ = root.position.z - playerPos.z;
      const baseAngle =
        Math.hypot(awayX, awayZ) > 0.2
          ? Math.atan2(awayX, awayZ)
          : Math.random() * Math.PI * 2;
      const jitter = (Math.random() - 0.5) * 1.45;
      const blinkAngle = baseAngle + jitter;
      const blinkRadius = 11.2;
      const oldX = root.position.x;
      const oldZ = root.position.z;
      spawnSparks(oldX, root.position.y + 1.4, oldZ, 0x7dd3fc, 16, 6.2, 0.36);

      root.position.x = spawnX + Math.sin(blinkAngle) * blinkRadius;
      root.position.z = spawnZ + Math.cos(blinkAngle) * blinkRadius;
      resolveBossCollisions();
      spawnShockwave(root.position.x, root.position.z, 0xa855f7, 2.8);
      spawnSparks(root.position.x, root.position.y + 1.4, root.position.z, 0xe0f2fe, 18, 6.5, 0.38);
      soundManager.playDodge();
    }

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
    const isEnraged = enragePhase > 0;
    const speedFactor = enragePhase >= 2 ? 0.8 : enragePhase === 1 ? 0.88 : 1.0;
    currentAttackScale =
      isEnraged && (type === 'slam' || type === 'charge' || type === 'cleave')
        ? enragePhase >= 2
          ? 1.28
          : 1.2
        : 1.0;

    if (type === 'star_ring') {
      stateDuration = SAINTESS_STAR_CHARGE_TIME * speedFactor;
      starRingTelegraphGroup.visible = true;
      starRingTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      starInnerFill.scale.set(0.01, 0.01, 1);
      starOuterSweepWave.scale.set(SAINTESS_STAR_SAFE_OUTER, SAINTESS_STAR_SAFE_OUTER, 1);
      starOuterFillMat.opacity = 0.2;
      soundManager.playSaintessChant();
    } else if (type === 'phantom_beam') {
      stateDuration = SAINTESS_BEAM_CHARGE_TIME * speedFactor;
      beamHitDealt = false;
      beamOriginX = lockedOriginX;
      beamOriginZ = lockedOriginZ;
      beamEndX = beamOriginX + Math.sin(lockedYaw) * SAINTESS_BEAM_LENGTH;
      beamEndZ = beamOriginZ + Math.cos(lockedYaw) * SAINTESS_BEAM_LENGTH;
      beamTelegraphGroup.visible = true;
      beamTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      beamTelegraphGroup.rotation.y = lockedYaw;
      beamFillRect.scale.set(1, 0.01, 1);
      beamFillRect.position.z = 0.01;
      soundManager.playSaintessChant();
    } else if (type === 'eclipse_nova') {
      stateDuration = SAINTESS_NOVA_CHARGE_TIME * speedFactor;
      novaTelegraphGroup.visible = true;
      novaTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      novaTelegraphGroup.rotation.y = lockedYaw;
      soundManager.playMagicCast();
    } else if (type === 'slam') {
      stateDuration = SLAM_CHARGE_TIME * speedFactor;
      slamTelegraphGroup.visible = true;
      slamTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      slamTelegraphGroup.scale.set(currentAttackScale, 1, currentAttackScale);
      slamFillCircle.scale.set(0.01, 0.01, 1);
      if (isDirewolf || isEnraged) {
        soundManager.playBossRoar();
      }
    } else if (type === 'cleave') {
      stateDuration = CLEAVE_CHARGE_TIME * speedFactor;
      cleaveTelegraphGroup.visible = true;
      cleaveTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      cleaveTelegraphGroup.rotation.y = lockedYaw;
      cleaveTelegraphGroup.scale.set(currentAttackScale, 1, currentAttackScale);
      cleaveFillSector.scale.set(0.01, 0.01, 1);
    } else if (type === 'execution') {
      stateDuration = EXECUTIONER_ULT_CHARGE_TIME * speedFactor;
      executionUltCooldown = EXECUTIONER_ULT_COOLDOWN * speedFactor;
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
      stateDuration = CHARGE_CHARGE_TIME * speedFactor;
      chargeHitDealt = false;
      chargeTelegraphGroup.visible = true;
      chargeTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      chargeTelegraphGroup.rotation.y = lockedYaw;
      chargeTelegraphGroup.scale.set(isEnraged ? 1.2 : 1, 1, currentAttackScale);
      chargeFillRect.scale.set(1, 0.01, 1);
      chargeFillRect.position.z = 0.01;
      soundManager.playBossRoar();
    }
  }

  function applyFlashWhite(): void {
    flashTimer = 0.11;
    if (saintessParts) {
      saintessParts.paleClothMat.emissive.setHex(0xffffff);
      saintessParts.paleClothMat.emissiveIntensity = 1.65;
      saintessParts.indigoVestmentMat.emissive.setHex(0xffffff);
      saintessParts.indigoVestmentMat.emissiveIntensity = 1.6;
      saintessParts.moonSilverMat.emissive.setHex(0xffffff);
      saintessParts.moonSilverMat.emissiveIntensity = 1.9;
    }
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
    if (saintessParts) {
      saintessParts.paleClothMat.emissive.setHex(0x000000);
      saintessParts.paleClothMat.emissiveIntensity = 0;
      saintessParts.indigoVestmentMat.emissive.setHex(0x110e2e);
      saintessParts.indigoVestmentMat.emissiveIntensity = 0.22;
      saintessParts.moonSilverMat.emissive.setHex(0x1e3a5f);
      saintessParts.moonSilverMat.emissiveIntensity = 0.25;
    }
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

  function checkPhaseCrystalsHit(
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[]
  ): { inCrystalResonance: boolean; poiseBrokenFromShield: boolean } {
    if (!isSaintess || !saintessShieldActive) {
      return { inCrystalResonance: false, poiseBrokenFromShield: false };
    }

    const hitboxes: readonly SwordHitbox[] = Array.isArray(swordHitbox)
      ? swordHitbox
      : [swordHitbox];

    let inCrystalResonance = false;
    let aliveCount = 0;

    for (let i = 0; i < phaseCrystals.length; i++) {
      const pc = phaseCrystals[i];
      if (!pc.alive) continue;
      aliveCount += 1;

      const playerDist = Math.hypot(playerPos.x - pc.x, playerPos.z - pc.z);
      if (playerDist <= 4.1 && Math.abs(playerPos.y - pc.y) < 2.4) {
        inCrystalResonance = true;
      }

      for (let h = 0; h < hitboxes.length; h++) {
        const hb = hitboxes[h];
        if (!hb.active) continue;

        const dx = pc.x - hb.origin.x;
        const dz = pc.z - hb.origin.z;
        const dist = Math.hypot(dx, dz);
        const bladeDist = distanceToSegmentXZ(
          pc.x,
          pc.z,
          hb.bladeBase.x,
          hb.bladeBase.z,
          hb.bladeTip.x,
          hb.bladeTip.z
        );
        const dot = dist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / dist : 1;
        const hitByArc =
          hb.reach > 0 && dist < hb.reach + 1.45 && (hb.isRadial ? true : dot > -0.35);
        const hitByBlade = bladeDist < hb.radius + 1.45;
        if (!hitByArc && !hitByBlade) continue;

        const isResonanceStrike =
          Boolean(hb.isResonanceWave) ||
          Boolean(hb.isHeavyOrUlt) ||
          Boolean(hb.isUlt) ||
          Boolean(hb.isRadial) ||
          playerDist <= 4.3 ||
          dist <= 4.3;

        if (isResonanceStrike) {
          if (pc.hitAttackIds.has(hb.attackId)) continue;
          pc.hitAttackIds.add(hb.attackId);
          pc.alive = false;
          pc.group.visible = false;
          aliveCount -= 1;
          hb.onHit?.(pc.x, pc.z);
          spawnShockwave(pc.x, pc.z, 0x7dd3fc, 4.4);
          spawnSparks(pc.x, pc.y + 1.2, pc.z, 0x38bdf8, 26, 8.5, 0.52);
          soundManager.playShieldBreak();
          pendingCameraShake = { duration: 0.2, intensity: 0.28 };
          break;
        } else if (!pc.promptedIds.has(hb.attackId)) {
          pc.promptedIds.add(hb.attackId);
          pc.flashTimer = 0.22;
          soundManager.playHit();
          if (saintessAlertCooldown <= 0) {
            saintessAlertCooldown = 1.8;
            pendingAlertMessage = {
              text: '✨ 踏入晶石旁月光環或施放共鳴光波／重擊即可擊碎晶石！',
              duration: 2100,
            };
          }
        }
      }
    }

    if (aliveCount === 1 && pendingCameraShake && !saintessShieldBrokenThisFrame) {
      pendingAlertMessage = {
        text: '💎 共鳴晶石碎裂 (1/2)！擊碎另一側晶石破除護盾！',
        duration: 2400,
      };
    }

    if (aliveCount <= 0 && saintessShieldActive) {
      saintessShieldActive = false;
      saintessShieldBrokenThisFrame = true;
      if (saintessParts) {
        saintessParts.shieldGroup.visible = false;
      }
      clearSaintessOrbs();
      hideAllTelegraphs();
      phaseState = 'staggered';
      currentAttack = null;
      poise = 0;
      staggerTimer = SAINTESS_SHIELD_BREAK_DURATION;
      const bx = root.position.x;
      const bz = root.position.z;
      const hitY = root.position.y + 2.35;
      spawnBreakPopup(bx, hitY + 0.35, bz);
      spawnShockwave(bx, bz, 0x7dd3fc, 6.2);
      spawnShockwave(bx, bz, 0xfde047, 4.2);
      spawnSparks(bx, root.position.y + 1.5, bz, 0xe0f2fe, 38, 10.5, 0.68);
      soundManager.playShieldBreak();
      pendingCameraShake = { duration: 0.34, intensity: 0.44 };
      pendingAlertMessage = {
        text: '💥 月蝕護盾破除！聖女進入 3.5 秒破防虛弱（暴擊與無雙傷害大幅提升）',
        duration: 2800,
      };
      return { inCrystalResonance: false, poiseBrokenFromShield: true };
    }

    return { inCrystalResonance, poiseBrokenFromShield: false };
  }

  function checkBossSwordHit(
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    combatContext?: BossCombatContext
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
    const activeWeaponId: WeaponId = combatContext?.weaponId ?? 'greatsword';
    const partBreakSpeedMult = combatContext?.partBreakSpeedMult ?? 1.0;
    const staggerOrBackstabMult = combatContext?.staggerOrBackstabDamageMult ?? 1.0;
    const bossFwdX = Math.sin(root.rotation.y);
    const bossFwdZ = Math.cos(root.rotation.y);
    const highTierBoss = !isDirewolf || isBossRushBoss;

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
        hb.reach > 0 && dist < hb.reach + 1.3 && (hb.isRadial ? true : dot > -0.25);
      const hitByBlade =
        bladeDist < hb.radius + (isDirewolf ? 1.52 : isExecutioner ? 1.62 : 1.48);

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

      // 若蒼白聖女處於二階段無敵月蝕護盾期間，反彈攻擊並引導擊碎晶石
      if (isSaintess && saintessShieldActive) {
        spawnSparks(
          bx - (dist > 0.01 ? (dx / dist) * 0.9 : 0),
          root.position.y + 2.0,
          bz - (dist > 0.01 ? (dz / dist) * 0.9 : 0),
          0x7dd3fc,
          10,
          5.8,
          0.28
        );
        soundManager.playHit();
        if (saintessAlertCooldown <= 0) {
          saintessAlertCooldown = 2.0;
          pendingAlertMessage = {
            text: '🛡️ 月蝕護盾無敵中！先擊碎祭壇兩側「小型共鳴晶石」！',
            duration: 2200,
          };
        }
        continue;
      }

      const staggerMult =
        phaseState === 'staggered'
          ? isSaintess
            ? hb.isCrit || hb.isUlt
              ? 1.85
              : 1.45
            : 1.25
          : 1;
      const shatterMult = shatterVulnerable ? 1 + BOSS_SHATTER_DAMAGE_TAKEN_BONUS : 1;
      const backstabDot = dist > 0.01 ? (-dx * bossFwdX + -dz * bossFwdZ) / dist : 1;
      const resonanceMult =
        staggerOrBackstabMult > 1 && (phaseState === 'staggered' || backstabDot < -0.25)
          ? staggerOrBackstabMult
          : 1;
      const dealtDamage = Math.round(hb.damage * staggerMult * shatterMult * resonanceMult);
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

      const hitY = root.position.y + (isDirewolf ? 2.4 : isExecutioner ? 2.85 : 2.95);
      spawnDamagePopup(
        bx,
        hitY,
        bz,
        dealtDamage,
        hb.isCrit ? 'crit' : hb.isUlt ? 'ult' : 'normal'
      );

      // 雙向部位破壞累積：斬斷 / 粉碎
      const breakDelta = computePartBreakBuildup({
        weaponId: activeWeaponId,
        damage: dealtDamage,
        isHeavyOrUlt: Boolean(hb.isHeavyOrUlt),
        partBreakSpeedMult,
      });
      severGauge += breakDelta.severDelta;
      shatterGauge += breakDelta.shatterDelta;

      if (hp > 0) {
        checkAndTriggerEnrage();
      }

      if (hp > 0 && isSaintess && !saintessPhase2Triggered && hp <= BOSS_MAX_HP * SAINTESS_SHIELD_HP_RATIO) {
        activateSaintessPhase2();
      }

      if (hp > 0 && severGauge >= severMax) {
        severGauge = 0;
        severBreaks += 1;
        severMax = Math.round(severMax * 1.45);
        phaseState = 'staggered';
        currentAttack = null;
        staggerTimer = Math.max(staggerTimer, BOSS_PART_BREAK_STAGGER_SEC);
        hideAllTelegraphs();
        poiseBroken = true;
        soundManager.playGuardBreak();
        spawnBreakPopup(bx, hitY + 0.45, bz, '⚔️ 部位切斷！');
        spawnShockwave(bx, bz, 0xf43f5e, 4.8);
        spawnSparks(bx, root.position.y + 1.9, bz, 0xfb7185, 28, 9.2, 0.52);
        pendingCameraShake = { duration: 0.3, intensity: 0.42 };
        pendingAlertMessage = {
          text: '⚔️ 部位切斷！巨獸硬直 1.5 秒並掉落斬斷素材！',
          duration: 2400,
        };
        spawnMaterialOrbs(bx, bz, rollPartBreakDrops('sever', highTierBoss));
      } else if (hp > 0 && shatterGauge >= shatterMax) {
        shatterGauge = 0;
        shatterBreaks += 1;
        shatterMax = Math.round(shatterMax * 1.45);
        shatterVulnerable = true;
        phaseState = 'staggered';
        currentAttack = null;
        staggerTimer = Math.max(staggerTimer, BOSS_PART_BREAK_STAGGER_SEC);
        hideAllTelegraphs();
        poiseBroken = true;
        soundManager.playShieldBreak();
        spawnBreakPopup(bx, hitY + 0.45, bz, '💥 甲殼粉碎！');
        spawnShockwave(bx, bz, 0x38bdf8, 5.0);
        spawnSparks(bx, root.position.y + 1.9, bz, 0x7dd3fc, 28, 9.2, 0.52);
        pendingCameraShake = { duration: 0.34, intensity: 0.45 };
        pendingAlertMessage = {
          text: '💥 甲殼粉碎！巨獸全傷害永久 +15% 並掉落粉碎素材！',
          duration: 2600,
        };
        spawnMaterialOrbs(bx, bz, rollPartBreakDrops('shatter', highTierBoss));
      }

      if (hp > 0 && phaseState !== 'staggered' && !(isSaintess && saintessShieldActive)) {
        const stunBreakMult = hb.stunDuration && hb.stunDuration > 0 ? 1.3 : 1;
        const poiseDmg =
          (hb.poiseDamage ?? 18) *
          (hb.shieldBreakMult && hb.shieldBreakMult > 1 ? 1.2 : 1) *
          stunBreakMult;
        poise = Math.max(0, poise - poiseDmg);
        poiseRegenDelay = 4.2;
        if (poise <= 0) {
          phaseState = 'staggered';
          currentAttack = null;
          staggerTimer = isSaintess ? 2.6 : 2.2;
          hideAllTelegraphs();
          poiseBroken = true;
          soundManager.playGuardBreak();
          spawnBreakPopup(bx, hitY + 0.3, bz);
          spawnShockwave(bx, bz, 0xfacc15, 3.6);
          spawnSparks(
            bx,
            root.position.y + (isDirewolf ? 1.6 : 1.9),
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
        root.position.y + (isDirewolf ? 1.75 : isExecutioner ? 2.05 : 2.2),
        sparkZ,
        isDirewolf ? 0x38bdf8 : isExecutioner ? 0xff2a3c : 0xa5f3fc,
        16,
        6.8,
        0.36
      );
      soundManager.playHit();

      if (hp <= 0) {
        phaseState = 'dying';
        currentAttack = null;
        deathTimer = 1.15;
        saintessShieldActive = false;
        if (saintessParts) {
          saintessParts.shieldGroup.visible = false;
        }
        for (let i = 0; i < phaseCrystals.length; i++) {
          phaseCrystals[i].alive = false;
          phaseCrystals[i].group.visible = false;
        }
        clearSaintessOrbs();
        hideAllTelegraphs();
        const deathColor = isDirewolf ? 0x38bdf8 : isExecutioner ? 0xff2a3c : 0xc084fc;
        spawnSparks(
          bx,
          root.position.y + (isDirewolf ? 1.85 : isExecutioner ? 2.15 : 2.35),
          bz,
          deathColor,
          38,
          9.5,
          0.72
        );
        spawnShockwave(
          bx,
          bz,
          isDirewolf ? 0x7dd3fc : isExecutioner ? 0xff4d6d : 0x7dd3fc,
          isDirewolf ? 5.6 : isExecutioner ? 6.4 : 7.2
        );
        spawnBossLootExplosion(bx, bz);
        spawnMaterialOrbs(bx, bz, rollBossKillDrop(highTierBoss));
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

  function updateVfxAndLoot(
    dt: number,
    playerPos: THREE.Vector3,
    shardMagnetRadius = 4.2
  ): { shards: number; materials: Partial<Record<HuntingMaterialId, number>> } {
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
    const collectedMaterials: Partial<Record<HuntingMaterialId, number>> = {};
    const chestX = playerPos.x;
    const chestY = playerPos.y + 0.55;
    const chestZ = playerPos.z;
    const groundY = 0.28;
    const gravity = 14.0;
    const magnetRange = Math.max(4.2, shardMagnetRadius);

    for (let i = droppedShards.length - 1; i >= 0; i--) {
      const d = droppedShards[i];
      const pos = d.mesh.position;

      const distToPlayer = pos.distanceTo(playerPos);
      const dx = chestX - pos.x;
      const dy = chestY - pos.y;
      const dz = chestZ - pos.z;
      const distToChest = Math.hypot(dx, dy, dz);

      if (!d.magnetized && (distToPlayer < magnetRange || distToChest < magnetRange)) {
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

    const orbMagnetRange = Math.max(6.0, shardMagnetRadius * 1.4);
    for (let i = droppedMaterialOrbs.length - 1; i >= 0; i--) {
      const orb = droppedMaterialOrbs[i];
      const pos = orb.group.position;
      const distToPlayer = pos.distanceTo(playerPos);
      const dx = chestX - pos.x;
      const dy = chestY - pos.y;
      const dz = chestZ - pos.z;
      const distToChest = Math.hypot(dx, dy, dz);

      if (!orb.magnetized && orb.grounded && (distToPlayer < orbMagnetRange || distToChest < orbMagnetRange)) {
        orb.magnetized = true;
      }

      if (orb.magnetized) {
        if (distToChest < 0.85 || distToPlayer < 0.85) {
          scene.remove(orb.group);
          droppedMaterialOrbs.splice(i, 1);
          soundManager.playUnlockSkin();
          collectedMaterials[orb.materialId] = (collectedMaterials[orb.materialId] ?? 0) + 1;
          continue;
        }
        orb.pullSpeed = Math.min(28, orb.pullSpeed + 46 * dt);
        const step = Math.min(distToChest, orb.pullSpeed * dt);
        const invDist = distToChest > 0.0001 ? 1 / distToChest : 0;
        pos.x += dx * invDist * step;
        pos.y += dy * invDist * step;
        pos.z += dz * invDist * step;
        orb.group.rotation.y += 8.5 * dt;
        orb.halo.rotation.z += 6.5 * dt;
      } else if (!orb.grounded) {
        orb.vy -= gravity * dt;
        pos.x += orb.vx * dt;
        pos.y += orb.vy * dt;
        pos.z += orb.vz * dt;
        orb.group.rotation.y += 4.2 * dt;
        orb.halo.rotation.z += 3.5 * dt;

        if (resolveWorldCollision) {
          resolveWorldCollision(pos, 0.35);
        } else {
          const r = Math.hypot(pos.x - spawnX, pos.z - spawnZ);
          if (r > 17.2) {
            const clampScale = 17.2 / r;
            pos.x = spawnX + (pos.x - spawnX) * clampScale;
            pos.z = spawnZ + (pos.z - spawnZ) * clampScale;
            orb.vx *= -0.4;
            orb.vz *= -0.4;
          }
        }

        const orbFloorY = sampleGroundY(pos.x, pos.z) + 0.42;
        if (pos.y <= orbFloorY) {
          pos.y = orbFloorY;
          if (Math.abs(orb.vy) > 1.8) {
            orb.vy = -orb.vy * 0.34;
            orb.vx *= 0.56;
            orb.vz *= 0.56;
          } else {
            orb.vy = 0;
            orb.vx = 0;
            orb.vz = 0;
            orb.grounded = true;
          }
        }
      } else {
        const orbFloorY = sampleGroundY(pos.x, pos.z) + 0.42;
        pos.y = orbFloorY + Math.sin(elapsed * 3.4 + orb.phase) * 0.12;
        orb.group.rotation.y += 2.6 * dt;
        orb.halo.rotation.z += 2.8 * dt;
      }
    }

    return { shards: collected, materials: collectedMaterials };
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

      // 依距離選擇第 1 關兩大預警招式：4~9 單位撲咬 / 近距離結晶震波（狂暴優先重砸）
      if (pendingEnrageBurst) {
        pendingEnrageBurst = false;
        beginAttackTelegraph('slam', playerPos);
      } else if (attackCooldown <= 0) {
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
          stateDuration = CHARGE_DASH_DURATION * currentAttackScale;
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
          const slamRadiusScaled = SLAM_RADIUS * currentAttackScale;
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

          spawnShockwave(
            lockedOriginX,
            lockedOriginZ,
            enragePhase > 0 ? 0xff2a3c : 0x38bdf8,
            slamRadiusScaled * 1.08
          );
          spawnCrystalEruptionRing(lockedOriginX, lockedOriginZ, slamRadiusScaled);
          spawnSparks(
            lockedOriginX,
            root.position.y + 0.35,
            lockedOriginZ,
            enragePhase > 0 ? 0xff4d6d : 0x38bdf8,
            30,
            8.8,
            0.5
          );
          soundManager.playBossSlam();

          const distToCenter = Math.hypot(
            playerPos.x - lockedOriginX,
            playerPos.z - lockedOriginZ
          );
          if (
            !playerInvulnerable &&
            distToCenter <= slamRadiusScaled &&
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
            enragePhase > 0 ? 0xff2a3c : 0x38bdf8,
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
          hitDist < 1.75 * currentAttackScale &&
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
        attackCooldown = enragePhase >= 2 ? 0.68 : enragePhase === 1 ? 0.82 : 1.05;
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

      if (pendingEnrageBurst) {
        pendingEnrageBurst = false;
        beginAttackTelegraph(isExecutioner ? 'execution' : 'slam', playerPos);
      } else if (isExecutioner && !executionPhaseTriggered && hp <= BOSS_MAX_HP * EXECUTIONER_ULT_HP_THRESHOLD) {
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
          const slamRadiusScaled = SLAM_RADIUS * currentAttackScale;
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
            isExecutioner || enragePhase > 0 ? 0xff2a3c : 0xfbbf24,
            slamRadiusScaled * 1.1
          );
          spawnSparks(
            impactX,
            root.position.y + 0.25,
            impactZ,
            isExecutioner || enragePhase > 0 ? 0xff4d6d : 0xf59e0b,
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
            distToCenter <= slamRadiusScaled &&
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
          const cleaveRadiusScaled = CLEAVE_RADIUS * currentAttackScale;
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
            pDist <= cleaveRadiusScaled &&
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
          stateDuration = CHARGE_DASH_DURATION * currentAttackScale;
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
            isExecutioner || enragePhase > 0 ? 0xff2a3c : 0xf59e0b,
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
          hitDist < 1.85 * currentAttackScale &&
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
        attackCooldown = enragePhase >= 2 ? 0.74 : enragePhase === 1 ? 0.9 : 1.15;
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

  function updateSaintessBehavior(
    dt: number,
    playerPos: THREE.Vector3,
    playerInvulnerable: boolean
  ): { playerDamaged: number; attackerPos: THREE.Vector3 | null } {
    if (!saintessParts) {
      return { playerDamaged: 0, attackerPos: null };
    }

    const sp = saintessParts;
    let playerDamaged = 0;
    let attackerPos: THREE.Vector3 | null = null;

    // 浮空聖女光環、符文碎片與法杖星核持續律動
    sp.haloCrownGroup.rotation.z = Math.sin(elapsed * 1.4) * 0.08;
    sp.staffStarCore.rotation.y += dt * 2.6;
    sp.staffStarCore.rotation.x += dt * 1.4;
    sp.runeShardRing.rotation.y += dt * (phaseState === 'telegraph' ? 2.4 : 0.95);
    for (let i = 0; i < sp.runeShards.length; i++) {
      sp.runeShards[i].position.y =
        (i % 2 === 0 ? 0.16 : -0.14) + Math.sin(elapsed * 3.1 + i * 1.05) * 0.1;
    }
    const glowWave = Math.sin(elapsed * 3.2);
    sp.runeGlowMat.emissiveIntensity = 2.45 + glowWave * 0.45;
    sp.coreLight.intensity = 2.3 + glowWave * 0.35;

    if (saintessShieldActive && sp.shieldGroup.visible) {
      sp.shieldRingA.rotation.z += dt * 1.3;
      sp.shieldRingB.rotation.x -= dt * 1.55;
      sp.shieldShellMat.opacity = 0.22 + Math.sin(elapsed * 4.5) * 0.05;
    }

    // 二階段祭壇兩側共鳴晶石升起與脈動更新
    for (let i = 0; i < phaseCrystals.length; i++) {
      const pc = phaseCrystals[i];
      if (!pc.alive) continue;
      pc.riseProgress = Math.min(1, pc.riseProgress + dt * 2.0);
      const bob = Math.sin(elapsed * 2.8 + i * 1.7) * 0.08;
      pc.crystalMesh.position.y = THREE.MathUtils.lerp(-0.85, 0.45, pc.riseProgress) + bob;
      pc.crystalMesh.rotation.y += dt * 1.1;
      pc.ringMesh.rotation.z += dt * 1.8;
      pc.groundRing.rotation.z -= dt * 0.6;
      if (pc.flashTimer > 0) {
        pc.flashTimer = Math.max(0, pc.flashTimer - dt);
        pc.crystalMat.emissive.setHex(0xffffff);
        pc.crystalMat.emissiveIntensity = 3.6;
      } else {
        pc.crystalMat.emissive.setHex(0x38bdf8);
        pc.crystalMat.emissiveIntensity = 2.1 + Math.sin(elapsed * 4 + i) * 0.4;
      }
      pc.groundRingMat.opacity = 0.62 + Math.sin(elapsed * 3.5 + i) * 0.14;
    }

    // 更新追蹤光球彈幕
    for (let i = 0; i < novaOrbs.length; i++) {
      const orb = novaOrbs[i];
      if (!orb.active) continue;
      orb.life -= dt;
      if (orb.life <= 0) {
        orb.active = false;
        orb.group.visible = false;
        continue;
      }

      // 前 1.9 秒具備慢速追蹤轉向，之後直行方便閃避
      if (orb.maxLife - orb.life < 1.9) {
        const toPx = playerPos.x - orb.x;
        const toPz = playerPos.z - orb.z;
        const toLen = Math.hypot(toPx, toPz);
        if (toLen > 0.1) {
          const desiredX = toPx / toLen;
          const desiredZ = toPz / toLen;
          const turnBlend = Math.min(1, dt * 1.65);
          const nx = orb.dirX + (desiredX - orb.dirX) * turnBlend;
          const nz = orb.dirZ + (desiredZ - orb.dirZ) * turnBlend;
          const nLen = Math.hypot(nx, nz) || 1;
          orb.dirX = nx / nLen;
          orb.dirZ = nz / nLen;
        }
      }

      orb.x += orb.dirX * SAINTESS_NOVA_ORB_SPEED * dt;
      orb.z += orb.dirZ * SAINTESS_NOVA_ORB_SPEED * dt;
      const gY = sampleGroundY(orb.x, orb.z);
      orb.y = gY + 1.05 + Math.sin(elapsed * 6 + i) * 0.12;
      orb.group.position.set(orb.x, orb.y, orb.z);
      orb.group.rotation.y += dt * 5.0;

      const hitDist = Math.hypot(playerPos.x - orb.x, playerPos.z - orb.z);
      if (hitDist <= 0.85 && Math.abs(playerPos.y + 0.8 - orb.y) < 1.35) {
        orb.active = false;
        orb.group.visible = false;
        spawnSparks(orb.x, orb.y, orb.z, 0xa855f7, 12, 5.5, 0.3);
        if (!playerInvulnerable) {
          playerDamaged += SAINTESS_NOVA_DAMAGE;
          attackerPos = new THREE.Vector3(orb.x, orb.y, orb.z);
        }
      }
    }

    if (phaseState === 'dying') {
      deathTimer -= dt;
      const ratio = Math.max(0, deathTimer / 1.15);
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, -0.35, 6 * dt);
      sp.torsoPivot.rotation.x = (1 - ratio) * 0.55;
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
    const hoverY = 0.55 + Math.sin(elapsed * 2.5) * 0.13;

    // 短披風與開衩短衣擺微幅飄動
    sp.capePivot.rotation.x = 0.08 + Math.sin(elapsed * 3.1) * 0.06;
    for (let i = 0; i < sp.skirtFlaps.length; i++) {
      sp.skirtFlaps[i].rotation.x = 0.2 + Math.sin(elapsed * 2.8 + i) * 0.05;
    }

    if (phaseState === 'idle_chase') {
      attackCooldown = Math.max(0, attackCooldown - dt);
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, hoverY, 7 * dt);

      if (dist > 0.05) {
        const targetYaw = Math.atan2(dx, dz);
        root.rotation.y = lerpAngle(root.rotation.y, targetYaw, 1 - Math.exp(-6.5 * dt));
      }

      // 高機動漂浮位移：保持中距離繞行拉扯，玩家太近時側滑拉開距離
      const strafeDir = swingPatternIndex % 2 === 0 ? 1 : -1;
      const perpX = dist > 0.05 ? -dz / dist : 1;
      const perpZ = dist > 0.05 ? dx / dist : 0;
      const fwdX = dist > 0.05 ? dx / dist : 0;
      const fwdZ = dist > 0.05 ? dz / dist : 1;

      if (dist < 4.5) {
        root.position.x += (-fwdX * 3.2 + perpX * strafeDir * 3.6) * dt;
        root.position.z += (-fwdZ * 3.2 + perpZ * strafeDir * 3.6) * dt;
      } else if (dist > 9.5) {
        root.position.x += (fwdX * 4.1 + perpX * strafeDir * 2.1) * dt;
        root.position.z += (fwdZ * 4.1 + perpZ * strafeDir * 2.1) * dt;
      } else {
        root.position.x += perpX * strafeDir * 3.4 * dt;
        root.position.z += perpZ * strafeDir * 3.4 * dt;
      }

      // 懸浮法師姿態
      sp.torsoPivot.rotation.x = THREE.MathUtils.lerp(sp.torsoPivot.rotation.x, 0.06, 6 * dt);
      sp.torsoPivot.rotation.y = THREE.MathUtils.lerp(sp.torsoPivot.rotation.y, 0, 6 * dt);
      sp.legPivots[0].rotation.x = THREE.MathUtils.lerp(sp.legPivots[0].rotation.x, 0.16, 6 * dt);
      sp.legPivots[1].rotation.x = THREE.MathUtils.lerp(sp.legPivots[1].rotation.x, -0.1, 6 * dt);
      sp.armPivotR.rotation.set(
        THREE.MathUtils.lerp(sp.armPivotR.rotation.x, -0.45, 6 * dt),
        THREE.MathUtils.lerp(sp.armPivotR.rotation.y, 0, 6 * dt),
        THREE.MathUtils.lerp(sp.armPivotR.rotation.z, -0.22, 6 * dt)
      );
      sp.armPivotL.rotation.set(
        THREE.MathUtils.lerp(sp.armPivotL.rotation.x, -0.2, 6 * dt),
        THREE.MathUtils.lerp(sp.armPivotL.rotation.y, 0, 6 * dt),
        THREE.MathUtils.lerp(sp.armPivotL.rotation.z, 0.24, 6 * dt)
      );

      if (pendingEnrageBurst) {
        pendingEnrageBurst = false;
        beginAttackTelegraph('star_ring', playerPos);
      } else if (attackCooldown <= 0) {
        const roll = swingPatternIndex % 3;
        swingPatternIndex += 1;
        const chosen: BossAttackType =
          roll === 0 ? 'star_ring' : roll === 1 ? 'phantom_beam' : 'eclipse_nova';
        beginAttackTelegraph(chosen, playerPos);
      }
    } else if (phaseState === 'telegraph') {
      stateTimer += dt;
      const progress = Math.min(1, stateTimer / Math.max(0.01, stateDuration));

      if (currentAttack === 'star_ring') {
        starInnerFill.scale.set(progress, progress, 1);
        starOuterFillMat.opacity = 0.18 + progress * 0.36;
        const waveR = THREE.MathUtils.lerp(
          SAINTESS_STAR_SAFE_OUTER,
          SAINTESS_STAR_OUTER_RADIUS,
          progress
        );
        starOuterSweepWave.scale.set(waveR, waveR, 1);

        // 高舉星月法杖蓄力上升
        bodyRig.position.y = THREE.MathUtils.lerp(hoverY, 1.08, progress);
        sp.torsoPivot.rotation.x = THREE.MathUtils.lerp(0.06, -0.22, progress);
        sp.armPivotR.rotation.set(THREE.MathUtils.lerp(-0.45, -2.55, progress), 0, -0.18);
        sp.armPivotL.rotation.set(THREE.MathUtils.lerp(-0.2, -1.65, progress), 0, 0.38);
        sp.runeGlowMat.emissiveIntensity = 2.6 + progress * 3.8;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = 0.34;
          sp.torsoPivot.rotation.x = 0.18;
          sp.armPivotR.rotation.set(-0.25, 0, -0.18);

          spawnShockwave(lockedOriginX, lockedOriginZ, 0x7dd3fc, SAINTESS_STAR_INNER_RADIUS * 1.05);
          spawnShockwave(lockedOriginX, lockedOriginZ, 0xf43f5e, SAINTESS_STAR_OUTER_RADIUS * 1.02);
          spawnSparks(lockedOriginX, root.position.y + 0.45, lockedOriginZ, 0xa855f7, 36, 10.5, 0.56);
          soundManager.playBossSlam();
          pendingCameraShake = { duration: 0.28, intensity: 0.36 };

          const distToCenter = Math.hypot(
            playerPos.x - lockedOriginX,
            playerPos.z - lockedOriginZ
          );
          const inInner = distToCenter <= SAINTESS_STAR_INNER_RADIUS;
          const inOuter =
            distToCenter >= SAINTESS_STAR_SAFE_OUTER &&
            distToCenter <= SAINTESS_STAR_OUTER_RADIUS;
          if (
            !playerInvulnerable &&
            (inInner || inOuter) &&
            playerPos.y - root.position.y < 1.35
          ) {
            playerDamaged += SAINTESS_STAR_DAMAGE;
            attackerPos = root.position.clone();
            pendingKnockbackSpeed = 10.5;
          }
        }
      } else if (currentAttack === 'phantom_beam') {
        beamFillRect.scale.set(1, progress, 1);
        beamFillRect.position.z = SAINTESS_BEAM_LENGTH * 0.5 * progress;

        bodyRig.position.y = THREE.MathUtils.lerp(hoverY, 0.72, progress);
        sp.armPivotR.rotation.set(-1.35, 0, -0.08);
        sp.armPivotL.rotation.set(-1.15, 0.3, 0.18);
        sp.runeGlowMat.emissiveIntensity = 2.8 + progress * 4.0;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = SAINTESS_BEAM_DURATION;
          beamHitDealt = false;

          phantomBeamGroup.visible = true;
          phantomBeamGroup.position.set(beamOriginX, root.position.y, beamOriginZ);
          phantomBeamGroup.rotation.y = lockedYaw;
          beamCoreMat.opacity = 0.96;
          beamAuraMat.opacity = 0.62;
          beamGroundMat.opacity = 0.68;

          spawnShockwave(beamOriginX, beamOriginZ, 0x38bdf8, 3.2);
          spawnSparks(beamOriginX, root.position.y + 1.25, beamOriginZ, 0xe0f2fe, 22, 9.2, 0.4);
          soundManager.playSaintessBeam();
          pendingCameraShake = { duration: 0.24, intensity: 0.32 };
        }
      } else if (currentAttack === 'eclipse_nova') {
        bodyRig.position.y = THREE.MathUtils.lerp(hoverY, 0.82, progress);
        sp.armPivotR.rotation.set(THREE.MathUtils.lerp(-0.45, -1.75, progress), 0, -0.32);
        sp.armPivotL.rotation.set(THREE.MathUtils.lerp(-0.2, -1.45, progress), 0, 0.32);
        sp.runeGlowMat.emissiveIntensity = 2.6 + progress * 3.2;

        if (stateTimer >= stateDuration) {
          hideAllTelegraphs();
          phaseState = 'execute';
          stateTimer = 0;
          stateDuration = 0.28;

          let orbIdx = 0;
          for (let k = 0; k < SAINTESS_NOVA_ORB_COUNT; k++) {
            while (orbIdx < novaOrbs.length && novaOrbs[orbIdx].active) {
              orbIdx += 1;
            }
            if (orbIdx >= novaOrbs.length) break;
            const orb = novaOrbs[orbIdx];
            const offset =
              ((k / (SAINTESS_NOVA_ORB_COUNT - 1)) - 0.5) * 1.12;
            const yaw = lockedYaw + offset;
            orb.active = true;
            orb.group.visible = true;
            orb.x = root.position.x + Math.sin(yaw) * 1.3;
            orb.z = root.position.z + Math.cos(yaw) * 1.3;
            orb.y = root.position.y + 1.15;
            orb.dirX = Math.sin(yaw);
            orb.dirZ = Math.cos(yaw);
            orb.life = orb.maxLife;
            orb.group.position.set(orb.x, orb.y, orb.z);
          }

          spawnSparks(root.position.x, root.position.y + 1.4, root.position.z, 0xc084fc, 18, 6.8, 0.36);
          soundManager.playMagicCast();
        }
      }
    } else if (phaseState === 'execute') {
      stateTimer += dt;
      if (currentAttack === 'phantom_beam') {
        const remain = Math.max(0, 1 - stateTimer / Math.max(0.01, stateDuration));
        beamCoreMat.opacity = 0.96 * remain;
        beamAuraMat.opacity = 0.62 * remain;
        beamGroundMat.opacity = 0.68 * remain;
        const beamPulse = 0.85 + Math.sin(elapsed * 45) * 0.15;
        beamCoreMesh.scale.set(beamPulse, 1, beamPulse);

        if (!beamHitDealt && !playerInvulnerable && playerPos.y - root.position.y < 1.85) {
          const beamDist = distanceToSegmentXZ(
            playerPos.x,
            playerPos.z,
            beamOriginX,
            beamOriginZ,
            beamEndX,
            beamEndZ
          );
          if (beamDist <= SAINTESS_BEAM_WIDTH * 0.5 + 0.35) {
            beamHitDealt = true;
            playerDamaged += SAINTESS_BEAM_DAMAGE;
            attackerPos = new THREE.Vector3(beamOriginX, root.position.y, beamOriginZ);
            pendingKnockbackSpeed = 12.0;
          }
        }
      }

      if (stateTimer >= stateDuration) {
        phantomBeamGroup.visible = false;
        phaseState = 'recover';
        stateTimer = 0;
        // 射線後給予清楚 1.15 秒收招硬直窗口供緋紅太刀突進連斬
        stateDuration =
          currentAttack === 'phantom_beam'
            ? SAINTESS_BEAM_RECOVER_TIME
            : currentAttack === 'star_ring'
              ? 0.88
              : 0.65;
      }
    } else if (phaseState === 'recover') {
      stateTimer += dt;
      // 射線收招期間聖女微降懸浮高度、法杖垂下展現可追擊硬直
      const targetHover = currentAttack === 'phantom_beam' ? 0.24 : hoverY;
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, targetHover, 7 * dt);
      sp.torsoPivot.rotation.x = THREE.MathUtils.lerp(
        sp.torsoPivot.rotation.x,
        currentAttack === 'phantom_beam' ? 0.24 : 0.06,
        6 * dt
      );
      sp.armPivotR.rotation.x = THREE.MathUtils.lerp(sp.armPivotR.rotation.x, 0.18, 6 * dt);
      sp.armPivotL.rotation.x = THREE.MathUtils.lerp(sp.armPivotL.rotation.x, 0.1, 6 * dt);

      if (stateTimer >= stateDuration) {
        phaseState = 'idle_chase';
        currentAttack = null;
        const baseCd = saintessShieldActive ? 1.55 : 1.15;
        attackCooldown = enragePhase >= 2 ? baseCd * 0.68 : enragePhase === 1 ? baseCd * 0.8 : baseCd;
      }
    } else if (phaseState === 'staggered') {
      staggerTimer -= dt;
      // 護盾破除／破防倒地：低落貼近地面方便近戰與太刀無雙輸出
      bodyRig.position.y = THREE.MathUtils.lerp(bodyRig.position.y, -0.14, 10 * dt);
      sp.torsoPivot.rotation.x = THREE.MathUtils.lerp(sp.torsoPivot.rotation.x, 0.44, 10 * dt);
      sp.torsoPivot.rotation.y = Math.sin(elapsed * 20) * 0.05;
      sp.armPivotR.rotation.x = THREE.MathUtils.lerp(sp.armPivotR.rotation.x, 0.35, 8 * dt);
      sp.armPivotL.rotation.x = THREE.MathUtils.lerp(sp.armPivotL.rotation.x, 0.3, 8 * dt);
      sp.runeGlowMat.emissiveIntensity = 0.65;
      if (staggerTimer <= 0) {
        poise = BOSS_MAX_POISE;
        phaseState = 'idle_chase';
        currentAttack = null;
        attackCooldown = 1.05;
      }
    }

    resolveBossCollisions();
    return { playerDamaged, attackerPos };
  }

  let bossActive = options.initiallyActive ?? true;
  const bossCoreLightBaseIntensity = isExecutioner ? 1.9 : 2.4;
  const bossBackLightBaseIntensity = 2.3;

  function setActive(nextActive: boolean): void {
    bossActive = nextActive;
    contactShadow.visible = nextActive;
    bodyRig.visible = nextActive;
    telegraphRoot.visible = nextActive;
    if (!nextActive) {
      hideAllTelegraphs();
      clearSaintessOrbs();
      for (let i = 0; i < shockwaves.length; i++) {
        shockwaves[i].active = false;
        shockwaves[i].mesh.visible = false;
      }
      for (let i = 0; i < sparks.length; i++) {
        sparks[i].active = false;
        sparks[i].mesh.visible = false;
      }
      for (let i = 0; i < phaseCrystals.length; i++) {
        phaseCrystals[i].group.visible = false;
      }
      if (saintessParts) {
        saintessParts.coreLight.intensity = 0;
        saintessParts.shieldGroup.visible = false;
      }
      if (wardenParts) wardenParts.coreLight.intensity = 0;
      if (wolfParts) wolfParts.backLight.intensity = 0;
    } else {
      telegraphRoot.position.y = root.position.y + 0.095;
      if (saintessParts) {
        saintessParts.coreLight.intensity = bossCoreLightBaseIntensity;
        saintessParts.shieldGroup.visible = false;
      }
      if (wardenParts) wardenParts.coreLight.intensity = bossCoreLightBaseIntensity;
      if (wolfParts) wolfParts.backLight.intensity = bossBackLightBaseIntensity;
      elapsed = 0;
      poise = BOSS_MAX_POISE;
      staggerTimer = 0;
      poiseRegenDelay = 0;
      severMax = initialBreakThresholds.severMax;
      shatterMax = initialBreakThresholds.shatterMax;
      severGauge = 0;
      shatterGauge = 0;
      severBreaks = 0;
      shatterBreaks = 0;
      shatterVulnerable = false;
      enragePhase = 0;
      pendingEnrageBurst = false;
      currentAttackScale = 1.0;
      saintessPhase2Triggered = false;
      saintessShieldActive = false;
      saintessAlertCooldown = 0;
      for (let i = 0; i < phaseCrystals.length; i++) {
        phaseCrystals[i].alive = false;
        phaseCrystals[i].group.visible = false;
      }
      clearSaintessOrbs();
      phaseState = 'idle_chase';
      currentAttack = null;
      stateTimer = 0;
      attackCooldown = isDirewolf ? 1.15 : isExecutioner ? 1.25 : 1.05;
      hitAttackIds.clear();
      if (isSaintess) {
        soundManager.playSaintessChant();
      }
    }
  }

  if (!bossActive) {
    setActive(false);
  }

  function update(
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    playerInvulnerable = false,
    shardMagnetRadius = 4.2,
    combatContext?: BossCombatContext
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
        shielded: saintessShieldActive,
        severGauge,
        severMax,
        shatterGauge,
        shatterMax,
        severBreaks,
        shatterBreaks,
        shatterVulnerable,
        enragePhase,
        name: BOSS_NAME,
      };
    }

    elapsed += dt;
    saintessAlertCooldown = Math.max(0, saintessAlertCooldown - dt);
    saintessShieldBrokenThisFrame = false;
    pendingCameraShake = undefined;
    pendingKnockbackSpeed = undefined;
    pendingAlertMessage = undefined;

    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) {
        restoreMaterials();
      }
    }

    const crystalRes = checkPhaseCrystalsHit(playerPos, swordHitbox);
    const hitRes = checkBossSwordHit(swordHitbox, combatContext);
    if (phaseState !== 'staggered' && phaseState !== 'dying' && phaseState !== 'dead') {
      if (poiseRegenDelay > 0) {
        poiseRegenDelay = Math.max(0, poiseRegenDelay - dt);
      } else if (poise < BOSS_MAX_POISE) {
        poise = Math.min(BOSS_MAX_POISE, poise + 8 * dt);
      }
    }
    const combatRes = isDirewolf
      ? updateDirewolfBehavior(dt, playerPos, playerInvulnerable)
      : isSaintess
        ? updateSaintessBehavior(dt, playerPos, playerInvulnerable)
        : updateWardenBehavior(dt, playerPos, playerInvulnerable);

    const lootRes = updateVfxAndLoot(dt, playerPos, shardMagnetRadius);

    const scaledPlayerDamage =
      combatRes.playerDamaged > 0
        ? Math.max(1, Math.round(combatRes.playerDamaged * damageMultiplier))
        : 0;

    return {
      didHitBoss: hitRes.didHit,
      didHeavyHit: hitRes.didHeavyHit,
      didCritHit: hitRes.didCritHit,
      didUltHit: hitRes.didUltHit,
      didUltFinaleHit: hitRes.didUltFinaleHit,
      bossPoiseBroken: hitRes.poiseBroken || crystalRes.poiseBrokenFromShield,
      bossKilled: hitRes.killed,
      playerDamaged: scaledPlayerDamage,
      attackerPos: combatRes.attackerPos,
      knockbackSpeed: pendingKnockbackSpeed,
      cameraShake: pendingCameraShake,
      collectedShards: lootRes.shards,
      collectedMaterials: lootRes.materials,
      hp,
      maxHp: BOSS_MAX_HP,
      poise,
      maxPoise: BOSS_MAX_POISE,
      staggered: phaseState === 'staggered',
      shielded: saintessShieldActive,
      shieldBroken: saintessShieldBrokenThisFrame,
      inCrystalResonance: crystalRes.inCrystalResonance,
      severGauge,
      severMax,
      shatterGauge,
      shatterMax,
      severBreaks,
      shatterBreaks,
      shatterVulnerable,
      enragePhase,
      alertMessage: pendingAlertMessage,
      name: BOSS_NAME,
    };
  }

  function getImminentAttackOrigin(playerPos: THREE.Vector3): THREE.Vector3 | null {
    if (phaseState === 'dying' || phaseState === 'dead') return null;

    if (isSaintess) {
      for (let i = 0; i < novaOrbs.length; i++) {
        const orb = novaOrbs[i];
        if (!orb.active) continue;
        if (Math.hypot(playerPos.x - orb.x, playerPos.z - orb.z) <= 3.6) {
          return new THREE.Vector3(orb.x, orb.y, orb.z);
        }
      }
    }

    const remaining = stateDuration - stateTimer;
    if (phaseState === 'telegraph' && remaining <= 0.3) {
      if (currentAttack === 'star_ring') {
        const d = Math.hypot(playerPos.x - lockedOriginX, playerPos.z - lockedOriginZ);
        if (
          d <= SAINTESS_STAR_INNER_RADIUS + 0.8 ||
          (d >= SAINTESS_STAR_SAFE_OUTER - 0.6 && d <= SAINTESS_STAR_OUTER_RADIUS + 0.8)
        ) {
          return root.position.clone();
        }
      } else if (currentAttack === 'phantom_beam') {
        if (
          distanceToSegmentXZ(
            playerPos.x,
            playerPos.z,
            beamOriginX,
            beamOriginZ,
            beamEndX,
            beamEndZ
          ) <= SAINTESS_BEAM_WIDTH * 0.5 + 1.2
        ) {
          return new THREE.Vector3(beamOriginX, root.position.y, beamOriginZ);
        }
      } else if (currentAttack === 'eclipse_nova') {
        if (Math.hypot(playerPos.x - root.position.x, playerPos.z - root.position.z) <= 6.5) {
          return root.position.clone();
        }
      } else if (currentAttack === 'execution') {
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
    } else if (phaseState === 'execute' && currentAttack === 'phantom_beam') {
      if (
        distanceToSegmentXZ(
          playerPos.x,
          playerPos.z,
          beamOriginX,
          beamOriginZ,
          beamEndX,
          beamEndZ
        ) <= SAINTESS_BEAM_WIDTH * 0.5 + 1.2
      ) {
        return new THREE.Vector3(beamOriginX, root.position.y, beamOriginZ);
      }
    }

    return null;
  }

  function dispose(): void {
    bossActive = false;
    hideAllTelegraphs();
    clearSaintessOrbs();
    clearExecutionTelegraph();

    for (let i = 0; i < phaseCrystals.length; i++) {
      phaseCrystals[i].alive = false;
      phaseCrystals[i].group.visible = false;
      phaseCrystals[i].hitAttackIds.clear();
      phaseCrystals[i].promptedIds.clear();
    }
    for (let i = 0; i < sparks.length; i++) {
      sparks[i].active = false;
      sparks[i].mesh.visible = false;
    }
    for (let i = 0; i < shockwaves.length; i++) {
      shockwaves[i].active = false;
      shockwaves[i].mesh.visible = false;
    }
    for (let i = 0; i < crystalEruptions.length; i++) {
      crystalEruptions[i].active = false;
      crystalEruptions[i].mesh.visible = false;
    }

    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;
    sparks.length = 0;
    shockwaves.length = 0;
    crystalEruptions.length = 0;
    novaOrbs.length = 0;
    phaseCrystals.length = 0;

    for (let i = 0; i < droppedShards.length; i++) {
      scene.remove(droppedShards[i].mesh);
    }
    droppedShards.length = 0;
    for (let i = 0; i < droppedMaterialOrbs.length; i++) {
      scene.remove(droppedMaterialOrbs[i].group);
    }
    droppedMaterialOrbs.length = 0;
    hitAttackIds.clear();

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

    saintessParts?.coreLight.dispose();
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
      shielded: saintessShieldActive,
      severGauge,
      severMax,
      shatterGauge,
      shatterMax,
      severBreaks,
      shatterBreaks,
      shatterVulnerable,
      enragePhase,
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
