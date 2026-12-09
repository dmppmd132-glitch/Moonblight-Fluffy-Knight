import * as THREE from 'three';
import {
  BACK_COSMETIC_MAP,
  HEADGEAR_COSMETIC_MAP,
  type BackCosmeticId,
  type BackCosmeticItem,
  type HeadgearCosmeticId,
  type HeadgearCosmeticItem,
} from './cosmeticCatalog';
import { buildThemeBackTemplate, buildThemeHeadgearTemplate } from './cosmeticThemeTemplates';

export interface CosmeticAttachmentsController {
  setHeadgear: (id: HeadgearCosmeticId | null) => void;
  setBackAccessory: (id: BackCosmeticId | null) => void;
  animate: (elapsed: number) => void;
  dispose: () => void;
}

interface AnimatedTarget {
  rootGroup: THREE.Group;
  type:
    | 'rotate_y'
    | 'rotate_z'
    | 'sway_x'
    | 'wing_l'
    | 'wing_r'
    | 'banner_flutter'
    | 'scarf_sway'
    | 'float_y'
    | 'tail_sway';
  obj: THREE.Object3D;
  base: number;
  speed: number;
  amp: number;
  phase: number;
}

function createCapePanelGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number,
  curveDepth: number,
  tattered = false
): THREE.BufferGeometry {
  const segX = 8;
  const segY = 7;
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i); // -0.5..0.5
    const ny = pos.getY(i); // -0.5..0.5
    const v = 0.5 - ny; // 0 (top) -> 1 (bottom)
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.9));
    const x = nx * width;
    let y = -v * height;
    if (tattered && v > 0.72) {
      const notch = Math.sin((nx + 0.5) * Math.PI * 5.0);
      y += Math.max(0, notch) * 0.095 * ((v - 0.72) / 0.28);
    }
    const z = -curveDepth * Math.sin(v * Math.PI * 0.65) - (1 - Math.abs(nx * 2)) * 0.04;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createWingFeatherGeometry(length: number, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -width * 0.35);
  shape.quadraticCurveTo(length * 0.45, -width * 0.55, length, 0);
  shape.quadraticCurveTo(length * 0.48, width * 0.52, 0, width * 0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.006);
  return geo;
}

