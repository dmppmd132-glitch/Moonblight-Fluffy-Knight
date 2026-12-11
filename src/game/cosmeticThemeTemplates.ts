import * as THREE from 'three';
import type { BackCosmeticItem, HeadgearCosmeticItem } from './cosmeticCatalog';

export interface CosmeticTemplateBuilderContext {
  group: THREE.Group;
  primaryMat: THREE.MeshStandardMaterial;
  secondaryMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshStandardMaterial;
  getCachedMat: (
    color: number,
    roughness: number,
    metalness: number,
    emissive?: number,
    emissiveIntensity?: number,
    opacity?: number,
    side?: THREE.Side
  ) => THREE.MeshStandardMaterial;
  sharedUnitGeos: {
    torusThin: THREE.BufferGeometry;
    octaGem: THREE.BufferGeometry;
    coneSpike: THREE.BufferGeometry;
    boxUnit: THREE.BufferGeometry;
    cylUnit: THREE.BufferGeometry;
    browBand: THREE.BufferGeometry;
    crescentArc: THREE.BufferGeometry;
    wingFeatherUnit: THREE.BufferGeometry;
    wingPinionBlade: THREE.BufferGeometry;
  };
  trackGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  animatedTargets: Array<{
    rootGroup: THREE.Group;
    type:
      | 'rotate_y'
      | 'rotate_z'
      | 'sway_x'
      | 'wing_l'
      | 'wing_r'
      | 'float_y'
      | 'tail_sway'
      | 'scarf_sway'
      | 'banner_flutter';
    obj: THREE.Object3D;
    base: number;
    speed: number;
    amp: number;
    phase: number;
  }>;
}

