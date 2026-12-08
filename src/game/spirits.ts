import * as THREE from 'three';
import {
  getActiveSpiritLoadout,
  type SpiritCosmeticId,
  type SpiritSkillId,
} from './forgeAndSpirits';
import type { SwordHitbox } from './player';
import { soundManager } from './sound';

export interface SpiritUpdateParams {
  playerX: number;
  playerY: number;
  playerZ: number;
  groundY: number;
  facingYaw: number;
  velX: number;
  velZ: number;
  isGliding: boolean;
  inResonance: boolean;
  hp: number;
  maxHp: number;
  lockedTargetPos?: THREE.Vector3 | null;
  targets?: readonly THREE.Vector3[];
}

export interface SpiritCompanionsOptions {
  scaleDamage: (baseDamage: number) => number;
  onHeal: (amount: number) => number;
  initialCosmetic?: SpiritCosmeticId;
  initialSkill?: SpiritSkillId;
}

export interface SpiritCompanionsController {
  update: (dt: number, params: SpiritUpdateParams) => void;
  notifyAttackHit: (targetPos?: THREE.Vector3 | null) => void;
  onResonancePulse: (
    origin?: THREE.Vector3 | null,
    targets?: readonly THREE.Vector3[],
    lockedTargetPos?: THREE.Vector3 | null
  ) => void;
  setLoadout: (cosmeticId: SpiritCosmeticId, skillId: SpiritSkillId) => void;
  getActiveHitboxes: () => readonly SwordHitbox[];
  dispose: () => void;
}

type SpiritMode = 'follow' | 'lunge' | 'return' | 'heal_orbit';

interface SpiritSlotConfig {
  coreHex: number;
  auraHex: number;
  haloHex: number;
  followOffset: THREE.Vector3;
  glideOffset: THREE.Vector3;
  phaseOffset: number;
  bobFreq: number;
}

interface SpiritUnit {
  index: number;
  cfg: SpiritSlotConfig;
  activeCoreHex: number;
  activeAuraHex: number;
  activeHaloHex: number;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  haloMesh: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  auraMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  coreMat: THREE.MeshBasicMaterial;
  auraMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
  headAccentMat: THREE.MeshBasicMaterial;
  crescentHeadGroup: THREE.Group;
  wreathHeadGroup: THREE.Group;
  crownHeadGroup: THREE.Group;
  tailMesh: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  mode: SpiritMode;
  modeTimer: number;
  modeDuration: number;
  assistCooldown: number;
  flareTimer: number;
  trailAccum: number;
  lungeStart: THREE.Vector3;
  lungeTarget: THREE.Vector3;
  lungeHitEmitted: boolean;
  hitbox: SwordHitbox;
}

interface PooledSparkle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
}

const SLOT_CONFIGS: readonly SpiritSlotConfig[] = [
  {
    coreHex: 0xa5f3fc,
    auraHex: 0x38bdf8,
    haloHex: 0x67e8f9,
    followOffset: new THREE.Vector3(-0.82, 1.52, -0.58),
    glideOffset: new THREE.Vector3(-1.08, 1.18, -1.12),
    phaseOffset: 0.0,
    bobFreq: 2.8,
  },
  {
    coreHex: 0xe0f2fe,
    auraHex: 0x7dd3fc,
    haloHex: 0xbae6fd,
    followOffset: new THREE.Vector3(0.82, 1.46, -0.58),
    glideOffset: new THREE.Vector3(1.08, 1.18, -1.12),
    phaseOffset: 2.1,
    bobFreq: 3.1,
  },
  {
    coreHex: 0xccfbf1,
    auraHex: 0x2dd4bf,
    haloHex: 0xfef08a,
    followOffset: new THREE.Vector3(0.0, 1.94, -0.84),
    glideOffset: new THREE.Vector3(0.0, 1.44, -1.52),
    phaseOffset: 4.2,
    bobFreq: 2.5,
  },
];

