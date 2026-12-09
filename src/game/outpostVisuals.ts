import * as THREE from 'three';
import type { OutpostConfig, OutpostRuntimeState } from './levelTypes';

export interface BarrierSpec {
  readonly zoneId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height?: number;
  readonly yaw?: number;
}

export interface OutpostVisualItem {
  readonly id: string;
  readonly name: string;
  readonly position: THREE.Vector3;
  readonly radius: number;
  captured: boolean;
  progress: number;
  playerInside: boolean;
}

export interface OutpostVisualManager {
  getOutposts: () => readonly OutpostVisualItem[];
  syncState: (
    outposts: readonly OutpostRuntimeState[],
    isZoneUnlocked: (zoneId: string) => boolean
  ) => void;
  update: (delta: number, elapsed: number) => void;
  resolveBarrierCollisions: (position: THREE.Vector3, radius: number) => void;
  dispose: () => void;
}

interface OutpostNode {
  data: OutpostVisualItem;
  perimeterMat: THREE.MeshBasicMaterial;
  fillDisc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  fillDiscMat: THREE.MeshBasicMaterial;
  segments: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[];
  crystalMat: THREE.MeshStandardMaterial;
  collarMat: THREE.MeshStandardMaterial;
  collarRing: THREE.Mesh;
  floatingCrown: THREE.Mesh;
  pointLight: THREE.PointLight;
}

interface BarrierNode {
  spec: Required<BarrierSpec>;
  group: THREE.Group;
  curtain: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  beamTop: THREE.Mesh;
  beamMid: THREE.Mesh;
  floorStrip: THREE.Mesh;
  floorStripMat: THREE.MeshBasicMaterial;
  curtainMat: THREE.MeshBasicMaterial;
  pylonCrystalMat: THREE.MeshStandardMaterial;
  unlocked: boolean;
  dissolveTimer: number;
  cosYaw: number;
  sinYaw: number;
}

const SEGMENT_COUNT = 12;

