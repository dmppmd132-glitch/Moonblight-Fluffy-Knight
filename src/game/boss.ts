import * as THREE from 'three';
import { soundManager } from './sound';
import type { SwordHitbox } from './player';

export type BossAttackType = 'slam' | 'cleave' | 'charge';

export interface BossObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface BossOptions {
  /** 初始生成座標（預設位於競技場深處 x: 0, z: -10.5） */
  spawnPosition?: { x: number; z: number };
  /** 可選的場地障礙物清單 */
  obstacles?: readonly BossObstacle[];
}

export interface BossUpdateResult {
  didHitBoss: boolean;
  bossKilled: boolean;
  playerDamaged: number;
  attackerPos: THREE.Vector3 | null;
  collectedShards: number;
  hp: number;
  maxHp: number;
  name: string;
}

export interface BossStateSnapshot {
  hp: number;
  maxHp: number;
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
  setObstacles: (obstacles: readonly BossObstacle[]) => void;
  dispose: () => void;
}

interface BossSpark {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface BossShockwave {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  maxScale: number;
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
  | 'dying'
  | 'dead';

const BOSS_NAME = '日蝕重裝巨像';
const BOSS_MAX_HP = 650;
const BOSS_SHARD_DROP_COUNT = 35;

const SLAM_CHARGE_TIME = 1.3;
const SLAM_RADIUS = 4.6;
const SLAM_DAMAGE = 32;

const CLEAVE_CHARGE_TIME = 0.9;
const CLEAVE_RADIUS = 5.4;
const CLEAVE_ARC_RAD = Math.PI * 0.78;
const CLEAVE_DAMAGE = 24;

const CHARGE_CHARGE_TIME = 1.0;
const CHARGE_LENGTH = 14.0;
const CHARGE_WIDTH = 2.8;
const CHARGE_DASH_DURATION = 0.62;
const CHARGE_DASH_SPEED = 21.5;
const CHARGE_DAMAGE = 28;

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
 * 建立第 3 關「深淵日蝕王座」專屬巨型 Boss：日蝕重裝巨像（Eclipse Colossal Warden）
 */
export function createBoss(
  scene: THREE.Scene,
  options: BossOptions = {}
): BossController {
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const sceneObjects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const addObj = <T extends THREE.Object3D>(obj: T): T => {
    scene.add(obj);
    sceneObjects.push(obj);
    return obj;
  };

  let worldObstacles: readonly BossObstacle[] = options.obstacles ?? [];

  // =========================================================================
  // 1. 黑曜石重裝金屬、暗金符文鑲邊與琥珀日蝕核心材質
  // =========================================================================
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

  // =========================================================================
  // 2. 身高約 4.2 單位的巨型暗金重裝巨像模型
  // =========================================================================
  const root = addObj(new THREE.Group());
  const spawnX = options.spawnPosition?.x ?? 0;
  const spawnZ = options.spawnPosition?.z ?? -10.5;
  root.position.set(spawnX, 0, spawnZ);

  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(1.75, 28)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x030408,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  const bodyRig = new THREE.Group();
  root.add(bodyRig);

  // --- 下肢重裝腿甲與戰靴 (y = 0 ~ 1.42) ---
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

  // --- 上半身樞紐 (y = 1.42 ~ 3.25) ---
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.42, 0);
  bodyRig.add(torsoPivot);

  // 腰甲與暗金裙甲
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

