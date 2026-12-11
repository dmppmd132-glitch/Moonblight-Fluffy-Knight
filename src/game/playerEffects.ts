import * as THREE from 'three';
import type { SwordHitbox } from './player';
import { soundManager } from './sound';

const BURST_PARTICLE_POOL_SIZE = 64;
const IMPACT_RING_POOL_SIZE = 16;
const ULT_SLASH_ARC_POOL_SIZE = 14;
const ULT_AFTERIMAGE_POOL_SIZE = 12;
const KATANA_FLASH_POOL_SIZE = 24;
const KATANA_THUNDER_POOL_SIZE = 24;
const ARROW_MESH_POOL_LIMIT = 32;
const GLIDE_TRAIL_INTERVAL = 0.075;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function createCrescentWaveGeometry(innerR: number, outerR: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const segs = 22;
  const halfAngle = Math.PI * 0.44;
  for (let i = 0; i <= segs; i++) {
    const a = THREE.MathUtils.lerp(-halfAngle, halfAngle, i / segs);
    const x = Math.sin(a) * outerR;
    const y = Math.cos(a) * outerR - innerR * 0.35;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(-halfAngle, halfAngle, i / segs);
    const edgeT = Math.abs(i / segs - 0.5) * 2;
    const r = THREE.MathUtils.lerp(innerR, outerR * 0.96, edgeT * edgeT);
    const x = Math.sin(a) * r;
    const y = Math.cos(a) * r - innerR * 0.35;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.07);
  return geo;
}