export function createOutpostVisualManager(
  scene: THREE.Scene,
  outpostConfigs: readonly OutpostConfig[],
  barriers: readonly BarrierSpec[],
  options: { enableShadows?: boolean } = {}
): OutpostVisualManager {
  const enableShadows = options.enableShadows ?? true;
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const sceneObjects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const addObj = <T extends THREE.Object3D>(obj: T): T => {
    scene.add(obj);
    sceneObjects.push(obj);
    return obj;
  };

  // 共用幾何體（所有據點與進度格重用，維持 60 FPS）
  const baseGeo = trackGeo(new THREE.CylinderGeometry(1.08, 1.36, 0.62, 6));
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.78, 3.5, 4));
  const crownGeo = trackGeo(new THREE.OctahedronGeometry(0.54, 0));
  const collarGeo = trackGeo(new THREE.TorusGeometry(0.88, 0.075, 8, 24));
  const segArcSpan = ((Math.PI * 2) / SEGMENT_COUNT) * 0.76;
  const segGeo = trackGeo(new THREE.RingGeometry(2.85, 3.45, 4, 1, -segArcSpan * 0.5, segArcSpan));

  const darkTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.35,
      flatShading: true,
    })
  );

  // 進度格共用三態材質（未佔領紅 / 推進中金 / 已壓制青）
  const unlitSegMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7f1d1d,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const activeSegMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const alliedSegMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  const outpostNodes: OutpostNode[] = [];

  for (let i = 0; i < outpostConfigs.length; i++) {
    const cfg = outpostConfigs[i];
    const grp = new THREE.Group();
    grp.position.set(cfg.position.x, cfg.position.y, cfg.position.z);

    // 1. 地面佔領範圍外圈（抬升 Y=+0.115 與錯層 polygonOffset 徹底杜絕 Z-fighting）
    const perimeterGeo = trackGeo(
      new THREE.RingGeometry(Math.max(1, cfg.captureRadius - 0.36), cfg.captureRadius, 56)
    );
    const perimeterMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const perimeterMesh = new THREE.Mesh(perimeterGeo, perimeterMat);
    perimeterMesh.rotation.x = -Math.PI / 2;
    perimeterMesh.position.y = 0.115;
    grp.add(perimeterMesh);

    // 2. 地面進度擴張柔光圓盤（Y=+0.09，隨 progress 0~100 由內向外擴張）
    const fillGeo = trackGeo(new THREE.CircleGeometry(Math.max(1, cfg.captureRadius - 0.42), 48));
    const fillDiscMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const fillDisc = new THREE.Mesh(fillGeo, fillDiscMat);
    fillDisc.rotation.x = -Math.PI / 2;
    fillDisc.position.y = 0.09;
    fillDisc.scale.setScalar(0.06);
    grp.add(fillDisc);

    // 3. 內圈 12 格分段壓制進度環（Y=+0.14）
    const segments: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
    for (let s = 0; s < SEGMENT_COUNT; s++) {
      const seg = new THREE.Mesh(segGeo, unlitSegMat);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = (s / SEGMENT_COUNT) * Math.PI * 2;
      seg.position.y = 0.14;
      grp.add(seg);
      segments.push(seg);
    }

    // 4. 中央據點石座與結晶方尖碑
    const base = new THREE.Mesh(baseGeo, darkTrimMat);
    base.position.y = 0.31;
    base.castShadow = enableShadows;
    base.receiveShadow = true;
    grp.add(base);

    const crystalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xdc2626,
        emissiveIntensity: 1.75,
        roughness: 0.24,
        metalness: 0.35,
        flatShading: true,
      })
    );
    const collarMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0xef4444,
        emissiveIntensity: 1.4,
        roughness: 0.3,
        metalness: 0.3,
      })
    );

    const shaft = new THREE.Mesh(shaftGeo, crystalMat);
    shaft.position.y = 0.62 + 1.75;
    shaft.rotation.y = Math.PI * 0.25;
    shaft.castShadow = enableShadows;
    grp.add(shaft);

    const collarRing = new THREE.Mesh(collarGeo, collarMat);
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = 2.5;
    grp.add(collarRing);

    const floatingCrown = new THREE.Mesh(crownGeo, crystalMat);
    floatingCrown.position.y = 5.05;
    grp.add(floatingCrown);

    const pointLight = new THREE.PointLight(0xef4444, 2.5, 16, 1.6);
    pointLight.position.y = 4.2;
    grp.add(pointLight);

    addObj(grp);

    outpostNodes.push({
      data: {
        id: cfg.id,
        name: cfg.name,
        position: new THREE.Vector3(cfg.position.x, cfg.position.y, cfg.position.z),
        radius: cfg.captureRadius,
        captured: cfg.initialOwner === 'allied',
        progress: cfg.initialOwner === 'allied' ? 100 : 0,
        playerInside: false,
      },
      perimeterMat,
      fillDisc,
      fillDiscMat,
      segments,
      crystalMat,
      collarMat,
      collarRing,
      floatingCrown,
      pointLight,
    });
  }

  // =========================================================================
  // 區域封鎖能量屏障（未解鎖前阻擋通行，解鎖後平滑消散）
  // =========================================================================
  const pylonBaseGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.58, 0.45, 8));
  const pylonShaftGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.32, 3.2, 8));
  const pylonOrbGeo = trackGeo(new THREE.OctahedronGeometry(0.36, 0));

  const barrierNodes: BarrierNode[] = [];
  for (let i = 0; i < barriers.length; i++) {
    const raw = barriers[i];
    const spec: Required<BarrierSpec> = {
      zoneId: raw.zoneId,
      x: raw.x,
      y: raw.y,
      z: raw.z,
      width: raw.width,
      height: raw.height ?? 3.4,
      yaw: raw.yaw ?? 0,
    };

    const grp = new THREE.Group();
    grp.position.set(spec.x, spec.y, spec.z);
    grp.rotation.y = spec.yaw;

    const pylonCrystalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbe123c,
        emissive: 0xf43f5e,
        emissiveIntensity: 2.1,
        roughness: 0.2,
        metalness: 0.35,
      })
    );

    for (const side of [-1, 1]) {
      const px = side * (spec.width * 0.5 - 0.35);
      const pBase = new THREE.Mesh(pylonBaseGeo, darkTrimMat);
      pBase.position.set(px, 0.225, 0);
      grp.add(pBase);

      const pShaft = new THREE.Mesh(pylonShaftGeo, darkTrimMat);
      pShaft.position.set(px, 0.45 + 1.6, 0);
      grp.add(pShaft);

      const pOrb = new THREE.Mesh(pylonOrbGeo, pylonCrystalMat);
      pOrb.position.set(px, 3.95, 0);
      grp.add(pOrb);
    }

    const curtainMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const curtain = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(Math.max(1, spec.width - 0.7), spec.height)),
      curtainMat
    );
    curtain.position.y = spec.height * 0.5 + 0.15;
    grp.add(curtain);

    const beamGeo = trackGeo(new THREE.BoxGeometry(Math.max(1, spec.width - 0.6), 0.14, 0.16));
    const beamTop = new THREE.Mesh(beamGeo, pylonCrystalMat);
    beamTop.position.y = spec.height + 0.15;
    grp.add(beamTop);

    const beamMid = new THREE.Mesh(beamGeo, pylonCrystalMat);
    beamMid.position.y = spec.height * 0.52;
    grp.add(beamMid);

    const floorStripMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const floorStrip = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(spec.width, 0.68)),
      floorStripMat
    );
    floorStrip.rotation.x = -Math.PI / 2;
    floorStrip.position.y = 0.11;
    grp.add(floorStrip);

    addObj(grp);

    barrierNodes.push({
      spec,
      group: grp,
      curtain,
      beamTop,
      beamMid,
      floorStrip,
      floorStripMat,
      curtainMat,
      pylonCrystalMat,
      unlocked: false,
      dissolveTimer: 0,
      cosYaw: Math.cos(spec.yaw),
      sinYaw: Math.sin(spec.yaw),
    });
  }

  function applyOutpostVisualState(node: OutpostNode): void {
    const { captured, progress, playerInside } = node.data;
    const ratio = Math.max(0, Math.min(1, progress / 100));

    if (captured) {
      node.crystalMat.color.setHex(0xbae6fd);
      node.crystalMat.emissive.setHex(0x38bdf8);
      node.crystalMat.emissiveIntensity = 2.15;
      node.collarMat.color.setHex(0x0284c7);
      node.collarMat.emissive.setHex(0x38bdf8);
      node.pointLight.color.setHex(0x38bdf8);
      node.perimeterMat.color.setHex(0x38bdf8);
      node.perimeterMat.opacity = 0.72;
      node.fillDiscMat.color.setHex(0x38bdf8);
      node.fillDiscMat.opacity = 0.18;
      node.fillDisc.scale.setScalar(1);
      for (let s = 0; s < node.segments.length; s++) {
        node.segments[s].material = alliedSegMat;
      }
      return;
    }

    const isProgressing = playerInside || ratio > 0.01;
    if (isProgressing) {
      node.crystalMat.color.setHex(0xfef08a);
      node.crystalMat.emissive.setHex(0xf59e0b);
      node.crystalMat.emissiveIntensity = 1.9 + ratio * 0.6;
      node.collarMat.color.setHex(0xd97706);
      node.collarMat.emissive.setHex(0xfacc15);
      node.pointLight.color.setHex(0xf59e0b);
      node.perimeterMat.color.setHex(playerInside ? 0xfacc15 : 0xf97316);
      node.perimeterMat.opacity = playerInside ? 0.85 : 0.66;
      node.fillDiscMat.color.setHex(0xfacc15);
      node.fillDiscMat.opacity = 0.1 + ratio * 0.18;
      node.fillDisc.scale.setScalar(0.08 + ratio * 0.92);
    } else {
      node.crystalMat.color.setHex(0x991b1b);
      node.crystalMat.emissive.setHex(0xdc2626);
      node.crystalMat.emissiveIntensity = 1.75;
      node.collarMat.color.setHex(0x7f1d1d);
      node.collarMat.emissive.setHex(0xef4444);
      node.pointLight.color.setHex(0xef4444);
      node.perimeterMat.color.setHex(0xef4444);
      node.perimeterMat.opacity = 0.62;
      node.fillDiscMat.opacity = 0.05;
      node.fillDisc.scale.setScalar(0.06);
    }

    const litCount = Math.floor(ratio * SEGMENT_COUNT + 0.001);
    for (let s = 0; s < node.segments.length; s++) {
      node.segments[s].material = s < litCount ? activeSegMat : unlitSegMat;
    }
  }

  function syncState(
    outposts: readonly OutpostRuntimeState[],
    isZoneUnlocked: (zoneId: string) => boolean
  ): void {
    for (let i = 0; i < outpostNodes.length; i++) {
      const node = outpostNodes[i];
      for (let j = 0; j < outposts.length; j++) {
        if (outposts[j].id === node.data.id) {
          node.data.captured = outposts[j].captured;
          node.data.progress = outposts[j].progress;
          node.data.playerInside = outposts[j].playerInside;
          break;
        }
      }
      applyOutpostVisualState(node);
    }

    for (let i = 0; i < barrierNodes.length; i++) {
      const b = barrierNodes[i];
      const nextUnlocked = isZoneUnlocked(b.spec.zoneId);
      if (nextUnlocked && !b.unlocked) {
        b.unlocked = true;
        b.dissolveTimer = 0.45;
      } else if (!nextUnlocked && b.unlocked) {
        b.unlocked = false;
        b.dissolveTimer = 0;
        b.group.visible = true;
        b.curtain.visible = true;
        b.beamTop.visible = true;
        b.beamMid.visible = true;
        b.floorStrip.visible = true;
        b.curtain.scale.y = 1;
        b.curtainMat.opacity = 0.34;
        b.floorStripMat.opacity = 0.62;
        b.pylonCrystalMat.emissive.setHex(0xf43f5e);
      }
    }
  }

  function update(delta: number, elapsed: number): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);

    for (let i = 0; i < outpostNodes.length; i++) {
      const node = outpostNodes[i];
      node.floatingCrown.rotation.y = elapsed * 1.45 + i * 0.9;
      node.floatingCrown.position.y = 5.05 + Math.sin(elapsed * 2.4 + i * 1.3) * 0.16;
      node.collarRing.rotation.z = elapsed * (node.data.playerInside ? 2.2 : 0.7);
      if (!node.data.captured) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * (node.data.playerInside ? 5.5 : 2.8) + i);
        node.perimeterMat.opacity = (node.data.playerInside ? 0.65 : 0.46) + pulse * 0.25;
      }
    }

    for (let i = 0; i < barrierNodes.length; i++) {
      const b = barrierNodes[i];
      if (!b.unlocked) {
        const shimmer = 0.26 + Math.sin(elapsed * 4.5 + i) * 0.08;
        b.curtainMat.opacity = shimmer;
        b.pylonCrystalMat.emissiveIntensity = 1.9 + Math.sin(elapsed * 3.8 + i) * 0.4;
      } else if (b.dissolveTimer > 0) {
        b.dissolveTimer = Math.max(0, b.dissolveTimer - dt);
        const t = b.dissolveTimer / 0.45;
        b.curtain.scale.y = Math.max(0.01, t);
        b.curtainMat.opacity = 0.34 * t;
        b.floorStripMat.opacity = 0.62 * t;
        b.pylonCrystalMat.emissive.setHex(0x38bdf8);
        b.pylonCrystalMat.emissiveIntensity = 2.0 * t;
        if (b.dissolveTimer <= 0) {
          b.curtain.visible = false;
          b.beamTop.visible = false;
          b.beamMid.visible = false;
          b.floorStrip.visible = false;
          b.floorStripMat.opacity = 0;
          b.pylonCrystalMat.emissiveIntensity = 0.35;
        }
      }
    }
  }

  function resolveBarrierCollisions(position: THREE.Vector3, radius: number): void {
    for (let i = 0; i < barrierNodes.length; i++) {
      const b = barrierNodes[i];
      if (b.unlocked) continue;
      if (Math.abs(position.y - b.spec.y) > 4.2) continue;

      const dx = position.x - b.spec.x;
      const dz = position.z - b.spec.z;
      const lx = dx * b.cosYaw - dz * b.sinYaw;
      const lz = dx * b.sinYaw + dz * b.cosYaw;

      const halfW = b.spec.width * 0.5;
      const halfD = 0.52;
      const cx = Math.max(-halfW, Math.min(halfW, lx));
      const cz = Math.max(-halfD, Math.min(halfD, lz));
      const ex = lx - cx;
      const ez = lz - cz;
      const dist = Math.hypot(ex, ez);

      if (dist < radius) {
        let pushedLx = lx;
        let pushedLz = lz;
        if (dist > 0.0001) {
          pushedLx = cx + (ex / dist) * radius;
          pushedLz = cz + (ez / dist) * radius;
        } else {
          const overlapX = halfW + radius - Math.abs(lx);
          const overlapZ = halfD + radius - Math.abs(lz);
          if (overlapX < overlapZ) {
            pushedLx = (lx >= 0 ? 1 : -1) * (halfW + radius);
          } else {
            pushedLz = (lz >= 0 ? 1 : -1) * (halfD + radius);
          }
        }
        position.x = b.spec.x + pushedLx * b.cosYaw + pushedLz * b.sinYaw;
        position.z = b.spec.z - pushedLx * b.sinYaw + pushedLz * b.cosYaw;
      }
    }
  }

  function dispose(): void {
    for (let i = 0; i < sceneObjects.length; i++) {
      scene.remove(sceneObjects[i]);
    }
    sceneObjects.length = 0;
    outpostNodes.length = 0;
    barrierNodes.length = 0;

    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i].dispose();
    }
    disposableGeos.length = 0;

    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i].dispose();
    }
    disposableMats.length = 0;
  }

  return {
    getOutposts: () => outpostNodes.map((n) => n.data),
    syncState,
    update,
    resolveBarrierCollisions,
    dispose,
  };
}
