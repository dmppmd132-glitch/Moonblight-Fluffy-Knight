import type {
  BattlefieldLevelConfig,
  FrontlineStageConfig,
  FrontlineState,
  OutpostCaptureEvent,
  OutpostRuntimeState,
  Vec3Like,
} from './levelTypes';

export interface OutpostSystemOptions {
  /** 是否在初始化或重置時將所有據點預設為已壓制（例如 Boss Rush 模式） */
  initialCapturedAll?: boolean;
  /** 圈內尚有存活守衛時，基礎站圈壓制速度倍率（預設 0.35） */
  contestedCaptureScale?: number;
}

export interface OutpostUpdateInput {
  dt: number;
  playerPos: Vec3Like;
  /** 本幀總擊殺數（當未提供 killPositions 且玩家在未壓制據點圈內時套用加速） */
  killsCount?: number;
  /** 本幀擊殺敵人的世界座標清單（有提供時精確判定落在哪個據點半徑內） */
  killPositions?: readonly Vec3Like[];
  /** 各據點目前仍存活的守衛數量（用以判定爭奪減速） */
  activeGuardCounts?: Readonly<Record<string, number>>;
  /** 本幀已確認清光守衛波次的據點 ID 清單（會直接補滿壓制進度並完成壓制） */
  clearedOutpostIds?: readonly string[];
}

export interface OutpostUpdateResult {
  capturedEvents: readonly OutpostCaptureEvent[];
  activeOutpostId: string | null;
  activeProgress: number;
  capturedCount: number;
  totalCount: number;
  allCaptured: boolean;
}

export interface OutpostSystem {
  update: (input: OutpostUpdateInput) => OutpostUpdateResult;
  forceCapture: (outpostId: string) => OutpostCaptureEvent | null;
  getOutposts: () => readonly OutpostRuntimeState[];
  getOutpost: (outpostId: string) => OutpostRuntimeState | undefined;
  getUnlockedZones: () => readonly string[];
  isZoneUnlocked: (zoneId: string) => boolean;
  getSuppressedSpawns: () => readonly string[];
  isSpawnSuppressed: (spawnId: string) => boolean;
  getFrontlineProgress: () => number;
  getFrontlineState: () => Readonly<FrontlineState>;
  areAllOutpostsCaptured: () => boolean;
  reset: () => void;
}