interface BurstParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ImpactRing {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface ActiveProjectile {
  kind:
    | 'magic_orb'
    | 'starlight_arrow'
    | 'piercing_arrow'
    | 'crescent_wave'
    | 'twin_wave'
    | 'signal_arrow';
  mesh: THREE.Group;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  life: number;
  maxLife: number;
  damage: number;
  radius: number;
  piercing: boolean;
  homing: boolean;
  consumed: boolean;
  attackId: number;
  trailTimer: number;
  trailColor: number;
  hitbox: SwordHitbox;
}

interface StarfallZone {
  mesh: THREE.Group;
  pillarMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  x: number;
  groundY: number;
  z: number;
  elapsed: number;
  duration: number;
  pulseIndex: number;
  bonusDamage: number;
  leapHeavyMult: number;
  hasCustomColor: boolean;
  primaryColor: number;
  accentColor: number;
}

interface BlackHoleZone {
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  diskMat: THREE.MeshBasicMaterial;
  outerRingMat: THREE.MeshBasicMaterial;
  x: number;
  groundY: number;
  z: number;
  elapsed: number;
  pullDuration: number;
  pullTickTimer: number;
  detonated: boolean;
  bonusDamage: number;
  leapHeavyMult: number;
  hasCustomColor: boolean;
  primaryColor: number;
  accentColor: number;
}

export interface BeamZoneHandle {
  mesh: THREE.Group;
  length: number;
  duration: number;
  hitbox: SwordHitbox;
}

interface BeamZone extends BeamZoneHandle {
  kind: 'aurora_beam' | 'orbital_cannon';
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  dirX: number;
  dirZ: number;
  radius: number;
  elapsed: number;
  tickTimer: number;
  damagePerTick: number;
}

interface FallingArrow {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vy: number;
}

interface ArrowRainZone {
  ringGroup: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  centerX: number;
  groundY: number;
  centerZ: number;
  radius: number;
  elapsed: number;
  delay: number;
  duration: number;
  spawnedCount: number;
  totalArrows: number;
  leapHeavyMult: number;
  arrows: FallingArrow[];
  primaryColor: number;
  accentColor: number;
}

interface UltMeteorZone {
  group: THREE.Group;
  swordGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  pillarMesh: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  tx: number;
  groundY: number;
  tz: number;
  elapsed: number;
  slamTime: number;
  duration: number;
  impactDone: boolean;
  damage: number;
  radius: number;
  primaryColor: number;
  accentColor: number;
}

interface UltSlashArc {
  active: boolean;
  mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface UltAfterimage {
  active: boolean;
  mesh: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface UltCoronaZone {
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  ringMat1: THREE.MeshBasicMaterial;
  ringMat2: THREE.MeshBasicMaterial;
  ringMesh1: THREE.Mesh;
  ringMesh2: THREE.Mesh;
  orbNodes: THREE.Group[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  x: number;
  groundY: number;
  z: number;
  elapsed: number;
  duration: number;
  secondBurstDone: boolean;
  accentColor: number;
}

interface UltScytheZone {
  group: THREE.Group;
  ring1: THREE.Mesh;
  ring2: THREE.Mesh;
  groundRing: THREE.Mesh;
  mat1: THREE.MeshBasicMaterial;
  mat2: THREE.MeshBasicMaterial;
  groundMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  elapsed: number;
  duration: number;
}

interface UltStarlightArrowRainZone {
  ringGroup: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  centerX: number;
  groundY: number;
  centerZ: number;
  radius: number;
  elapsed: number;
  duration: number;
  spawnedCount: number;
  totalArrows: number;
  pulseIndex: number;
  arrows: FallingArrow[];
  primaryColor: number;
  accentColor: number;
}

interface UltKatanaSlash {
  active: boolean;
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScaleX: number;
  endScaleX: number;
}

interface UltKatanaThunder {
  active: boolean;
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface UltGreatswordCleaveZone {
  group: THREE.Group;
  arcMesh: THREE.Mesh;
  ring1: THREE.Mesh;
  ring2: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
  ring1Mat: THREE.MeshBasicMaterial;
  ring2Mat: THREE.MeshBasicMaterial;
  fissureMat?: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  elapsed: number;
  duration: number;
}

interface UltKatanaRiftZone {
  group: THREE.Group;
  outerBeam: THREE.Mesh;
  coreBeam: THREE.Mesh;
  groundRift: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  groundMat: THREE.MeshBasicMaterial;
  materials: THREE.Material[];
  length: number;
  elapsed: number;
  duration: number;
}

interface UltStaffCircleZone {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  prismNodes: THREE.Mesh[];
  prismMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  x: number;
  groundY: number;
  z: number;
  radius: number;
  elapsed: number;
  duration: number;
}

export type WeaponSlashEffectSpec =
  | {
      kind: 'katana_flash';
      x: number;
      y: number;
      z: number;
      length: number;
      yaw: number;
      pitch: number;
      roll: number;
      maxLife?: number;
      colorHex?: number;
    }
  | {
      kind: 'impact_ring';
      x: number;
      z: number;
      colorHex: number;
      startScale: number;
      endScale: number;
      life: number;
      y?: number;
    }
  | {
      kind: 'afterimage';
      x: number;
      y: number;
      z: number;
      yaw: number;
      colorHex?: number;
    }
  | {
      kind: 'c1_guard_break';
      x: number;
      y: number;
      z: number;
      groundY: number;
      yaw: number;
      colorHex?: number;
    }
  | {
      kind: 'c2_rising_dragon';
      x: number;
      y: number;
      z: number;
      groundY: number;
      yaw: number;
      colorHex?: number;
    }
  | {
      kind: 'c3_whirlwind_break';
      x: number;
      y: number;
      z: number;
      groundY: number;
      colorHex?: number;
      radius?: number;
    }
  | {
      kind: 'c4_radial_blast';
      x: number;
      y: number;
      z: number;
      groundY: number;
      colorHex?: number;
      radius?: number;
    }
  | {
      kind: 'vortex_pull';
      x: number;
      y: number;
      z: number;
      groundY: number;
      colorHex?: number;
      radius?: number;
    }
  | {
      kind: 'arcane_sigil';
      x: number;
      y: number;
      z: number;
      groundY: number;
      colorHex?: number;
      radius?: number;
    };

export type ProjectileEffectSpec =
  | {
      kind: 'magic_orb';
      startPos: THREE.Vector3;
      dirX: number;
      dirZ: number;
      damage: number;
      speed?: number;
      knockup?: number;
      isUlt?: boolean;
      isHeavyOrLeap?: boolean;
    }
  | {
      kind: 'starlight_arrow';
      startPos: THREE.Vector3;
      dirX: number;
      dirZ: number;
      damage?: number;
      speed?: number;
      piercing?: boolean;
      homing?: boolean;
      range?: number;
      scale?: number;
      radius?: number;
      poiseDamage?: number;
      shieldBreakMult?: number;
      knockup?: number;
      stunDuration?: number;
      colorHex?: number;
      isUlt?: boolean;
      isHeavyOrLeap?: boolean;
    }
  | {
      kind: 'signal_arrow';
      startPos: THREE.Vector3;
    }
  | {
      kind: 'crescent_wave' | 'twin_wave';
      startPos: THREE.Vector3;
      dirX: number;
      dirZ: number;
      damage?: number;
      speed?: number;
      life?: number;
      scale?: number;
      colorHex?: number;
      poiseDamage?: number;
      shieldBreakMult?: number;
      knockup?: number;
      stunDuration?: number;
      isHeavyOrUlt?: boolean;
      isUlt?: boolean;
      isResonanceWave?: boolean;
    };

export type ZoneEffectSpec =
  | { kind: 'starfall'; x: number; z: number; groundY: number; bonusDamage?: number }
  | { kind: 'black_hole'; x: number; z: number; groundY: number; bonusDamage?: number }
  | { kind: 'arrow_rain'; x: number; z: number; groundY: number };

export type UltEffectSpec =
  | { kind: 'meteor'; x: number; z: number; groundY: number; facingYaw: number; damage?: number; radius?: number }
  | { kind: 'gs_eclipse_cleave'; x: number; z: number; groundY: number; facingYaw: number; isFinale?: boolean }
  | { kind: 'twin_slash_arcs'; x: number; y: number; z: number; facingYaw: number; crimsonAccent?: boolean }
  | { kind: 'twin_eclipse_cross'; x: number; y: number; z: number; groundY: number; facingYaw: number }
  | { kind: 'corona'; x: number; z: number; groundY: number }
  | { kind: 'staff_eclipse_circle'; x: number; z: number; groundY: number; radius?: number; duration?: number }
  | { kind: 'scythe_ring'; x: number; z: number; groundY: number; scale?: number; isFinale?: boolean }
  | {
      kind: 'katana_thunder';
      x: number;
      y: number;
      z: number;
      targetX?: number;
      targetY?: number;
      targetZ?: number;
      isVertical?: boolean;
      scale?: number;
      colorHex?: number;
    }
  | {
      kind: 'katana_dragon_rift';
      x: number;
      y: number;
      z: number;
      groundY: number;
      facingYaw: number;
      length?: number;
    }
  | {
      kind: 'starlight_rain';
      x: number;
      z: number;
      groundY: number;
      radius?: number;
      totalArrows?: number;
      eclipsePalette?: boolean;
    };

export interface PlayerEffectsCallbacks {
  allocAttackId: () => number;
  scaleDamage: (baseDamage: number) => number;
  rollExtraHitCrit: (alreadyCrit?: boolean) => { isCrit: boolean; damageMult: number };
  getCombatModifiers: () => {
    poiseBreakMultBonus: number;
    resonanceRadiusMult: number;
    spiritPoiseBreakMult: number;
    leapAndHeavyDamageMult: number;
  };
  isHeavyOrLeapAction?: () => boolean;
  isDodgeLeapSlash?: () => boolean;
  onEclipseBrandHit?: (hitX: number, hitZ: number, refDamage: number) => void;
  emitRadialPulse: (
    x: number,
    z: number,
    reach: number,
    damage: number,
    knockbackScale: number,
    onHit?: (hitX: number, hitZ: number) => void,
    comboStep?: number,
    y?: number,
    slowDuration?: number,
    poiseOverride?: number,
    shieldBreakMult?: number,
    isCrit?: boolean,
    isUlt?: boolean,
    isUltFinale?: boolean,
    knockup?: number,
    stunDuration?: number
  ) => void;
  onBeamRemoved?: (beam: BeamZoneHandle) => void;
}

export interface PlayerEffectsUpdateContext {
  targets?: readonly THREE.Vector3[];
  hasLockedTarget?: boolean;
  lockedTarget?: THREE.Vector3 | null;
}

export interface PlayerEffectsManager {
  setTrailColors: (trailColor: number, accentColor: number) => void;
  setCustomSlashStyle: (
    primaryColor: number | null,
    coreColor: number | null,
    iridescent?: boolean
  ) => void;
  resetGlideTrailTimer: () => void;
  spawnGlideTrail: (
    dt: number,
    elapsed: number,
    isGliding: boolean,
    x: number,
    y: number,
    z: number,
    facingYaw: number
  ) => void;
  updateFloatingOrbs: (elapsed: number, dt: number, visible: boolean, moonOrbs: number) => void;
  spawnBurstParticles: (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life: number
  ) => void;
  spawnWeaponSlash: (spec: WeaponSlashEffectSpec) => void;
  spawnProjectile: (spec: ProjectileEffectSpec) => void;
  spawnZoneEffect: (spec: ZoneEffectSpec) => void;
  spawnBeamZone: (
    kind: 'aurora_beam' | 'orbital_cannon',
    startX: number,
    startY: number,
    startZ: number,
    dirX: number,
    dirZ: number,
    duration: number,
    damagePerTick: number
  ) => BeamZoneHandle;
  spawnUltEffect: (spec: UltEffectSpec) => void;
  setStarShieldVisual: (active: boolean) => void;
  spawnChainLightning: (points: readonly THREE.Vector3[], colorHex?: number) => void;
  collectHitboxes: (out: SwordHitbox[]) => void;
  update: (dt: number, groundY: number, ctx?: PlayerEffectsUpdateContext) => void;
  clear: () => void;
  dispose: () => void;
}

export function createPlayerEffects(
  scene: THREE.Scene,
  glideParent: THREE.Object3D,
  orbParent: THREE.Object3D,
  callbacks: PlayerEffectsCallbacks
): PlayerEffectsManager {
  let currentTrailColor = 0x38bdf8;
  let currentAccentColor = 0x7dd3fc;
  let customSlashPrimary: number | null = null;
  let customSlashCore: number | null = null;
  let customSlashIridescent = false;
  let customEffectElapsed = 0;
  const _iridColor = new THREE.Color();
  let glideTrailTimer = 0;
  let lastGroundY = 0;

  // =========================================================================
  // 共用幾何與材質（武器飛行道具、法球、光柱、黑洞、弓箭、衝擊環與閃斬線）
  // =========================================================================
  const sharedGeos = {
    spark: new THREE.OctahedronGeometry(0.085, 0),
    glideRibbon: new THREE.PlaneGeometry(0.11, 0.72),
    orbCore: new THREE.SphereGeometry(0.18, 12, 10),
    orbRing: new THREE.TorusGeometry(0.28, 0.032, 6, 20),
    floatOrbCore: new THREE.SphereGeometry(0.11, 10, 8),
    floatOrbHalo: new THREE.TorusGeometry(0.17, 0.022, 6, 16),
    arrowShaft: new THREE.CylinderGeometry(0.022, 0.022, 0.92, 8),
    arrowTip: new THREE.ConeGeometry(0.072, 0.24, 6),
    arrowFin: new THREE.BoxGeometry(0.14, 0.014, 0.18),
    crescentWave: createCrescentWaveGeometry(0.95, 1.85),
    crescentCore: createCrescentWaveGeometry(1.18, 1.72),
    pillarOuter: new THREE.CylinderGeometry(2.35, 2.75, 13.5, 24, 1, true),
    pillarCore: new THREE.CylinderGeometry(0.95, 1.2, 13.5, 16),
    pillarRing: new THREE.RingGeometry(2.85, 3.38, 36),
    beamOuter: new THREE.CylinderGeometry(0.55, 0.55, 1, 16, 1, true),
    beamCore: new THREE.CylinderGeometry(0.22, 0.22, 1, 12),
    blackHoleCore: new THREE.SphereGeometry(0.72, 18, 14),
    blackHoleDisk: new THREE.RingGeometry(0.9, 3.35, 36),
    blackHoleOuter: new THREE.RingGeometry(3.4, 3.75, 42),
    rainRing: new THREE.RingGeometry(3.75, 4.02, 42),
    rainFill: new THREE.CircleGeometry(3.96, 42),
    impactRing: new THREE.RingGeometry(0.42, 0.75, 28),
    phantomHead: new THREE.SphereGeometry(0.24, 10, 8),
    phantomBody: new THREE.CylinderGeometry(0.18, 0.24, 0.52, 10),
    ultArrowBeamShaft: new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8),
    katanaFlashOuter: new THREE.BoxGeometry(0.11, 0.045, 1),
    katanaFlashCore: new THREE.BoxGeometry(0.04, 0.068, 1),
    thunderOuterSeg: new THREE.BoxGeometry(0.14, 0.14, 1),
    thunderCoreSeg: new THREE.BoxGeometry(0.055, 0.055, 1),
    fissureStrip: new THREE.PlaneGeometry(0.46, 7.6),
    riftBeamOuter: new THREE.BoxGeometry(1.18, 0.42, 1),
    riftBeamCore: new THREE.BoxGeometry(0.44, 0.22, 1),
    riftGroundStrip: new THREE.PlaneGeometry(1.65, 1),
    starShieldOuter: new THREE.TorusGeometry(0.92, 0.028, 8, 36),
    starShieldInner: new THREE.TorusGeometry(0.68, 0.02, 6, 30),
  };

  const sharedMats = {
    glideRibbonOuter: new THREE.MeshBasicMaterial({
      color: currentTrailColor,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    glideRibbonAccent: new THREE.MeshBasicMaterial({
      color: currentAccentColor,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    orbCore: new THREE.MeshBasicMaterial({
      color: 0xf3e8ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    orbRing: new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    arrowShaft: new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    arrowTip: new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crescentOuter: new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crescentCore: new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    twinWaveOuter: new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    twinWaveCore: new THREE.MeshBasicMaterial({
      color: 0xccfbf1,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crimsonWaveOuter: new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crimsonWaveCore: new THREE.MeshBasicMaterial({
      color: 0xffe4e6,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    customWaveOuter: new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    customWaveCore: new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    starShieldOuter: new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    starShieldInner: new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  };

  // =========================================================================
  // 1. 滑翔肩披風雙側氣流光帶 & 法杖周身 4 顆漂浮「月光法球」
  // =========================================================================
  const glideRibbonGroup = new THREE.Group();
  glideRibbonGroup.visible = false;
  glideParent.add(glideRibbonGroup);

  const glideRibbons: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const ribbon = new THREE.Mesh(
      sharedGeos.glideRibbon,
      side < 0 ? sharedMats.glideRibbonOuter : sharedMats.glideRibbonAccent
    );
    ribbon.position.set(side * 0.21, 0.54, -0.56);
    ribbon.rotation.set(Math.PI * 0.44, side * 0.14, 0);
    glideRibbonGroup.add(ribbon);
    glideRibbons.push(ribbon);
  }

  const floatingOrbGroup = new THREE.Group();
  floatingOrbGroup.position.set(0, 1.02, 0);
  floatingOrbGroup.visible = false;
  orbParent.add(floatingOrbGroup);
  const floatingOrbNodes: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const node = new THREE.Group();
    const core = new THREE.Mesh(sharedGeos.floatOrbCore, sharedMats.orbCore);
    const halo = new THREE.Mesh(sharedGeos.floatOrbHalo, sharedMats.orbRing);
    halo.rotation.x = Math.PI * 0.35;
    node.add(core);
    node.add(halo);
    node.visible = false;
    floatingOrbGroup.add(node);
    floatingOrbNodes.push(node);
  }

  const starShieldGroup = new THREE.Group();
  starShieldGroup.position.set(0, 0.84, 0);
  starShieldGroup.visible = false;
  const starShieldOuterRing = new THREE.Mesh(
    sharedGeos.starShieldOuter,
    sharedMats.starShieldOuter
  );
  starShieldOuterRing.rotation.x = Math.PI * 0.5;
  const starShieldInnerRing = new THREE.Mesh(
    sharedGeos.starShieldInner,
    sharedMats.starShieldInner
  );
  starShieldInnerRing.rotation.x = Math.PI * 0.34;
  starShieldInnerRing.rotation.z = Math.PI * 0.16;
  starShieldGroup.add(starShieldOuterRing);
  starShieldGroup.add(starShieldInnerRing);
  orbParent.add(starShieldGroup);

  // =========================================================================
  // 2. 預分配物件池（火花粒子、地面衝擊環、雙刀殘影弧、角色殘影、太刀閃斬、箭矢網格）
  // =========================================================================
  const particles: BurstParticle[] = [];
  for (let i = 0; i < BURST_PARTICLE_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedGeos.spark, mat);
    mesh.visible = false;
    scene.add(mesh);
    particles.push({
      mesh,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.3,
    });
  }
  let particlePoolCursor = 0;

  const impactRings: ImpactRing[] = [];
  for (let i = 0; i < IMPACT_RING_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(sharedGeos.impactRing, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.visible = false;
    scene.add(mesh);
    impactRings.push({
      mesh,
      active: false,
      life: 0,
      maxLife: 0.3,
      startScale: 1,
      endScale: 2,
    });
  }
  let impactRingPoolCursor = 0;

  const ultSlashArcs: UltSlashArc[] = [];
  for (let i = 0; i < ULT_SLASH_ARC_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedGeos.crescentWave, mat);
    mesh.visible = false;
    scene.add(mesh);
    ultSlashArcs.push({
      active: false,
      mesh,
      life: 0,
      maxLife: 0.24,
      startScale: 1.35,
      endScale: 2.65,
    });
  }
  let ultSlashArcPoolCursor = 0;

  const ultAfterimages: UltAfterimage[] = [];
  for (let i = 0; i < ULT_AFTERIMAGE_POOL_SIZE; i++) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const body = new THREE.Mesh(sharedGeos.phantomBody, mat);
    body.position.y = 0.48;
    const head = new THREE.Mesh(sharedGeos.phantomHead, mat);
    head.position.y = 0.94;
    group.add(body);
    group.add(head);
    group.visible = false;
    scene.add(group);
    ultAfterimages.push({
      active: false,
      mesh: group,
      mat,
      life: 0,
      maxLife: 0.34,
    });
  }
  let ultAfterimagePoolCursor = 0;

  const ultKatanaSlashes: UltKatanaSlash[] = [];
  for (let i = 0; i < KATANA_FLASH_POOL_SIZE; i++) {
    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffe4e6,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(sharedGeos.katanaFlashOuter, outerMat);
    const coreMesh = new THREE.Mesh(sharedGeos.katanaFlashCore, coreMat);
    group.add(outerMesh);
    group.add(coreMesh);
    group.visible = false;
    scene.add(group);
    ultKatanaSlashes.push({
      active: false,
      group,
      outerMesh,
      coreMesh,
      outerMat,
      coreMat,
      life: 0,
      maxLife: 0.34,
      startScaleX: 1.6,
      endScaleX: 0.14,
    });
  }
  let ultKatanaSlashPoolCursor = 0;

  const ultKatanaThunders: UltKatanaThunder[] = [];
  for (let i = 0; i < KATANA_THUNDER_POOL_SIZE; i++) {
    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let s = 0; s < 3; s++) {
      const segGroup = new THREE.Group();
      const outerSeg = new THREE.Mesh(sharedGeos.thunderOuterSeg, outerMat);
      const coreSeg = new THREE.Mesh(sharedGeos.thunderCoreSeg, coreMat);
      segGroup.add(outerSeg);
      segGroup.add(coreSeg);
      group.add(segGroup);
    }
    group.visible = false;
    scene.add(group);
    ultKatanaThunders.push({
      active: false,
      group,
      outerMat,
      coreMat,
      life: 0,
      maxLife: 0.28,
    });
  }
  let ultKatanaThunderPoolCursor = 0;

  const projectiles: ActiveProjectile[] = [];
  const starfallZones: StarfallZone[] = [];
  const blackHoleZones: BlackHoleZone[] = [];
  const beamZones: BeamZone[] = [];
  const arrowRainZones: ArrowRainZone[] = [];
  const ultMeteorZones: UltMeteorZone[] = [];
  const ultCoronaZones: UltCoronaZone[] = [];
  const ultScytheZones: UltScytheZone[] = [];
  const ultStarlightRainZones: UltStarlightArrowRainZone[] = [];
  const ultGreatswordCleaveZones: UltGreatswordCleaveZone[] = [];
  const ultStaffCircleZones: UltStaffCircleZone[] = [];
  const ultKatanaRiftZones: UltKatanaRiftZone[] = [];
  const arrowMeshPool: THREE.Group[] = [];

  // =========================================================================
  // 3. 內部生成與資源回收輔助函式
  // =========================================================================
  function buildArrowMesh(scale = 1): THREE.Group {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(sharedGeos.arrowShaft, sharedMats.arrowShaft);
    shaft.rotation.x = Math.PI * 0.5;
    g.add(shaft);

    const tip = new THREE.Mesh(sharedGeos.arrowTip, sharedMats.arrowTip);
    tip.rotation.x = Math.PI * 0.5;
    tip.position.z = 0.52;
    g.add(tip);

    const finH = new THREE.Mesh(sharedGeos.arrowFin, sharedMats.arrowTip);
    finH.position.z = -0.36;
    g.add(finH);

    const finV = new THREE.Mesh(sharedGeos.arrowFin, sharedMats.arrowTip);
    finV.rotation.z = Math.PI * 0.5;
    finV.position.z = -0.36;
    g.add(finV);
    g.scale.setScalar(scale);
    return g;
  }

  function acquireArrowMesh(scale = 1): THREE.Group {
    const recycled = arrowMeshPool.pop();
    if (recycled) {
      recycled.rotation.set(0, 0, 0);
      recycled.scale.setScalar(scale);
      recycled.visible = true;
      return recycled;
    }
    return buildArrowMesh(scale);
  }

  function releaseArrowMesh(mesh: THREE.Group): void {
    scene.remove(mesh);
    if (mesh.children.length === 4 && arrowMeshPool.length < ARROW_MESH_POOL_LIMIT) {
      mesh.visible = false;
      arrowMeshPool.push(mesh);
    }
  }

  function setTrailColors(trailColor: number, accentColor: number): void {
    currentTrailColor = trailColor;
    currentAccentColor = accentColor;
    sharedMats.glideRibbonOuter.color.setHex(trailColor);
    sharedMats.glideRibbonAccent.color.setHex(accentColor);
  }

  function setCustomSlashStyle(
    primaryColor: number | null,
    coreColor: number | null,
    iridescent = false
  ): void {
    customSlashPrimary = primaryColor;
    customSlashCore = coreColor;
    customSlashIridescent = primaryColor !== null && iridescent;
    if (primaryColor !== null) {
      sharedMats.customWaveOuter.color.setHex(primaryColor);
      sharedMats.orbRing.color.setHex(primaryColor);
      sharedMats.arrowShaft.color.setHex(primaryColor);
    } else {
      sharedMats.customWaveOuter.color.setHex(0x38bdf8);
      sharedMats.orbRing.color.setHex(0xa855f7);
      sharedMats.arrowShaft.color.setHex(0xfacc15);
    }
    if (coreColor !== null) {
      sharedMats.customWaveCore.color.setHex(coreColor);
      sharedMats.orbCore.color.setHex(coreColor);
      sharedMats.arrowTip.color.setHex(coreColor);
    } else {
      sharedMats.customWaveCore.color.setHex(0xe0f2fe);
      sharedMats.orbCore.color.setHex(0xf3e8ff);
      sharedMats.arrowTip.color.setHex(0xfef9c3);
    }
  }

  function resetGlideTrailTimer(): void {
    glideTrailTimer = 0;
  }

  function setStarShieldVisual(active: boolean): void {
    starShieldGroup.visible = active;
  }

  function spawnChainLightning(points: readonly THREE.Vector3[], colorHex = 0x22d3ee): void {
    if (points.length < 2) return;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      spawnKatanaThunder(a.x, a.y, a.z, b.x, b.y, b.z, 1.12, colorHex, 0.28, 0xe0f2fe);
      spawnBurstParticles(b.x, b.y, b.z, colorHex, 5, 4.6, 0.22);
    }
  }

  function spawnBurstParticles(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life: number
  ): void {
    for (let i = 0; i < count; i++) {
      let sp: BurstParticle | null = null;
      for (let j = 0; j < particles.length; j++) {
        const idx = (particlePoolCursor + j) % particles.length;
        if (!particles[idx].active) {
          particlePoolCursor = (idx + 1) % particles.length;
          sp = particles[idx];
          break;
        }
      }
      if (!sp) {
        sp = particles[particlePoolCursor];
        particlePoolCursor = (particlePoolCursor + 1) % particles.length;
      }

      sp.active = true;
      sp.mesh.visible = true;
      sp.mesh.position.set(x, y, z);
      sp.mesh.scale.setScalar(1);
      sp.mesh.material.color.setHex(colorHex);
      sp.mesh.material.opacity = 0.95;

      const angle = Math.random() * Math.PI * 2;
      const horiz = speed * (0.45 + Math.random() * 0.75);
      sp.vx = Math.cos(angle) * horiz;
      sp.vy = speed * (0.35 + Math.random() * 0.85);
      sp.vz = Math.sin(angle) * horiz;
      sp.life = life;
      sp.maxLife = life;
    }
  }

  function spawnGlideTrail(
    dt: number,
    elapsed: number,
    isGliding: boolean,
    x: number,
    y: number,
    z: number,
    facingYaw: number
  ): void {
    if (!isGliding) {
      glideRibbonGroup.visible = false;
      glideTrailTimer = 0;
      return;
    }

    glideRibbonGroup.visible = true;
    const flutter = 0.85 + Math.sin(elapsed * 18) * 0.18;
    sharedMats.glideRibbonOuter.opacity = 0.38 + Math.sin(elapsed * 14) * 0.12;
    sharedMats.glideRibbonAccent.opacity = 0.44 + Math.cos(elapsed * 15) * 0.12;
    for (let rIdx = 0; rIdx < glideRibbons.length; rIdx++) {
      const ribbon = glideRibbons[rIdx];
      const side = rIdx === 0 ? -1 : 1;
      ribbon.scale.set(1, flutter, 1);
      ribbon.rotation.z = side * Math.sin(elapsed * 14 + rIdx) * 0.12;
    }

    glideTrailTimer += dt;
    if (glideTrailTimer >= GLIDE_TRAIL_INTERVAL) {
      glideTrailTimer = 0;
      const backX = x - Math.sin(facingYaw) * 0.24;
      const backZ = z - Math.cos(facingYaw) * 0.24;
      spawnBurstParticles(backX, y + 0.62, backZ, currentTrailColor, 1, 1.4, 0.24);
      spawnBurstParticles(backX, y + 0.56, backZ, currentAccentColor, 1, 1.2, 0.2);
    }
  }

  function updateFloatingOrbs(
    elapsed: number,
    dt: number,
    visible: boolean,
    moonOrbs: number
  ): void {
    floatingOrbGroup.visible = visible && moonOrbs > 0;
    if (!floatingOrbGroup.visible) return;

    floatingOrbGroup.rotation.y = elapsed * 2.4;
    for (let i = 0; i < floatingOrbNodes.length; i++) {
      const node = floatingOrbNodes[i];
      node.visible = i < moonOrbs;
      if (node.visible) {
        const ang = (i / Math.max(1, moonOrbs)) * Math.PI * 2;
        node.position.set(
          Math.cos(ang) * 0.85,
          Math.sin(elapsed * 4.2 + i * 1.4) * 0.12,
          Math.sin(ang) * 0.85
        );
        node.rotation.y += dt * 4.5;
      }
    }
  }

  function spawnImpactRing(
    x: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number,
    y = lastGroundY + 0.11
  ): void {
    let ir: ImpactRing | null = null;
    for (let i = 0; i < impactRings.length; i++) {
      const idx = (impactRingPoolCursor + i) % impactRings.length;
      if (!impactRings[idx].active) {
        impactRingPoolCursor = (idx + 1) % impactRings.length;
        ir = impactRings[idx];
        break;
      }
    }
    if (!ir) {
      ir = impactRings[impactRingPoolCursor];
      impactRingPoolCursor = (impactRingPoolCursor + 1) % impactRings.length;
    }

    ir.active = true;
    ir.mesh.visible = true;
    ir.mesh.position.set(x, y, z);
    ir.mesh.scale.setScalar(startScale);
    ir.mesh.material.color.setHex(colorHex);
    ir.mesh.material.opacity = 0.88;
    ir.life = life;
    ir.maxLife = life;
    ir.startScale = startScale;
    ir.endScale = endScale;
  }

  function spawnKatanaFlashLine(
    cx: number,
    cy: number,
    cz: number,
    length: number,
    yaw: number,
    pitch: number,
    roll: number,
    maxLife = 0.34,
    outerColorHex = 0xe11d48,
    coreColorHex = 0xffe4e6
  ): void {
    let slot: UltKatanaSlash | null = null;
    for (let i = 0; i < KATANA_FLASH_POOL_SIZE; i++) {
      const idx = (ultKatanaSlashPoolCursor + i) % KATANA_FLASH_POOL_SIZE;
      if (!ultKatanaSlashes[idx].active) {
        slot = ultKatanaSlashes[idx];
        ultKatanaSlashPoolCursor = (idx + 1) % KATANA_FLASH_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = ultKatanaSlashes[ultKatanaSlashPoolCursor];
      ultKatanaSlashPoolCursor = (ultKatanaSlashPoolCursor + 1) % KATANA_FLASH_POOL_SIZE;
    }

    slot.active = true;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.startScaleX = 1.65;
    slot.endScaleX = 0.14;
    slot.outerMat.color.setHex(outerColorHex);
    slot.coreMat.color.setHex(coreColorHex);
    slot.outerMat.opacity = 0.94;
    slot.coreMat.opacity = 0.98;
    slot.outerMesh.scale.set(1, 1, length);
    slot.coreMesh.scale.set(1, 1, length * 1.05);
    slot.group.position.set(cx, cy, cz);
    slot.group.rotation.order = 'YXZ';
    slot.group.rotation.set(pitch, yaw, roll);
    slot.group.scale.set(1.65, 1.65, 1);
    slot.group.visible = true;
  }

  function spawnAfterimage(
    x: number,
    y: number,
    z: number,
    yaw: number,
    colorHex = 0x38bdf8
  ): void {
    let slot: UltAfterimage | null = null;
    for (let i = 0; i < ULT_AFTERIMAGE_POOL_SIZE; i++) {
      const idx = (ultAfterimagePoolCursor + i) % ULT_AFTERIMAGE_POOL_SIZE;
      if (!ultAfterimages[idx].active) {
        slot = ultAfterimages[idx];
        ultAfterimagePoolCursor = (idx + 1) % ULT_AFTERIMAGE_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = ultAfterimages[ultAfterimagePoolCursor];
      ultAfterimagePoolCursor = (ultAfterimagePoolCursor + 1) % ULT_AFTERIMAGE_POOL_SIZE;
    }
    slot.active = true;
    slot.life = 0.34;
    slot.maxLife = 0.34;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.56;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.y = yaw;
    slot.mesh.visible = true;
  }

  function acquireSlashArcSlot(): UltSlashArc {
    let slot: UltSlashArc | null = null;
    for (let i = 0; i < ULT_SLASH_ARC_POOL_SIZE; i++) {
      const idx = (ultSlashArcPoolCursor + i) % ULT_SLASH_ARC_POOL_SIZE;
      if (!ultSlashArcs[idx].active) {
        slot = ultSlashArcs[idx];
        ultSlashArcPoolCursor = (idx + 1) % ULT_SLASH_ARC_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = ultSlashArcs[ultSlashArcPoolCursor];
      ultSlashArcPoolCursor = (ultSlashArcPoolCursor + 1) % ULT_SLASH_ARC_POOL_SIZE;
    }
    return slot;
  }

  function spawnWeaponSlash(spec: WeaponSlashEffectSpec): void {
    const hasCustomSlash = customSlashPrimary !== null;
    const customPrimary = customSlashPrimary ?? 0x38bdf8;
    const customAccent = customSlashCore ?? 0xe0f2fe;

    if (spec.kind === 'katana_flash') {
      spawnKatanaFlashLine(
        spec.x,
        spec.y,
        spec.z,
        spec.length,
        spec.yaw,
        spec.pitch,
        spec.roll,
        spec.maxLife,
        hasCustomSlash ? customPrimary : spec.colorHex,
        hasCustomSlash ? customAccent : 0xffe4e6
      );
      return;
    }
    if (spec.kind === 'impact_ring') {
      spawnImpactRing(
        spec.x,
        spec.z,
        hasCustomSlash ? customPrimary : spec.colorHex,
        spec.startScale,
        spec.endScale,
        spec.life,
        spec.y
      );
      return;
    }
    if (spec.kind === 'afterimage') {
      spawnAfterimage(
        spec.x,
        spec.y,
        spec.z,
        spec.yaw,
        hasCustomSlash ? customPrimary : spec.colorHex
      );
      return;
    }

    if (spec.kind === 'c1_guard_break') {
      const color = hasCustomSlash ? customPrimary : (spec.colorHex ?? 0x38bdf8);
      const secondary = hasCustomSlash ? customAccent : 0xfacc15;
      const fwdX = Math.sin(spec.yaw);
      const fwdZ = Math.cos(spec.yaw);
      const fx = spec.x + fwdX * 1.45;
      const fz = spec.z + fwdZ * 1.45;
      spawnKatanaFlashLine(
        fx,
        spec.y + 0.92,
        fz,
        4.4,
        spec.yaw,
        0.04,
        0.16,
        0.26,
        secondary
      );
      spawnImpactRing(fx, fz, color, 0.38, 2.75, 0.24, spec.groundY + 0.095);
      spawnImpactRing(fx, fz, secondary, 0.28, 2.15, 0.2, spec.groundY + 0.125);
      spawnBurstParticles(fx, spec.y + 0.9, fz, secondary, 12, 7.6, 0.28);
      return;
    }

    if (spec.kind === 'c2_rising_dragon') {
      const color = hasCustomSlash ? customPrimary : (spec.colorHex ?? 0x38bdf8);
      const secondary = hasCustomSlash ? customAccent : 0xfde047;
      const fwdX = Math.sin(spec.yaw);
      const fwdZ = Math.cos(spec.yaw);
      const cx = spec.x + fwdX * 1.05;
      const cz = spec.z + fwdZ * 1.05;
      for (let k = 0; k < 2; k++) {
        const slot = acquireSlashArcSlot();
        slot.active = true;
        slot.life = 0.28;
        slot.maxLife = 0.28;
        slot.startScale = 0.92 + k * 0.16;
        slot.endScale = 1.95 + k * 0.24;
        slot.mesh.material.color.setHex(k === 0 ? color : secondary);
        slot.mesh.material.opacity = 0.92;
        slot.mesh.position.set(cx, spec.y + 0.72 + k * 0.55, cz);
        slot.mesh.rotation.set(
          Math.PI * 0.16,
          spec.yaw + (k === 0 ? -0.35 : 0.45),
          (k === 0 ? 1 : -1) * 1.18
        );
        slot.mesh.scale.setScalar(slot.startScale);
        slot.mesh.visible = true;
      }
      spawnImpactRing(cx, cz, color, 0.42, 2.85, 0.26, spec.groundY + 0.1);
      spawnBurstParticles(cx, spec.y + 0.85, cz, color, 10, 6.2, 0.34);
      spawnBurstParticles(cx, spec.y + 1.35, cz, secondary, 8, 7.4, 0.38);
      return;
    }

    if (spec.kind === 'c3_whirlwind_break') {
      const color = hasCustomSlash ? customPrimary : (spec.colorHex ?? 0x38bdf8);
      const secondary = hasCustomSlash ? customAccent : 0xfacc15;
      const r = spec.radius ?? 3.4;
      for (let k = 0; k < 3; k++) {
        const slot = acquireSlashArcSlot();
        slot.active = true;
        slot.life = 0.26;
        slot.maxLife = 0.26;
        slot.startScale = 0.95;
        slot.endScale = Math.max(1.8, r * 0.62);
        slot.mesh.material.color.setHex(k === 2 ? secondary : color);
        slot.mesh.material.opacity = 0.9;
        slot.mesh.position.set(spec.x, spec.y + 0.78 + k * 0.14, spec.z);
        slot.mesh.rotation.set(
          Math.PI * 0.48 + (k - 1) * 0.26,
          (k / 3) * Math.PI * 2,
          (k % 2 === 0 ? 1 : -1) * 0.32
        );
        slot.mesh.scale.setScalar(slot.startScale);
        slot.mesh.visible = true;
      }
      spawnImpactRing(spec.x, spec.z, color, 0.55, r * 1.05, 0.3, spec.groundY + 0.1);
      spawnImpactRing(spec.x, spec.z, secondary, 0.35, r * 0.85, 0.25, spec.groundY + 0.13);
      spawnBurstParticles(spec.x, spec.y + 0.95, spec.z, secondary, 16, 8.0, 0.34);
      return;
    }

    if (spec.kind === 'vortex_pull') {
      const color = hasCustomSlash ? customPrimary : (spec.colorHex ?? 0xf43f5e);
      const secondary = hasCustomSlash ? customAccent : 0xfda4af;
      const r = spec.radius ?? 4.2;
      spawnImpactRing(spec.x, spec.z, color, r, 0.45, 0.3, spec.groundY + 0.095);
      spawnImpactRing(spec.x, spec.z, secondary, r * 0.72, 0.3, 0.24, spec.groundY + 0.125);
      for (let k = 0; k < 2; k++) {
        const slot = acquireSlashArcSlot();
        slot.active = true;
        slot.life = 0.26;
        slot.maxLife = 0.26;
        slot.startScale = 1.65;
        slot.endScale = 0.65;
        slot.mesh.material.color.setHex(k === 0 ? color : secondary);
        slot.mesh.material.opacity = 0.88;
        slot.mesh.position.set(spec.x, spec.y + 0.65 + k * 0.22, spec.z);
        slot.mesh.rotation.set(Math.PI * 0.48, k * Math.PI, k === 0 ? 0.16 : -0.16);
        slot.mesh.scale.setScalar(slot.startScale);
        slot.mesh.visible = true;
      }
      spawnBurstParticles(spec.x, spec.y + 0.88, spec.z, color, 16, 4.4, 0.32);
      return;
    }

    if (spec.kind === 'arcane_sigil') {
      const color = hasCustomSlash ? customPrimary : (spec.colorHex ?? 0xa855f7);
      const secondary = hasCustomSlash ? customAccent : 0xe9d5ff;
      const r = spec.radius ?? 2.8;
      spawnImpactRing(spec.x, spec.z, color, 0.45, r, 0.34, spec.groundY + 0.1);
      spawnImpactRing(spec.x, spec.z, secondary, r * 0.72, r * 1.12, 0.28, spec.groundY + 0.13);
      spawnBurstParticles(spec.x, spec.y + 0.9, spec.z, secondary, 14, 6.2, 0.36);
      return;
    }

    // c4_radial_blast
    const color = hasCustomSlash ? customPrimary : (spec.colorHex ?? 0x38bdf8);
    const secondary = hasCustomSlash ? customAccent : 0xe0f2fe;
    const r = spec.radius ?? 4.3;
    for (let k = 0; k < 2; k++) {
      const slot = acquireSlashArcSlot();
      slot.active = true;
      slot.life = 0.3;
      slot.maxLife = 0.3;
      slot.startScale = 1.1;
      slot.endScale = Math.max(2.35, r * 0.68);
      slot.mesh.material.color.setHex(k === 0 ? color : secondary);
      slot.mesh.material.opacity = 0.94;
      slot.mesh.position.set(spec.x, spec.y + 0.82 + k * 0.12, spec.z);
      slot.mesh.rotation.set(Math.PI * 0.5, k * Math.PI, k === 0 ? 0.08 : -0.08);
      slot.mesh.scale.setScalar(slot.startScale);
      slot.mesh.visible = true;
    }
    spawnImpactRing(spec.x, spec.z, color, 0.7, r * 1.12, 0.34, spec.groundY + 0.095);
    spawnImpactRing(spec.x, spec.z, secondary, 0.45, r * 0.88, 0.28, spec.groundY + 0.125);
    spawnBurstParticles(spec.x, spec.y + 0.9, spec.z, color, 20, 9.2, 0.38);
  }

  function spawnProjectile(spec: ProjectileEffectSpec): void {
    const mods = callbacks.getCombatModifiers();
    const poiseBonusMult = 1 + mods.poiseBreakMultBonus;

    if (spec.kind === 'magic_orb') {
      const speed = spec.speed ?? 13.5;
      const group = new THREE.Group();
      const core = new THREE.Mesh(sharedGeos.orbCore, sharedMats.orbCore);
      const ring = new THREE.Mesh(sharedGeos.orbRing, sharedMats.orbRing);
      group.add(core);
      group.add(ring);
      group.position.copy(spec.startPos);
      scene.add(group);

      const attackId = callbacks.allocAttackId();
      const orbCrit = callbacks.rollExtraHitCrit(false);
      const isDodgeLeap = Boolean(callbacks.isDodgeLeapSlash?.());
      const isHeavyOrLeap = spec.isHeavyOrLeap ?? (!spec.isUlt && Boolean(callbacks.isHeavyOrLeapAction?.()));
      const leapMult = isHeavyOrLeap && !spec.isUlt ? mods.leapAndHeavyDamageMult : 1;
      const scaledDamage = callbacks.scaleDamage(Math.round(spec.damage * orbCrit.damageMult * leapMult));
      const orbPrimary = customSlashPrimary ?? 0xa855f7;
      const orbAccent = customSlashCore ?? 0xc084fc;
      const proj: ActiveProjectile = {
        kind: 'magic_orb',
        mesh: group,
        pos: spec.startPos.clone(),
        prevPos: spec.startPos.clone(),
        vx: spec.dirX * speed,
        vy: 0,
        vz: spec.dirZ * speed,
        speed,
        life: 1.8,
        maxLife: 1.8,
        damage: scaledDamage,
        radius: 0.48,
        piercing: false,
        homing: true,
        consumed: false,
        attackId,
        trailTimer: 0,
        trailColor: orbPrimary,
        hitbox: {
          active: true,
          comboStep: 1,
          attackId,
          damage: scaledDamage,
          origin: new THREE.Vector3().copy(spec.startPos),
          forward: new THREE.Vector3(spec.dirX, 0, spec.dirZ),
          bladeBase: new THREE.Vector3().copy(spec.startPos),
          bladeTip: new THREE.Vector3().copy(spec.startPos),
          reach: 0,
          radius: 0.48,
          isRadial: true,
          knockbackScale: 0.5,
          poiseDamage: Math.round(18 * poiseBonusMult),
          shieldBreakMult: mods.poiseBreakMultBonus > 0 ? poiseBonusMult : undefined,
          knockup: spec.knockup,
          isHeavyOrUlt: Boolean(spec.isUlt || isHeavyOrLeap),
          isUlt: Boolean(spec.isUlt),
          isCrit: orbCrit.isCrit,
        },
      };
      proj.hitbox.onHit = (hitX, hitZ) => {
        if (proj.consumed) return;
        proj.consumed = true;
        proj.hitbox.active = false;
        spawnBurstParticles(hitX, proj.pos.y, hitZ, orbPrimary, 12, 5.2, 0.32);
        spawnImpactRing(hitX, hitZ, orbAccent, 0.35, 1.45, 0.22, Math.max(0.11, proj.pos.y - 0.85));
        if (spec.isUlt || isDodgeLeap) {
          callbacks.onEclipseBrandHit?.(hitX, hitZ, scaledDamage);
        }
      };
      projectiles.push(proj);
      return;
    }

    if (spec.kind === 'signal_arrow') {
      const group = acquireArrowMesh(1.25);
      group.position.copy(spec.startPos);
      group.rotation.x = -Math.PI * 0.5;
      scene.add(group);

      const attackId = callbacks.allocAttackId();
      projectiles.push({
        kind: 'signal_arrow',
        mesh: group,
        pos: spec.startPos.clone(),
        prevPos: spec.startPos.clone(),
        vx: 0,
        vy: 30.0,
        vz: 0,
        speed: 30.0,
        life: 0.26,
        maxLife: 0.26,
        damage: 0,
        radius: 0,
        piercing: false,
        homing: false,
        consumed: false,
        attackId,
        trailTimer: 0,
        trailColor: 0xfacc15,
        hitbox: {
          active: false,
          comboStep: 0,
          attackId,
          damage: 0,
          origin: new THREE.Vector3(),
          forward: new THREE.Vector3(0, 1, 0),
          bladeBase: new THREE.Vector3(),
          bladeTip: new THREE.Vector3(),
          reach: 0,
          radius: 0,
        },
      });
      return;
    }

    if (spec.kind === 'starlight_arrow') {
      const scale = spec.scale ?? 1.0;
      const group = acquireArrowMesh(scale);
      group.position.copy(spec.startPos);
      group.rotation.y = Math.atan2(spec.dirX, spec.dirZ);
      scene.add(group);

      const speed = spec.speed ?? 32.0;
      const range = spec.range ?? 14.5;
      const maxLife = range / speed;
      const attackId = callbacks.allocAttackId();
      const arrowCrit = callbacks.rollExtraHitCrit(false);
      const isDodgeLeap = Boolean(callbacks.isDodgeLeapSlash?.());
      const isHeavyOrLeap = spec.isHeavyOrLeap ?? (!spec.isUlt && Boolean(callbacks.isHeavyOrLeapAction?.()));
      const leapMult = isHeavyOrLeap && !spec.isUlt ? mods.leapAndHeavyDamageMult : 1;
      const rawDamage = spec.damage ?? 26;
      const damage = callbacks.scaleDamage(Math.round(rawDamage * arrowCrit.damageMult * leapMult));
      const piercing = spec.piercing ?? false;
      const homing = spec.homing ?? false;
      const radius = spec.radius ?? 0.4;

      const arrowTrailColor = customSlashPrimary ?? spec.colorHex ?? (piercing ? 0xfef08a : 0xfacc15);
      const arrowHitColor = customSlashPrimary ?? 0xfacc15;
      const proj: ActiveProjectile = {
        kind: piercing ? 'piercing_arrow' : 'starlight_arrow',
        mesh: group,
        pos: spec.startPos.clone(),
        prevPos: spec.startPos.clone(),
        vx: spec.dirX * speed,
        vy: 0,
        vz: spec.dirZ * speed,
        speed,
        life: maxLife,
        maxLife,
        damage,
        radius,
        piercing,
        homing,
        consumed: false,
        attackId,
        trailTimer: 0,
        trailColor: arrowTrailColor,
        hitbox: {
          active: true,
          comboStep: piercing ? 3 : 1,
          attackId,
          damage,
          origin: new THREE.Vector3().copy(spec.startPos),
          forward: new THREE.Vector3(spec.dirX, 0, spec.dirZ),
          bladeBase: new THREE.Vector3().copy(spec.startPos),
          bladeTip: new THREE.Vector3().copy(spec.startPos),
          reach: 0,
          radius,
          isRadial: true,
          knockbackScale: piercing ? 1.15 : 0.4,
          poiseDamage: Math.round((spec.poiseDamage ?? (piercing ? 34 : 18)) * poiseBonusMult),
          shieldBreakMult:
            (spec.shieldBreakMult ?? 1.0) + mods.poiseBreakMultBonus > 1.0
              ? (spec.shieldBreakMult ?? 1.0) + mods.poiseBreakMultBonus
              : undefined,
          knockup: spec.knockup,
          stunDuration: spec.stunDuration,
          isHeavyOrUlt: Boolean(spec.isUlt || isHeavyOrLeap || piercing || spec.knockup || spec.stunDuration),
          isUlt: Boolean(spec.isUlt),
          isCrit: arrowCrit.isCrit,
        },
      };
      proj.hitbox.onHit = (hitX, hitZ) => {
        spawnBurstParticles(hitX, proj.pos.y, hitZ, arrowHitColor, piercing ? 14 : 10, 5.5, 0.28);
        if (spec.isUlt || isDodgeLeap) {
          callbacks.onEclipseBrandHit?.(hitX, hitZ, damage);
        }
        if (!piercing && !proj.consumed) {
          proj.consumed = true;
          proj.hitbox.active = false;
        }
      };
      projectiles.push(proj);
      return;
    }

    // crescent_wave | twin_wave
    const isTwinWave = spec.kind === 'twin_wave';
    const useCustomWave = customSlashPrimary !== null;
    const isCrimsonWave = spec.colorHex === 0xe11d48 || spec.colorHex === 0xf43f5e;
    const group = new THREE.Group();
    const outerMesh = new THREE.Mesh(
      sharedGeos.crescentWave,
      useCustomWave
        ? sharedMats.customWaveOuter
        : isCrimsonWave
          ? sharedMats.crimsonWaveOuter
          : isTwinWave
            ? sharedMats.twinWaveOuter
            : sharedMats.crescentOuter
    );
    outerMesh.rotation.x = Math.PI * 0.5;
    group.add(outerMesh);

    const coreMesh = new THREE.Mesh(
      sharedGeos.crescentCore,
      useCustomWave
        ? sharedMats.customWaveCore
        : isCrimsonWave
          ? sharedMats.crimsonWaveCore
          : isTwinWave
            ? sharedMats.twinWaveCore
            : sharedMats.crescentCore
    );
    coreMesh.rotation.x = Math.PI * 0.5;
    coreMesh.scale.setScalar(1.02);
    group.add(coreMesh);

    const baseScaleRaw = spec.scale ?? 1.0;
    const isResonanceWave = spec.isResonanceWave ?? spec.colorHex === 0x7dd3fc;
    const baseScale = isResonanceWave
      ? baseScaleRaw * (1 + (mods.resonanceRadiusMult - 1) * 0.8)
      : baseScaleRaw;
    const waveY = spec.startPos.y;
    group.position.set(spec.startPos.x, waveY, spec.startPos.z);
    group.rotation.y = Math.atan2(spec.dirX, spec.dirZ);
    group.scale.setScalar(baseScale);
    scene.add(group);

    const speed = spec.speed ?? 18.0;
    const maxLife = spec.life ?? 0.9;
    const attackId = callbacks.allocAttackId();
    const waveCrit = callbacks.rollExtraHitCrit(false);
    const isDodgeLeap = Boolean(callbacks.isDodgeLeapSlash?.());
    const isHeavyNonUlt =
      !spec.isUlt && Boolean(spec.isHeavyOrUlt ?? (!isTwinWave || callbacks.isHeavyOrLeapAction?.()));
    const leapMult = isHeavyNonUlt ? mods.leapAndHeavyDamageMult : 1;
    const rawDamage = spec.damage ?? 85;
    const damage = callbacks.scaleDamage(Math.round(rawDamage * waveCrit.damageMult * leapMult));
    const rightX = spec.dirZ;
    const rightZ = -spec.dirX;
    const halfW = 1.4 * baseScale;
    const trailColor = useCustomWave
      ? (customSlashPrimary ?? 0x38bdf8)
      : (spec.colorHex ?? (isTwinWave ? 0x2dd4bf : 0x38bdf8));
    const basePoise = spec.poiseDamage ?? (isTwinWave ? 20 : 48);
    const resPoiseMult = isResonanceWave ? mods.spiritPoiseBreakMult : 1.0;
    const wavePoiseMult = poiseBonusMult * resPoiseMult;
    const mergedShieldBreak =
      (spec.shieldBreakMult ?? 1.0) +
      mods.poiseBreakMultBonus +
      (resPoiseMult > 1 ? resPoiseMult - 1 : 0);

    const proj: ActiveProjectile = {
      kind: spec.kind,
      mesh: group,
      pos: new THREE.Vector3(spec.startPos.x, waveY, spec.startPos.z),
      prevPos: new THREE.Vector3(spec.startPos.x, waveY, spec.startPos.z),
      vx: spec.dirX * speed,
      vy: 0,
      vz: spec.dirZ * speed,
      speed,
      life: maxLife,
      maxLife,
      damage,
      radius: 0.72 * baseScale,
      piercing: true,
      homing: false,
      consumed: false,
      attackId,
      trailTimer: 0,
      trailColor,
      hitbox: {
        active: true,
        comboStep: 3,
        attackId,
        damage,
        origin: new THREE.Vector3(spec.startPos.x, waveY, spec.startPos.z),
        forward: new THREE.Vector3(spec.dirX, 0, spec.dirZ),
        bladeBase: new THREE.Vector3(
          spec.startPos.x - rightX * halfW,
          waveY,
          spec.startPos.z - rightZ * halfW
        ),
        bladeTip: new THREE.Vector3(
          spec.startPos.x + rightX * halfW,
          waveY,
          spec.startPos.z + rightZ * halfW
        ),
        reach: 0,
        radius: 0.72 * baseScale,
        isRadial: true,
        knockbackScale: isTwinWave ? 0.8 : 1.45,
        poiseDamage: Math.round(basePoise * wavePoiseMult),
        shieldBreakMult: mergedShieldBreak > 1.0 ? mergedShieldBreak : undefined,
        knockup: spec.knockup,
        stunDuration: spec.stunDuration,
        isHeavyOrUlt: spec.isHeavyOrUlt ?? !isTwinWave,
        isUlt: Boolean(spec.isUlt),
        isCrit: waveCrit.isCrit,
        isResonanceWave,
        onHit: (hitX, hitZ) => {
          spawnBurstParticles(hitX, waveY + 0.08, hitZ, trailColor, 10, 6.0, 0.32);
          if (spec.isUlt || isDodgeLeap) {
            callbacks.onEclipseBrandHit?.(hitX, hitZ, damage);
          }
        },
      },
    };
    projectiles.push(proj);
  }

  function spawnZoneEffect(spec: ZoneEffectSpec): void {
    const hasCustomSlash = customSlashPrimary !== null;
    const customPrimary = customSlashPrimary ?? 0x38bdf8;
    const customAccent = customSlashCore ?? 0xe0f2fe;

    const zoneLeapHeavyMult = callbacks.isHeavyOrLeapAction?.()
      ? callbacks.getCombatModifiers().leapAndHeavyDamageMult
      : 1;

    if (spec.kind === 'starfall') {
      const { x, z, groundY } = spec;
      const bonusDamage = spec.bonusDamage ?? 0;
      const group = new THREE.Group();
      group.position.set(x, groundY, z);

      const pillarMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xa855f7,
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pillar = new THREE.Mesh(sharedGeos.pillarOuter, pillarMat);
      pillar.position.y = 6.75;
      group.add(pillar);

      const coreMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xf3e8ff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(sharedGeos.pillarCore, coreMat);
      core.position.y = 6.75;
      group.add(core);

      const ringMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xd8b4fe,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const ring = new THREE.Mesh(sharedGeos.pillarRing, ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.y = 0.1;
      group.add(ring);

      scene.add(group);
      spawnImpactRing(x, z, hasCustomSlash ? customPrimary : 0xa855f7, 0.7, 3.8, 0.42, groundY + 0.125);
      spawnBurstParticles(x, groundY + 1.0, z, hasCustomSlash ? customAccent : 0xc084fc, 20, 7.5, 0.5);

      starfallZones.push({
        mesh: group,
        pillarMat,
        coreMat,
        ringMat,
        x,
        groundY,
        z,
        elapsed: 0,
        duration: 1.05,
        pulseIndex: 0,
        bonusDamage,
        leapHeavyMult: zoneLeapHeavyMult,
        hasCustomColor: hasCustomSlash,
        primaryColor: customPrimary,
        accentColor: customAccent,
      });
      return;
    }

    if (spec.kind === 'black_hole') {
      const { x, z, groundY } = spec;
      const bonusDamage = spec.bonusDamage ?? 0;
      const group = new THREE.Group();
      group.position.set(x, groundY, z);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0x1e1b4b,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const core = new THREE.Mesh(sharedGeos.blackHoleCore, coreMat);
      core.position.y = 1.05;
      group.add(core);

      const diskMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0x9333ea,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const disk = new THREE.Mesh(sharedGeos.blackHoleDisk, diskMat);
      disk.rotation.x = -Math.PI * 0.5;
      disk.position.y = 0.095;
      group.add(disk);

      const outerRingMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xc084fc,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const outerRing = new THREE.Mesh(sharedGeos.blackHoleOuter, outerRingMat);
      outerRing.rotation.x = -Math.PI * 0.5;
      outerRing.position.y = 0.125;
      group.add(outerRing);

      scene.add(group);
      spawnImpactRing(x, z, hasCustomSlash ? customPrimary : 0x9333ea, 4.2, 0.6, 0.45, groundY + 0.105);
      spawnBurstParticles(x, groundY + 1.0, z, hasCustomSlash ? customAccent : 0xa855f7, 22, 7.0, 0.48);

      blackHoleZones.push({
        mesh: group,
        coreMat,
        diskMat,
        outerRingMat,
        x,
        groundY,
        z,
        elapsed: 0,
        pullDuration: 0.92,
        pullTickTimer: 0,
        detonated: false,
        bonusDamage,
        leapHeavyMult: zoneLeapHeavyMult,
        hasCustomColor: hasCustomSlash,
        primaryColor: customPrimary,
        accentColor: customAccent,
      });
      return;
    }

    // arrow_rain
    const { x: centerX, z: centerZ, groundY } = spec;
    const rainPrimary = hasCustomSlash ? customPrimary : 0xfacc15;
    const rainAccent = hasCustomSlash ? customAccent : 0xfef08a;
    const ringGroup = new THREE.Group();
    ringGroup.position.set(centerX, groundY + 0.095, centerZ);

    const outerMat = new THREE.MeshBasicMaterial({
      color: rainPrimary,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const outer = new THREE.Mesh(sharedGeos.rainRing, outerMat);
    outer.rotation.x = -Math.PI * 0.5;
    outer.position.y = 0.025;
    ringGroup.add(outer);

    const fillMat = new THREE.MeshBasicMaterial({
      color: rainAccent,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const fill = new THREE.Mesh(sharedGeos.rainFill, fillMat);
    fill.rotation.x = -Math.PI * 0.5;
    fill.position.y = 0;
    ringGroup.add(fill);

    scene.add(ringGroup);

    arrowRainZones.push({
      ringGroup,
      outerMat,
      fillMat,
      centerX,
      groundY,
      centerZ,
      radius: 4.0,
      elapsed: 0,
      delay: 0.16,
      duration: 1.2,
      spawnedCount: 0,
      totalArrows: 14,
      leapHeavyMult: zoneLeapHeavyMult,
      arrows: [],
      primaryColor: rainPrimary,
      accentColor: rainAccent,
    });
  }

  function spawnBeamZone(
    kind: 'aurora_beam' | 'orbital_cannon',
    startX: number,
    startY: number,
    startZ: number,
    dirX: number,
    dirZ: number,
    duration: number,
    damagePerTick: number
  ): BeamZoneHandle {
    const isOrbital = kind === 'orbital_cannon';
    const hasCustomSlash = customSlashPrimary !== null;
    const beamOuterColor = hasCustomSlash ? customSlashPrimary! : (isOrbital ? 0xfacc15 : 0xa855f7);
    const beamCoreColor = customSlashCore ?? (isOrbital ? 0xfef9c3 : 0xe0f2fe);
    const beamHitColor = hasCustomSlash ? customSlashPrimary! : (isOrbital ? 0xfacc15 : 0xc084fc);
    const length = isOrbital ? 16.0 : 14.0;
    const radius = isOrbital ? 1.15 : 0.85;
    const group = new THREE.Group();
    group.position.set(startX, startY, startZ);
    group.rotation.y = Math.atan2(dirX, dirZ);

    const outerMat = new THREE.MeshBasicMaterial({
      color: beamOuterColor,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerCyl = new THREE.Mesh(sharedGeos.beamOuter, outerMat);
    outerCyl.rotation.x = Math.PI * 0.5;
    outerCyl.scale.set(radius * 1.4, length, radius * 1.4);
    outerCyl.position.z = length * 0.5;
    group.add(outerCyl);

    const coreMat = new THREE.MeshBasicMaterial({
      color: beamCoreColor,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreCyl = new THREE.Mesh(sharedGeos.beamCore, coreMat);
    coreCyl.rotation.x = Math.PI * 0.5;
    coreCyl.scale.set(radius * 1.25, length, radius * 1.25);
    coreCyl.position.z = length * 0.5;
    group.add(coreCyl);

    scene.add(group);

    const origin = new THREE.Vector3(startX, startY, startZ);
    const tip = new THREE.Vector3(startX + dirX * length, startY, startZ + dirZ * length);
    const mods = callbacks.getCombatModifiers();
    const isHeavyOrLeap = !isOrbital && Boolean(callbacks.isHeavyOrLeapAction?.());
    const leapMult = isHeavyOrLeap ? mods.leapAndHeavyDamageMult : 1;
    const beamCrit = callbacks.rollExtraHitCrit(false);
    const scaledDamagePerTick = callbacks.scaleDamage(
      Math.round(damagePerTick * beamCrit.damageMult * leapMult)
    );
    const poiseBonusMult = 1 + mods.poiseBreakMultBonus;
    const beam: BeamZone = {
      kind,
      mesh: group,
      outerMat,
      coreMat,
      origin,
      dirX,
      dirZ,
      length,
      radius,
      elapsed: 0,
      duration,
      tickTimer: 0,
      damagePerTick: scaledDamagePerTick,
      hitbox: {
        active: true,
        comboStep: 3,
        attackId: callbacks.allocAttackId(),
        damage: scaledDamagePerTick,
        origin: origin.clone(),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: origin.clone(),
        bladeTip: tip,
        reach: 0,
        radius,
        isRadial: true,
        knockbackScale: isOrbital ? 1.4 : 0.6,
        poiseDamage: Math.round((isOrbital ? 52 : 34) * poiseBonusMult),
        shieldBreakMult: mods.poiseBreakMultBonus > 0 ? poiseBonusMult : undefined,
        isHeavyOrUlt: true,
        isUlt: isOrbital,
        isCrit: beamCrit.isCrit,
        onHit: (hitX, hitZ) => {
          spawnBurstParticles(hitX, startY, hitZ, beamHitColor, 8, 5.2, 0.25);
          if (isOrbital) {
            callbacks.onEclipseBrandHit?.(hitX, hitZ, scaledDamagePerTick);
          }
        },
      },
    };
    beamZones.push(beam);
    return beam;
  }

  const _thunderVecA = new THREE.Vector3();
  const _thunderVecB = new THREE.Vector3();
  const _thunderPts: THREE.Vector3[] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];

  function spawnKatanaThunder(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    scale = 1.0,
    colorHex = 0xe11d48,
    maxLife = 0.26,
    coreColorHex = 0xfef08a
  ): void {
    let slot: UltKatanaThunder | null = null;
    for (let i = 0; i < KATANA_THUNDER_POOL_SIZE; i++) {
      const idx = (ultKatanaThunderPoolCursor + i) % KATANA_THUNDER_POOL_SIZE;
      if (!ultKatanaThunders[idx].active) {
        slot = ultKatanaThunders[idx];
        ultKatanaThunderPoolCursor = (idx + 1) % KATANA_THUNDER_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = ultKatanaThunders[ultKatanaThunderPoolCursor];
      ultKatanaThunderPoolCursor = (ultKatanaThunderPoolCursor + 1) % KATANA_THUNDER_POOL_SIZE;
    }

    slot.active = true;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.outerMat.color.setHex(colorHex);
    slot.coreMat.color.setHex(coreColorHex);
    slot.outerMat.opacity = 0.92;
    slot.coreMat.opacity = 0.98;
    slot.group.position.set(0, 0, 0);

    _thunderPts[0].set(x1, y1, z1);
    _thunderPts[3].set(x2, y2, z2);
    const span = _thunderPts[0].distanceTo(_thunderPts[3]);
    const jitter = Math.min(0.85, Math.max(0.24, span * 0.14)) * scale;
    for (let p = 1; p <= 2; p++) {
      const t = p / 3;
      _thunderPts[p].lerpVectors(_thunderPts[0], _thunderPts[3], t);
      _thunderPts[p].x += (Math.random() - 0.5) * 2 * jitter;
      _thunderPts[p].y += (Math.random() - 0.5) * jitter * 0.85;
      _thunderPts[p].z += (Math.random() - 0.5) * 2 * jitter;
    }

    for (let s = 0; s < 3; s++) {
      const segGroup = slot.group.children[s] as THREE.Group;
      _thunderVecA.copy(_thunderPts[s]);
      _thunderVecB.copy(_thunderPts[s + 1]);
      const segLen = Math.max(0.15, _thunderVecA.distanceTo(_thunderVecB));
      segGroup.position.addVectors(_thunderVecA, _thunderVecB).multiplyScalar(0.5);
      segGroup.lookAt(_thunderVecB);
      segGroup.scale.set(scale, scale, segLen * 1.08);
    }
    slot.group.visible = true;
  }

  function spawnUltEffect(spec: UltEffectSpec): void {
    const hasCustomSlash = customSlashPrimary !== null;
    const customPrimary = customSlashPrimary ?? 0x38bdf8;
    const customAccent = customSlashCore ?? 0xe0f2fe;

    if (spec.kind === 'katana_thunder') {
      const tx = spec.isVertical ? spec.x + (Math.random() - 0.5) * 0.8 : (spec.targetX ?? spec.x);
      const ty = spec.isVertical ? spec.y + 11.5 : (spec.targetY ?? spec.y + 0.9);
      const tz = spec.isVertical ? spec.z + (Math.random() - 0.5) * 0.8 : (spec.targetZ ?? spec.z);
      spawnKatanaThunder(
        spec.x,
        spec.y,
        spec.z,
        tx,
        ty,
        tz,
        spec.scale ?? 1.0,
        hasCustomSlash ? customPrimary : (spec.colorHex ?? 0xe11d48),
        spec.isVertical ? 0.34 : 0.25,
        hasCustomSlash ? customAccent : 0xfef08a
      );
      return;
    }

    if (spec.kind === 'katana_dragon_rift') {
      spawnKatanaDragonRift(
        spec.x,
        spec.y,
        spec.z,
        spec.groundY,
        spec.facingYaw,
        spec.length ?? 26
      );
      return;
    }

    if (spec.kind === 'twin_slash_arcs') {
      const fwdX = Math.sin(spec.facingYaw);
      const fwdZ = Math.cos(spec.facingYaw);
      for (let k = 0; k < 2; k++) {
        const slot = acquireSlashArcSlot();
        slot.active = true;
        slot.life = 0.24;
        slot.maxLife = 0.24;
        slot.startScale = 1.4;
        slot.endScale = 2.85;
        const color = hasCustomSlash
          ? k === 0
            ? customPrimary
            : customAccent
          : spec.crimsonAccent
            ? k === 0
              ? 0xfb7185
              : 0xfde047
            : k === 0
              ? 0x38bdf8
              : 0x2dd4bf;
        slot.mesh.material.color.setHex(color);
        slot.mesh.material.opacity = 0.92;
        slot.mesh.position.set(
          spec.x + fwdX * 0.6,
          spec.y + 0.85 + (k === 0 ? 0.14 : -0.08),
          spec.z + fwdZ * 0.6
        );
        slot.mesh.rotation.set(
          Math.PI * 0.5 + (Math.random() - 0.5) * 0.85,
          Math.random() * Math.PI * 2,
          (k === 0 ? 1 : -1) * (0.48 + Math.random() * 0.45)
        );
        slot.mesh.scale.setScalar(1.4);
        slot.mesh.visible = true;
      }
      return;
    }

    if (spec.kind === 'twin_eclipse_cross') {
      const fwdX = Math.sin(spec.facingYaw);
      const fwdZ = Math.cos(spec.facingYaw);
      const cx = spec.x + fwdX * 1.1;
      const cz = spec.z + fwdZ * 1.1;
      const colors = hasCustomSlash
        ? [customPrimary, customAccent, customPrimary, customAccent]
        : [0x38bdf8, 0x2dd4bf, 0xfb7185, 0xfde047];
      for (let k = 0; k < 4; k++) {
        const slot = acquireSlashArcSlot();
        slot.active = true;
        slot.life = 0.36;
        slot.maxLife = 0.36;
        slot.startScale = 1.65;
        slot.endScale = 3.85;
        slot.mesh.material.color.setHex(colors[k]);
        slot.mesh.material.opacity = 0.96;
        slot.mesh.position.set(cx, spec.y + 0.92 + (k % 2) * 0.16, cz);
        slot.mesh.rotation.set(
          Math.PI * 0.5 + (k < 2 ? 0.34 : -0.34),
          spec.facingYaw + (k % 2 === 0 ? 0.62 : -0.62),
          (k % 2 === 0 ? 1 : -1) * 0.68
        );
        slot.mesh.scale.setScalar(1.65);
        slot.mesh.visible = true;
      }
      spawnImpactRing(cx, cz, hasCustomSlash ? customPrimary : 0x2dd4bf, 0.8, 6.2, 0.38, spec.groundY + 0.095);
      spawnImpactRing(cx, cz, hasCustomSlash ? customAccent : 0xfb7185, 0.5, 5.2, 0.34, spec.groundY + 0.12);
      spawnImpactRing(cx, cz, hasCustomSlash ? customAccent : 0xfef08a, 0.35, 3.8, 0.28, spec.groundY + 0.145);
      return;
    }

    if (spec.kind === 'gs_eclipse_cleave') {
      const { x: cx, z: cz, groundY, facingYaw, isFinale } = spec;
      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];
      const group = new THREE.Group();
      group.position.set(cx, groundY, cz);
      group.rotation.y = facingYaw;

      const arcGeo = createCrescentWaveGeometry(isFinale ? 2.2 : 1.5, isFinale ? 5.6 : 4.2);
      const arcMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : (isFinale ? 0xfacc15 : 0xa855f7),
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const arcMesh = new THREE.Mesh(arcGeo, arcMat);
      arcMesh.position.set(0, 1.05, 1.3);
      arcMesh.rotation.set(Math.PI * 0.5, 0, isFinale ? 0.12 : -0.22);
      group.add(arcMesh);
      geometries.push(arcGeo);
      materials.push(arcMat);

      const rMax = isFinale ? 7.6 : 6.2;
      const r1Geo = new THREE.RingGeometry(rMax - 0.75, rMax, 48);
      const ring1Mat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0x9333ea,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const ring1 = new THREE.Mesh(r1Geo, ring1Mat);
      ring1.rotation.x = -Math.PI * 0.5;
      ring1.position.y = 0.095;
      group.add(ring1);
      geometries.push(r1Geo);
      materials.push(ring1Mat);

      const r2Geo = new THREE.RingGeometry(rMax * 0.55, rMax * 0.68, 42);
      const ring2Mat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : (isFinale ? 0xfde047 : 0xe11d48),
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const ring2 = new THREE.Mesh(r2Geo, ring2Mat);
      ring2.rotation.x = -Math.PI * 0.5;
      ring2.position.y = 0.125;
      group.add(ring2);
      geometries.push(r2Geo);
      materials.push(ring2Mat);

      let fissureMat: THREE.MeshBasicMaterial | undefined;
      if (isFinale) {
        fissureMat = new THREE.MeshBasicMaterial({
          color: hasCustomSlash ? customAccent : 0xfde047,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        });
        materials.push(fissureMat);
        for (let f = 0; f < 6; f++) {
          const ang = (f / 6) * Math.PI * 2 + 0.25;
          const crack = new THREE.Mesh(sharedGeos.fissureStrip, fissureMat);
          crack.rotation.order = 'YXZ';
          crack.rotation.y = ang;
          crack.rotation.x = -Math.PI * 0.5;
          crack.position.set(Math.sin(ang) * 3.8, 0.135, Math.cos(ang) * 3.8);
          group.add(crack);
        }
      }

      scene.add(group);
      ultGreatswordCleaveZones.push({
        group,
        arcMesh,
        ring1,
        ring2,
        arcMat,
        ring1Mat,
        ring2Mat,
        fissureMat,
        geometries,
        materials,
        elapsed: 0,
        duration: isFinale ? 0.68 : 0.45,
      });
      return;
    }

    if (spec.kind === 'staff_eclipse_circle') {
      const { x: cx, z: cz, groundY } = spec;
      const radius = spec.radius ?? 8.2;
      const duration = spec.duration ?? 1.45;
      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];
      const group = new THREE.Group();
      group.position.set(cx, groundY, cz);

      const fillGeo = new THREE.CircleGeometry(radius * 0.96, 48);
      const fillMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0x4c1d95,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const fill = new THREE.Mesh(fillGeo, fillMat);
      fill.rotation.x = -Math.PI * 0.5;
      fill.position.y = 0.09;
      group.add(fill);
      geometries.push(fillGeo);
      materials.push(fillMat);

      const outerGeo = new THREE.RingGeometry(radius - 0.42, radius, 54);
      const outerMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xfacc15,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const outerRing = new THREE.Mesh(outerGeo, outerMat);
      outerRing.rotation.x = -Math.PI * 0.5;
      outerRing.position.y = 0.115;
      group.add(outerRing);
      geometries.push(outerGeo);
      materials.push(outerMat);

      const innerGeo = new THREE.RingGeometry(radius * 0.52, radius * 0.62, 6);
      const innerMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xf43f5e,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const innerRing = new THREE.Mesh(innerGeo, innerMat);
      innerRing.rotation.x = -Math.PI * 0.5;
      innerRing.position.y = 0.14;
      group.add(innerRing);
      geometries.push(innerGeo);
      materials.push(innerMat);

      const prismMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xfef08a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      materials.push(prismMat);
      const prismNodes: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const prism = new THREE.Mesh(sharedGeos.spark, prismMat);
        prism.scale.set(2.4, 4.2, 2.4);
        group.add(prism);
        prismNodes.push(prism);
      }

      scene.add(group);
      ultStaffCircleZones.push({
        group,
        outerRing,
        innerRing,
        outerMat,
        innerMat,
        fillMat,
        prismNodes,
        prismMat,
        geometries,
        materials,
        x: cx,
        groundY,
        z: cz,
        radius,
        elapsed: 0,
        duration,
      });
      return;
    }

    if (spec.kind === 'meteor') {
      const { x: tx, z: tz, groundY, facingYaw } = spec;
      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];

      const group = new THREE.Group();
      const swordGroup = new THREE.Group();

      const bladeGeo = new THREE.BoxGeometry(0.92, 4.6, 0.26);
      const bladeMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0x6b21a8,
        transparent: true,
        opacity: 0.94,
      });
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.position.y = 2.5;
      swordGroup.add(blade);
      geometries.push(bladeGeo);
      materials.push(bladeMat);

      const tipGeo = new THREE.ConeGeometry(0.65, 1.35, 4);
      const tipMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xfacc15,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.rotation.x = Math.PI;
      tip.rotation.y = Math.PI * 0.25;
      tip.position.y = -0.38;
      swordGroup.add(tip);
      geometries.push(tipGeo);
      materials.push(tipMat);

      const fullerGeo = new THREE.BoxGeometry(0.24, 4.4, 0.34);
      const fullerMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xfde047,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const fuller = new THREE.Mesh(fullerGeo, fullerMat);
      fuller.position.y = 2.55;
      swordGroup.add(fuller);
      geometries.push(fullerGeo);
      materials.push(fullerMat);

      const guardGeo = new THREE.BoxGeometry(2.6, 0.36, 0.56);
      const guard = new THREE.Mesh(guardGeo, fullerMat);
      guard.position.y = 4.75;
      swordGroup.add(guard);
      geometries.push(guardGeo);

      swordGroup.position.set(tx, groundY + 13.5, tz);
      swordGroup.rotation.y = facingYaw;
      group.add(swordGroup);

      const ringGeo = new THREE.RingGeometry(5.6, 6.45, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xc084fc,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI * 0.5;
      ringMesh.position.set(tx, groundY + 0.105, tz);
      group.add(ringMesh);
      geometries.push(ringGeo);
      materials.push(ringMat);

      const pillarGeo = new THREE.CylinderGeometry(2.8, 4.8, 12.0, 24, 1, true);
      const pillarMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xa855f7,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
      pillarMesh.position.set(tx, groundY + 6.0, tz);
      pillarMesh.visible = false;
      group.add(pillarMesh);
      geometries.push(pillarGeo);
      materials.push(pillarMat);

      scene.add(group);
      ultMeteorZones.push({
        group,
        swordGroup,
        ringMesh,
        ringMat,
        pillarMesh,
        pillarMat,
        geometries,
        materials,
        tx,
        groundY,
        tz,
        elapsed: 0,
        slamTime: 0.22,
        duration: 0.95,
        impactDone: false,
        damage: spec.damage ?? 220,
        radius: spec.radius ?? 6.5,
        primaryColor: hasCustomSlash ? customPrimary : 0xa855f7,
        accentColor: hasCustomSlash ? customAccent : 0xfacc15,
      });
      return;
    }

    if (spec.kind === 'corona') {
      const { x: cx, z: cz, groundY } = spec;
      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];
      const group = new THREE.Group();
      group.position.set(cx, groundY, cz);

      const outerGeo = new THREE.CylinderGeometry(3.2, 4.6, 14.0, 28, 1, true);
      const outerMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      outer.position.y = 7.0;
      group.add(outer);
      geometries.push(outerGeo);
      materials.push(outerMat);

      const coreGeo = new THREE.CylinderGeometry(1.35, 2.0, 14.0, 18);
      const coreMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xfef9c3,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 7.0;
      group.add(core);
      geometries.push(coreGeo);
      materials.push(coreMat);

      const ringGeo1 = new THREE.RingGeometry(0.8, 1.35, 42);
      const ringMat1 = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : 0xfacc15,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const ringMesh1 = new THREE.Mesh(ringGeo1, ringMat1);
      ringMesh1.rotation.x = -Math.PI * 0.5;
      ringMesh1.position.y = 0.1;
      group.add(ringMesh1);
      geometries.push(ringGeo1);
      materials.push(ringMat1);

      const ringGeo2 = new THREE.RingGeometry(0.6, 1.15, 42);
      const ringMat2 = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0x38bdf8,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const ringMesh2 = new THREE.Mesh(ringGeo2, ringMat2);
      ringMesh2.rotation.x = -Math.PI * 0.5;
      ringMesh2.position.y = 0.128;
      group.add(ringMesh2);
      geometries.push(ringGeo2);
      materials.push(ringMat2);

      const orbNodes: THREE.Group[] = [];
      for (let i = 0; i < 4; i++) {
        const orb = new THREE.Group();
        const c = new THREE.Mesh(sharedGeos.orbCore, coreMat);
        const r = new THREE.Mesh(sharedGeos.orbRing, ringMat2);
        orb.add(c);
        orb.add(r);
        orb.position.y = 1.1;
        group.add(orb);
        orbNodes.push(orb);
      }

      scene.add(group);
      ultCoronaZones.push({
        group,
        outerMat,
        coreMat,
        ringMat1,
        ringMat2,
        ringMesh1,
        ringMesh2,
        orbNodes,
        geometries,
        materials,
        x: cx,
        groundY,
        z: cz,
        elapsed: 0,
        duration: 0.92,
        secondBurstDone: false,
        accentColor: hasCustomSlash ? customAccent : 0xfef08a,
      });
      return;
    }

    if (spec.kind === 'scythe_ring') {
      const { x: cx, z: cz, groundY } = spec;
      const sc = spec.scale ?? 1.0;
      const isFinale = Boolean(spec.isFinale);
      const geometries: THREE.BufferGeometry[] = [];
      const materials: THREE.Material[] = [];
      const group = new THREE.Group();
      group.position.set(cx, groundY, cz);

      const geo1 = new THREE.TorusGeometry(4.4 * sc, isFinale ? 0.34 : 0.24, 8, 48, Math.PI * (isFinale ? 1.92 : 1.65));
      const mat1 = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xf43f5e,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring1 = new THREE.Mesh(geo1, mat1);
      ring1.rotation.x = Math.PI * 0.5;
      ring1.position.y = 0.95;
      group.add(ring1);
      geometries.push(geo1);
      materials.push(mat1);

      const geo2 = new THREE.TorusGeometry(5.5 * sc, isFinale ? 0.26 : 0.18, 8, 48, Math.PI * (isFinale ? 1.85 : 1.5));
      const mat2 = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customAccent : (isFinale ? 0xfde047 : 0xfda4af),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring2 = new THREE.Mesh(geo2, mat2);
      ring2.rotation.x = Math.PI * 0.5;
      ring2.position.y = 1.15;
      group.add(ring2);
      geometries.push(geo2);
      materials.push(mat2);

      const groundGeo = new THREE.RingGeometry(4.8 * sc, 6.2 * sc, 48);
      const groundMat = new THREE.MeshBasicMaterial({
        color: hasCustomSlash ? customPrimary : 0xe11d48,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const groundRing = new THREE.Mesh(groundGeo, groundMat);
      groundRing.rotation.x = -Math.PI * 0.5;
      groundRing.position.y = isFinale ? 0.13 : 0.105;
      group.add(groundRing);
      geometries.push(groundGeo);
      materials.push(groundMat);

      const moonGeo = new THREE.CircleGeometry(3.4 * sc, 32);
      const moonMat = new THREE.MeshBasicMaterial({
        color: 0x05030d,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const moonDisc = new THREE.Mesh(moonGeo, moonMat);
      moonDisc.rotation.x = -Math.PI * 0.5;
      moonDisc.position.y = 0.095;
      group.add(moonDisc);
      geometries.push(moonGeo);
      materials.push(moonMat);

      scene.add(group);
      ultScytheZones.push({
        group,
        ring1,
        ring2,
        groundRing,
        mat1,
        mat2,
        groundMat,
        geometries,
        materials,
        elapsed: 0,
        duration: isFinale ? 0.72 : 0.48,
      });
      return;
    }

    // starlight_rain
    const { x: cx, z: cz, groundY } = spec;
    const radius = spec.radius ?? 8.4;
    const totalArrows = spec.totalArrows ?? 28;
    const isEclipse = Boolean(spec.eclipsePalette);
    const rainPrimary = hasCustomSlash ? customPrimary : (isEclipse ? 0xf43f5e : 0xfacc15);
    const rainAccent = hasCustomSlash ? customAccent : (isEclipse ? 0xfacc15 : 0x38bdf8);
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const ringGroup = new THREE.Group();
    ringGroup.position.set(cx, groundY + 0.095, cz);

    const outerGeo = new THREE.RingGeometry(radius - 0.38, radius, 54);
    const outerMat = new THREE.MeshBasicMaterial({
      color: rainPrimary,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.rotation.x = -Math.PI * 0.5;
    outer.position.y = 0.025;
    ringGroup.add(outer);
    geometries.push(outerGeo);
    materials.push(outerMat);

    const fillGeo = new THREE.CircleGeometry(radius - 0.12, 48);
    const fillMat = new THREE.MeshBasicMaterial({
      color: rainAccent,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.rotation.x = -Math.PI * 0.5;
    fill.position.y = 0;
    ringGroup.add(fill);
    geometries.push(fillGeo);
    materials.push(fillMat);

    if (isEclipse) {
      const moonRingGeo = new THREE.RingGeometry(2.35, 3.05, 36);
      const moonRingMat = new THREE.MeshBasicMaterial({
        color: rainPrimary,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const moonRing = new THREE.Mesh(moonRingGeo, moonRingMat);
      moonRing.position.set(0, 8.6, 0);
      moonRing.rotation.x = Math.PI * 0.36;
      ringGroup.add(moonRing);
      geometries.push(moonRingGeo);
      materials.push(moonRingMat);

      const moonCoreGeo = new THREE.CircleGeometry(2.28, 32);
      const moonCoreMat = new THREE.MeshBasicMaterial({
        color: rainAccent,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const moonCore = new THREE.Mesh(moonCoreGeo, moonCoreMat);
      moonCore.position.set(0, 8.6, 0);
      moonCore.rotation.x = Math.PI * 0.36;
      ringGroup.add(moonCore);
      geometries.push(moonCoreGeo);
      materials.push(moonCoreMat);
    }

    scene.add(ringGroup);
    ultStarlightRainZones.push({
      ringGroup,
      outerMat,
      fillMat,
      geometries,
      materials,
      centerX: cx,
      groundY,
      centerZ: cz,
      radius,
      elapsed: 0,
      duration: 1.35,
      spawnedCount: 0,
      totalArrows,
      pulseIndex: 0,
      arrows: [],
      primaryColor: rainPrimary,
      accentColor: rainAccent,
    });
    return;
  }

  function spawnKatanaDragonRift(
    x: number,
    y: number,
    z: number,
    groundY: number,
    facingYaw: number,
    length = 26
  ): void {
    const hasCustomSlash = customSlashPrimary !== null;
    const primary = hasCustomSlash ? customSlashPrimary! : 0xe11d48;
    const core = customSlashCore ?? 0xfef08a;

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = facingYaw;

    const outerMat = new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerBeam = new THREE.Mesh(sharedGeos.riftBeamOuter, outerMat);
    outerBeam.position.set(0, y + 0.96, length * 0.5);
    outerBeam.scale.set(1.65, 1.4, 0.05);
    group.add(outerBeam);

    const coreMat = new THREE.MeshBasicMaterial({
      color: core,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreBeam = new THREE.Mesh(sharedGeos.riftBeamCore, coreMat);
    coreBeam.position.set(0, y + 0.96, length * 0.5);
    coreBeam.scale.set(1.6, 1.4, 0.05);
    group.add(coreBeam);

    const groundMat = new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const groundRift = new THREE.Mesh(sharedGeos.riftGroundStrip, groundMat);
    groundRift.rotation.x = -Math.PI * 0.5;
    groundRift.position.set(0, groundY + 0.115, length * 0.5);
    groundRift.scale.set(1.4, 0.05, 1);
    group.add(groundRift);

    scene.add(group);
    ultKatanaRiftZones.push({
      group,
      outerBeam,
      coreBeam,
      groundRift,
      outerMat,
      coreMat,
      groundMat,
      materials: [outerMat, coreMat, groundMat],
      length,
      elapsed: 0,
      duration: 0.82,
    });
  }

  function collectHitboxes(out: SwordHitbox[]): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.consumed && p.hitbox.active) {
        out.push(p.hitbox);
      }
    }
    for (let i = 0; i < beamZones.length; i++) {
      if (beamZones[i].hitbox.active) {
        out.push(beamZones[i].hitbox);
      }
    }
  }

  // =========================================================================
  // 4. 每幀更新全部武器投射物、法陣、光束、粒子池與無雙大招視覺特效
  // =========================================================================
  function update(dt: number, groundY: number, ctx?: PlayerEffectsUpdateContext): void {
    lastGroundY = groundY;
    customEffectElapsed += dt;
    if (customSlashIridescent) {
      const h = (customEffectElapsed * 0.42) % 1;
      _iridColor.setHSL(h, 0.88, 0.62);
      sharedMats.customWaveOuter.color.copy(_iridColor);
      sharedMats.glideRibbonOuter.color.copy(_iridColor);
      sharedMats.orbRing.color.copy(_iridColor);
      sharedMats.arrowShaft.color.copy(_iridColor);
      customSlashPrimary = _iridColor.getHex();
      currentTrailColor = customSlashPrimary;
      _iridColor.setHSL((h + 0.18) % 1, 0.92, 0.74);
      sharedMats.glideRibbonAccent.color.copy(_iridColor);
      currentAccentColor = _iridColor.getHex();
    }
    const targets = ctx?.targets;
    const hasLockedTarget = Boolean(ctx?.hasLockedTarget && ctx?.lockedTarget);
    const lockedTarget = ctx?.lockedTarget ?? null;

    // 1. 飛行道具（魔彈、光箭、貫穿矢、月牙波、雙刀氣刃、信號箭）
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.consumed || p.life <= 0) {
        if (
          p.kind === 'starlight_arrow' ||
          p.kind === 'piercing_arrow' ||
          p.kind === 'signal_arrow'
        ) {
          releaseArrowMesh(p.mesh);
        } else {
          scene.remove(p.mesh);
        }
        projectiles.splice(i, 1);
        continue;
      }

      p.life -= dt;
      if (p.life <= 0) {
        if (p.kind === 'signal_arrow') {
          const signalBurstColor =
            customSlashPrimary !== null ? (customSlashCore ?? customSlashPrimary) : 0xfacc15;
          spawnBurstParticles(p.pos.x, p.pos.y, p.pos.z, signalBurstColor, 16, 6.2, 0.36);
        }
        if (
          p.kind === 'starlight_arrow' ||
          p.kind === 'piercing_arrow' ||
          p.kind === 'signal_arrow'
        ) {
          releaseArrowMesh(p.mesh);
        } else {
          scene.remove(p.mesh);
        }
        projectiles.splice(i, 1);
        continue;
      }

      p.prevPos.copy(p.pos);

      if (p.homing) {
        let nearest: THREE.Vector3 | null = null;
        if (hasLockedTarget && lockedTarget) {
          const ldx = lockedTarget.x - p.pos.x;
          const ldz = lockedTarget.z - p.pos.z;
          if (ldx * ldx + ldz * ldz <= 24 * 24) {
            nearest = lockedTarget;
          }
        }
        if (!nearest && targets && targets.length > 0) {
          let nearestDistSq = 18 * 18;
          for (let k = 0; k < targets.length; k++) {
            const tgt = targets[k];
            const dx = tgt.x - p.pos.x;
            const dz = tgt.z - p.pos.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < nearestDistSq) {
              nearestDistSq = dSq;
              nearest = tgt;
            }
          }
        }
        if (nearest) {
          const curYaw = Math.atan2(p.vx, p.vz);
          const desiredYaw = Math.atan2(nearest.x - p.pos.x, nearest.z - p.pos.z);
          const nextYaw = lerpAngle(curYaw, desiredYaw, Math.min(1, 6.2 * dt));
          p.vx = Math.sin(nextYaw) * p.speed;
          p.vz = Math.cos(nextYaw) * p.speed;
          if (p.kind === 'starlight_arrow') {
            p.mesh.rotation.y = nextYaw;
          }
        }
      }

      p.pos.x += p.vx * dt;
      p.pos.y += p.vy * dt;
      p.pos.z += p.vz * dt;
      p.mesh.position.copy(p.pos);

      if (p.kind === 'magic_orb') {
        p.mesh.rotation.y += dt * 7.5;
        p.mesh.rotation.x += dt * 4.2;
      } else if (p.kind === 'crescent_wave' || p.kind === 'twin_wave') {
        const lifeRatio = p.life / p.maxLife;
        const scaleBoost = 1.0 + (1 - lifeRatio) * 0.32;
        p.mesh.scale.set(scaleBoost, 1, scaleBoost);
      }

      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = p.kind === 'starlight_arrow' || p.kind === 'piercing_arrow' ? 0.03 : 0.045;
        spawnBurstParticles(p.pos.x, p.pos.y, p.pos.z, p.trailColor, 1, 1.4, 0.16);
      }

      if (p.kind === 'crescent_wave' || p.kind === 'twin_wave') {
        const len = Math.hypot(p.vx, p.vz) || 1;
        const dirX = p.vx / len;
        const dirZ = p.vz / len;
        const rightX = dirZ;
        const rightZ = -dirX;
        const halfW = p.kind === 'twin_wave' ? 0.85 : 1.4;
        p.hitbox.origin.copy(p.pos);
        p.hitbox.forward.set(dirX, 0, dirZ);
        p.hitbox.bladeBase.set(p.pos.x - rightX * halfW, p.pos.y, p.pos.z - rightZ * halfW);
        p.hitbox.bladeTip.set(p.pos.x + rightX * halfW, p.pos.y, p.pos.z + rightZ * halfW);
      } else if (p.kind !== 'signal_arrow') {
        p.hitbox.origin.copy(p.pos);
        p.hitbox.bladeBase.copy(p.prevPos);
        p.hitbox.bladeTip.copy(p.pos);
      }
    }

    // 2. 【星隕審判光柱】
    for (let i = starfallZones.length - 1; i >= 0; i--) {
      const z = starfallZones[i];
      z.elapsed += dt;
      const t = Math.min(1, z.elapsed / z.duration);

      const pulseTimes = [0.05, 0.3, 0.56, 0.82];
      while (z.pulseIndex < pulseTimes.length && t >= pulseTimes[z.pulseIndex]) {
        z.pulseIndex += 1;
        const isFinalPulse = z.pulseIndex === pulseTimes.length;
        callbacks.emitRadialPulse(
          z.x,
          z.z,
          isFinalPulse ? 3.9 : 3.55,
          Math.round(((isFinalPulse ? 44 : 34) + z.bonusDamage) * z.leapHeavyMult),
          isFinalPulse ? 1.1 : 0.7,
          undefined,
          3,
          z.groundY,
          undefined,
          isFinalPulse ? 78 : 28,
          isFinalPulse ? 2.2 : undefined,
          false,
          false,
          false,
          undefined,
          isFinalPulse ? 1.75 : undefined
        );
        spawnImpactRing(
          z.x,
          z.z,
          z.hasCustomColor ? z.primaryColor : (isFinalPulse ? 0xfacc15 : 0xc084fc),
          0.55,
          isFinalPulse ? 4.0 : 3.5,
          0.28,
          z.groundY + (isFinalPulse ? 0.13 : 0.105)
        );
        spawnBurstParticles(
          z.x,
          z.groundY + 1.1,
          z.z,
          z.hasCustomColor ? z.accentColor : (isFinalPulse ? 0xfacc15 : 0xe9d5ff),
          isFinalPulse ? 14 : 10,
          6.8,
          0.34
        );
      }

      const fade = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.88);
      const pulse = 0.88 + Math.sin(z.elapsed * 22) * 0.12;
      z.mesh.rotation.y += dt * 2.6;
      z.mesh.scale.set(pulse, 1, pulse);
      z.pillarMat.opacity = 0.58 * fade;
      z.coreMat.opacity = 0.88 * fade;
      z.ringMat.opacity = 0.9 * fade;

      if (z.elapsed >= z.duration) {
        scene.remove(z.mesh);
        z.pillarMat.dispose();
        z.coreMat.dispose();
        z.ringMat.dispose();
        starfallZones.splice(i, 1);
      }
    }

    // 3. 【虛空引力黑洞】吸引聚集後大引爆
    for (let i = blackHoleZones.length - 1; i >= 0; i--) {
      const bh = blackHoleZones[i];
      bh.elapsed += dt;
      bh.mesh.rotation.y += dt * 5.2;

      if (!bh.detonated) {
        bh.pullTickTimer -= dt;
        const shrink = 1.0 - Math.sin(bh.elapsed * 18) * 0.12;
        bh.mesh.scale.setScalar(shrink);

        if (bh.pullTickTimer <= 0) {
          bh.pullTickTimer = 0.2;
          callbacks.emitRadialPulse(
            bh.x,
            bh.z,
            5.2,
            Math.round(16 * bh.leapHeavyMult),
            -1.15,
            (hx, hz) => {
              spawnBurstParticles(
                hx,
                bh.groundY + 0.9,
                hz,
                bh.hasCustomColor ? bh.accentColor : 0xc084fc,
                4,
                3.2,
                0.2
              );
            },
            3,
            bh.groundY
          );
          spawnImpactRing(
            bh.x,
            bh.z,
            bh.hasCustomColor ? bh.primaryColor : 0x9333ea,
            4.4,
            0.7,
            0.22,
            bh.groundY + 0.095
          );
        }

        if (bh.elapsed >= bh.pullDuration) {
          bh.detonated = true;
          callbacks.emitRadialPulse(
            bh.x,
            bh.z,
            4.8,
            Math.round((96 + bh.bonusDamage) * bh.leapHeavyMult),
            1.9,
            (hx, hz) => {
              spawnBurstParticles(
                hx,
                bh.groundY + 1.0,
                hz,
                bh.hasCustomColor ? bh.accentColor : 0xe9d5ff,
                12,
                7.2,
                0.36
              );
            },
            3,
            bh.groundY,
            undefined,
            82,
            1.9,
            false,
            false,
            false,
            4.5
          );
          spawnImpactRing(
            bh.x,
            bh.z,
            bh.hasCustomColor ? bh.primaryColor : 0xc084fc,
            0.5,
            5.0,
            0.38,
            bh.groundY + 0.125
          );
          spawnBurstParticles(
            bh.x,
            bh.groundY + 1.0,
            bh.z,
            bh.hasCustomColor ? bh.accentColor : 0xf3e8ff,
            28,
            9.5,
            0.45
          );
          soundManager.playBossSlam();
        }
      } else {
        const postT = (bh.elapsed - bh.pullDuration) / 0.25;
        const fade = Math.max(0, 1 - postT);
        bh.mesh.scale.setScalar(1.0 + postT * 1.4);
        bh.coreMat.opacity = 0.9 * fade;
        bh.diskMat.opacity = 0.8 * fade;
        bh.outerRingMat.opacity = 0.9 * fade;

        if (postT >= 1) {
          scene.remove(bh.mesh);
          bh.coreMat.dispose();
          bh.diskMat.dispose();
          bh.outerRingMat.dispose();
          blackHoleZones.splice(i, 1);
        }
      }
    }

    // 4. 【月光極光射線 / 日蝕軌道光砲】連續貫穿光束
    for (let i = beamZones.length - 1; i >= 0; i--) {
      const bm = beamZones[i];
      bm.elapsed += dt;
      bm.tickTimer -= dt;

      if (bm.tickTimer <= 0) {
        bm.tickTimer = 0.14;
        bm.hitbox.attackId = callbacks.allocAttackId();
      }

      const pulse = 0.88 + Math.sin(bm.elapsed * 32) * 0.14;
      bm.mesh.scale.set(pulse, pulse, 1);

      const fade =
        bm.elapsed < 0.08
          ? bm.elapsed / 0.08
          : bm.elapsed > bm.duration - 0.12
            ? Math.max(0, (bm.duration - bm.elapsed) / 0.12)
            : 1;
      bm.outerMat.opacity = 0.68 * fade;
      bm.coreMat.opacity = 0.95 * fade;

      if (bm.elapsed >= bm.duration) {
        scene.remove(bm.mesh);
        bm.outerMat.dispose();
        bm.coreMat.dispose();
        beamZones.splice(i, 1);
        callbacks.onBeamRemoved?.(bm);
      }
    }

    // 5. 【流星箭雨】
    for (let i = arrowRainZones.length - 1; i >= 0; i--) {
      const zone = arrowRainZones[i];
      zone.elapsed += dt;

      if (zone.elapsed >= zone.delay) {
        const rainElapsed = zone.elapsed - zone.delay;
        const interval = zone.duration / zone.totalArrows;
        while (
          zone.spawnedCount < zone.totalArrows &&
          rainElapsed >= zone.spawnedCount * interval
        ) {
          zone.spawnedCount += 1;
          const angle = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * (zone.radius * 0.88);
          const ax = zone.centerX + Math.cos(angle) * rad;
          const az = zone.centerZ + Math.sin(angle) * rad;

          const arrowMesh = acquireArrowMesh(1.14);
          arrowMesh.position.set(ax, zone.groundY + 10.5, az);
          arrowMesh.rotation.x = Math.PI * 0.5;
          scene.add(arrowMesh);

          zone.arrows.push({
            mesh: arrowMesh,
            x: ax,
            y: zone.groundY + 10.5,
            z: az,
            vy: -38.0,
          });
        }
      }

      for (let j = zone.arrows.length - 1; j >= 0; j--) {
        const a = zone.arrows[j];
        a.y += a.vy * dt;
        a.mesh.position.y = a.y;
        if (a.y <= zone.groundY + 0.18) {
          releaseArrowMesh(a.mesh);
          zone.arrows.splice(j, 1);
          const isFinalArrow = zone.spawnedCount >= zone.totalArrows && zone.arrows.length === 0;
          spawnBurstParticles(
            a.x,
            zone.groundY + 0.28,
            a.z,
            zone.primaryColor,
            isFinalArrow ? 14 : 8,
            isFinalArrow ? 6.8 : 5.2,
            0.26
          );
          spawnImpactRing(
            a.x,
            a.z,
            zone.accentColor,
            0.28,
            isFinalArrow ? 3.2 : 1.85,
            0.24,
            zone.groundY + 0.11
          );
          callbacks.emitRadialPulse(
            isFinalArrow ? zone.centerX : a.x,
            isFinalArrow ? zone.centerZ : a.z,
            isFinalArrow ? zone.radius : 2.6,
            Math.round((isFinalArrow ? 32 : 16) * zone.leapHeavyMult),
            isFinalArrow ? 0.9 : 0.24,
            undefined,
            3,
            zone.groundY,
            undefined,
            isFinalArrow ? 64 : 18,
            isFinalArrow ? 2.0 : undefined,
            false,
            false,
            false,
            undefined,
            isFinalArrow ? 1.45 : undefined
          );
          soundManager.playBowShoot(0.42);
        }
      }

      const totalLife = zone.delay + zone.duration + 0.35;
      const ringAlpha =
        zone.elapsed < zone.delay + zone.duration
          ? 0.85
          : Math.max(0, 1 - (zone.elapsed - (zone.delay + zone.duration)) / 0.35);
      zone.outerMat.opacity = ringAlpha * 0.86;
      zone.fillMat.opacity = ringAlpha * (0.14 + Math.sin(zone.elapsed * 14) * 0.04);

      if (zone.elapsed >= totalLife && zone.arrows.length === 0) {
        scene.remove(zone.ringGroup);
        zone.outerMat.dispose();
        zone.fillMat.dispose();
        arrowRainZones.splice(i, 1);
      }
    }

    // 6. 戰技爆發粒子與地面衝擊環（物件池複用）
    for (let i = 0; i < particles.length; i++) {
      const sp = particles[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 12 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(groundY + 0.04, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      const r = sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(r);
      sp.mesh.material.opacity = r;
    }

    for (let i = 0; i < impactRings.length; i++) {
      const ir = impactRings[i];
      if (!ir.active) continue;
      ir.life -= dt;
      if (ir.life <= 0) {
        ir.active = false;
        ir.mesh.visible = false;
        continue;
      }
      const p = 1 - ir.life / ir.maxLife;
      ir.mesh.scale.setScalar(THREE.MathUtils.lerp(ir.startScale, ir.endScale, p));
      ir.mesh.material.opacity = (1 - p) * 0.86;
    }

    // 7. 無雙大招 3D 特效更新與自動釋放記憶體
    for (let i = ultMeteorZones.length - 1; i >= 0; i--) {
      const m = ultMeteorZones[i];
      m.elapsed += dt;
      if (!m.impactDone) {
        const dropT = Math.min(1, m.elapsed / m.slamTime);
        m.swordGroup.position.y = THREE.MathUtils.lerp(
          m.groundY + 13.5,
          m.groundY + 0.4,
          dropT * dropT
        );
        m.ringMat.opacity = 0.5 + Math.sin(m.elapsed * 28) * 0.3;
        if (m.elapsed >= m.slamTime) {
          m.impactDone = true;
          m.swordGroup.position.y = m.groundY + 0.4;
          m.pillarMesh.visible = true;
          callbacks.emitRadialPulse(
            m.tx,
            m.tz,
            m.radius,
            m.damage,
            2.3,
            (hx, hz) => {
              spawnBurstParticles(hx, m.groundY + 0.9, hz, m.accentColor, 10, 6.6, 0.36);
            },
            3,
            m.groundY,
            undefined,
            130,
            2.1,
            true,
            true,
            true
          );
          spawnImpactRing(m.tx, m.tz, m.primaryColor, 0.8, m.radius, 0.44, m.groundY + 0.11);
          spawnImpactRing(m.tx, m.tz, m.accentColor, 0.5, m.radius * 0.84, 0.38, m.groundY + 0.135);
          spawnBurstParticles(m.tx, m.groundY + 0.9, m.tz, m.accentColor, 26, 10.2, 0.46);
          spawnBurstParticles(m.tx, m.groundY + 0.9, m.tz, m.primaryColor, 22, 9.0, 0.44);
          soundManager.playBossSlam();
        }
      } else {
        const postT = Math.min(
          1,
          (m.elapsed - m.slamTime) / Math.max(0.01, m.duration - m.slamTime)
        );
        const fade = 1 - postT;
        m.pillarMat.opacity = 0.65 * fade;
        m.pillarMesh.scale.set(1 + postT * 0.85, 1, 1 + postT * 0.85);
        m.ringMat.opacity = 0.78 * fade;
        for (let k = 0; k < m.materials.length; k++) {
          const mat = m.materials[k];
          if (mat !== m.pillarMat && mat !== m.ringMat && 'opacity' in mat) {
            (mat as THREE.MeshBasicMaterial).opacity = 0.95 * fade;
          }
        }
      }
      if (m.elapsed >= m.duration) {
        scene.remove(m.group);
        for (let g = 0; g < m.geometries.length; g++) m.geometries[g].dispose();
        for (let mt = 0; mt < m.materials.length; mt++) m.materials[mt].dispose();
        ultMeteorZones.splice(i, 1);
      }
    }

    for (let i = 0; i < ultSlashArcs.length; i++) {
      const a = ultSlashArcs[i];
      if (!a.active) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.active = false;
        a.mesh.visible = false;
        continue;
      }
      const p = 1 - a.life / a.maxLife;
      a.mesh.scale.setScalar(THREE.MathUtils.lerp(a.startScale, a.endScale, p));
      a.mesh.material.opacity = (1 - p) * 0.92;
    }

    for (let i = 0; i < ultAfterimages.length; i++) {
      const af = ultAfterimages[i];
      if (!af.active) continue;
      af.life -= dt;
      if (af.life <= 0) {
        af.active = false;
        af.mesh.visible = false;
        continue;
      }
      af.mat.opacity = (af.life / af.maxLife) * 0.56;
    }

    for (let i = ultCoronaZones.length - 1; i >= 0; i--) {
      const c = ultCoronaZones[i];
      c.elapsed += dt;
      const t = Math.min(1, c.elapsed / c.duration);
      const fade = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85);
      if (!c.secondBurstDone && c.elapsed >= 0.18) {
        c.secondBurstDone = true;
        callbacks.emitRadialPulse(
          c.x,
          c.z,
          7.5,
          85,
          1.0,
          undefined,
          3,
          c.groundY,
          4.0,
          undefined,
          undefined,
          false,
          true,
          true
        );
        spawnBurstParticles(c.x, c.groundY + 1.2, c.z, c.accentColor, 24, 9.6, 0.44);
      }
      c.group.rotation.y += dt * 3.8;
      c.outerMat.opacity = 0.72 * fade;
      c.coreMat.opacity = 0.92 * fade;
      c.ringMat1.opacity = 0.9 * fade;
      c.ringMat2.opacity = 0.86 * fade;
      c.ringMesh1.scale.setScalar(1 + t * 5.2);
      c.ringMesh2.scale.setScalar(1 + t * 4.4);
      const orbR = 0.9 + t * 6.4;
      for (let k = 0; k < c.orbNodes.length; k++) {
        const ang = (k / 4) * Math.PI * 2 + c.elapsed * 5.0;
        c.orbNodes[k].position.set(Math.cos(ang) * orbR, 1.1 + t * 1.4, Math.sin(ang) * orbR);
      }
      if (c.elapsed >= c.duration) {
        scene.remove(c.group);
        for (let g = 0; g < c.geometries.length; g++) c.geometries[g].dispose();
        for (let mt = 0; mt < c.materials.length; mt++) c.materials[mt].dispose();
        ultCoronaZones.splice(i, 1);
      }
    }

    for (let i = ultScytheZones.length - 1; i >= 0; i--) {
      const sc = ultScytheZones[i];
      sc.elapsed += dt;
      const t = Math.min(1, sc.elapsed / sc.duration);
      const fade = 1 - t;
      sc.ring1.rotation.z += dt * 16.0;
      sc.ring2.rotation.z -= dt * 19.0;
      sc.ring1.scale.setScalar(0.75 + t * 0.55);
      sc.ring2.scale.setScalar(0.7 + t * 0.45);
      sc.groundRing.scale.setScalar(0.72 + t * 0.38);
      sc.mat1.opacity = 0.92 * fade;
      sc.mat2.opacity = 0.88 * fade;
      sc.groundMat.opacity = 0.82 * fade;
      if (sc.elapsed >= sc.duration) {
        scene.remove(sc.group);
        for (let g = 0; g < sc.geometries.length; g++) sc.geometries[g].dispose();
        for (let mt = 0; mt < sc.materials.length; mt++) sc.materials[mt].dispose();
        ultScytheZones.splice(i, 1);
      }
    }

    for (let i = ultStarlightRainZones.length - 1; i >= 0; i--) {
      const rz = ultStarlightRainZones[i];
      rz.elapsed += dt;

      if (rz.elapsed <= rz.duration) {
        const interval = rz.duration / rz.totalArrows;
        while (rz.spawnedCount < rz.totalArrows && rz.elapsed >= rz.spawnedCount * interval) {
          rz.spawnedCount += 1;
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * (rz.radius * 0.92);
          const ax = rz.centerX + Math.cos(ang) * rad;
          const az = rz.centerZ + Math.sin(ang) * rad;
          const arrowMesh = buildArrowMesh(1.32);
          const beamShaft = new THREE.Mesh(sharedGeos.ultArrowBeamShaft, sharedMats.arrowShaft);
          beamShaft.position.y = -0.5;
          arrowMesh.add(beamShaft);
          arrowMesh.position.set(ax, rz.groundY + 13.0, az);
          arrowMesh.rotation.x = Math.PI * 0.5;
          scene.add(arrowMesh);
          rz.arrows.push({ mesh: arrowMesh, x: ax, y: rz.groundY + 13.0, z: az, vy: -42.0 });
        }

        const pulseTimes = [0.15, 0.4, 0.65, 0.9, 1.15, 1.4];
        while (rz.pulseIndex < pulseTimes.length && rz.elapsed >= pulseTimes[rz.pulseIndex]) {
          rz.pulseIndex += 1;
          callbacks.emitRadialPulse(
            rz.centerX,
            rz.centerZ,
            rz.radius,
            38,
            0.25,
            undefined,
            3,
            rz.groundY,
            undefined,
            undefined,
            undefined,
            false,
            true,
            rz.pulseIndex === pulseTimes.length
          );
          soundManager.playBowShoot(0.55);
        }
      }

      for (let j = rz.arrows.length - 1; j >= 0; j--) {
        const a = rz.arrows[j];
        a.y += a.vy * dt;
        a.mesh.position.y = a.y;
        if (a.y <= rz.groundY + 0.18) {
          scene.remove(a.mesh);
          rz.arrows.splice(j, 1);
          spawnBurstParticles(a.x, rz.groundY + 0.3, a.z, rz.primaryColor, 6, 5.0, 0.24);
          spawnImpactRing(a.x, a.z, rz.accentColor, 0.3, 1.9, 0.2, rz.groundY + 0.11);
        }
      }

      const ringFade =
        rz.elapsed < rz.duration ? 1 : Math.max(0, 1 - (rz.elapsed - rz.duration) / 0.35);
      rz.outerMat.opacity = 0.88 * ringFade;
      rz.fillMat.opacity = (0.14 + Math.sin(rz.elapsed * 16) * 0.04) * ringFade;

      if (rz.elapsed >= rz.duration + 0.35 && rz.arrows.length === 0) {
        scene.remove(rz.ringGroup);
        for (let g = 0; g < rz.geometries.length; g++) rz.geometries[g].dispose();
        for (let mt = 0; mt < rz.materials.length; mt++) rz.materials[mt].dispose();
        ultStarlightRainZones.splice(i, 1);
      }
    }

    for (let i = 0; i < ultKatanaSlashes.length; i++) {
      const ks = ultKatanaSlashes[i];
      if (!ks.active) continue;
      ks.life -= dt;
      if (ks.life <= 0) {
        ks.active = false;
        ks.group.visible = false;
        continue;
      }
      const p = 1 - ks.life / ks.maxLife;
      const sx = THREE.MathUtils.lerp(ks.startScaleX, ks.endScaleX, p);
      ks.group.scale.set(sx, sx, 1 + p * 0.25);
      const fade = Math.pow(1 - p, 1.45);
      ks.outerMat.opacity = 0.92 * fade;
      ks.coreMat.opacity = 0.98 * fade;
    }

    for (let i = 0; i < ultKatanaThunders.length; i++) {
      const kt = ultKatanaThunders[i];
      if (!kt.active) continue;
      kt.life -= dt;
      if (kt.life <= 0) {
        kt.active = false;
        kt.group.visible = false;
        continue;
      }
      const r = kt.life / kt.maxLife;
      const flicker = 0.72 + Math.sin(kt.life * 90 + i) * 0.28;
      kt.outerMat.opacity = 0.92 * r * flicker;
      kt.coreMat.opacity = 0.98 * r;
    }

    if (starShieldGroup.visible) {
      starShieldOuterRing.rotation.z += dt * 1.9;
      starShieldInnerRing.rotation.y -= dt * 2.6;
      starShieldInnerRing.rotation.z += dt * 1.2;
      const pulse = 0.96 + Math.sin(customEffectElapsed * 6.5) * 0.04;
      starShieldGroup.scale.setScalar(pulse);
      sharedMats.starShieldOuter.opacity = 0.65 + Math.sin(customEffectElapsed * 5.2) * 0.16;
    }

    for (let i = ultGreatswordCleaveZones.length - 1; i >= 0; i--) {
      const gc = ultGreatswordCleaveZones[i];
      gc.elapsed += dt;
      const t = Math.min(1, gc.elapsed / gc.duration);
      const fade = 1 - t;
      gc.arcMesh.scale.setScalar(0.85 + t * 0.65);
      gc.arcMesh.position.z = 1.3 + t * 3.4;
      gc.ring1.scale.setScalar(0.68 + t * 0.48);
      gc.ring2.scale.setScalar(0.62 + t * 0.62);
      gc.arcMat.opacity = 0.94 * fade;
      gc.ring1Mat.opacity = 0.88 * fade;
      gc.ring2Mat.opacity = 0.9 * fade;
      if (gc.fissureMat) {
        gc.fissureMat.opacity = 0.92 * fade;
      }
      if (gc.elapsed >= gc.duration) {
        scene.remove(gc.group);
        for (let g = 0; g < gc.geometries.length; g++) gc.geometries[g].dispose();
        for (let mt = 0; mt < gc.materials.length; mt++) gc.materials[mt].dispose();
        ultGreatswordCleaveZones.splice(i, 1);
      }
    }

    for (let i = ultKatanaRiftZones.length - 1; i >= 0; i--) {
      const kr = ultKatanaRiftZones[i];
      kr.elapsed += dt;
      const t = Math.min(1, kr.elapsed / kr.duration);
      const extendT = Math.min(1, kr.elapsed / 0.075);
      const curLen = THREE.MathUtils.lerp(1.5, kr.length, extendT);
      const widthScale = t < 0.15 ? 1.55 : Math.max(0.18, 1.55 * (1 - (t - 0.15) / 0.85));
      const fade = t < 0.15 ? 1 : Math.pow(1 - (t - 0.15) / 0.85, 1.35);

      kr.outerBeam.position.z = curLen * 0.5;
      kr.outerBeam.scale.set(widthScale * 1.45, widthScale * 1.25, curLen);
      kr.coreBeam.position.z = curLen * 0.5;
      kr.coreBeam.scale.set(widthScale * 1.35, widthScale * 1.15, curLen);
      kr.groundRift.position.z = curLen * 0.5;
      kr.groundRift.scale.set(widthScale * 1.3, curLen, 1);
      kr.outerMat.opacity = 0.92 * fade;
      kr.coreMat.opacity = 0.98 * fade;
      kr.groundMat.opacity = 0.85 * fade;

      if (kr.elapsed >= kr.duration) {
        scene.remove(kr.group);
        for (let mt = 0; mt < kr.materials.length; mt++) kr.materials[mt].dispose();
        ultKatanaRiftZones.splice(i, 1);
      }
    }

    for (let i = ultStaffCircleZones.length - 1; i >= 0; i--) {
      const sc = ultStaffCircleZones[i];
      sc.elapsed += dt;
      const t = Math.min(1, sc.elapsed / sc.duration);
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = t > 0.8 ? Math.max(0, 1 - (t - 0.8) / 0.2) : 1;
      const fade = fadeIn * fadeOut;
      sc.outerRing.rotation.z += dt * 1.4;
      sc.innerRing.rotation.z -= dt * 2.2;
      sc.outerMat.opacity = 0.9 * fade;
      sc.innerMat.opacity = 0.85 * fade;
      sc.fillMat.opacity = (0.16 + Math.sin(sc.elapsed * 14) * 0.04) * fade;
      sc.prismMat.opacity = 0.92 * fade;
      const orbitR = sc.radius * (t < 0.72 ? 0.72 : THREE.MathUtils.lerp(0.72, 0.12, (t - 0.72) / 0.28));
      for (let k = 0; k < sc.prismNodes.length; k++) {
        const ang = (k / 4) * Math.PI * 2 + sc.elapsed * 3.4;
        sc.prismNodes[k].position.set(
          Math.cos(ang) * orbitR,
          1.35 + Math.sin(sc.elapsed * 6 + k) * 0.35,
          Math.sin(ang) * orbitR
        );
        sc.prismNodes[k].rotation.y += dt * 4.2;
      }
      if (sc.elapsed >= sc.duration) {
        scene.remove(sc.group);
        for (let g = 0; g < sc.geometries.length; g++) sc.geometries[g].dispose();
        for (let mt = 0; mt < sc.materials.length; mt++) sc.materials[mt].dispose();
        ultStaffCircleZones.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // 5. 清理重置與銷毀釋放
  // =========================================================================
  function clear(): void {
    glideRibbonGroup.visible = false;
    glideTrailTimer = 0;
    floatingOrbGroup.visible = false;
    starShieldGroup.visible = false;

    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (
        p.kind === 'starlight_arrow' ||
        p.kind === 'piercing_arrow' ||
        p.kind === 'signal_arrow'
      ) {
        releaseArrowMesh(p.mesh);
      } else {
        scene.remove(p.mesh);
      }
    }
    projectiles.length = 0;

    for (let i = 0; i < starfallZones.length; i++) {
      const z = starfallZones[i];
      scene.remove(z.mesh);
      z.pillarMat.dispose();
      z.coreMat.dispose();
      z.ringMat.dispose();
    }
    starfallZones.length = 0;

    for (let i = 0; i < blackHoleZones.length; i++) {
      const bh = blackHoleZones[i];
      scene.remove(bh.mesh);
      bh.coreMat.dispose();
      bh.diskMat.dispose();
      bh.outerRingMat.dispose();
    }
    blackHoleZones.length = 0;

    for (let i = 0; i < beamZones.length; i++) {
      const bm = beamZones[i];
      scene.remove(bm.mesh);
      bm.outerMat.dispose();
      bm.coreMat.dispose();
      callbacks.onBeamRemoved?.(bm);
    }
    beamZones.length = 0;

    for (let i = 0; i < arrowRainZones.length; i++) {
      const z = arrowRainZones[i];
      for (let j = 0; j < z.arrows.length; j++) {
        releaseArrowMesh(z.arrows[j].mesh);
      }
      scene.remove(z.ringGroup);
      z.outerMat.dispose();
      z.fillMat.dispose();
    }
    arrowRainZones.length = 0;

    for (let i = 0; i < ultMeteorZones.length; i++) {
      const m = ultMeteorZones[i];
      scene.remove(m.group);
      for (let g = 0; g < m.geometries.length; g++) m.geometries[g].dispose();
      for (let mt = 0; mt < m.materials.length; mt++) m.materials[mt].dispose();
    }
    ultMeteorZones.length = 0;

    for (let i = 0; i < ultCoronaZones.length; i++) {
      const c = ultCoronaZones[i];
      scene.remove(c.group);
      for (let g = 0; g < c.geometries.length; g++) c.geometries[g].dispose();
      for (let mt = 0; mt < c.materials.length; mt++) c.materials[mt].dispose();
    }
    ultCoronaZones.length = 0;

    for (let i = 0; i < ultScytheZones.length; i++) {
      const sc = ultScytheZones[i];
      scene.remove(sc.group);
      for (let g = 0; g < sc.geometries.length; g++) sc.geometries[g].dispose();
      for (let mt = 0; mt < sc.materials.length; mt++) sc.materials[mt].dispose();
    }
    ultScytheZones.length = 0;

    for (let i = 0; i < ultStarlightRainZones.length; i++) {
      const rz = ultStarlightRainZones[i];
      for (let j = 0; j < rz.arrows.length; j++) {
        scene.remove(rz.arrows[j].mesh);
      }
      scene.remove(rz.ringGroup);
      for (let g = 0; g < rz.geometries.length; g++) rz.geometries[g].dispose();
      for (let mt = 0; mt < rz.materials.length; mt++) rz.materials[mt].dispose();
    }
    ultStarlightRainZones.length = 0;

    for (let i = 0; i < particles.length; i++) {
      particles[i].active = false;
      particles[i].mesh.visible = false;
    }
    for (let i = 0; i < impactRings.length; i++) {
      impactRings[i].active = false;
      impactRings[i].mesh.visible = false;
    }
    for (let i = 0; i < ultSlashArcs.length; i++) {
      ultSlashArcs[i].active = false;
      ultSlashArcs[i].mesh.visible = false;
    }
    for (let i = 0; i < ultAfterimages.length; i++) {
      ultAfterimages[i].active = false;
      ultAfterimages[i].mesh.visible = false;
    }
    for (let i = 0; i < ultKatanaSlashes.length; i++) {
      ultKatanaSlashes[i].active = false;
      ultKatanaSlashes[i].group.visible = false;
    }
    for (let i = 0; i < ultKatanaThunders.length; i++) {
      ultKatanaThunders[i].active = false;
      ultKatanaThunders[i].group.visible = false;
    }
    for (let i = 0; i < ultGreatswordCleaveZones.length; i++) {
      const gc = ultGreatswordCleaveZones[i];
      scene.remove(gc.group);
      for (let g = 0; g < gc.geometries.length; g++) gc.geometries[g].dispose();
      for (let mt = 0; mt < gc.materials.length; mt++) gc.materials[mt].dispose();
    }
    ultGreatswordCleaveZones.length = 0;

    for (let i = 0; i < ultKatanaRiftZones.length; i++) {
      const kr = ultKatanaRiftZones[i];
      scene.remove(kr.group);
      for (let mt = 0; mt < kr.materials.length; mt++) kr.materials[mt].dispose();
    }
    ultKatanaRiftZones.length = 0;

    for (let i = 0; i < ultStaffCircleZones.length; i++) {
      const sc = ultStaffCircleZones[i];
      scene.remove(sc.group);
      for (let g = 0; g < sc.geometries.length; g++) sc.geometries[g].dispose();
      for (let mt = 0; mt < sc.materials.length; mt++) sc.materials[mt].dispose();
    }
    ultStaffCircleZones.length = 0;
  }

  function dispose(): void {
    clear();

    glideParent.remove(glideRibbonGroup);
    orbParent.remove(floatingOrbGroup);
    orbParent.remove(starShieldGroup);
    glideRibbons.length = 0;
    floatingOrbNodes.length = 0;

    for (let i = 0; i < particles.length; i++) {
      scene.remove(particles[i].mesh);
      particles[i].mesh.material.dispose();
    }
    particles.length = 0;

    for (let i = 0; i < impactRings.length; i++) {
      scene.remove(impactRings[i].mesh);
      impactRings[i].mesh.material.dispose();
    }
    impactRings.length = 0;

    for (let i = 0; i < ultSlashArcs.length; i++) {
      scene.remove(ultSlashArcs[i].mesh);
      ultSlashArcs[i].mesh.material.dispose();
    }
    ultSlashArcs.length = 0;

    for (let i = 0; i < ultAfterimages.length; i++) {
      scene.remove(ultAfterimages[i].mesh);
      ultAfterimages[i].mat.dispose();
    }
    ultAfterimages.length = 0;

    for (let i = 0; i < ultKatanaSlashes.length; i++) {
      scene.remove(ultKatanaSlashes[i].group);
      ultKatanaSlashes[i].outerMat.dispose();
      ultKatanaSlashes[i].coreMat.dispose();
    }
    ultKatanaSlashes.length = 0;

    for (let i = 0; i < ultKatanaThunders.length; i++) {
      scene.remove(ultKatanaThunders[i].group);
      ultKatanaThunders[i].outerMat.dispose();
      ultKatanaThunders[i].coreMat.dispose();
    }
    ultKatanaThunders.length = 0;

    arrowMeshPool.length = 0;
    Object.values(sharedGeos).forEach((g) => g.dispose());
    Object.values(sharedMats).forEach((m) => m.dispose());
  }

  return {
    setTrailColors,
    setCustomSlashStyle,
    resetGlideTrailTimer,
    spawnGlideTrail,
    updateFloatingOrbs,
    spawnBurstParticles,
    spawnWeaponSlash,
    spawnProjectile,
    spawnZoneEffect,
    spawnBeamZone,
    spawnUltEffect,
    setStarShieldVisual,
    spawnChainLightning,
    collectHitboxes,
    update,
    clear,
    dispose,
  };
}
