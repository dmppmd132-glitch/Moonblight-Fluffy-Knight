import * as THREE from 'three';
import { getSoftContactShadowTexture } from './visualAtmosphere';

export type EclipseFamiliarId = 'shadow_fluff' | 'starlight_orb';

export interface EclipseFamiliarConfig {
  id: EclipseFamiliarId;
  name: string;
  subtitle: string;
  unlockCost: number;
  orbMagnetBonusRadius: number;
  ultCooldownTricklePerSec: number;
  ultHitBonusPerHit: number;
  accentCss: string;
  primaryHex: number;
  secondaryHex: number;
  summary: string;
}

export const ECLIPSE_FAMILIAR_ORDER: readonly EclipseFamiliarId[] = [
  'shadow_fluff',
  'starlight_orb',
] as const;

export const ECLIPSE_FAMILIARS: Record<EclipseFamiliarId, EclipseFamiliarConfig> = {
  shadow_fluff: {
    id: 'shadow_fluff',
    name: '影絨使魔',
    subtitle: 'SHADOW PLUSH FAMILIAR',
    unlockCost: 0,
    orbMagnetBonusRadius: 5.5,
    ultCooldownTricklePerSec: 0.16,
    ultHitBonusPerHit: 0.04,
    accentCss: '#c084fc',
    primaryHex: 0x3b1f5e,
    secondaryHex: 0xfacc15,
    summary:
      '主動牽引周遭狩獵素材與碎片（+5.5m 磁吸半徑）、常駐加速無雙充能，並在首領蓄力露出破綻時閃現紅金警訊環。',
  },
  starlight_orb: {
    id: 'starlight_orb',
    name: '星輝靈球',
    subtitle: 'STARLIGHT ASTROLABE',
    unlockCost: 140,
    orbMagnetBonusRadius: 9.0,
    ultCooldownTricklePerSec: 0.28,
    ultHitBonusPerHit: 0.09,
    accentCss: '#38bdf8',
    primaryHex: 0x38bdf8,
    secondaryHex: 0xfde047,
    summary:
      '超廣域自動回收巨獸部位素材與微光碎片（+9.0m 磁吸半徑），強化無雙回充效率，並於首領蓄力破綻期鳴響星輝警示。',
  },
};

export function isValidEclipseFamiliarId(value: unknown): value is EclipseFamiliarId {
  return typeof value === 'string' && value in ECLIPSE_FAMILIARS;
}

export function getEclipseFamiliarConfig(id: EclipseFamiliarId): EclipseFamiliarConfig {
  return ECLIPSE_FAMILIARS[id] ?? ECLIPSE_FAMILIARS.shadow_fluff;
}

export interface EclipseFamiliarUpdateContext {
  playerX: number;
  playerY: number;
  playerZ: number;
  facingYaw: number;
  bossWeakPointActive: boolean;
}

export interface EclipseFamiliarUpdateResult {
  orbMagnetBonusRadius: number;
  ultCooldownTrickleRate: number;
  ultHitBonusPerHit: number;
  weakPointAlertTriggered: boolean;
}

export interface EclipseFamiliarController {
  readonly root: THREE.Group;
  setStyle: (id: EclipseFamiliarId) => void;
  getStyle: () => EclipseFamiliarId;
  update: (dt: number, ctx: EclipseFamiliarUpdateContext) => EclipseFamiliarUpdateResult;
  dispose: () => void;
}