export function createOutpostSystem(
  levelConfig: BattlefieldLevelConfig,
  options: OutpostSystemOptions = {}
): OutpostSystem {
  const initialCapturedAll = Boolean(options.initialCapturedAll);
  const contestedScale = Math.max(0, Math.min(1, options.contestedCaptureScale ?? 0.35));
  const maxFrontline = Math.max(1, levelConfig.maxFrontline ?? 100);

  const outposts: OutpostRuntimeState[] = levelConfig.outposts.map((cfg) => ({
    id: cfg.id,
    name: cfg.name,
    position: { x: cfg.position.x, y: cfg.position.y, z: cfg.position.z },
    captureRadius: cfg.captureRadius,
    triggerRadius: cfg.triggerRadius ?? cfg.captureRadius,
    initialOwner: cfg.initialOwner,
    owner: initialCapturedAll ? 'allied' : cfg.initialOwner,
    progress: initialCapturedAll || cfg.initialOwner === 'allied' ? 100 : 0,
    captured: initialCapturedAll || cfg.initialOwner === 'allied',
    locked: initialCapturedAll || cfg.initialOwner === 'allied',
    playerInside: false,
    baseCaptureRate: cfg.baseCaptureRate,
    killAccelerationMult: cfg.killAccelerationMult,
    killProgressBonus: cfg.killProgressBonus,
    effects: cfg.effects,
  }));

  const outpostById = new Map<string, OutpostRuntimeState>();
  for (let i = 0; i < outposts.length; i++) {
    outpostById.set(outposts[i].id, outposts[i]);
  }

  const stageById = new Map<string, FrontlineStageConfig>();
  const stageByTier = new Map<number, FrontlineStageConfig>();
  for (let i = 0; i < levelConfig.frontlineStages.length; i++) {
    const st = levelConfig.frontlineStages[i];
    stageById.set(st.id, st);
    stageByTier.set(st.tier, st);
  }

  const unlockedZoneSet = new Set<string>();
  const unlockedZonesCache: string[] = [];
  const suppressedReinforcementSet = new Set<string>();
  const suppressedReinforcementsCache: string[] = [];

  const frontlineState: FrontlineState = {
    currentId: levelConfig.initialFrontlineId,
    currentTier: 0,
    label: stageById.get(levelConfig.initialFrontlineId)?.label ?? '初始戰線',
    progress: 0,
    maxProgress: maxFrontline,
    capturedCount: 0,
    totalOutposts: outposts.length,
  };

  const capturedEventsBuffer: OutpostCaptureEvent[] = [];
  const updateResultCache: OutpostUpdateResult = {
    capturedEvents: capturedEventsBuffer,
    activeOutpostId: null,
    activeProgress: 0,
    capturedCount: 0,
    totalCount: outposts.length,
    allCaptured: false,
  };

  function syncSetCaches(): void {
    unlockedZonesCache.length = 0;
    unlockedZoneSet.forEach((zoneId) => unlockedZonesCache.push(zoneId));

    suppressedReinforcementsCache.length = 0;
    suppressedReinforcementSet.forEach((id) => suppressedReinforcementsCache.push(id));
  }

  function evaluateUnlockableZones(): string[] {
    const newlyUnlocked: string[] = [];
    for (let i = 0; i < levelConfig.unlockableZones.length; i++) {
      const zone = levelConfig.unlockableZones[i];
      if (unlockedZoneSet.has(zone.id)) continue;
      let allMet = true;
      for (let j = 0; j < zone.requiredOutpostIds.length; j++) {
        const req = outpostById.get(zone.requiredOutpostIds[j]);
        if (!req || !req.captured) {
          allMet = false;
          break;
        }
      }
      if (allMet) {
        unlockedZoneSet.add(zone.id);
        newlyUnlocked.push(zone.id);
      }
    }
    return newlyUnlocked;
  }

  function advanceFrontline(
    advanceAmount: number,
    targetId?: string,
    targetTier?: number
  ): void {
    let capturedCount = 0;
    for (let i = 0; i < outposts.length; i++) {
      if (outposts[i].captured) capturedCount += 1;
    }
    frontlineState.capturedCount = capturedCount;
    frontlineState.progress = Math.min(
      maxFrontline,
      Math.max(0, frontlineState.progress + Math.max(0, advanceAmount))
    );

    const requestedTier = targetTier ?? capturedCount;
    if (requestedTier > frontlineState.currentTier) {
      frontlineState.currentTier = requestedTier;
      const byTier = stageByTier.get(requestedTier);
      const byId = targetId ? stageById.get(targetId) : undefined;
      const chosen = byTier ?? byId;
      if (chosen) {
        frontlineState.currentId = chosen.id;
        frontlineState.label = chosen.label;
      } else if (targetId) {
        frontlineState.currentId = targetId;
      }
    } else if (targetId && capturedCount > 0) {
      const candidate = stageById.get(targetId);
      if (candidate && candidate.tier >= frontlineState.currentTier) {
        frontlineState.currentId = candidate.id;
        frontlineState.currentTier = candidate.tier;
        frontlineState.label = candidate.label;
      }
    }
  }

  function completeOutpostCapture(op: OutpostRuntimeState): OutpostCaptureEvent {
    op.progress = 100;
    op.captured = true;
    op.locked = true;
    op.owner = 'allied';

    for (let i = 0; i < op.effects.suppressSpawnIds.length; i++) {
      suppressedReinforcementSet.add(op.effects.suppressSpawnIds[i]);
    }
    for (let i = 0; i < op.effects.unlockZoneIds.length; i++) {
      unlockedZoneSet.add(op.effects.unlockZoneIds[i]);
    }

    const extraUnlocked = evaluateUnlockableZones();
    const unlockedZoneIds =
      extraUnlocked.length > 0
        ? [...op.effects.unlockZoneIds, ...extraUnlocked]
        : op.effects.unlockZoneIds;

    advanceFrontline(
      op.effects.frontlineAdvance,
      op.effects.advanceFrontlineTo,
      op.effects.frontlineTier
    );
    syncSetCaches();

    return {
      outpostId: op.id,
      outpostName: op.name,
      suppressSpawnIds: op.effects.suppressSpawnIds,
      unlockedZoneIds,
      frontlineAdvance: op.effects.frontlineAdvance,
      frontlineProgress: frontlineState.progress,
      advancedFrontlineTo: frontlineState.currentId,
      frontlineTier: frontlineState.currentTier,
      healAmount: op.effects.healAmount,
      awakeningGain: op.effects.awakeningGain,
    };
  }

  function forceCapture(outpostId: string): OutpostCaptureEvent | null {
    const op = outpostById.get(outpostId);
    if (!op || op.captured || op.locked) return null;
    return completeOutpostCapture(op);
  }

  function applyInitialState(): void {
    unlockedZoneSet.clear();
    suppressedReinforcementSet.clear();

    const initStage = stageById.get(levelConfig.initialFrontlineId) ?? levelConfig.frontlineStages[0];
    frontlineState.currentId = initStage?.id ?? levelConfig.initialFrontlineId;
    frontlineState.currentTier = initStage?.tier ?? 0;
    frontlineState.label = initStage?.label ?? '初始戰線';
    frontlineState.progress = 0;
    frontlineState.maxProgress = maxFrontline;
    frontlineState.capturedCount = 0;
    frontlineState.totalOutposts = outposts.length;

    for (let i = 0; i < outposts.length; i++) {
      const op = outposts[i];
      const startCaptured = initialCapturedAll || op.initialOwner === 'allied';
      op.owner = startCaptured ? 'allied' : op.initialOwner;
      op.progress = startCaptured ? 100 : 0;
      op.captured = startCaptured;
      op.locked = startCaptured;
      op.playerInside = false;
      if (startCaptured) {
        completeOutpostCapture(op);
      }
    }
    syncSetCaches();
  }

  function update(input: OutpostUpdateInput): OutpostUpdateResult {
    const dt = Math.max(0, input.dt);
    capturedEventsBuffer.length = 0;

    let activeOutpostId: string | null = null;
    let activeProgress = 0;
    let capturedCount = 0;

    for (let i = 0; i < outposts.length; i++) {
      const op = outposts[i];
      const dx = input.playerPos.x - op.position.x;
      const dz = input.playerPos.z - op.position.z;
      const inside = dx * dx + dz * dz <= op.captureRadius * op.captureRadius;
      op.playerInside = inside;

      if (inside) {
        activeOutpostId = op.id;
        activeProgress = op.progress;
      }

      if (op.captured || op.locked) {
        capturedCount += 1;
        continue;
      }

      let progressDelta = 0;
      const guardCount = input.activeGuardCounts?.[op.id] ?? 0;

      if (inside && dt > 0) {
        const rateScale = guardCount > 0 ? contestedScale : 1.0;
        progressDelta += op.baseCaptureRate * rateScale * dt;
      }

      if (input.killPositions && input.killPositions.length > 0) {
        const rSq = op.captureRadius * op.captureRadius;
        for (let k = 0; k < input.killPositions.length; k++) {
          const kp = input.killPositions[k];
          const kdx = kp.x - op.position.x;
          const kdz = kp.z - op.position.z;
          if (kdx * kdx + kdz * kdz <= rSq) {
            progressDelta += op.killProgressBonus * op.killAccelerationMult;
          }
        }
      } else if (inside && input.killsCount && input.killsCount > 0) {
        progressDelta += op.killProgressBonus * op.killAccelerationMult * input.killsCount;
      }

      let clearedByGuards = false;
      if (input.clearedOutpostIds) {
        for (let c = 0; c < input.clearedOutpostIds.length; c++) {
          if (input.clearedOutpostIds[c] === op.id) {
            clearedByGuards = true;
            break;
          }
        }
      }

      if (clearedByGuards) {
        op.progress = 100;
      } else if (progressDelta > 0) {
        op.progress = Math.min(100, op.progress + progressDelta);
      }

      if (inside) {
        activeProgress = op.progress;
      }

      if (op.progress >= 100) {
        const evt = completeOutpostCapture(op);
        capturedEventsBuffer.push(evt);
        capturedCount += 1;
        if (inside) {
          activeProgress = 100;
        }
      }
    }

    frontlineState.capturedCount = capturedCount;
    updateResultCache.activeOutpostId = activeOutpostId;
    updateResultCache.activeProgress = activeProgress;
    updateResultCache.capturedCount = capturedCount;
    updateResultCache.totalCount = outposts.length;
    updateResultCache.allCaptured = outposts.length > 0 && capturedCount >= outposts.length;

    return updateResultCache;
  }

  applyInitialState();

  return {
    update,
    forceCapture,
    getOutposts: () => outposts,
    getOutpost: (outpostId: string) => outpostById.get(outpostId),
    getUnlockedZones: () => unlockedZonesCache,
    isZoneUnlocked: (zoneId: string) => unlockedZoneSet.has(zoneId),
    getSuppressedSpawns: () => suppressedReinforcementsCache,
    isSpawnSuppressed: (spawnId: string) => suppressedReinforcementSet.has(spawnId),
    getFrontlineProgress: () => frontlineState.progress,
    getFrontlineState: () => frontlineState,
    areAllOutpostsCaptured: () =>
      outposts.length > 0 && frontlineState.capturedCount >= outposts.length,
    reset: applyInitialState,
  };
}