export function buildThemeHeadgearTemplate(
  item: HeadgearCosmeticItem,
  ctx: CosmeticTemplateBuilderContext
): boolean {
  const { group, primaryMat, secondaryMat, glowMat, getCachedMat, sharedUnitGeos, trackGeo, animatedTargets } = ctx;

  switch (item.template) {
    case 'oni_dragon_horns': {
      const band = new THREE.Mesh(sharedUnitGeos.browBand, secondaryMat);
      band.position.set(0, 0.145, 0.01);
      group.add(band);

      const coreGem = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
      coreGem.scale.set(0.036, 0.058, 0.028);
      coreGem.position.set(0, 0.165, 0.425);
      group.add(coreGem);

      for (const side of [-1, 1]) {
        const lowerHorn = new THREE.Mesh(sharedUnitGeos.coneSpike, primaryMat);
        lowerHorn.scale.set(0.054, 0.24, 0.054);
        lowerHorn.position.set(side * 0.22, 0.26, 0.14);
        lowerHorn.rotation.set(0.24, 0, side * -0.42);
        group.add(lowerHorn);

        const upperTip = new THREE.Mesh(sharedUnitGeos.coneSpike, glowMat);
        upperTip.scale.set(0.036, 0.22, 0.036);
        upperTip.position.set(side * 0.31, 0.42, 0.17);
        upperTip.rotation.set(0.32, 0, side * -0.18);
        group.add(upperTip);

        const ridgeRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
        ridgeRing.scale.setScalar(0.068);
        ridgeRing.position.set(side * 0.26, 0.33, 0.155);
        ridgeRing.rotation.set(Math.PI * 0.5, side * 0.2, 0);
        group.add(ridgeRing);
      }
      return true;
    }

    case 'astral_crown_halo': {
      const crownRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      crownRing.scale.setScalar(0.25);
      crownRing.rotation.x = Math.PI * 0.5 - 0.14;
      crownRing.position.set(0, 0.31, 0.02);
      group.add(crownRing);

      const verticalHalo = new THREE.Group();
      verticalHalo.position.set(0, 0.34, -0.11);
      group.add(verticalHalo);

      const outerHalo = new THREE.Mesh(sharedUnitGeos.torusThin, glowMat);
      outerHalo.scale.setScalar(0.28);
      verticalHalo.add(outerHalo);

      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const ray = new THREE.Mesh(sharedUnitGeos.coneSpike, secondaryMat);
        ray.scale.set(0.022, 0.11, 0.022);
        ray.position.set(Math.cos(ang) * 0.32, Math.sin(ang) * 0.32, 0);
        ray.rotation.z = ang - Math.PI * 0.5;
        verticalHalo.add(ray);
      }

      animatedTargets.push({
        rootGroup: group,
        type: 'rotate_z',
        obj: verticalHalo,
        base: 0,
        speed: 0.75,
        amp: 1,
        phase: 0,
      });
      return true;
    }

    case 'reaper_ghost_hood': {
      const hoodMat = getCachedMat(item.primaryColor, 0.65, 0.2, item.glowColor, 0.18, 0.94, THREE.DoubleSide);
      const hood = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.455, 16, 12, 0, Math.PI * 2, 0.18, 1.48)),
        hoodMat
      );
      hood.position.set(0, 0.03, -0.02);
      hood.rotation.x = -0.22;
      group.add(hood);

      const rim = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      rim.scale.setScalar(0.42);
      rim.position.set(0, 0.06, 0.21);
      rim.rotation.x = 0.25;
      group.add(rim);

      for (const side of [-1, 1]) {
        const wisp = new THREE.Group();
        wisp.position.set(side * 0.27, 0.34, 0.12);
        group.add(wisp);
        const flame = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        flame.scale.set(0.038, 0.075, 0.038);
        wisp.add(flame);
        animatedTargets.push({
          rootGroup: group,
          type: 'float_y',
          obj: wisp,
          base: 0.34,
          speed: 3.4,
          amp: 0.035,
          phase: side * 0.9,
        });
      }
      return true;
    }

    case 'cyber_visor_ears': {
      const frame = new THREE.Mesh(sharedUnitGeos.browBand, primaryMat);
      frame.position.set(0, 0.14, 0.01);
      group.add(frame);

      const neonVisorMat = getCachedMat(item.glowColor, 0.1, 0.25, item.glowColor, 1.75, 0.78, THREE.DoubleSide);
      const visor = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.44, 0.445, 0.115, 20, 1, true, -0.64, 1.28)),
        neonVisorMat
      );
      visor.position.set(0, 0.075, 0.01);
      group.add(visor);

      for (const side of [-1, 1]) {
        const earRing = new THREE.Mesh(sharedUnitGeos.torusThin, glowMat);
        earRing.scale.setScalar(0.11);
        earRing.position.set(side * 0.24, 0.38, 0.04);
        earRing.rotation.y = side * 0.35;
        group.add(earRing);

        const antenna = new THREE.Mesh(sharedUnitGeos.cylUnit, secondaryMat);
        antenna.scale.set(0.014, 0.22, 0.014);
        antenna.position.set(side * 0.43, 0.22, -0.02);
        antenna.rotation.z = side * -0.18;
        group.add(antenna);
      }
      return true;
    }

    case 'obsidian_eclipsesun_crown': {
      const band = new THREE.Mesh(sharedUnitGeos.browBand, primaryMat);
      band.position.set(0, 0.145, 0.01);
      group.add(band);

      const goldRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      goldRing.scale.setScalar(0.24);
      goldRing.rotation.x = Math.PI * 0.5 - 0.12;
      goldRing.position.set(0, 0.28, 0.01);
      group.add(goldRing);

      const sunDisc = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
      sunDisc.scale.set(0.052, 0.078, 0.03);
      sunDisc.position.set(0, 0.26, 0.415);
      group.add(sunDisc);

      const crownHalo = new THREE.Group();
      crownHalo.position.set(0, 0.34, -0.09);
      group.add(crownHalo);

      const innerSunRing = new THREE.Mesh(sharedUnitGeos.torusThin, glowMat);
      innerSunRing.scale.setScalar(0.23);
      crownHalo.add(innerSunRing);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const ray = new THREE.Mesh(sharedUnitGeos.coneSpike, i % 2 === 0 ? glowMat : secondaryMat);
        ray.scale.set(0.022, 0.11, 0.022);
        ray.position.set(Math.cos(ang) * 0.27, Math.sin(ang) * 0.27, 0);
        ray.rotation.z = ang - Math.PI * 0.5;
        crownHalo.add(ray);
      }

      animatedTargets.push({
        rootGroup: group,
        type: 'rotate_z',
        obj: crownHalo,
        base: 0,
        speed: 0.9,
        amp: 1,
        phase: 0,
      });
      return true;
    }

    default:
      return false;
  }
}