export function createEclipseFamiliar(
  scene: THREE.Scene,
  initialId: EclipseFamiliarId = 'shadow_fluff'
): EclipseFamiliarController {
  let activeId: EclipseFamiliarId = isValidEclipseFamiliarId(initialId)
    ? initialId
    : 'shadow_fluff';
  let elapsed = 0;
  let alertCooldown = 0;
  let wasWeakPointActive = false;
  let initializedPos = false;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const root = new THREE.Group();
  root.name = 'eclipse_familiar_root';

  // 共用警示外環（偵測到首領破招蓄力時閃現脈動）
  const alertRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const alertRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.28, 0.36, 20)), alertRingMat);
  alertRing.visible = false;
  root.add(alertRing);

  const familiarShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getSoftContactShadowTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const familiarShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.32, 16)),
    familiarShadowMat
  );
  familiarShadow.rotation.x = -Math.PI / 2;
  familiarShadow.position.y = -1.38;
  root.add(familiarShadow);

  // -------------------------------------------------------------------------
  // 款式 A：影絨使魔（Shadow Plush Familiar）
  // -------------------------------------------------------------------------
  const shadowGroup = new THREE.Group();
  const shadowFurMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e1b47,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.78,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.58,
      flatShading: true,
    })
  );
  const shadowEyeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
    })
  );
  const shadowHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const shadowBody = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.16, 1)), shadowFurMat);
  shadowGroup.add(shadowBody);

  const earGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.14, 5));
  const earL = new THREE.Mesh(earGeo, shadowFurMat);
  earL.position.set(-0.085, 0.15, -0.01);
  earL.rotation.z = 0.28;
  const earR = new THREE.Mesh(earGeo, shadowFurMat);
  earR.position.set(0.085, 0.15, -0.01);
  earR.rotation.z = -0.28;
  shadowGroup.add(earL, earR);

  const eyeGeo = trackGeo(new THREE.OctahedronGeometry(0.026, 0));
  const eyeL = new THREE.Mesh(eyeGeo, shadowEyeMat);
  eyeL.position.set(-0.055, 0.025, 0.135);
  const eyeR = new THREE.Mesh(eyeGeo, shadowEyeMat);
  eyeR.position.set(0.055, 0.025, 0.135);
  shadowGroup.add(eyeL, eyeR);

  const tailTip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.06, 0.15, 6)), shadowFurMat);
  tailTip.position.set(0, -0.14, -0.06);
  tailTip.rotation.x = Math.PI * 0.88;
  shadowGroup.add(tailTip);

  const shadowOrbitRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.22, 0.012, 6, 20)),
    shadowHaloMat
  );
  shadowOrbitRing.rotation.x = Math.PI * 0.38;
  shadowGroup.add(shadowOrbitRing);
  root.add(shadowGroup);

  // -------------------------------------------------------------------------
  // 款式 B：星輝靈球（Starlight Astrolabe Orb）
  // -------------------------------------------------------------------------
  const orbGroup = new THREE.Group();
  const orbCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.75,
      roughness: 0.12,
      metalness: 0.55,
      envMapIntensity: 1.4,
      flatShading: true,
    })
  );
  const orbRingMatA = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const orbRingMatB = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const orbCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.135, 1)), orbCoreMat);
  const orbRingA = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.21, 0.014, 6, 24)), orbRingMatA);
  const orbRingB = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.25, 0.011, 6, 24)), orbRingMatB);
  orbRingA.rotation.x = Math.PI * 0.35;
  orbRingB.rotation.y = Math.PI * 0.4;
  orbGroup.add(orbCore, orbRingA, orbRingB);
  root.add(orbGroup);

  function syncStyleVisibility(): void {
    shadowGroup.visible = activeId === 'shadow_fluff';
    orbGroup.visible = activeId === 'starlight_orb';
  }
  syncStyleVisibility();

  scene.add(root);

  function update(dt: number, ctx: EclipseFamiliarUpdateContext): EclipseFamiliarUpdateResult {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    elapsed += safeDt;
    alertCooldown = Math.max(0, alertCooldown - safeDt);

    const cfg = getEclipseFamiliarConfig(activeId);
    const sideAngle = ctx.facingYaw + Math.PI * 0.62;
    const backX = -Math.sin(ctx.facingYaw) * 0.38;
    const backZ = -Math.cos(ctx.facingYaw) * 0.38;
    const shoulderX = Math.sin(sideAngle) * 0.72 + backX;
    const shoulderZ = Math.cos(sideAngle) * 0.72 + backZ;
    const targetX = ctx.playerX + shoulderX;
    const targetY = ctx.playerY + 1.48 + Math.sin(elapsed * 3.1) * 0.11;
    const targetZ = ctx.playerZ + shoulderZ;

    if (!initializedPos) {
      initializedPos = true;
      root.position.set(targetX, targetY, targetZ);
    } else {
      const lerpAlpha = 1 - Math.exp(-8.5 * safeDt);
      root.position.x = THREE.MathUtils.lerp(root.position.x, targetX, lerpAlpha);
      root.position.y = THREE.MathUtils.lerp(root.position.y, targetY, lerpAlpha);
      root.position.z = THREE.MathUtils.lerp(root.position.z, targetZ, lerpAlpha);
    }

    const heightAboveGround = Math.max(0.2, root.position.y - ctx.playerY);
    familiarShadow.position.y = ctx.playerY + 0.082 - root.position.y;
    const shadowScale = THREE.MathUtils.clamp(1.12 - heightAboveGround * 0.16, 0.55, 1.0);
    familiarShadow.scale.setScalar(shadowScale);
    familiarShadowMat.opacity = THREE.MathUtils.clamp(0.46 - heightAboveGround * 0.1, 0.18, 0.44);

    if (activeId === 'shadow_fluff') {
      shadowGroup.rotation.y = ctx.facingYaw + Math.sin(elapsed * 2.2) * 0.18;
      shadowOrbitRing.rotation.z += safeDt * 2.4;
      const bounce = 1 + Math.sin(elapsed * 4.4) * 0.05;
      shadowBody.scale.set(bounce, 1 / bounce, bounce);
    } else {
      orbCore.rotation.y += safeDt * 2.1;
      orbRingA.rotation.z += safeDt * 2.8;
      orbRingB.rotation.x -= safeDt * 2.3;
      orbRingB.rotation.y += safeDt * 1.4;
    }

    let weakPointAlertTriggered = false;
    if (ctx.bossWeakPointActive) {
      if (!wasWeakPointActive && alertCooldown <= 0) {
        weakPointAlertTriggered = true;
        alertCooldown = 3.5;
      }
      alertRing.visible = true;
      alertRing.rotation.z += safeDt * 5.2;
      alertRing.rotation.x = Math.sin(elapsed * 6.0) * 0.45;
      const pulse = 1.0 + Math.sin(elapsed * 18.0) * 0.25;
      alertRing.scale.setScalar(pulse);
      alertRingMat.opacity = 0.75;
    } else {
      alertRing.visible = false;
      alertRingMat.opacity = 0;
    }
    wasWeakPointActive = ctx.bossWeakPointActive;

    return {
      orbMagnetBonusRadius: cfg.orbMagnetBonusRadius,
      ultCooldownTrickleRate: cfg.ultCooldownTricklePerSec,
      ultHitBonusPerHit: cfg.ultHitBonusPerHit,
      weakPointAlertTriggered,
    };
  }

  function dispose(): void {
    scene.remove(root);
    for (let i = 0; i < geos.length; i++) {
      geos[i].dispose();
    }
    for (let i = 0; i < mats.length; i++) {
      mats[i].dispose();
    }
    geos.length = 0;
    mats.length = 0;
  }

  return {
    root,
    setStyle: (id: EclipseFamiliarId) => {
      if (isValidEclipseFamiliarId(id)) {
        activeId = id;
        syncStyleVisibility();
      }
    },
    getStyle: () => activeId,
    update,
    dispose,
  };
}