function createHornGeometry(height: number, baseR: number, curveZ: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(baseR, height, 10, 6);
  geo.translate(0, height * 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / Math.max(0.01, height);
    pos.setZ(i, pos.getZ(i) + curveZ * t * t);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 在 rabbitModel 的 headSocket 與 backSocket 上組裝資料驅動的可混搭低面數 3D 飾品，
 * 採延遲建立 + 快取重用 + 統一釋放（dispose），確保切換不漏記憶體且維持 60 FPS。
 */
export function createCosmeticAttachmentsController(
  headSocket: THREE.Group,
  backSocket: THREE.Group
): CosmeticAttachmentsController {
  const trackedGeometries: THREE.BufferGeometry[] = [];
  const trackedMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    trackedGeometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    trackedMaterials.push(mat);
    return mat;
  };

  const headgearRoot = new THREE.Group();
  headgearRoot.name = 'customHeadgearRoot';
  headSocket.add(headgearRoot);

  const backRoot = new THREE.Group();
  backRoot.name = 'customBackRoot';
  backSocket.add(backRoot);

  const builtHeadgearCache = new Map<HeadgearCosmeticId, THREE.Group>();
  const builtBackCache = new Map<BackCosmeticId, THREE.Group>();
  const materialCache = new Map<string, THREE.MeshStandardMaterial>();
  const animatedTargets: AnimatedTarget[] = [];

  // 共用基礎幾何體工廠（重複部位如九尾、光翼片、寶石、火焰皆共用同一份 BufferGeometry）
  const sharedUnitGeos = {
    octaGem: trackGeo(new THREE.OctahedronGeometry(1, 0)),
    boxUnit: trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    coneSpike: trackGeo(new THREE.ConeGeometry(1, 1, 6)),
    sphereUnit: trackGeo(new THREE.SphereGeometry(1, 10, 8)),
    torusThin: trackGeo(new THREE.TorusGeometry(1, 0.055, 8, 28)),
    crescentArc: trackGeo(new THREE.TorusGeometry(0.145, 0.02, 8, 22, Math.PI * 1.25)),
    browBand: trackGeo(new THREE.CylinderGeometry(0.416, 0.422, 0.054, 24, 1, true)),
    foxTailSegment: trackGeo(createHornGeometry(0.56, 0.088, 0.16)),
    mechaWingBlade: trackGeo(createWingFeatherGeometry(0.56, 0.11)),
    wingFeatherUnit: trackGeo(createWingFeatherGeometry(0.62, 0.125)),
    wingPinionBlade: trackGeo(createWingFeatherGeometry(0.58, 0.095)),
    cylUnit: trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8)),
    phantomCapeGeo: trackGeo(createCapePanelGeometry(0.4, 0.72, 0.64, 0.2, true)),
  };

  const getCachedMat = (
    color: number,
    roughness: number,
    metalness: number,
    emissive = 0,
    emissiveIntensity = 0,
    opacity = 1,
    side: THREE.Side = THREE.FrontSide
  ): THREE.MeshStandardMaterial => {
    const key = `${color}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}_${opacity}_${side}`;
    let mat = materialCache.get(key);
    if (!mat) {
      mat = trackMat(
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness,
          emissive,
          emissiveIntensity,
          transparent: opacity < 1,
          opacity,
          side,
        })
      );
      materialCache.set(key, mat);
    }
    return mat;
  };

  let activeHeadgearId: HeadgearCosmeticId | null = null;
  let activeBackId: BackCosmeticId | null = null;

  function buildHeadgearGroup(item: HeadgearCosmeticItem): THREE.Group {
    const group = new THREE.Group();
    const isClothHead = item.template === 'bunny_band' || item.template === 'samurai_band';
    const primaryMat = getCachedMat(item.primaryColor, 0.36, isClothHead ? 0.08 : 0.72);
    const secondaryMat = getCachedMat(item.secondaryColor, 0.28, 0.8);
    const glowMat = getCachedMat(item.glowColor, 0.16, 0.15, item.glowColor, 1.85);

    const templateCtx = {
      group,
      primaryMat,
      secondaryMat,
      glowMat,
      getCachedMat,
      sharedUnitGeos,
      trackGeo,
      animatedTargets,
    };
    if (buildThemeHeadgearTemplate(item, templateCtx)) {
      return group;
    }

    switch (item.template) {
      case 'bunny_band': {
        const arcBand = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.36, 0.024, 8, 28, Math.PI)),
          secondaryMat
        );
        arcBand.position.set(0, 0.08, 0.1);
        arcBand.rotation.x = -0.35;
        group.add(arcBand);

        const earGeo = trackGeo(new THREE.CapsuleGeometry(0.045, 0.14, 6, 10));
        for (const side of [-1, 1]) {
          const decoEar = new THREE.Mesh(earGeo, primaryMat);
          decoEar.position.set(side * 0.12, 0.42, 0.13);
          decoEar.rotation.z = side * -0.26;
          decoEar.rotation.x = 0.18;
          group.add(decoEar);

          const inner = new THREE.Mesh(earGeo, secondaryMat);
          inner.scale.set(0.56, 0.72, 0.4);
          inner.position.set(side * 0.12, 0.415, 0.155);
          inner.rotation.copy(decoEar.rotation);
          group.add(inner);
        }
        const bowGem = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.042, 0)),
          glowMat
        );
        bowGem.position.set(0, 0.35, 0.21);
        group.add(bowGem);
        break;
      }

      case 'samurai_band': {
        const strap = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.415, 0.425, 0.072, 26, 1, true)),
          primaryMat
        );
        strap.position.set(0, 0.11, 0.01);
        strap.scale.set(1.04, 1, 0.96);
        group.add(strap);

        const crest = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.068, 0.014, 8, 18, Math.PI * 1.25)),
          secondaryMat
        );
        crest.position.set(0, 0.16, 0.405);
        crest.rotation.z = Math.PI * 0.88;
        group.add(crest);

        const tailGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.24, 0.014));
        for (const side of [-1, 1]) {
          const tail = new THREE.Mesh(tailGeo, primaryMat);
          tail.position.set(side * 0.07, 0.04, -0.42);
          tail.rotation.set(0.38, side * 0.2, side * 0.25);
          group.add(tail);
          animatedTargets.push({
            rootGroup: group,
            type: 'sway_x',
            obj: tail,
            base: 0.38,
            speed: 3.4,
            amp: 0.12,
            phase: side * 0.8,
          });
        }
        break;
      }

      case 'ninja_plate': {
        const cloth = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.415, 0.425, 0.075, 26, 1, true)),
          primaryMat
        );
        cloth.position.set(0, 0.105, 0.01);
        cloth.scale.set(1.04, 1, 0.96);
        group.add(cloth);

        const plate = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.24, 0.088, 0.025)),
          secondaryMat
        );
        plate.position.set(0, 0.108, 0.405);
        group.add(plate);

        const emblem = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.024, 0.006, 6, 14, Math.PI * 1.35)),
          glowMat
        );
        emblem.position.set(0, 0.108, 0.42);
        emblem.rotation.z = Math.PI * 0.82;
        group.add(emblem);
        break;
      }

      case 'moon_horns': {
        const hornGeo = trackGeo(createHornGeometry(0.22, 0.052, -0.065));
        const ringGeo = trackGeo(new THREE.TorusGeometry(0.054, 0.011, 8, 16));
        for (const side of [-1, 1]) {
          const horn = new THREE.Mesh(hornGeo, primaryMat);
          horn.position.set(side * 0.255, 0.24, 0.12);
          horn.rotation.set(0.22, 0, side * -0.42);
          horn.castShadow = true;
          group.add(horn);

          const baseRing = new THREE.Mesh(ringGeo, secondaryMat);
          baseRing.position.set(side * 0.255, 0.242, 0.12);
          baseRing.rotation.set(Math.PI * 0.5 + 0.22, 0, side * -0.42);
          group.add(baseRing);

          const tipOrb = new THREE.Mesh(
            trackGeo(new THREE.OctahedronGeometry(0.024, 0)),
            glowMat
          );
          tipOrb.position.set(side * 0.34, 0.425, 0.095);
          group.add(tipOrb);
        }
        break;
      }

      case 'cyber_goggles': {
        const frameBand = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.418, 0.422, 0.048, 24, 1, true)),
          primaryMat
        );
        frameBand.position.set(0, 0.145, 0.01);
        frameBand.scale.set(1.04, 1, 0.96);
        group.add(frameBand);

        const lensOuterGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.055, 16));
        const lensGlowGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.06, 14));
        for (const side of [-1, 1]) {
          const housing = new THREE.Mesh(lensOuterGeo, secondaryMat);
          housing.rotation.x = Math.PI * 0.5;
          housing.rotation.z = side * -0.18;
          housing.position.set(side * 0.115, 0.16, 0.385);
          group.add(housing);

          const lens = new THREE.Mesh(lensGlowGeo, glowMat);
          lens.rotation.copy(housing.rotation);
          lens.position.copy(housing.position);
          group.add(lens);
        }

        const bridge = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.11, 0.024, 0.032)),
          secondaryMat
        );
        bridge.position.set(0, 0.16, 0.39);
        group.add(bridge);
        break;
      }

      case 'oni_horns': {
        const hornGeo = trackGeo(createHornGeometry(0.32, 0.068, 0.09));
        const band = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.39, 0.018, 8, 28, Math.PI * 1.05)),
          secondaryMat
        );
        band.position.set(0, 0.14, 0.05);
        band.rotation.x = -0.32;
        group.add(band);

        for (const side of [-1, 1]) {
          const horn = new THREE.Mesh(hornGeo, primaryMat);
          horn.position.set(side * 0.25, 0.23, 0.13);
          horn.rotation.set(0.35, side * 0.18, side * -0.38);
          horn.castShadow = true;
          group.add(horn);

          const wrap = new THREE.Mesh(
            trackGeo(new THREE.TorusGeometry(0.062, 0.012, 8, 14)),
            secondaryMat
          );
          wrap.position.set(side * 0.258, 0.26, 0.145);
          wrap.rotation.set(Math.PI * 0.5 + 0.35, 0, side * -0.38);
          group.add(wrap);
        }

        const centerGem = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.044, 0)),
          glowMat
        );
        centerGem.position.set(0, 0.175, 0.395);
        group.add(centerGem);
        break;
      }

      case 'laurel_wreath': {
        const circlet = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.31, 0.015, 8, 28)),
          primaryMat
        );
        circlet.rotation.x = Math.PI * 0.5 - 0.18;
        circlet.position.set(0, 0.24, 0.06);
        group.add(circlet);

        const leafGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.095, 5));
        for (const side of [-1, 1]) {
          for (let i = 0; i < 5; i++) {
            const ang = (0.28 + i * 0.22) * side;
            const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? primaryMat : secondaryMat);
            leaf.position.set(
              Math.sin(ang) * 0.315,
              0.255 + i * 0.012,
              0.06 + Math.cos(ang) * 0.295
            );
            leaf.rotation.set(0.32, ang, side * -0.58);
            group.add(leaf);
          }
        }
        const crestGem = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.036, 0)),
          glowMat
        );
        crestGem.position.set(0, 0.26, 0.36);
        group.add(crestGem);
        break;
      }

      case 'starlight_halo': {
        const haloPivot = new THREE.Group();
        haloPivot.position.set(0, 0.52, -0.02);
        group.add(haloPivot);

        const outerRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.33, 0.015, 10, 32)),
          glowMat
        );
        outerRing.rotation.x = Math.PI * 0.5;
        haloPivot.add(outerRing);

        const innerRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.24, 0.009, 8, 28)),
          secondaryMat
        );
        innerRing.rotation.x = Math.PI * 0.5;
        haloPivot.add(innerRing);

        const starGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2;
          const star = new THREE.Mesh(starGeo, i % 2 === 0 ? glowMat : secondaryMat);
          star.position.set(Math.cos(ang) * 0.33, 0, Math.sin(ang) * 0.33);
          haloPivot.add(star);
        }

        animatedTargets.push({
          rootGroup: group,
          type: 'rotate_y',
          obj: haloPivot,
          base: 0,
          speed: 1.35,
          amp: 1,
          phase: 0,
        });
        break;
      }

      case 'eclipse_crown': {
        const crownGroup = new THREE.Group();
        crownGroup.position.set(0, 0.315, 0.07);
        crownGroup.rotation.x = 0.14;
        group.add(crownGroup);

        const baseRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.145, 0.018, 10, 24)),
          primaryMat
        );
        baseRing.rotation.x = Math.PI * 0.5;
        crownGroup.add(baseRing);

        const spireGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.125, 5));
        const count = 6;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2;
          const spire = new THREE.Mesh(spireGeo, i % 2 === 0 ? primaryMat : secondaryMat);
          spire.position.set(Math.sin(ang) * 0.14, 0.062, Math.cos(ang) * 0.14);
          spire.scale.y = i === 0 ? 1.28 : 0.92;
          crownGroup.add(spire);
        }

        const gem = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.042, 0)),
          glowMat
        );
        gem.position.set(0, 0.08, 0.145);
        crownGroup.add(gem);
        break;
      }

      case 'bloodmoon_crown': {
        const crownBase = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        crownBase.scale.setScalar(0.175);
        crownBase.rotation.x = Math.PI * 0.5 - 0.12;
        crownBase.position.set(0, 0.295, 0.06);
        group.add(crownBase);

        for (const side of [-1, 1]) {
          const prong = new THREE.Mesh(sharedUnitGeos.coneSpike, primaryMat);
          prong.scale.set(0.028, 0.14, 0.028);
          prong.position.set(side * 0.145, 0.365, 0.09);
          prong.rotation.z = side * -0.22;
          group.add(prong);
        }

        const floatPivot = new THREE.Group();
        floatPivot.position.set(0, 0.44, 0.12);
        group.add(floatPivot);

        const crescent = new THREE.Mesh(sharedUnitGeos.crescentArc, secondaryMat);
        crescent.rotation.z = Math.PI * 0.88;
        floatPivot.add(crescent);

        const bloodGem = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        bloodGem.scale.set(0.036, 0.056, 0.036);
        bloodGem.position.set(0, -0.02, 0.02);
        floatPivot.add(bloodGem);

        animatedTargets.push({
          rootGroup: group,
          type: 'float_y',
          obj: floatPivot,
          base: 0.44,
          speed: 2.6,
          amp: 0.022,
          phase: 0,
        });
        break;
      }

      case 'holo_visor': {
        const brow = new THREE.Mesh(sharedUnitGeos.browBand, primaryMat);
        brow.position.set(0, 0.14, 0.01);
        brow.scale.set(1.04, 1, 0.96);
        group.add(brow);

        const visorMat = getCachedMat(
          item.glowColor,
          0.12,
          0.25,
          item.glowColor,
          1.45,
          0.74,
          THREE.DoubleSide
        );
        const visor = new THREE.Mesh(
          trackGeo(
            new THREE.CylinderGeometry(0.435, 0.442, 0.105, 18, 1, true, -0.58, 1.16)
          ),
          visorMat
        );
        visor.position.set(0, 0.078, 0.01);
        group.add(visor);

        for (const side of [-1, 1]) {
          const fin = new THREE.Mesh(sharedUnitGeos.boxUnit, secondaryMat);
          fin.scale.set(0.026, 0.145, 0.068);
          fin.position.set(side * 0.425, 0.17, -0.02);
          fin.rotation.set(-0.28, 0, side * -0.14);
          group.add(fin);

          const node = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
          node.scale.setScalar(0.022);
          node.position.set(side * 0.43, 0.145, 0.055);
          group.add(node);
        }
        break;
      }

      case 'kitsune_crest': {
        const maskPlate = new THREE.Mesh(sharedUnitGeos.boxUnit, primaryMat);
        maskPlate.scale.set(0.26, 0.125, 0.032);
        maskPlate.position.set(0, 0.155, 0.39);
        group.add(maskPlate);

        for (const side of [-1, 1]) {
          const earAccent = new THREE.Mesh(sharedUnitGeos.coneSpike, primaryMat);
          earAccent.scale.set(0.048, 0.15, 0.038);
          earAccent.position.set(side * 0.135, 0.25, 0.355);
          earAccent.rotation.set(0.22, 0, side * -0.24);
          group.add(earAccent);

          const goldTip = new THREE.Mesh(sharedUnitGeos.coneSpike, secondaryMat);
          goldTip.scale.set(0.025, 0.085, 0.024);
          goldTip.position.set(side * 0.148, 0.28, 0.365);
          goldTip.rotation.copy(earAccent.rotation);
          group.add(goldTip);
        }

        const magatama = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        magatama.scale.set(0.032, 0.048, 0.028);
        magatama.position.set(0, 0.16, 0.415);
        group.add(magatama);

        const browBand = new THREE.Mesh(sharedUnitGeos.browBand, secondaryMat);
        browBand.scale.set(1.04, 0.6, 0.96);
        browBand.position.set(0, 0.145, 0.01);
        group.add(browBand);
        break;
      }

      case 'ghostfire_crown': {
        const ironBand = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        ironBand.scale.setScalar(0.32);
        ironBand.rotation.x = Math.PI * 0.5 - 0.16;
        ironBand.position.set(0, 0.23, 0.05);
        group.add(ironBand);

        const hornGeo = trackGeo(createHornGeometry(0.24, 0.048, -0.075));
        for (const side of [-1, 1]) {
          const horn = new THREE.Mesh(hornGeo, primaryMat);
          horn.position.set(side * 0.235, 0.24, 0.12);
          horn.rotation.set(0.2, 0, side * -0.45);
          group.add(horn);
        }

        for (let i = -1; i <= 1; i++) {
          const flamePivot = new THREE.Group();
          flamePivot.position.set(i * 0.16, 0.36 + (i === 0 ? 0.04 : 0), 0.18 - Math.abs(i) * 0.05);
          group.add(flamePivot);

          const flame = new THREE.Mesh(sharedUnitGeos.coneSpike, glowMat);
          flame.scale.set(0.03, 0.085, 0.03);
          flamePivot.add(flame);

          animatedTargets.push({
            rootGroup: group,
            type: 'float_y',
            obj: flamePivot,
            base: flamePivot.position.y,
            speed: 3.3,
            amp: 0.024,
            phase: i * 1.1,
          });
        }
        break;
      }
    }

    return group;
  }

  function buildBackGroup(item: BackCosmeticItem): THREE.Group {
    const group = new THREE.Group();
    const isMetalBack =
      item.template === 'dual_katanas' ||
      item.template === 'eclipse_wheel' ||
      item.template === 'bloodmoon_wheel' ||
      item.template === 'mecha_wings' ||
      item.template === 'thunder_wings' ||
      item.template === 'nether_wings' ||
      item.template === 'dragonbone_six_wings' ||
      item.template === 'abyssal_moon_disc' ||
      item.template === 'cyber_energy_wings';
    const primaryMat = getCachedMat(
      item.primaryColor,
      isMetalBack ? 0.38 : 0.62,
      isMetalBack ? 0.78 : 0.16,
      0,
      0,
      1,
      THREE.DoubleSide
    );
    const secondaryMat = getCachedMat(
      item.secondaryColor,
      0.34,
      0.72,
      0,
      0,
      1,
      THREE.DoubleSide
    );
    const glowMat = getCachedMat(
      item.glowColor,
      0.2,
      0.1,
      item.glowColor,
      1.75,
      0.92,
      THREE.DoubleSide
    );

    const templateCtx = {
      group,
      primaryMat,
      secondaryMat,
      glowMat,
      getCachedMat,
      sharedUnitGeos,
      trackGeo,
      animatedTargets,
    };
    if (buildThemeBackTemplate(item, templateCtx)) {
      return group;
    }

    switch (item.template) {
      case 'ribbon_scarf': {
        const collar = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.225, 0.038, 10, 26)),
          primaryMat
        );
        collar.rotation.x = Math.PI * 0.52;
        collar.position.set(0, 0.58, 0.01);
        group.add(collar);

        const ribbonGeo = trackGeo(createCapePanelGeometry(0.11, 0.17, 0.52, 0.16, false));
        for (const side of [-1, 1]) {
          const scarfPivot = new THREE.Group();
          scarfPivot.position.set(side * 0.11, 0.57, -0.19);
          scarfPivot.rotation.set(0.45, side * 0.18, side * 0.12);
          group.add(scarfPivot);

          const scarfTail = new THREE.Mesh(ribbonGeo, primaryMat);
          scarfPivot.add(scarfTail);

          const stripe = new THREE.Mesh(
            trackGeo(createCapePanelGeometry(0.04, 0.07, 0.5, 0.165, false)),
            glowMat
          );
          stripe.position.z = -0.005;
          scarfPivot.add(stripe);

          animatedTargets.push({
            rootGroup: group,
            type: 'scarf_sway',
            obj: scarfPivot,
            base: 0.45,
            speed: 3.1,
            amp: 0.11,
            phase: side * 0.9,
          });
        }
        break;
      }

      case 'tattered_cloak':
      case 'long_cape':
      case 'royal_cape': {
        const isTattered = item.template === 'tattered_cloak';
        const isRoyal = item.template === 'royal_cape';
        const capePivot = new THREE.Group();
        capePivot.position.set(0, 0.585, -0.21);
        capePivot.rotation.x = 0.36;
        group.add(capePivot);

        const capeMesh = new THREE.Mesh(
          trackGeo(
            createCapePanelGeometry(
              0.38,
              isRoyal ? 0.72 : 0.62,
              isTattered ? 0.56 : 0.62,
              0.18,
              isTattered
            )
          ),
          primaryMat
        );
        capeMesh.castShadow = true;
        capePivot.add(capeMesh);

        // 領口裝飾邊條與高領（皇家／長披風）
        const collarTrim = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.22, 0.02, 8, 26, Math.PI * 1.15)),
          secondaryMat
        );
        collarTrim.position.set(0, 0.585, -0.01);
        collarTrim.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.42);
        group.add(collarTrim);

        if (isRoyal || item.template === 'long_cape') {
          const emblem = new THREE.Mesh(
            trackGeo(new THREE.OctahedronGeometry(0.055, 0)),
            isRoyal ? glowMat : secondaryMat
          );
          emblem.scale.set(0.9, 1.35, 0.35);
          emblem.position.set(0, -0.22, -0.175);
          capePivot.add(emblem);
        }

        animatedTargets.push({
          rootGroup: group,
          type: 'sway_x',
          obj: capePivot,
          base: 0.36,
          speed: 2.2,
          amp: 0.055,
          phase: 0,
        });
        break;
      }

      case 'war_banner': {
        const pole = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 1.28, 10)),
          secondaryMat
        );
        pole.position.set(-0.18, 0.78, -0.26);
        pole.rotation.set(-0.16, 0, 0.08);
        pole.castShadow = true;
        group.add(pole);

        const topBar = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 8)),
          secondaryMat
        );
        topBar.rotation.z = Math.PI * 0.5;
        topBar.position.set(0, 0.58, 0);
        pole.add(topBar);

        const flagPivot = new THREE.Group();
        flagPivot.position.set(0, 0.56, 0);
        pole.add(flagPivot);

        const banner = new THREE.Mesh(
          trackGeo(createCapePanelGeometry(0.32, 0.32, 0.78, 0.04, false)),
          primaryMat
        );
        banner.position.set(0.06, 0, -0.01);
        banner.castShadow = true;
        flagPivot.add(banner);

        const moonCrest = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.075, 0.014, 8, 18, Math.PI * 1.35)),
          secondaryMat
        );
        moonCrest.position.set(0.06, -0.26, -0.045);
        moonCrest.rotation.z = Math.PI * 0.8;
        flagPivot.add(moonCrest);

        animatedTargets.push({
          rootGroup: group,
          type: 'banner_flutter',
          obj: flagPivot,
          base: 0,
          speed: 3.0,
          amp: 0.08,
          phase: 0.5,
        });
        break;
      }

      case 'dual_katanas': {
        const sayaGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.018, 1.08, 10));
        const guardGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.014, 16));
        const gripGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.24, 8));

        for (const side of [-1, 1]) {
          const kGroup = new THREE.Group();
          kGroup.position.set(0, 0.45, -0.26);
          kGroup.rotation.set(0.14, 0, side * 0.62);
          group.add(kGroup);

          const saya = new THREE.Mesh(sayaGeo, primaryMat);
          saya.castShadow = true;
          kGroup.add(saya);

          const guard = new THREE.Mesh(guardGeo, secondaryMat);
          guard.position.y = 0.52;
          kGroup.add(guard);

          const grip = new THREE.Mesh(gripGeo, glowMat);
          grip.position.y = 0.65;
          kGroup.add(grip);

          const cap = new THREE.Mesh(
            trackGeo(new THREE.SphereGeometry(0.022, 8, 8)),
            secondaryMat
          );
          cap.position.y = -0.54;
          kGroup.add(cap);
        }
        break;
      }

      case 'dark_wings':
      case 'holy_wings': {
        const isHoly = item.template === 'holy_wings';
        const featherSpecs = isHoly
          ? [
              { len: 0.62, w: 0.13, ang: 0.56, y: 0.08 },
              { len: 0.56, w: 0.12, ang: 0.32, y: 0.04 },
              { len: 0.48, w: 0.11, ang: 0.08, y: 0.0 },
              { len: 0.38, w: 0.095, ang: -0.18, y: -0.04 },
            ]
          : [
              { len: 0.64, w: 0.125, ang: 0.62, y: 0.09 },
              { len: 0.54, w: 0.115, ang: 0.3, y: 0.04 },
              { len: 0.44, w: 0.1, ang: 0.0, y: -0.01 },
              { len: 0.32, w: 0.085, ang: -0.32, y: -0.05 },
            ];
        const fGeos = featherSpecs.map((s) => trackGeo(createWingFeatherGeometry(s.len, s.w)));

        for (const side of [-1, 1]) {
          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.12, 0.53, -0.23);
          wingPivot.rotation.set(0.14, side > 0 ? Math.PI + 0.42 : -0.42, 0);
          group.add(wingPivot);

          const spine = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.018, 0.024, 0.24, 8)),
            secondaryMat
          );
          spine.rotation.z = -1.08;
          spine.position.set(0.08, 0.04, 0);
          wingPivot.add(spine);

          for (let i = 0; i < featherSpecs.length; i++) {
            const spec = featherSpecs[i];
            const feather = new THREE.Mesh(
              fGeos[i],
              i === 0 && !isHoly ? glowMat : i === featherSpecs.length - 1 && isHoly ? glowMat : primaryMat
            );
            feather.position.set(0.05, spec.y, -i * 0.012);
            feather.rotation.z = spec.ang;
            feather.castShadow = true;
            wingPivot.add(feather);
          }

          animatedTargets.push({
            rootGroup: group,
            type: side < 0 ? 'wing_l' : 'wing_r',
            obj: wingPivot,
            base: side > 0 ? Math.PI + 0.42 : -0.42,
            speed: 3.4,
            amp: 0.16,
            phase: 0,
          });
        }
        break;
      }

      case 'eclipse_wheel': {
        const wheelPivot = new THREE.Group();
        wheelPivot.position.set(0, 0.62, -0.32);
        group.add(wheelPivot);

        const outerRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.46, 0.022, 10, 36)),
          primaryMat
        );
        wheelPivot.add(outerRing);

        const innerRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.32, 0.012, 8, 28)),
          glowMat
        );
        wheelPivot.add(innerRing);

        const nodeGeo = trackGeo(new THREE.OctahedronGeometry(0.044, 0));
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const node = new THREE.Mesh(nodeGeo, i % 2 === 0 ? glowMat : secondaryMat);
          node.position.set(Math.cos(ang) * 0.46, Math.sin(ang) * 0.46, 0);
          wheelPivot.add(node);
        }

        animatedTargets.push({
          rootGroup: group,
          type: 'rotate_z',
          obj: wheelPivot,
          base: 0,
          speed: 0.85,
          amp: 1,
          phase: 0,
        });
        break;
      }

      case 'bloodmoon_wheel': {
        const wheelRoot = new THREE.Group();
        wheelRoot.position.set(0, 0.64, -0.34);
        group.add(wheelRoot);

        const outerPivot = new THREE.Group();
        const innerPivot = new THREE.Group();
        wheelRoot.add(outerPivot);
        wheelRoot.add(innerPivot);

        const outerRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        outerRing.scale.setScalar(0.49);
        outerPivot.add(outerRing);

        const crescentArc = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.56, 0.022, 8, 28, Math.PI * 1.15)),
          primaryMat
        );
        crescentArc.rotation.z = -Math.PI * 0.08;
        outerPivot.add(crescentArc);

        const innerRing = new THREE.Mesh(sharedUnitGeos.torusThin, glowMat);
        innerRing.scale.setScalar(0.32);
        innerPivot.add(innerRing);

        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const node = new THREE.Mesh(
            sharedUnitGeos.octaGem,
            i % 2 === 0 ? glowMat : secondaryMat
          );
          node.scale.setScalar(0.044);
          node.position.set(Math.cos(ang) * 0.49, Math.sin(ang) * 0.49, 0);
          outerPivot.add(node);
        }

        animatedTargets.push(
          {
            rootGroup: group,
            type: 'rotate_z',
            obj: outerPivot,
            base: 0,
            speed: 0.68,
            amp: 1,
            phase: 0,
          },
          {
            rootGroup: group,
            type: 'rotate_z',
            obj: innerPivot,
            base: 0,
            speed: -1.15,
            amp: 1,
            phase: 0,
          },
          {
            rootGroup: group,
            type: 'float_y',
            obj: wheelRoot,
            base: 0.64,
            speed: 2.1,
            amp: 0.032,
            phase: 0,
          }
        );
        break;
      }

      case 'mecha_wings': {
        const packCore = new THREE.Mesh(sharedUnitGeos.boxUnit, secondaryMat);
        packCore.scale.set(0.28, 0.28, 0.14);
        packCore.position.set(0, 0.52, -0.22);
        group.add(packCore);

        const coreReactor = new THREE.Mesh(sharedUnitGeos.sphereUnit, glowMat);
        coreReactor.scale.setScalar(0.058);
        coreReactor.position.set(0, 0.53, -0.295);
        group.add(coreReactor);

        const bladeScales = [1.08, 0.9, 0.72];
        const bladeAngles = [0.54, 0.22, -0.1];
        const bladeOffsetsY = [0.08, 0.02, -0.04];

        for (const side of [-1, 1]) {
          const nozzle = new THREE.Mesh(sharedUnitGeos.coneSpike, primaryMat);
          nozzle.scale.set(0.055, 0.12, 0.055);
          nozzle.position.set(side * 0.095, 0.4, -0.25);
          nozzle.rotation.x = Math.PI + 0.32;
          group.add(nozzle);

          const thrusterFlame = new THREE.Mesh(sharedUnitGeos.coneSpike, glowMat);
          thrusterFlame.scale.set(0.036, 0.15, 0.036);
          thrusterFlame.position.set(side * 0.095, 0.31, -0.28);
          thrusterFlame.rotation.x = Math.PI + 0.32;
          group.add(thrusterFlame);

          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.13, 0.55, -0.24);
          const baseYaw = side > 0 ? Math.PI + 0.38 : -0.38;
          wingPivot.rotation.set(0.12, baseYaw, 0);
          group.add(wingPivot);

          const arm = new THREE.Mesh(sharedUnitGeos.boxUnit, primaryMat);
          arm.scale.set(0.22, 0.045, 0.035);
          arm.position.set(0.1, 0.04, 0);
          arm.rotation.z = 0.24;
          wingPivot.add(arm);

          for (let i = 0; i < 3; i++) {
            const blade = new THREE.Mesh(sharedUnitGeos.mechaWingBlade, glowMat);
            blade.scale.setScalar(bladeScales[i]);
            blade.position.set(0.08, bladeOffsetsY[i], -i * 0.015);
            blade.rotation.z = bladeAngles[i];
            wingPivot.add(blade);
          }

          animatedTargets.push({
            rootGroup: group,
            type: side < 0 ? 'wing_l' : 'wing_r',
            obj: wingPivot,
            base: baseYaw,
            speed: 3.8,
            amp: 0.12,
            phase: 0,
          });
        }
        break;
      }

      case 'nine_tails': {
        const waistBelt = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        waistBelt.scale.setScalar(0.24);
        waistBelt.rotation.x = Math.PI * 0.5;
        waistBelt.position.set(0, 0.34, -0.02);
        group.add(waistBelt);

        const tailCount = 9;
        for (let i = 0; i < tailCount; i++) {
          const norm = (i - (tailCount - 1) * 0.5) / 4; // -1 .. +1
          const tailPivot = new THREE.Group();
          tailPivot.position.set(norm * 0.11, 0.34 + (1 - Math.abs(norm)) * 0.04, -0.22);
          const baseRotZ = -norm * 1.15;
          const baseRotX = -0.72 - (1 - Math.abs(norm)) * 0.26;
          tailPivot.rotation.set(baseRotX, norm * 0.22, baseRotZ);
          group.add(tailPivot);

          const tailMesh = new THREE.Mesh(sharedUnitGeos.foxTailSegment, primaryMat);
          const lenScale = 1.08 - Math.abs(norm) * 0.14;
          tailMesh.scale.set(0.95, lenScale, 0.95);
          tailPivot.add(tailMesh);

          const tipGlow = new THREE.Mesh(sharedUnitGeos.coneSpike, glowMat);
          tipGlow.scale.set(0.05, 0.14, 0.05);
          tipGlow.position.set(0, 0.56 * lenScale, 0.16);
          tipGlow.rotation.x = 0.22;
          tailPivot.add(tipGlow);

          animatedTargets.push({
            rootGroup: group,
            type: 'tail_sway',
            obj: tailPivot,
            base: baseRotZ,
            speed: 2.8,
            amp: 0.085,
            phase: i * 0.55,
          });
        }
        break;
      }

      case 'phantom_cloak': {
        const cloakPivot = new THREE.Group();
        cloakPivot.position.set(0, 0.585, -0.21);
        cloakPivot.rotation.x = 0.38;
        group.add(cloakPivot);

        const capeMesh = new THREE.Mesh(sharedUnitGeos.phantomCapeGeo, primaryMat);
        capeMesh.castShadow = true;
        cloakPivot.add(capeMesh);

        const collar = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        collar.scale.setScalar(0.225);
        collar.position.set(0, 0.585, -0.01);
        collar.rotation.x = Math.PI * 0.52;
        group.add(collar);

        for (const side of [-1, 1]) {
          const wispPivot = new THREE.Group();
          wispPivot.position.set(side * 0.32, 0.58, -0.26);
          group.add(wispPivot);

          const wispCore = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
          wispCore.scale.set(0.042, 0.068, 0.042);
          wispPivot.add(wispCore);

          const wispTail = new THREE.Mesh(sharedUnitGeos.coneSpike, glowMat);
          wispTail.scale.set(0.028, 0.11, 0.028);
          wispTail.position.y = 0.07;
          wispPivot.add(wispTail);

          animatedTargets.push({
            rootGroup: group,
            type: 'float_y',
            obj: wispPivot,
            base: 0.58,
            speed: 2.9,
            amp: 0.055,
            phase: side * 1.2,
          });
        }

        animatedTargets.push({
          rootGroup: group,
          type: 'sway_x',
          obj: cloakPivot,
          base: 0.38,
          speed: 2.35,
          amp: 0.06,
          phase: 0,
        });
        break;
      }

      case 'seraph_six_wings': {
        const haloPivot = new THREE.Group();
        haloPivot.position.set(0, 0.64, -0.25);
        group.add(haloPivot);

        const haloRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        haloRing.scale.setScalar(0.24);
        haloPivot.add(haloRing);

        const haloCore = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        haloCore.scale.set(0.036, 0.056, 0.028);
        haloPivot.add(haloCore);

        animatedTargets.push({
          rootGroup: group,
          type: 'rotate_z',
          obj: haloPivot,
          base: 0,
          speed: 0.9,
          amp: 1,
          phase: 0,
        });

        const tiers = [
          { y: 0.63, z: -0.23, scale: 1.06, tiltX: 0.12, baseZ: 0.42, phase: 0, amp: 0.14 },
          { y: 0.51, z: -0.24, scale: 0.9, tiltX: 0.16, baseZ: 0.04, phase: 0.55, amp: 0.16 },
          { y: 0.39, z: -0.23, scale: 0.72, tiltX: 0.2, baseZ: -0.34, phase: 1.1, amp: 0.15 },
        ];
        const featherAngles = [0.34, 0.1, -0.14];
        const featherScales = [1.0, 0.86, 0.7];

        for (const side of [-1, 1]) {
          for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
            const tier = tiers[tIdx];
            const wingPivot = new THREE.Group();
            wingPivot.position.set(side * 0.11, tier.y, tier.z);
            const baseYaw = side > 0 ? Math.PI + 0.4 : -0.4;
            wingPivot.rotation.set(tier.tiltX, baseYaw, tier.baseZ);
            group.add(wingPivot);

            const spine = new THREE.Mesh(sharedUnitGeos.cylUnit, secondaryMat);
            spine.scale.set(0.016, 0.22 * tier.scale, 0.016);
            spine.rotation.z = -1.12;
            spine.position.set(0.08 * tier.scale, 0.03, 0);
            wingPivot.add(spine);

            for (let f = 0; f < 3; f++) {
              const fMat = f === 0 ? primaryMat : f === 2 ? glowMat : secondaryMat;
              const feather = new THREE.Mesh(sharedUnitGeos.wingFeatherUnit, fMat);
              feather.scale.setScalar(tier.scale * featherScales[f]);
              feather.position.set(0.05 * tier.scale, (1 - f) * 0.035, -f * 0.012);
              feather.rotation.z = featherAngles[f];
              feather.castShadow = true;
              wingPivot.add(feather);
            }

            animatedTargets.push({
              rootGroup: group,
              type: side < 0 ? 'wing_l' : 'wing_r',
              obj: wingPivot,
              base: baseYaw,
              speed: 3.1,
              amp: tier.amp,
              phase: tier.phase,
            });
          }
        }
        break;
      }

      case 'starlight_wings': {
        const starCore = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        starCore.scale.set(0.05, 0.075, 0.035);
        starCore.position.set(0, 0.56, -0.23);
        group.add(starCore);

        const starCrest = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        starCrest.scale.setScalar(0.14);
        starCrest.position.set(0, 0.56, -0.23);
        group.add(starCrest);

        const crystalMat = getCachedMat(
          item.glowColor,
          0.14,
          0.22,
          item.glowColor,
          1.95,
          0.84,
          THREE.DoubleSide
        );
        const bladeSpecs = [
          { scale: 1.12, ang: 0.58, y: 0.09 },
          { scale: 0.96, ang: 0.3, y: 0.04 },
          { scale: 0.82, ang: 0.02, y: -0.01 },
          { scale: 0.66, ang: -0.26, y: -0.06 },
        ];

        for (const side of [-1, 1]) {
          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.12, 0.54, -0.23);
          const baseYaw = side > 0 ? Math.PI + 0.42 : -0.42;
          wingPivot.rotation.set(0.14, baseYaw, 0);
          group.add(wingPivot);

          const hub = new THREE.Mesh(sharedUnitGeos.octaGem, primaryMat);
          hub.scale.set(0.05, 0.09, 0.04);
          hub.position.set(0.04, 0.02, 0);
          wingPivot.add(hub);

          for (let i = 0; i < bladeSpecs.length; i++) {
            const spec = bladeSpecs[i];
            const blade = new THREE.Mesh(
              sharedUnitGeos.wingPinionBlade,
              i === 0 ? primaryMat : crystalMat
            );
            blade.scale.setScalar(spec.scale);
            blade.position.set(0.06, spec.y, -i * 0.012);
            blade.rotation.z = spec.ang;
            wingPivot.add(blade);
          }

          const tipMote = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
          tipMote.scale.setScalar(0.036);
          tipMote.position.set(0.64, 0.36, 0.02);
          wingPivot.add(tipMote);

          animatedTargets.push({
            rootGroup: group,
            type: side < 0 ? 'wing_l' : 'wing_r',
            obj: wingPivot,
            base: baseYaw,
            speed: 3.5,
            amp: 0.15,
            phase: 0,
          });
        }
        break;
      }

      case 'dawn_wings': {
        const sunGem = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        sunGem.scale.set(0.05, 0.075, 0.032);
        sunGem.position.set(0, 0.56, -0.23);
        group.add(sunGem);

        const dawnArc = new THREE.Mesh(sharedUnitGeos.crescentArc, secondaryMat);
        dawnArc.position.set(0, 0.56, -0.24);
        dawnArc.rotation.z = Math.PI * 0.88;
        group.add(dawnArc);

        const featherSpecs = [
          { scale: 1.12, ang: 0.62, y: 0.1 },
          { scale: 0.96, ang: 0.36, y: 0.05 },
          { scale: 0.82, ang: 0.1, y: 0.0 },
          { scale: 0.68, ang: -0.16, y: -0.05 },
          { scale: 0.54, ang: -0.4, y: -0.09 },
        ];

        for (const side of [-1, 1]) {
          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.12, 0.54, -0.23);
          const baseYaw = side > 0 ? Math.PI + 0.42 : -0.42;
          wingPivot.rotation.set(0.14, baseYaw, 0);
          group.add(wingPivot);

          const spine = new THREE.Mesh(sharedUnitGeos.cylUnit, secondaryMat);
          spine.scale.set(0.019, 0.25, 0.019);
          spine.rotation.z = -1.06;
          spine.position.set(0.09, 0.04, 0);
          wingPivot.add(spine);

          for (let i = 0; i < featherSpecs.length; i++) {
            const spec = featherSpecs[i];
            const mat = i === 0 ? glowMat : i % 2 === 1 ? primaryMat : secondaryMat;
            const feather = new THREE.Mesh(sharedUnitGeos.wingFeatherUnit, mat);
            feather.scale.setScalar(spec.scale);
            feather.position.set(0.05, spec.y, -i * 0.012);
            feather.rotation.z = spec.ang;
            feather.castShadow = true;
            wingPivot.add(feather);
          }

          animatedTargets.push({
            rootGroup: group,
            type: side < 0 ? 'wing_l' : 'wing_r',
            obj: wingPivot,
            base: baseYaw,
            speed: 3.25,
            amp: 0.16,
            phase: 0,
          });
        }
        break;
      }

      case 'bloodmoon_wings': {
        const crestPivot = new THREE.Group();
        crestPivot.position.set(0, 0.58, -0.24);
        group.add(crestPivot);

        const bloodMoon = new THREE.Mesh(sharedUnitGeos.crescentArc, secondaryMat);
        bloodMoon.scale.setScalar(1.25);
        bloodMoon.rotation.z = Math.PI * 0.88;
        crestPivot.add(bloodMoon);

        const bloodGem = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        bloodGem.scale.set(0.04, 0.068, 0.032);
        crestPivot.add(bloodGem);

        const featherSpecs = [
          { scale: 1.15, ang: 0.66, y: 0.1 },
          { scale: 0.98, ang: 0.36, y: 0.04 },
          { scale: 0.84, ang: 0.06, y: -0.01 },
          { scale: 0.66, ang: -0.26, y: -0.06 },
        ];

        for (const side of [-1, 1]) {
          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.12, 0.54, -0.23);
          const baseYaw = side > 0 ? Math.PI + 0.44 : -0.44;
          wingPivot.rotation.set(0.16, baseYaw, 0);
          group.add(wingPivot);

          const boneStrut = new THREE.Mesh(sharedUnitGeos.cylUnit, secondaryMat);
          boneStrut.scale.set(0.02, 0.3, 0.02);
          boneStrut.rotation.z = -1.04;
          boneStrut.position.set(0.12, 0.07, 0.01);
          wingPivot.add(boneStrut);

          const spur = new THREE.Mesh(sharedUnitGeos.coneSpike, secondaryMat);
          spur.scale.set(0.028, 0.11, 0.028);
          spur.position.set(0.24, 0.17, 0.01);
          spur.rotation.z = -0.35;
          wingPivot.add(spur);

          for (let i = 0; i < featherSpecs.length; i++) {
            const spec = featherSpecs[i];
            const feather = new THREE.Mesh(
              i === 0 ? sharedUnitGeos.wingPinionBlade : sharedUnitGeos.wingFeatherUnit,
              i === 0 ? glowMat : i === 2 ? secondaryMat : primaryMat
            );
            feather.scale.setScalar(spec.scale);
            feather.position.set(0.05, spec.y, -i * 0.012);
            feather.rotation.z = spec.ang;
            feather.castShadow = true;
            wingPivot.add(feather);
          }

          animatedTargets.push({
            rootGroup: group,
            type: side < 0 ? 'wing_l' : 'wing_r',
            obj: wingPivot,
            base: baseYaw,
            speed: 3.35,
            amp: 0.16,
            phase: 0,
          });
        }
        break;
      }

      case 'thunder_wings': {
        const drumRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        drumRing.scale.setScalar(0.26);
        drumRing.position.set(0, 0.59, -0.25);
        group.add(drumRing);

        for (let d = 0; d < 4; d++) {
          const ang = (d / 4) * Math.PI * 2 + Math.PI * 0.25;
          const bead = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
          bead.scale.setScalar(0.036);
          bead.position.set(Math.cos(ang) * 0.26, 0.59 + Math.sin(ang) * 0.26, -0.25);
          group.add(bead);
        }

        const arcSpecs = [
          { scale: 1.14, ang: 0.68, y: 0.1 },
          { scale: 0.96, ang: 0.34, y: 0.04 },
          { scale: 0.82, ang: 0.02, y: -0.02 },
          { scale: 0.68, ang: -0.3, y: -0.07 },
        ];

        for (const side of [-1, 1]) {
          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.13, 0.55, -0.24);
          const baseYaw = side > 0 ? Math.PI + 0.4 : -0.4;
          wingPivot.rotation.set(0.12, baseYaw, 0);
          group.add(wingPivot);

          const pylon = new THREE.Mesh(sharedUnitGeos.boxUnit, primaryMat);
          pylon.scale.set(0.22, 0.048, 0.04);
          pylon.position.set(0.09, 0.04, 0);
          pylon.rotation.z = 0.28;
          wingPivot.add(pylon);

          for (let i = 0; i < arcSpecs.length; i++) {
            const spec = arcSpecs[i];
            const arc = new THREE.Mesh(
              sharedUnitGeos.wingPinionBlade,
              i % 2 === 0 ? glowMat : secondaryMat
            );
            arc.scale.set(spec.scale, spec.scale * 0.86, 1);
            arc.position.set(0.07, spec.y, -i * 0.012);
            arc.rotation.z = spec.ang;
            wingPivot.add(arc);
          }

          animatedTargets.push({
            rootGroup: group,
            type: side < 0 ? 'wing_l' : 'wing_r',
            obj: wingPivot,
            base: baseYaw,
            speed: 4.1,
            amp: 0.13,
            phase: 0,
          });
        }
        break;
      }

      case 'nether_wings': {
        const membraneMat = getCachedMat(
          item.glowColor,
          0.18,
          0.1,
          item.glowColor,
          1.85,
          0.78,
          THREE.DoubleSide
        );

        const spineGem = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        spineGem.scale.set(0.045, 0.08, 0.036);
        spineGem.position.set(0, 0.54, -0.23);
        group.add(spineGem);

        const ribSpecs = [
          { scale: 1.12, ang: 0.62, y: 0.09 },
          { scale: 0.94, ang: 0.3, y: 0.04 },
          { scale: 0.78, ang: 0.0, y: -0.01 },
          { scale: 0.62, ang: -0.32, y: -0.06 },
        ];

        for (const side of [-1, 1]) {
          const wingPivot = new THREE.Group();
          wingPivot.position.set(side * 0.12, 0.53, -0.23);
          const baseYaw = side > 0 ? Math.PI + 0.44 : -0.44;
          wingPivot.rotation.set(0.16, baseYaw, 0);
          group.add(wingPivot);

          const ribBone = new THREE.Mesh(sharedUnitGeos.cylUnit, primaryMat);
          ribBone.scale.set(0.018, 0.28, 0.018);
          ribBone.rotation.z = -1.08;
          ribBone.position.set(0.11, 0.05, 0.01);
          wingPivot.add(ribBone);

          const claw = new THREE.Mesh(sharedUnitGeos.coneSpike, secondaryMat);
          claw.scale.set(0.026, 0.11, 0.026);
          claw.position.set(0.22, 0.15, 0.01);
          claw.rotation.z = -0.3;
          wingPivot.add(claw);

          for (let i = 0; i < ribSpecs.length; i++) {
            const spec = ribSpecs[i];
            const membrane = new THREE.Mesh(
              sharedUnitGeos.wingPinionBlade,
              i === 0 ? primaryMat : membraneMat
            );
            membrane.scale.setScalar(spec.scale);
            membrane.position.set(0.05, spec.y, -i * 0.012);
            membrane.rotation.z = spec.ang;
            wingPivot.add(membrane);
          }

          const wispPivot = new THREE.Group();
          wispPivot.position.set(side * 0.38, 0.42, -0.34);
          group.add(wispPivot);

          const wispOrb = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
          wispOrb.scale.set(0.036, 0.058, 0.036);
          wispPivot.add(wispOrb);

          animatedTargets.push(
            {
              rootGroup: group,
              type: side < 0 ? 'wing_l' : 'wing_r',
              obj: wingPivot,
              base: baseYaw,
              speed: 3.3,
              amp: 0.15,
              phase: 0,
            },
            {
              rootGroup: group,
              type: 'float_y',
              obj: wispPivot,
              base: 0.42,
              speed: 3.1,
              amp: 0.045,
              phase: side * 1.1,
            }
          );
        }
        break;
      }
    }

    return group;
  }

  function setHeadgear(id: HeadgearCosmeticId | null): void {
    activeHeadgearId = id && HEADGEAR_COSMETIC_MAP[id] ? id : null;
    for (const [key, grp] of builtHeadgearCache.entries()) {
      grp.visible = key === activeHeadgearId;
    }
    if (!activeHeadgearId) return;

    let target = builtHeadgearCache.get(activeHeadgearId);
    if (!target) {
      target = buildHeadgearGroup(HEADGEAR_COSMETIC_MAP[activeHeadgearId]);
      builtHeadgearCache.set(activeHeadgearId, target);
      headgearRoot.add(target);
    }
    target.visible = true;
  }

  function setBackAccessory(id: BackCosmeticId | null): void {
    activeBackId = id && BACK_COSMETIC_MAP[id] ? id : null;
    for (const [key, grp] of builtBackCache.entries()) {
      grp.visible = key === activeBackId;
    }
    if (!activeBackId) return;

    let target = builtBackCache.get(activeBackId);
    if (!target) {
      target = buildBackGroup(BACK_COSMETIC_MAP[activeBackId]);
      builtBackCache.set(activeBackId, target);
      backRoot.add(target);
    }
    target.visible = true;
  }

  function animate(elapsed: number): void {
    for (let i = 0; i < animatedTargets.length; i++) {
      const t = animatedTargets[i];
      if (!t.rootGroup.visible) continue;
      switch (t.type) {
        case 'rotate_y':
          t.obj.rotation.y = t.base + elapsed * t.speed;
          break;
        case 'rotate_z':
          t.obj.rotation.z = t.base + elapsed * t.speed;
          break;
        case 'sway_x':
        case 'scarf_sway':
          t.obj.rotation.x = t.base + Math.sin(elapsed * t.speed + t.phase) * t.amp;
          break;
        case 'banner_flutter':
          t.obj.rotation.y = t.base + Math.sin(elapsed * t.speed + t.phase) * t.amp;
          break;
        case 'wing_l':
          t.obj.rotation.y = t.base + Math.sin(elapsed * t.speed + t.phase) * t.amp;
          break;
        case 'wing_r':
          t.obj.rotation.y = t.base - Math.sin(elapsed * t.speed + t.phase) * t.amp;
          break;
        case 'float_y':
          t.obj.position.y = t.base + Math.sin(elapsed * t.speed + t.phase) * t.amp;
          break;
        case 'tail_sway':
          t.obj.rotation.z = t.base + Math.sin(elapsed * t.speed + t.phase) * t.amp;
          break;
      }
    }
  }

  function dispose(): void {
    headSocket.remove(headgearRoot);
    backSocket.remove(backRoot);
    builtHeadgearCache.clear();
    builtBackCache.clear();
    materialCache.clear();
    animatedTargets.length = 0;
    for (let i = 0; i < trackedGeometries.length; i++) {
      trackedGeometries[i].dispose();
    }
    trackedGeometries.length = 0;
    for (let i = 0; i < trackedMaterials.length; i++) {
      trackedMaterials[i].dispose();
    }
    trackedMaterials.length = 0;
  }

  return {
    setHeadgear,
    setBackAccessory,
    animate,
    dispose,
  };
}