// 模組層級重用向量與顏色（零幀配置）
const _targetWorld = new THREE.Vector3();
const _anchorPos = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _fallbackTarget = new THREE.Vector3();
const _baseColorTmp = new THREE.Color();
const _shiftColorTmp = new THREE.Color();

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function createSpiritCompanions(
  scene: THREE.Scene,
  options: SpiritCompanionsOptions
): SpiritCompanionsController {
  const sharedGeos = {
    core: new THREE.SphereGeometry(0.11, 10, 8),
    aura: new THREE.SphereGeometry(0.17, 10, 8),
    ear: new THREE.ConeGeometry(0.032, 0.125, 6),
    eye: new THREE.SphereGeometry(0.017, 6, 5),
    halo: new THREE.TorusGeometry(0.205, 0.017, 6, 18),
    tail: new THREE.ConeGeometry(0.055, 0.22, 6),
    sparkle: new THREE.OctahedronGeometry(0.055, 0),
    purifyRing: new THREE.RingGeometry(0.38, 1.58, 32),
    crescentCrest: new THREE.TorusGeometry(0.056, 0.013, 5, 12, Math.PI * 1.18),
    wreathRing: new THREE.TorusGeometry(0.088, 0.015, 5, 12),
    wreathPetal: new THREE.SphereGeometry(0.022, 6, 5),
    crownRing: new THREE.TorusGeometry(0.078, 0.013, 5, 14),
    crownSpike: new THREE.ConeGeometry(0.017, 0.064, 4),
  };

  const sharedMats = {
    eye: new THREE.MeshBasicMaterial({
      color: 0x0f172a,
    }),
  };

  const trackedMaterials: THREE.Material[] = [sharedMats.eye];

  // 淨化治療地面柔光環（微幅抬高並開啟 polygonOffset 避免 Z-fighting）
  const purifyRingMat = new THREE.MeshBasicMaterial({
    color: 0x5eead4,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  trackedMaterials.push(purifyRingMat);
  const purifyRingMesh = new THREE.Mesh(sharedGeos.purifyRing, purifyRingMat);
  purifyRingMesh.rotation.x = -Math.PI * 0.5;
  purifyRingMesh.visible = false;
  scene.add(purifyRingMesh);

  // 預先配置星靈尾跡光點池（無戰鬥期間動態建立／銷毀開銷）
  const SPARKLE_POOL_SIZE = 28;
  const sparklePool: PooledSparkle[] = [];
  let sparkleCursor = 0;
  for (let i = 0; i < SPARKLE_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trackedMaterials.push(mat);
    const mesh = new THREE.Mesh(sharedGeos.sparkle, mat);
    mesh.visible = false;
    scene.add(mesh);
    sparklePool.push({
      mesh,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.35,
      baseScale: 1,
    });
  }

  function emitSparkle(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    scale = 1
  ): void {
    const slot = sparklePool[sparkleCursor];
    sparkleCursor = (sparkleCursor + 1) % SPARKLE_POOL_SIZE;
    slot.active = true;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = life;
    slot.maxLife = life;
    slot.baseScale = scale;
    slot.mesh.material.color.setHex(colorHex);
    slot.mesh.material.opacity = 0.92;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.visible = true;
  }

  function emitBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life = 0.36
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const horiz = speed * (0.35 + Math.random() * 0.75);
      const vy = speed * (0.25 + Math.random() * 0.85);
      emitSparkle(
        x,
        y,
        z,
        colorHex,
        Math.cos(a) * horiz,
        vy,
        Math.sin(a) * horiz,
        life,
        0.75 + Math.random() * 0.55
      );
    }
  }

  let nextSpiritAttackId = 900000;
  function allocAttackId(): number {
    nextSpiritAttackId += 1;
    return nextSpiritAttackId;
  }

  // 建立 3 隻程序化小精靈
  const units: SpiritUnit[] = [];
  for (let i = 0; i < SLOT_CONFIGS.length; i++) {
    const cfg = SLOT_CONFIGS[i];
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const coreMat = new THREE.MeshBasicMaterial({
      color: cfg.coreHex,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: cfg.auraHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: cfg.haloHex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tailMat = new THREE.MeshBasicMaterial({
      color: cfg.auraHex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    trackedMaterials.push(coreMat, auraMat, haloMat, tailMat);

    const coreMesh = new THREE.Mesh(sharedGeos.core, coreMat);
    bodyGroup.add(coreMesh);

    const auraMesh = new THREE.Mesh(sharedGeos.aura, auraMat);
    bodyGroup.add(auraMesh);

    // 兩隻可愛精靈小尖耳
    const earL = new THREE.Mesh(sharedGeos.ear, coreMat);
    earL.position.set(0.055, 0.125, -0.01);
    earL.rotation.z = -0.34;
    earL.rotation.x = -0.18;
    bodyGroup.add(earL);

    const earR = new THREE.Mesh(sharedGeos.ear, coreMat);
    earR.position.set(-0.055, 0.125, -0.01);
    earR.rotation.z = 0.34;
    earR.rotation.x = -0.18;
    bodyGroup.add(earR);

    // 正面小圓眼（區分星靈朝向與轉身傾斜）
    const eyeL = new THREE.Mesh(sharedGeos.eye, sharedMats.eye);
    eyeL.position.set(0.04, 0.018, 0.098);
    bodyGroup.add(eyeL);

    const eyeR = new THREE.Mesh(sharedGeos.eye, sharedMats.eye);
    eyeR.position.set(-0.04, 0.018, 0.098);
    bodyGroup.add(eyeR);

    // 尾部柔光拖尾錐體
    const tailMesh = new THREE.Mesh(sharedGeos.tail, tailMat);
    tailMesh.position.set(0, -0.02, -0.14);
    tailMesh.rotation.x = -Math.PI * 0.52;
    bodyGroup.add(tailMesh);

    // 傾斜發光星靈光環
    const haloMesh = new THREE.Mesh(sharedGeos.halo, haloMat);
    haloMesh.rotation.x = Math.PI * 0.38;
    root.add(haloMesh);

    const headAccentMat = new THREE.MeshBasicMaterial({
      color: cfg.haloHex,
      transparent: true,
      opacity: 0.92,
    });
    trackedMaterials.push(headAccentMat);

    // 頭飾 A：初始月芽頭飾（懸浮微彎新月芽）
    const crescentHeadGroup = new THREE.Group();
    crescentHeadGroup.position.set(0, 0.17, 0.01);
    const crescentArc = new THREE.Mesh(sharedGeos.crescentCrest, headAccentMat);
    crescentArc.rotation.set(0.2, 0, Math.PI * 0.9);
    crescentHeadGroup.add(crescentArc);
    bodyGroup.add(crescentHeadGroup);

    // 頭飾 B：森林花冠（苔綠葉環＋三朵晨露花瓣）
    const wreathHeadGroup = new THREE.Group();
    wreathHeadGroup.position.set(0, 0.115, 0.0);
    const wreathBand = new THREE.Mesh(sharedGeos.wreathRing, auraMat);
    wreathBand.rotation.x = Math.PI * 0.5;
    wreathHeadGroup.add(wreathBand);
    for (let p = 0; p < 4; p++) {
      const ang = (p / 4) * Math.PI * 2 + 0.35;
      const petal = new THREE.Mesh(sharedGeos.wreathPetal, headAccentMat);
      petal.position.set(Math.cos(ang) * 0.085, 0.018, Math.sin(ang) * 0.085);
      wreathHeadGroup.add(petal);
    }
    wreathHeadGroup.visible = false;
    bodyGroup.add(wreathHeadGroup);

    // 頭飾 C：月蝕星冕（懸浮鎏金冠環＋三枚星尖）
    const crownHeadGroup = new THREE.Group();
    crownHeadGroup.position.set(0, 0.16, 0.0);
    const crownBand = new THREE.Mesh(sharedGeos.crownRing, headAccentMat);
    crownBand.rotation.x = Math.PI * 0.5;
    crownHeadGroup.add(crownBand);
    for (let s = 0; s < 3; s++) {
      const ang = (s / 3) * Math.PI * 2 - Math.PI * 0.5;
      const spike = new THREE.Mesh(sharedGeos.crownSpike, headAccentMat);
      spike.position.set(Math.cos(ang) * 0.074, 0.036, Math.sin(ang) * 0.074);
      crownHeadGroup.add(spike);
    }
    crownHeadGroup.visible = false;
    bodyGroup.add(crownHeadGroup);

    const startPos = new THREE.Vector3(cfg.followOffset.x, cfg.followOffset.y, 70 + cfg.followOffset.z);
    root.position.copy(startPos);
    scene.add(root);

    units.push({
      index: i,
      cfg,
      activeCoreHex: cfg.coreHex,
      activeAuraHex: cfg.auraHex,
      activeHaloHex: cfg.haloHex,
      root,
      bodyGroup,
      haloMesh,
      auraMesh,
      coreMat,
      auraMat,
      haloMat,
      tailMat,
      headAccentMat,
      crescentHeadGroup,
      wreathHeadGroup,
      crownHeadGroup,
      tailMesh,
      pos: startPos.clone(),
      prevPos: startPos.clone(),
      vel: new THREE.Vector3(),
      yaw: Math.PI,
      mode: 'follow',
      modeTimer: 0,
      modeDuration: 0.25,
      assistCooldown: 0,
      flareTimer: 0,
      trailAccum: 0,
      lungeStart: new THREE.Vector3(),
      lungeTarget: new THREE.Vector3(),
      lungeHitEmitted: false,
      hitbox: {
        active: false,
        comboStep: 1,
        attackId: allocAttackId(),
        damage: 14,
        origin: new THREE.Vector3(),
        forward: new THREE.Vector3(0, 0, 1),
        bladeBase: new THREE.Vector3(),
        bladeTip: new THREE.Vector3(),
        reach: 1.45,
        radius: 0.52,
        isRadial: true,
        knockbackScale: 0.3,
        poiseDamage: 24,
        isHeavyOrUlt: false,
      },
    });
  }

  let elapsed = 0;
  let initializedPos = false;
  let roundRobinIndex = 0;
  let globalLungeStagger = 0;
  let resonanceCooldown = 0;
  let healCooldown = 0;
  let periodicHealTimer = 0;
  let healEffectTimer = 0;
  const healEffectDuration = 0.95;

  let activeLoadout = getActiveSpiritLoadout(
    options.initialCosmetic ?? 'crescent_sprout',
    options.initialSkill ?? 'heal_aura'
  );

  function setLoadout(cosmeticId: SpiritCosmeticId, skillId: SpiritSkillId): void {
    activeLoadout = getActiveSpiritLoadout(cosmeticId, skillId);
    const { cosmetic } = activeLoadout;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      u.crescentHeadGroup.visible = cosmetic.headpiece === 'crescent';
      u.wreathHeadGroup.visible = cosmetic.headpiece === 'flower_wreath';
      u.crownHeadGroup.visible = cosmetic.headpiece === 'eclipse_crown';

      // 三隻精靈保有同色系中的細微明暗與高光層次，避免視覺全混在一起
      _baseColorTmp.setHex(cosmetic.coreHex);
      if (i === 1) {
        _shiftColorTmp.setHex(0xffffff);
        _baseColorTmp.lerp(_shiftColorTmp, 0.22);
      } else if (i === 2) {
        _shiftColorTmp.setHex(cosmetic.haloHex);
        _baseColorTmp.lerp(_shiftColorTmp, 0.24);
      }
      u.activeCoreHex = _baseColorTmp.getHex();
      u.coreMat.color.copy(_baseColorTmp);

      _baseColorTmp.setHex(cosmetic.auraHex);
      if (i === 1) {
        _shiftColorTmp.setHex(cosmetic.coreHex);
        _baseColorTmp.lerp(_shiftColorTmp, 0.22);
      } else if (i === 2) {
        _shiftColorTmp.setHex(cosmetic.haloHex);
        _baseColorTmp.lerp(_shiftColorTmp, 0.28);
      }
      u.activeAuraHex = _baseColorTmp.getHex();
      u.auraMat.color.copy(_baseColorTmp);
      u.tailMat.color.copy(_baseColorTmp);

      _baseColorTmp.setHex(cosmetic.haloHex);
      if (i === 1) {
        _shiftColorTmp.setHex(0xffffff);
        _baseColorTmp.lerp(_shiftColorTmp, 0.18);
      }
      u.activeHaloHex = _baseColorTmp.getHex();
      u.haloMat.color.copy(_baseColorTmp);
      u.headAccentMat.color.copy(_baseColorTmp);
    }
  }

  setLoadout(activeLoadout.cosmetic.id, activeLoadout.skill.id);

  let latestPlayerX = 0;
  let latestPlayerZ = 70;
  let latestGroundY = 0;
  let latestFacingYaw = Math.PI;
  let latestLockedTarget: THREE.Vector3 | null = null;
  let latestTargets: readonly THREE.Vector3[] | undefined;

  const activeHitboxes: SwordHitbox[] = [];

  function pickBestTarget(
    preferredPos?: THREE.Vector3 | null,
    targets?: readonly THREE.Vector3[],
    lockedTargetPos?: THREE.Vector3 | null
  ): THREE.Vector3 | null {
    if (preferredPos) {
      _fallbackTarget.copy(preferredPos);
      return _fallbackTarget;
    }
    if (lockedTargetPos) {
      _fallbackTarget.copy(lockedTargetPos);
      return _fallbackTarget;
    }
    if (targets && targets.length > 0) {
      let bestDistSq = 14 * 14;
      let bestIdx = -1;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const dx = t.x - latestPlayerX;
        const dz = t.z - latestPlayerZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        _fallbackTarget.copy(targets[bestIdx]);
        return _fallbackTarget;
      }
    }
    return null;
  }

  function launchUnitLunge(unit: SpiritUnit, targetPos: THREE.Vector3): void {
    unit.mode = 'lunge';
    unit.modeTimer = 0;
    unit.modeDuration = 0.21;
    unit.assistCooldown = 0.95;
    unit.flareTimer = 0.55;
    unit.lungeHitEmitted = false;
    unit.lungeStart.copy(unit.pos);
    unit.lungeTarget.set(
      targetPos.x,
      Math.max(latestGroundY + 0.9, targetPos.y + 0.95),
      targetPos.z
    );
    unit.hitbox.attackId = allocAttackId();
    unit.hitbox.active = false;
  }

  function notifyAttackHit(targetPos?: THREE.Vector3 | null): void {
    if (globalLungeStagger > 0) return;
    const chosenTarget = pickBestTarget(targetPos, latestTargets, latestLockedTarget);
    if (!chosenTarget) return;

    for (let offset = 0; offset < units.length; offset++) {
      const idx = (roundRobinIndex + offset) % units.length;
      const unit = units[idx];
      if (unit.mode === 'follow' && unit.assistCooldown <= 0) {
        roundRobinIndex = (idx + 1) % units.length;
        globalLungeStagger = 0.14;
        launchUnitLunge(unit, chosenTarget);
        return;
      }
    }
  }

  function onResonancePulse(
    origin?: THREE.Vector3 | null,
    targets?: readonly THREE.Vector3[],
    lockedTargetPos?: THREE.Vector3 | null
  ): void {
    if (resonanceCooldown > 0) return;
    resonanceCooldown = 1.9;

    const searchTargets = targets ?? latestTargets;
    const searchLocked = lockedTargetPos ?? latestLockedTarget;

    const isResonanceBoost = activeLoadout.skill.id === 'resonance_boost';
    const maxDispatch = isResonanceBoost ? units.length : 2;
    const searchRangeSq = isResonanceBoost ? 20 * 20 : 16 * 16;

    // 全部星靈瞬間增亮光環
    for (let i = 0; i < units.length; i++) {
      units[i].flareTimer = Math.max(units[i].flareTimer, isResonanceBoost ? 1.05 : 0.7);
    }
    if (isResonanceBoost && healEffectTimer <= 0) {
      purifyRingMat.color.setHex(0xc084fc);
      healEffectTimer = 0.45;
      emitBurst(
        origin?.x ?? latestPlayerX,
        latestGroundY + 0.9,
        origin?.z ?? latestPlayerZ,
        0xc084fc,
        10,
        5.2,
        0.38
      );
    }

    // 若附近有敵人，派星靈交錯衝刺協戰（共鳴增幅方案可全員出擊）
    let dispatched = 0;
    for (let i = 0; i < units.length && dispatched < maxDispatch; i++) {
      const idx = (roundRobinIndex + i) % units.length;
      const unit = units[idx];
      if (unit.mode !== 'follow') continue;

      let chosen: THREE.Vector3 | null = null;
      if (searchTargets && searchTargets.length > 0) {
        const candidate = searchTargets[(dispatched + i) % searchTargets.length];
        const dx = candidate.x - latestPlayerX;
        const dz = candidate.z - latestPlayerZ;
        if (dx * dx + dz * dz <= searchRangeSq) {
          _fallbackTarget.copy(candidate);
          chosen = _fallbackTarget;
        }
      }
      if (!chosen) {
        chosen = pickBestTarget(null, searchTargets, searchLocked);
      }
      if (!chosen && origin) {
        const fwdX = Math.sin(latestFacingYaw);
        const fwdZ = Math.cos(latestFacingYaw);
        _fallbackTarget.set(
          origin.x + fwdX * (3.2 + dispatched * 1.1),
          latestGroundY,
          origin.z + fwdZ * (3.2 + dispatched * 1.1)
        );
        chosen = _fallbackTarget;
      }
      if (chosen) {
        launchUnitLunge(unit, chosen);
        roundRobinIndex = (idx + 1) % units.length;
        dispatched += 1;
      }
    }
  }

  function update(dt: number, params: SpiritUpdateParams): void {
    if (dt <= 0) return;
    elapsed += dt;

    latestPlayerX = params.playerX;
    latestPlayerZ = params.playerZ;
    latestGroundY = params.groundY;
    latestFacingYaw = params.facingYaw;
    latestLockedTarget = params.lockedTargetPos ?? null;
    latestTargets = params.targets;

    if (globalLungeStagger > 0) globalLungeStagger = Math.max(0, globalLungeStagger - dt);
    if (resonanceCooldown > 0) resonanceCooldown = Math.max(0, resonanceCooldown - dt);
    if (healCooldown > 0) healCooldown = Math.max(0, healCooldown - dt);

    // 首次進入戰鬥時直接對齊玩家身旁，避免從原點飛過來
    if (!initializedPos) {
      initializedPos = true;
      const sinY = Math.sin(params.facingYaw);
      const cosY = Math.cos(params.facingYaw);
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const ox = u.cfg.followOffset.x;
        const oz = u.cfg.followOffset.z;
        u.pos.set(
          params.playerX + ox * cosY + oz * sinY,
          params.playerY + u.cfg.followOffset.y,
          params.playerZ - ox * sinY + oz * cosY
        );
        u.prevPos.copy(u.pos);
        u.root.position.copy(u.pos);
      }
    }

    const skillParams = activeLoadout.skill.params;
    const isResonanceBoost = activeLoadout.skill.id === 'resonance_boost';

    // 玩家血量低於 35% 時自動觸發星靈環繞淨化回血（緊急守護）
    if (
      params.hp > 0 &&
      params.maxHp > 0 &&
      params.hp / params.maxHp < 0.35 &&
      healCooldown <= 0
    ) {
      healCooldown = 18.0;
      periodicHealTimer = 0;
      healEffectTimer = healEffectDuration;
      purifyRingMat.color.setHex(0x5eead4);
      const healAmt = Math.max(10, Math.round(params.maxHp * 0.14));
      options.onHeal(healAmt);
      soundManager.playHeal();
      emitBurst(params.playerX, params.playerY + 1.0, params.playerZ, 0x5eead4, 10, 3.4, 0.52);

      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        u.mode = 'heal_orbit';
        u.modeTimer = 0;
        u.modeDuration = healEffectDuration;
        u.flareTimer = healEffectDuration + 0.25;
        u.hitbox.active = false;
      }
    } else if (
      skillParams.periodicHealIntervalSec > 0 &&
      skillParams.periodicHealPct > 0 &&
      params.hp > 0 &&
      params.maxHp > 0
    ) {
      // 方案 A「月露守護」：每隔 10 秒為受損騎士回復 6% 最大生命值
      periodicHealTimer += dt;
      if (periodicHealTimer >= skillParams.periodicHealIntervalSec) {
        if (params.hp < params.maxHp) {
          periodicHealTimer = 0;
          const auraHealAmt = Math.max(4, Math.round(params.maxHp * skillParams.periodicHealPct));
          options.onHeal(auraHealAmt);
          soundManager.playHeal();
          purifyRingMat.color.setHex(0x34d399);
          healEffectTimer = Math.max(healEffectTimer, 0.65);
          emitBurst(params.playerX, params.playerY + 0.95, params.playerZ, 0x34d399, 8, 3.2, 0.45);
          for (let i = 0; i < units.length; i++) {
            const u = units[i];
            if (u.mode === 'follow') {
              u.mode = 'heal_orbit';
              u.modeTimer = 0;
              u.modeDuration = 0.65;
            }
            u.flareTimer = Math.max(u.flareTimer, 0.7);
          }
        } else {
          // 滿血時暫存於就緒狀態，待扣血瞬間立即觸發不空轉浪費
          periodicHealTimer = skillParams.periodicHealIntervalSec;
        }
      }
    } else {
      periodicHealTimer = 0;
    }

    // 更新淨化地面柔光環
    if (healEffectTimer > 0) {
      healEffectTimer = Math.max(0, healEffectTimer - dt);
      const p = 1 - healEffectTimer / healEffectDuration;
      const ringScaleBase = isResonanceBoost
        ? 0.65 * skillParams.resonanceRadiusMult
        : 0.65;
      purifyRingMesh.visible = true;
      purifyRingMesh.position.set(params.playerX, params.groundY + 0.08, params.playerZ);
      purifyRingMesh.scale.setScalar(ringScaleBase + Math.sin(p * Math.PI) * 0.55);
      purifyRingMesh.rotation.z = elapsed * 2.4;
      purifyRingMat.opacity = Math.sin(p * Math.PI) * 0.62;
    } else if (purifyRingMesh.visible) {
      purifyRingMesh.visible = false;
    }

    const sinY = Math.sin(params.facingYaw);
    const cosY = Math.cos(params.facingYaw);
    const playerSpeed = Math.hypot(params.velX, params.velZ);

    activeHitboxes.length = 0;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      u.prevPos.copy(u.pos);
      if (u.assistCooldown > 0) u.assistCooldown = Math.max(0, u.assistCooldown - dt);
      if (u.flareTimer > 0) u.flareTimer = Math.max(0, u.flareTimer - dt);

      // 計算玩家身旁目標點（一般伴飛 vs 披風滑翔斜後方護航編隊）
      const slotOffset = params.isGliding ? u.cfg.glideOffset : u.cfg.followOffset;
      const bob = params.isGliding
        ? Math.sin(elapsed * 5.2 + u.cfg.phaseOffset) * 0.06
        : Math.sin(elapsed * u.cfg.bobFreq + u.cfg.phaseOffset) * 0.14;
      const swirlAngle = params.isGliding ? 0 : Math.sin(elapsed * 1.15 + u.cfg.phaseOffset) * 0.12;
      const localX = slotOffset.x + swirlAngle;
      const localZ = slotOffset.z;

      _anchorPos.set(
        params.playerX + localX * cosY + localZ * sinY,
        params.playerY + slotOffset.y + bob,
        params.playerZ - localX * sinY + localZ * cosY
      );

      u.hitbox.active = false;

      if (u.mode === 'lunge') {
        u.modeTimer += dt;
        const t = Math.min(1, u.modeTimer / u.modeDuration);
        const ease = 1 - Math.pow(1 - t, 2.4);
        // 帶些微弧線的快速突進
        const arcLift = Math.sin(t * Math.PI) * 0.42;
        u.pos.lerpVectors(u.lungeStart, u.lungeTarget, ease);
        u.pos.y += arcLift;

        if (!u.lungeHitEmitted && t >= 0.72) {
          u.lungeHitEmitted = true;
          u.hitbox.active = true;
          u.hitbox.damage = options.scaleDamage(isResonanceBoost ? 19 : 16);
          u.hitbox.reach = 1.45 * skillParams.resonanceRadiusMult;
          u.hitbox.radius = 0.52 * (1 + (skillParams.resonanceRadiusMult - 1) * 0.55);
          u.hitbox.poiseDamage = Math.round(26 * skillParams.spiritPoiseBreakMult);
          u.hitbox.shieldBreakMult = isResonanceBoost ? skillParams.spiritPoiseBreakMult : undefined;
          u.hitbox.isResonanceWave = isResonanceBoost || params.inResonance;
          u.hitbox.origin.copy(u.pos);
          _dirVec.subVectors(u.lungeTarget, u.lungeStart);
          _dirVec.y = 0;
          if (_dirVec.lengthSq() > 0.0001) {
            _dirVec.normalize();
          } else {
            _dirVec.set(sinY, 0, cosY);
          }
          u.hitbox.forward.copy(_dirVec);
          u.hitbox.bladeBase.copy(u.lungeStart);
          u.hitbox.bladeTip.copy(u.lungeTarget);
          activeHitboxes.push(u.hitbox);

          emitBurst(u.pos.x, u.pos.y, u.pos.z, u.activeHaloHex, 6, 4.2, 0.3);
        }

        if (t >= 1) {
          u.mode = 'return';
          u.modeTimer = 0;
          u.modeDuration = 0.3;
        }
      } else if (u.mode === 'return') {
        u.modeTimer += dt;
        const t = Math.min(1, u.modeTimer / u.modeDuration);
        const damp = 1 - Math.exp(-15 * dt);
        u.pos.lerp(_anchorPos, damp);
        u.pos.y += Math.sin(t * Math.PI) * 0.03;
        if (t >= 1 || u.pos.distanceToSquared(_anchorPos) < 0.05) {
          u.mode = 'follow';
        }
      } else if (u.mode === 'heal_orbit') {
        u.modeTimer += dt;
        const t = Math.min(1, u.modeTimer / u.modeDuration);
        const orbitAngle = elapsed * 6.8 + (i * Math.PI * 2) / 3;
        const radius = 1.15 - Math.sin(t * Math.PI) * 0.28;
        _targetWorld.set(
          params.playerX + Math.cos(orbitAngle) * radius,
          params.playerY + 1.05 + Math.sin(orbitAngle * 2) * 0.22,
          params.playerZ + Math.sin(orbitAngle) * radius
        );
        u.pos.lerp(_targetWorld, 1 - Math.exp(-14 * dt));
        if (t >= 1) {
          u.mode = 'follow';
        }
      } else {
        // follow：流暢彈簧阻尼跟隨
        const followRate = params.isGliding ? 11.5 : 8.5;
        const alpha = 1 - Math.exp(-followRate * dt);
        u.pos.lerp(_anchorPos, alpha);
      }

      // 速度、轉向傾斜與俯仰視覺回饋
      u.vel.subVectors(u.pos, u.prevPos).divideScalar(Math.max(0.001, dt));
      const horizSpeed = Math.hypot(u.vel.x, u.vel.z);

      let targetYaw = params.facingYaw;
      if (u.mode === 'lunge') {
        targetYaw = Math.atan2(
          u.lungeTarget.x - u.pos.x,
          u.lungeTarget.z - u.pos.z
        );
      } else if (params.lockedTargetPos) {
        targetYaw = Math.atan2(
          params.lockedTargetPos.x - u.pos.x,
          params.lockedTargetPos.z - u.pos.z
        );
      } else if (horizSpeed > 1.2) {
        targetYaw = Math.atan2(u.vel.x, u.vel.z);
      }

      const prevYaw = u.yaw;
      u.yaw = lerpAngle(u.yaw, targetYaw, 1 - Math.exp(-12 * dt));
      let yawDelta = u.yaw - prevYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;

      const bankRoll = THREE.MathUtils.clamp(-yawDelta * 8.5, -0.58, 0.58);
      const speedPitch = THREE.MathUtils.clamp(
        (params.isGliding ? 0.34 : 0) + horizSpeed * 0.032,
        -0.35,
        0.52
      );

      u.root.position.copy(u.pos);
      u.root.rotation.y = u.yaw;
      u.bodyGroup.rotation.z = THREE.MathUtils.damp(u.bodyGroup.rotation.z, bankRoll, 12, dt);
      u.bodyGroup.rotation.x = THREE.MathUtils.damp(u.bodyGroup.rotation.x, speedPitch, 12, dt);

      // 尾跡拉伸與光環共鳴發光
      const flareAlpha = Math.min(1, u.flareTimer / 0.35);
      const resonanceBoost = params.inResonance ? 0.32 : 0;
      const isDashing = u.mode === 'lunge' || params.isGliding || playerSpeed > 5.0;

      u.tailMesh.scale.set(
        1,
        1 + Math.min(1.4, horizSpeed * 0.08) + (u.mode === 'lunge' ? 0.85 : 0),
        1
      );
      u.haloMesh.rotation.z += dt * (2.6 + flareAlpha * 6.5 + (params.inResonance ? 2.0 : 0));
      const haloScale = 1 + flareAlpha * 0.42 + (params.inResonance ? 0.16 : 0);
      u.haloMesh.scale.setScalar(haloScale);
      u.haloMesh.material.opacity = Math.min(0.98, 0.62 + flareAlpha * 0.35 + resonanceBoost);
      u.auraMesh.material.opacity = Math.min(0.85, 0.38 + flareAlpha * 0.38 + resonanceBoost * 0.6);
      u.auraMesh.scale.setScalar(1 + Math.sin(elapsed * 5 + i) * 0.08 + flareAlpha * 0.25);

      // 移動／滑翔／衝刺／治療時留下輕量尾跡粒子
      const trailInterval = u.mode === 'lunge' ? 0.025 : u.mode === 'heal_orbit' ? 0.055 : params.isGliding ? 0.075 : isDashing ? 0.12 : 0.24;
      u.trailAccum += dt;
      if (u.trailAccum >= trailInterval) {
        u.trailAccum = 0;
        const moteColor =
          u.mode === 'heal_orbit'
            ? 0x5eead4
            : params.inResonance
              ? 0xfef08a
              : isResonanceBoost && u.mode === 'lunge'
                ? 0xc084fc
                : u.activeHaloHex;
        emitSparkle(
          u.pos.x + (Math.random() - 0.5) * 0.08,
          u.pos.y + (Math.random() - 0.5) * 0.08,
          u.pos.z + (Math.random() - 0.5) * 0.08,
          moteColor,
          (Math.random() - 0.5) * 0.4,
          u.mode === 'heal_orbit' ? 1.15 : 0.35,
          (Math.random() - 0.5) * 0.4,
          u.mode === 'lunge' ? 0.28 : 0.36,
          u.mode === 'lunge' ? 1.15 : 0.72
        );
      }
    }

    // 更新粒子池
    for (let i = 0; i < SPARKLE_POOL_SIZE; i++) {
      const sp = sparklePool[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      const ratio = sp.life / sp.maxLife;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.rotation.y += dt * 4.5;
      sp.mesh.scale.setScalar(sp.baseScale * (0.35 + ratio * 0.65));
      sp.mesh.material.opacity = ratio * 0.88;
    }
  }

  function dispose(): void {
    for (let i = 0; i < units.length; i++) {
      scene.remove(units[i].root);
    }
    units.length = 0;

    for (let i = 0; i < SPARKLE_POOL_SIZE; i++) {
      scene.remove(sparklePool[i].mesh);
    }
    sparklePool.length = 0;

    scene.remove(purifyRingMesh);

    Object.values(sharedGeos).forEach((g) => g.dispose());
    for (let i = 0; i < trackedMaterials.length; i++) {
      trackedMaterials[i].dispose();
    }
    trackedMaterials.length = 0;
  }

  return {
    update,
    notifyAttackHit,
    onResonancePulse,
    setLoadout,
    getActiveHitboxes: () => activeHitboxes,
    dispose,
  };
}