  // 厚重黑曜石重裝胸甲
  const chestCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.96, 0.7, 1.24, 8)),
    obsidianMat
  );
  chestCore.position.y = 0.96;
  chestCore.scale.set(1.08, 1, 0.84);
  chestCore.castShadow = true;
  chestCore.receiveShadow = true;
  torsoPivot.add(chestCore);

  // 胸口暗金護胸框與「琥珀金日蝕核心」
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

  // 雙側胸肩暗金斜向符文肋條
  for (let side = -1; side <= 1; side += 2) {
    const chestRib = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.55, 0.1, 0.14)),
      goldTrimMat
    );
    chestRib.position.set(side * 0.56, 1.24, 0.68);
    chestRib.rotation.z = side * 0.34;
    torsoPivot.add(chestRib);
  }

  // --- 雙層漂浮巨型肩甲 (Pauldrons) ---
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

  // --- 帶十字縫隙的巨型鐵面頭盔（整體頂點達 y ≈ 4.22）---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.72, 0.06); // 世界高度 1.42 + 1.72 = 3.14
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
  helmCrown.position.y = 1.02; // 3.14 + 1.02 + 0.17 ≈ 4.33 最高尖峰，頭盔主體頂 ~ 4.18
  helmCrown.castShadow = true;
  headPivot.add(helmCrown);

  // 鐵面正面護板 + 十字縫隙發光眼罩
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

  // 頭盔兩側暗金角翼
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

  // --- 左右手臂與右手「日蝕重錘戰斧」---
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

  // 巨型日蝕重錘戰斧（掛載於右手臂末端）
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

  // 戰斧月牙利刃（前方 +Z / -Z 方向）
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

  // 戰斧背面重錘鐵砧頭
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

  // =========================================================================
  // 3. 動態填充地面紅圈預警系統（圓形重劈 / 扇形橫掃 / 直線衝鋒）
  // =========================================================================
  const telegraphRoot = addObj(new THREE.Group());
  telegraphRoot.position.y = 0.04;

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
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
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

  // --- 3A. 震地重劈圓形紅圈 (半徑 4.6) ---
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
  slamFillCircle.position.y = 0.005;
  slamTelegraphGroup.add(slamFillCircle);

  // --- 3B. 巨斧橫掃前方扇形紅區 ---
  const cleaveTelegraphGroup = new THREE.Group();
  cleaveTelegraphGroup.visible = false;
  telegraphRoot.add(cleaveTelegraphGroup);

  const cleaveThetaStart = -Math.PI / 2 - CLEAVE_ARC_RAD * 0.5;
  const cleaveOuterArc = new THREE.Mesh(
    trackGeo(
      new THREE.RingGeometry(CLEAVE_RADIUS - 0.16, CLEAVE_RADIUS, 48, 1, cleaveThetaStart, CLEAVE_ARC_RAD)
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
  cleaveFillSector.position.y = 0.005;
  cleaveTelegraphGroup.add(cleaveFillSector);

  // 扇形兩側紅框邊線
  const sideEdgeGeo = trackGeo(new THREE.PlaneGeometry(0.14, CLEAVE_RADIUS));
  for (let side = -1; side <= 1; side += 2) {
    const angle = side * (CLEAVE_ARC_RAD * 0.5);
    const edge = new THREE.Mesh(sideEdgeGeo, borderMat);
    edge.rotation.x = -Math.PI / 2;
    edge.rotation.z = angle;
    edge.position.set(
      Math.sin(angle) * (CLEAVE_RADIUS * 0.5),
      0.006,
      Math.cos(angle) * (CLEAVE_RADIUS * 0.5)
    );
    cleaveTelegraphGroup.add(edge);
  }

  // --- 3C. 深淵衝鋒直線紅區 ---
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
  chargeFillRect.position.set(0, 0.005, CHARGE_LENGTH * 0.5);
  chargeTelegraphGroup.add(chargeFillRect);

  const chargeSideGeo = trackGeo(new THREE.PlaneGeometry(0.14, CHARGE_LENGTH));
  const chargeEndGeo = trackGeo(new THREE.PlaneGeometry(CHARGE_WIDTH, 0.14));
  for (let side = -1; side <= 1; side += 2) {
    const borderSide = new THREE.Mesh(chargeSideGeo, borderMat);
    borderSide.rotation.x = -Math.PI / 2;
    borderSide.position.set(side * (CHARGE_WIDTH * 0.5), 0.007, CHARGE_LENGTH * 0.5);
    chargeTelegraphGroup.add(borderSide);
  }
  const chargeFrontCap = new THREE.Mesh(chargeEndGeo, borderMat);
  chargeFrontCap.rotation.x = -Math.PI / 2;
  chargeFrontCap.position.set(0, 0.007, CHARGE_LENGTH);
  chargeTelegraphGroup.add(chargeFrontCap);

  const chargeBackCap = new THREE.Mesh(chargeEndGeo, borderMat);
  chargeBackCap.rotation.x = -Math.PI / 2;
  chargeBackCap.position.set(0, 0.007, 0);
  chargeTelegraphGroup.add(chargeBackCap);

  // =========================================================================
  // 4. 特效粒子、金色衝擊波與死亡 35 顆微光碎片掉落
  // =========================================================================
  const sharedSparkGeo = trackGeo(new THREE.OctahedronGeometry(0.1, 0));
  const sharedShardGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));
  const sharedShockGeo = trackGeo(new THREE.RingGeometry(0.68, 1.0, 48));
  const lootShardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.8,
      roughness: 0.14,
      metalness: 0.25,
    })
  );

  const sparks: BossSpark[] = [];
  const shockwaves: BossShockwave[] = [];
  const droppedShards: BossDroppedShard[] = [];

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
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(sharedSparkGeo, mat);
      mesh.position.set(x, y, z);
      const theta = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.95;
      const spd = speed * (0.45 + Math.random() * 0.8);
      scene.add(mesh);
      sparks.push({
        mesh,
        vx: Math.cos(theta) * spd,
        vy: up * spd * 0.8,
        vz: Math.sin(theta) * spd,
        life,
        maxLife: life,
        gravity: 13.5,
      });
    }
  }

  function spawnShockwave(x: number, z: number, colorHex: number, maxScale: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedShockGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.08, z);
    scene.add(mesh);
    shockwaves.push({
      mesh,
      life: 0.45,
      maxLife: 0.45,
      maxScale,
    });
  }

  function spawnBossLootExplosion(x: number, z: number): void {
    for (let i = 0; i < BOSS_SHARD_DROP_COUNT; i++) {
      const mesh = new THREE.Mesh(sharedShardGeo, lootShardMat);
      mesh.position.set(x, 1.35 + Math.random() * 0.6, z);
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
  // 5. Boss 戰鬥 AI、招式循環與霸體受擊狀態
  // =========================================================================
  let hp = BOSS_MAX_HP;
  let elapsed = 0;
  const hitAttackIds = new Set<number>();
  let flashTimer = 0;

  let phaseState: BossPhaseState = 'idle_chase';
  let currentAttack: BossAttackType | null = null;
  let stateTimer = 0;
  let stateDuration = 0;
  let attackCooldown = 1.4;
  let deathTimer = 0;

  let lockedOriginX = spawnX;
  let lockedOriginZ = spawnZ;
  let lockedYaw = 0;
  let chargeHitDealt = false;
  let swingPatternIndex = 0;

  soundManager.playBossRoar();

  function hideAllTelegraphs(): void {
    slamTelegraphGroup.visible = false;
    cleaveTelegraphGroup.visible = false;
    chargeTelegraphGroup.visible = false;
  }

  function resolveBossCollisions(): void {
    const bossRadius = 1.35;
    const maxArenaRadius = 16.8;
    const r = Math.hypot(root.position.x, root.position.z);
    if (r > maxArenaRadius && r > 0.0001) {
      const s = maxArenaRadius / r;
      root.position.x *= s;
      root.position.z *= s;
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

  function beginAttackTelegraph(type: BossAttackType, playerPos: THREE.Vector3): void {
    currentAttack = type;
    phaseState = 'telegraph';
    stateTimer = 0;

    const dx = playerPos.x - root.position.x;
    const dz = playerPos.z - root.position.z;
    if (Math.hypot(dx, dz) > 0.05) {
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
    } else if (type === 'cleave') {
      stateDuration = CLEAVE_CHARGE_TIME;
      cleaveTelegraphGroup.visible = true;
      cleaveTelegraphGroup.position.set(lockedOriginX, 0, lockedOriginZ);
      cleaveTelegraphGroup.rotation.y = lockedYaw;
      cleaveFillSector.scale.set(0.01, 0.01, 1);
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
    obsidianMat.emissive.setHex(0xffffff);
    obsidianMat.emissiveIntensity = 1.8;
    goldTrimMat.emissive.setHex(0xffffff);
    goldTrimMat.emissiveIntensity = 2.0;
  }

  function restoreMaterials(): void {
    obsidianMat.emissive.setHex(0x000000);
    obsidianMat.emissiveIntensity = 0;
    goldTrimMat.emissive.setHex(0x6d4206);
    goldTrimMat.emissiveIntensity = 0.55;
  }

  function checkBossSwordHit(
    swordHitbox: SwordHitbox | readonly SwordHitbox[]
  ): { didHit: boolean; killed: boolean } {
    if (phaseState === 'dying' || phaseState === 'dead') {
      return { didHit: false, killed: false };
    }

    const hitboxes: readonly SwordHitbox[] = Array.isArray(swordHitbox)
      ? swordHitbox
      : [swordHitbox];

    let didHitAny = false;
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
      const hitByArc = hb.reach > 0 && dist < hb.reach + 0.9 && (hb.isRadial ? true : dot > -0.25);
      const hitByBlade = bladeDist < hb.radius + 1.3;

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
      hp = Math.max(0, hp - hb.damage);
      didHitAny = true;
      applyFlashWhite();

      const sparkX = bx - (dist > 0.01 ? (dx / dist) * 0.7 : 0);
      const sparkZ = bz - (dist > 0.01 ? (dz / dist) * 0.7 : 0);
      spawnSparks(sparkX, 1.85, sparkZ, 0xfbbf24, 16, 6.8, 0.36);
      soundManager.playHit();

      if (hp <= 0) {
        phaseState = 'dying';
        currentAttack = null;
        deathTimer = 1.15;
        hideAllTelegraphs();
        spawnSparks(bx, 2.0, bz, 0xf59e0b, 38, 9.5, 0.72);
        spawnShockwave(bx, bz, 0xfbbf24, 7.2);
        spawnBossLootExplosion(bx, bz);
        soundManager.playUnlockSkin();
        killed = true;
        break;
      }
    }

    return { didHit: didHitAny, killed };
  }

  function updateVfxAndLoot(dt: number, playerPos: THREE.Vector3): number {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        scene.remove(s.mesh);
        s.mesh.material.dispose();
        sparks.splice(i, 1);
        continue;
      }
      s.vy -= s.gravity * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.05, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      const t = s.life / s.maxLife;
      s.mesh.scale.setScalar(t);
      s.mesh.material.opacity = t;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        scene.remove(sw.mesh);
        sw.mesh.material.dispose();
        shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const scale = THREE.MathUtils.lerp(0.6, sw.maxScale, 1 - Math.pow(1 - p, 2));
      sw.mesh.scale.setScalar(scale);
      sw.mesh.material.opacity = (1 - p) * 0.88;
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

        const r = Math.hypot(pos.x, pos.z);
        if (r > 17.4) {
          const clampScale = 17.4 / r;
          pos.x *= clampScale;
          pos.z *= clampScale;
          d.vx *= -0.45;
          d.vz *= -0.45;
        }

        if (pos.y <= groundY) {
          pos.y = groundY;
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
        pos.y = groundY + Math.sin(elapsed * 3.8 + d.phase) * 0.09;
        d.mesh.rotation.y += 2.8 * dt;
      }
    }

    return collected;
  }

  function update(
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    playerInvulnerable = false
  ): BossUpdateResult {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (dt <= 0) {
      return {
        didHitBoss: false,
        bossKilled: false,
        playerDamaged: 0,
        attackerPos: null,
        collectedShards: 0,
        hp,
        maxHp: BOSS_MAX_HP,
        name: BOSS_NAME,
      };
    }

    elapsed += dt;

    // 閃白計時歸位
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) {
        restoreMaterials();
      }
    }

    // 胸口日蝕核心與雙層浮動肩甲常態動態
    eclipseCoreMesh.rotation.y += dt * 1.8;
    coreOrbitRingA.rotation.z += dt * 1.4;
    coreOrbitRingB.rotation.y -= dt * 2.1;
    eclipseCoreMat.emissiveIntensity = 3.1 + Math.sin(elapsed * 3.5) * 0.55;
    coreLight.intensity = 2.4 + Math.sin(elapsed * 3.5) * 0.4;

    for (let i = 0; i < floatingPauldrons.length; i++) {
      floatingPauldrons[i].position.y = 1.54 + Math.sin(elapsed * 2.4 + i * 1.2) * 0.055;
    }

    const hitRes = checkBossSwordHit(swordHitbox);
    let playerDamaged = 0;
    let attackerPos: THREE.Vector3 | null = null;

    if (phaseState === 'dying') {
      deathTimer -= dt;
      const ratio = Math.max(0, deathTimer / 1.15);
      bodyRig.position.y = -(1 - ratio) * 1.1;
      torsoPivot.rotation.x = (1 - ratio) * 0.65;
      root.scale.setScalar(0.35 + ratio * 0.65);

      if (deathTimer <= 0) {
        phaseState = 'dead';
        root.visible = false;
      }
    } else if (phaseState !== 'dead') {
      const dx = playerPos.x - root.position.x;
      const dz = playerPos.z - root.position.z;
      const dist = Math.hypot(dx, dz);

      if (phaseState === 'idle_chase') {
        attackCooldown = Math.max(0, attackCooldown - dt);

        if (dist > 0.05) {
          const targetYaw = Math.atan2(dx, dz);
          root.rotation.y = lerpAngle(root.rotation.y, targetYaw, 1 - Math.exp(-4.5 * dt));
        }

        // 重裝巨像沉穩邁步逼近主角
        const moveSpeed = dist > 3.6 ? 2.45 : 0;
        if (moveSpeed > 0) {
          root.position.x += (dx / dist) * moveSpeed * dt;
          root.position.z += (dz / dist) * moveSpeed * dt;
          const stepPhase = elapsed * 5.2;
          legPivots[0].rotation.x = Math.sin(stepPhase) * 0.28;
          legPivots[1].rotation.x = -Math.sin(stepPhase) * 0.28;
          bodyRig.position.y = Math.abs(Math.sin(stepPhase)) * 0.08;
        } else {
          legPivots[0].rotation.x = THREE.MathUtils.lerp(legPivots[0].rotation.x, 0, 8 * dt);
          legPivots[1].rotation.x = THREE.MathUtils.lerp(legPivots[1].rotation.x, 0, 8 * dt);
          bodyRig.position.y = Math.sin(elapsed * 2.0) * 0.03;
        }

        // 待機持斧姿勢平滑歸位
        torsoPivot.rotation.x = THREE.MathUtils.lerp(torsoPivot.rotation.x, 0.05, 6 * dt);
        torsoPivot.rotation.y = THREE.MathUtils.lerp(torsoPivot.rotation.y, 0, 6 * dt);
        armPivotR.rotation.set(
          THREE.MathUtils.lerp(armPivotR.rotation.x, -0.35, 6 * dt),
          THREE.MathUtils.lerp(armPivotR.rotation.y, 0, 6 * dt),
          THREE.MathUtils.lerp(armPivotR.rotation.z, -0.18, 6 * dt)
        );
        armPivotL.rotation.set(
          THREE.MathUtils.lerp(armPivotL.rotation.x, -0.25, 6 * dt),
          THREE.MathUtils.lerp(armPivotL.rotation.y, 0, 6 * dt),
          THREE.MathUtils.lerp(armPivotL.rotation.z, 0.16, 6 * dt)
        );

        // 依距離與輪替挑選三大招式
        if (attackCooldown <= 0) {
          let chosen: BossAttackType;
          if (dist >= 7.2) {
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

        if (currentAttack === 'slam') {
          slamFillCircle.scale.set(progress, progress, 1);
          // 雙手舉斧高舉蓄力
          torsoPivot.rotation.x = THREE.MathUtils.lerp(0.05, -0.26, progress);
          armPivotR.rotation.x = THREE.MathUtils.lerp(-0.35, -2.55, progress);
          armPivotR.rotation.z = THREE.MathUtils.lerp(-0.18, 0.25, progress);
          armPivotL.rotation.x = THREE.MathUtils.lerp(-0.25, -2.45, progress);
          armPivotL.rotation.z = THREE.MathUtils.lerp(0.16, -0.25, progress);
          eclipseCoreMat.emissiveIntensity = 3.3 + progress * 3.5;

          if (stateTimer >= stateDuration) {
            // 蓄力滿瞬間重砸地面！
            hideAllTelegraphs();
            phaseState = 'execute';
            stateTimer = 0;
            stateDuration = 0.26;
            torsoPivot.rotation.x = 0.34;
            armPivotR.rotation.x = -0.05;
            armPivotL.rotation.x = -0.15;

            const impactX = root.position.x + Math.sin(lockedYaw) * 1.4;
            const impactZ = root.position.z + Math.cos(lockedYaw) * 1.4;
            spawnShockwave(root.position.x, root.position.z, 0xfbbf24, SLAM_RADIUS * 1.1);
            spawnSparks(impactX, 0.25, impactZ, 0xf59e0b, 32, 9.5, 0.55);
            soundManager.playBossSlam();

            const distToCenter = Math.hypot(
              playerPos.x - lockedOriginX,
              playerPos.z - lockedOriginZ
            );
            if (!playerInvulnerable && distToCenter <= SLAM_RADIUS && playerPos.y < 1.25) {
              playerDamaged += SLAM_DAMAGE;
              attackerPos = root.position.clone();
            }
          }
        } else if (currentAttack === 'cleave') {
          cleaveFillSector.scale.set(progress, progress, 1);
          // 右側大幅拉斧蓄力
          torsoPivot.rotation.y = THREE.MathUtils.lerp(0, -0.78, progress);
          armPivotR.rotation.set(
            THREE.MathUtils.lerp(-0.35, -1.15, progress),
            THREE.MathUtils.lerp(0, -0.95, progress),
            THREE.MathUtils.lerp(-0.18, -0.82, progress)
          );
          eclipseCoreMat.emissiveIntensity = 3.3 + progress * 2.8;

          if (stateTimer >= stateDuration) {
            hideAllTelegraphs();
            phaseState = 'execute';
            stateTimer = 0;
            stateDuration = 0.22;

            // 快速橫掃揮出
            torsoPivot.rotation.y = 0.92;
            armPivotR.rotation.set(-1.1, 1.15, -0.9);
            const sweepX = root.position.x + Math.sin(lockedYaw) * 2.4;
            const sweepZ = root.position.z + Math.cos(lockedYaw) * 2.4;
            spawnSparks(sweepX, 1.1, sweepZ, 0xfcd34d, 22, 8.2, 0.42);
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
              playerPos.y < 1.3
            ) {
              playerDamaged += CLEAVE_DAMAGE;
              attackerPos = root.position.clone();
            }
          }
        } else if (currentAttack === 'charge') {
          chargeFillRect.scale.set(1, progress, 1);
          chargeFillRect.position.z = (CHARGE_LENGTH * 0.5) * progress;

          // 低伏蓄力衝鋒姿態
          torsoPivot.rotation.x = THREE.MathUtils.lerp(0.05, 0.32, progress);
          armPivotR.rotation.set(-0.6, 0.2, -0.45);
          armPivotL.rotation.set(-0.7, -0.2, 0.35);
          eclipseCoreMat.emissiveIntensity = 3.5 + progress * 3.5;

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
          legPivots[0].rotation.x = Math.sin(runWave) * 0.45;
          legPivots[1].rotation.x = -Math.sin(runWave) * 0.45;

          if (Math.random() < 0.65) {
            spawnSparks(root.position.x, 0.3, root.position.z, 0xf59e0b, 2, 4.2, 0.24);
          }

          const hitDist = Math.hypot(
            playerPos.x - root.position.x,
            playerPos.z - root.position.z
          );
          if (!chargeHitDealt && !playerInvulnerable && hitDist < 1.65 && playerPos.y < 1.45) {
            chargeHitDealt = true;
            playerDamaged += CHARGE_DAMAGE;
            attackerPos = root.position.clone();
            soundManager.playHit();
          }

          if (Math.hypot(root.position.x, root.position.z) > 16.4) {
            stateTimer = stateDuration;
          }
        }

        if (stateTimer >= stateDuration) {
          phaseState = 'recover';
          stateTimer = 0;
          stateDuration = currentAttack === 'slam' ? 0.95 : 0.72;
        }
      } else if (phaseState === 'recover') {
        stateTimer += dt;
        torsoPivot.rotation.x = THREE.MathUtils.lerp(torsoPivot.rotation.x, 0.08, 6 * dt);
        torsoPivot.rotation.y = THREE.MathUtils.lerp(torsoPivot.rotation.y, 0, 6 * dt);
        armPivotR.rotation.x = THREE.MathUtils.lerp(armPivotR.rotation.x, -0.35, 6 * dt);
        armPivotL.rotation.x = THREE.MathUtils.lerp(armPivotL.rotation.x, -0.25, 6 * dt);
        legPivots[0].rotation.x = THREE.MathUtils.lerp(legPivots[0].rotation.x, 0, 8 * dt);
        legPivots[1].rotation.x = THREE.MathUtils.lerp(legPivots[1].rotation.x, 0, 8 * dt);

        if (stateTimer >= stateDuration) {
          phaseState = 'idle_chase';
          currentAttack = null;
          attackCooldown = 1.15;
        }
      }

      resolveBossCollisions();
    }

    const collectedShards = updateVfxAndLoot(dt, playerPos);

    return {
      didHitBoss: hitRes.didHit,
      bossKilled: hitRes.killed,
      playerDamaged,
      attackerPos,
      collectedShards,
      hp,
      maxHp: BOSS_MAX_HP,
      name: BOSS_NAME,
    };
  }

  function dispose(): void {
    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;

    for (let i = 0; i < sparks.length; i++) {
      scene.remove(sparks[i].mesh);
      sparks[i].mesh.material.dispose();
    }
    sparks.length = 0;

    for (let i = 0; i < shockwaves.length; i++) {
      scene.remove(shockwaves[i].mesh);
      shockwaves[i].mesh.material.dispose();
    }
    shockwaves.length = 0;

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

    coreLight.dispose();
  }

  return {
    root,
    update,
    getState: () => ({
      hp,
      maxHp: BOSS_MAX_HP,
      name: BOSS_NAME,
      alive: phaseState !== 'dead' && phaseState !== 'dying',
      dying: phaseState === 'dying',
      currentAttack,
    }),
    setObstacles: (obstacles: readonly BossObstacle[]) => {
      worldObstacles = obstacles;
    },
    dispose,
  };
}