export function buildThemeBackTemplate(
  item: BackCosmeticItem,
  ctx: CosmeticTemplateBuilderContext
): boolean {
  const { group, primaryMat, secondaryMat, glowMat, getCachedMat, sharedUnitGeos, trackGeo, animatedTargets } = ctx;

  switch (item.template) {
    case 'dragonbone_six_wings': {
      const ring = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      ring.scale.setScalar(0.28);
      ring.position.set(0, 0.58, -0.24);
      group.add(ring);

      const tierSpecs = [
        { y: 0.68, scale: 1.26, ang: 0.65, speed: 3.1 },
        { y: 0.54, scale: 1.05, ang: 0.28, speed: 3.35 },
        { y: 0.41, scale: 0.84, ang: -0.14, speed: 3.6 },
      ];

      for (const side of [-1, 1]) {
        const wingPivot = new THREE.Group();
        wingPivot.position.set(side * 0.13, 0.54, -0.23);
        const baseYaw = side > 0 ? Math.PI + 0.4 : -0.4;
        wingPivot.rotation.set(0.15, baseYaw, 0);
        group.add(wingPivot);

        for (let t = 0; t < tierSpecs.length; t++) {
          const spec = tierSpecs[t];
          const bone = new THREE.Mesh(sharedUnitGeos.cylUnit, primaryMat);
          bone.scale.set(0.024, 0.38 * spec.scale, 0.024);
          bone.rotation.z = -1.12 + t * 0.22;
          bone.position.set(0.16, spec.y - 0.54, -t * 0.018);
          wingPivot.add(bone);

          const pinion = new THREE.Mesh(
            sharedUnitGeos.wingPinionBlade,
            t === 0 ? glowMat : secondaryMat
          );
          pinion.scale.setScalar(spec.scale);
          pinion.position.set(0.08, spec.y - 0.54, -t * 0.022);
          pinion.rotation.z = spec.ang;
          pinion.castShadow = true;
          wingPivot.add(pinion);

          const claw = new THREE.Mesh(sharedUnitGeos.coneSpike, glowMat);
          claw.scale.set(0.028, 0.13, 0.028);
          claw.position.set(0.32 * spec.scale, spec.y - 0.46, -t * 0.018);
          claw.rotation.z = -0.35;
          wingPivot.add(claw);
        }

        animatedTargets.push({
          rootGroup: group,
          type: side < 0 ? 'wing_l' : 'wing_r',
          obj: wingPivot,
          base: baseYaw,
          speed: 3.25,
          amp: 0.17,
          phase: 0,
        });
      }
      return true;
    }

    case 'seraph_halo_wings': {
      const haloPivot = new THREE.Group();
      haloPivot.position.set(0, 0.64, -0.31);
      group.add(haloPivot);

      const outerHalo = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      outerHalo.scale.setScalar(0.5);
      haloPivot.add(outerHalo);

      const innerHalo = new THREE.Mesh(sharedUnitGeos.torusThin, glowMat);
      innerHalo.scale.setScalar(0.34);
      haloPivot.add(innerHalo);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const star = new THREE.Mesh(sharedUnitGeos.octaGem, i % 2 === 0 ? glowMat : secondaryMat);
        star.scale.setScalar(0.04);
        star.position.set(Math.cos(ang) * 0.5, Math.sin(ang) * 0.5, 0);
        haloPivot.add(star);
      }

      animatedTargets.push({
        rootGroup: group,
        type: 'rotate_z',
        obj: haloPivot,
        base: 0,
        speed: 0.6,
        amp: 1,
        phase: 0,
      });

      const featherSpecs = [
        { y: 0.14, scale: 1.24, ang: 0.62 },
        { y: 0.04, scale: 1.06, ang: 0.34 },
        { y: -0.05, scale: 0.88, ang: 0.04 },
        { y: -0.14, scale: 0.7, ang: -0.26 },
      ];
      for (const side of [-1, 1]) {
        const wingPivot = new THREE.Group();
        wingPivot.position.set(side * 0.13, 0.56, -0.23);
        const baseYaw = side > 0 ? Math.PI + 0.42 : -0.42;
        wingPivot.rotation.set(0.12, baseYaw, 0);
        group.add(wingPivot);

        for (let i = 0; i < featherSpecs.length; i++) {
          const spec = featherSpecs[i];
          const feather = new THREE.Mesh(
            sharedUnitGeos.wingFeatherUnit,
            i === 0 ? glowMat : i === 2 ? secondaryMat : primaryMat
          );
          feather.scale.setScalar(spec.scale);
          feather.position.set(0.05, spec.y, -i * 0.014);
          feather.rotation.z = spec.ang;
          feather.castShadow = true;
          wingPivot.add(feather);
        }

        animatedTargets.push({
          rootGroup: group,
          type: side < 0 ? 'wing_l' : 'wing_r',
          obj: wingPivot,
          base: baseYaw,
          speed: 3.1,
          amp: 0.14,
          phase: 0,
        });
      }
      return true;
    }

    case 'abyssal_moon_disc': {
      const wheelRoot = new THREE.Group();
      wheelRoot.position.set(0, 0.63, -0.34);
      group.add(wheelRoot);

      const outerPivot = new THREE.Group();
      const innerPivot = new THREE.Group();
      wheelRoot.add(outerPivot);
      wheelRoot.add(innerPivot);

      const darkRing = new THREE.Mesh(sharedUnitGeos.torusThin, primaryMat);
      darkRing.scale.setScalar(0.54);
      outerPivot.add(darkRing);

      const crescent = new THREE.Mesh(sharedUnitGeos.crescentArc, glowMat);
      crescent.scale.setScalar(2.6);
      crescent.rotation.z = Math.PI * 0.85;
      innerPivot.add(crescent);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const crystal = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        crystal.scale.set(0.042, 0.072, 0.042);
        crystal.position.set(Math.cos(ang) * 0.54, Math.sin(ang) * 0.54, 0);
        crystal.rotation.z = ang;
        outerPivot.add(crystal);
      }

      animatedTargets.push(
        { rootGroup: group, type: 'rotate_z', obj: outerPivot, base: 0, speed: 0.72, amp: 1, phase: 0 },
        { rootGroup: group, type: 'rotate_z', obj: innerPivot, base: 0, speed: -1.1, amp: 1, phase: 0 },
        { rootGroup: group, type: 'float_y', obj: wheelRoot, base: 0.63, speed: 2.2, amp: 0.036, phase: 0 }
      );
      return true;
    }

    case 'cyber_energy_wings': {
      const bladeMat = getCachedMat(item.glowColor, 0.12, 0.2, item.glowColor, 2.2, 0.82, THREE.DoubleSide);
      const hub = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
      hub.scale.set(0.075, 0.11, 0.055);
      hub.position.set(0, 0.55, -0.25);
      group.add(hub);

      const bladeSpecs = [
        { y: 0.14, x: 0.22, len: 0.48, ang: 0.56 },
        { y: 0.02, x: 0.28, len: 0.54, ang: 0.22 },
        { y: -0.1, x: 0.22, len: 0.42, ang: -0.14 },
      ];
      for (const side of [-1, 1]) {
        const wingPivot = new THREE.Group();
        wingPivot.position.set(side * 0.14, 0.55, -0.24);
        const baseYaw = side > 0 ? Math.PI + 0.36 : -0.36;
        wingPivot.rotation.set(0.1, baseYaw, 0);
        group.add(wingPivot);

        for (let i = 0; i < bladeSpecs.length; i++) {
          const spec = bladeSpecs[i];
          const strut = new THREE.Mesh(sharedUnitGeos.boxUnit, primaryMat);
          strut.scale.set(0.12, 0.035, 0.03);
          strut.position.set(0.08, spec.y, 0);
          strut.rotation.z = spec.ang;
          wingPivot.add(strut);

          const holoBlade = new THREE.Mesh(sharedUnitGeos.boxUnit, bladeMat);
          holoBlade.scale.set(spec.len, 0.078, 0.016);
          holoBlade.position.set(spec.x, spec.y + 0.05, -i * 0.014);
          holoBlade.rotation.z = spec.ang;
          wingPivot.add(holoBlade);
        }

        animatedTargets.push({
          rootGroup: group,
          type: side < 0 ? 'wing_l' : 'wing_r',
          obj: wingPivot,
          base: baseYaw,
          speed: 3.9,
          amp: 0.12,
          phase: 0,
        });
      }
      return true;
    }

    case 'eclipsesun_golden_wheel': {
      const wheelRoot = new THREE.Group();
      wheelRoot.position.set(0, 0.64, -0.35);
      group.add(wheelRoot);

      const outerPivot = new THREE.Group();
      const innerPivot = new THREE.Group();
      wheelRoot.add(outerPivot);
      wheelRoot.add(innerPivot);

      const obsidianRing = new THREE.Mesh(sharedUnitGeos.torusThin, primaryMat);
      obsidianRing.scale.setScalar(0.58);
      outerPivot.add(obsidianRing);

      const goldRing = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      goldRing.scale.setScalar(0.42);
      innerPivot.add(goldRing);

      const solarCore = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
      solarCore.scale.set(0.085, 0.12, 0.045);
      wheelRoot.add(solarCore);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const wedge = new THREE.Mesh(sharedUnitGeos.coneSpike, i % 2 === 0 ? glowMat : secondaryMat);
        wedge.scale.set(0.032, 0.17, 0.026);
        wedge.position.set(Math.cos(ang) * 0.61, Math.sin(ang) * 0.61, 0);
        wedge.rotation.z = ang - Math.PI * 0.5;
        outerPivot.add(wedge);

        const innerSpike = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
        innerSpike.scale.set(0.026, 0.05, 0.024);
        innerSpike.position.set(Math.cos(ang) * 0.42, Math.sin(ang) * 0.42, 0.02);
        innerPivot.add(innerSpike);
      }

      animatedTargets.push(
        { rootGroup: group, type: 'rotate_z', obj: outerPivot, base: 0, speed: 0.68, amp: 1, phase: 0 },
        { rootGroup: group, type: 'rotate_z', obj: innerPivot, base: 0, speed: -1.15, amp: 1, phase: 0 },
        { rootGroup: group, type: 'float_y', obj: wheelRoot, base: 0.64, speed: 2.3, amp: 0.034, phase: 0 }
      );
      return true;
    }

    case 'traveler_cloak': {
      const clothMat = getCachedMat(item.primaryColor, 0.78, 0.12, item.glowColor, 0.08, 0.96, THREE.DoubleSide);
      const collar = new THREE.Mesh(sharedUnitGeos.boxUnit, secondaryMat);
      collar.scale.set(0.56, 0.1, 0.16);
      collar.position.set(0, 0.69, -0.14);
      group.add(collar);

      const clasp = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
      clasp.scale.set(0.045, 0.045, 0.035);
      clasp.position.set(0, 0.68, -0.22);
      group.add(clasp);

      const capePivot = new THREE.Group();
      capePivot.position.set(0, 0.68, -0.21);
      capePivot.rotation.x = 0.2;
      group.add(capePivot);

      const mainDrape = new THREE.Mesh(sharedUnitGeos.boxUnit, clothMat);
      mainDrape.scale.set(0.62, 0.88, 0.035);
      mainDrape.position.set(0, -0.44, -0.02);
      mainDrape.castShadow = true;
      capePivot.add(mainDrape);

      const trimStripe = new THREE.Mesh(sharedUnitGeos.boxUnit, secondaryMat);
      trimStripe.scale.set(0.56, 0.06, 0.04);
      trimStripe.position.set(0, -0.84, -0.02);
      capePivot.add(trimStripe);

      animatedTargets.push({
        rootGroup: group,
        type: 'sway_x',
        obj: capePivot,
        base: 0.2,
        speed: 2.6,
        amp: 0.08,
        phase: 0.4,
      });
      return true;
    }

    case 'assassin_cloak': {
      const cloakMat = getCachedMat(item.primaryColor, 0.72, 0.22, item.secondaryColor, 0.18, 0.95, THREE.DoubleSide);
      const cowl = new THREE.Mesh(sharedUnitGeos.torusThin, secondaryMat);
      cowl.scale.setScalar(0.28);
      cowl.rotation.x = Math.PI * 0.48;
      cowl.position.set(0, 0.73, -0.04);
      group.add(cowl);

      const runeBrooch = new THREE.Mesh(sharedUnitGeos.octaGem, glowMat);
      runeBrooch.scale.set(0.042, 0.068, 0.032);
      runeBrooch.position.set(0, 0.68, -0.23);
      group.add(runeBrooch);

      for (const side of [-1, 1]) {
        const tailPivot = new THREE.Group();
        tailPivot.position.set(side * 0.13, 0.68, -0.21);
        tailPivot.rotation.set(0.22, side * 0.08, side * -0.1);
        group.add(tailPivot);

        const tailBlade = new THREE.Mesh(sharedUnitGeos.boxUnit, cloakMat);
        tailBlade.scale.set(0.26, 0.94, 0.032);
        tailBlade.position.set(side * 0.04, -0.46, -0.02);
        tailBlade.castShadow = true;
        tailPivot.add(tailBlade);

        const edgeGlow = new THREE.Mesh(sharedUnitGeos.boxUnit, glowMat);
        edgeGlow.scale.set(0.035, 0.86, 0.036);
        edgeGlow.position.set(side * 0.15, -0.46, -0.02);
        tailPivot.add(edgeGlow);

        animatedTargets.push({
          rootGroup: group,
          type: 'sway_x',
          obj: tailPivot,
          base: 0.22,
          speed: 3.4,
          amp: 0.11,
          phase: side > 0 ? 0.5 : 1.3,
        });
      }
      return true;
    }

    default:
      return false;
  }
}
