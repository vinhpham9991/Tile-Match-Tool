import { DIFFICULTY_COMPLEXITY_WEIGHTS, DIFFICULTY_TRIPLES } from '../data/objectLibrary';
import type {
  AutoGenerateResult,
  DifficultyBand,
  EditorLayer,
  EditorTile,
  ExportLevelJson,
  LevelMetadata,
  PatternName,
  SolvabilityResult,
} from '../types/level-editor';

export interface Point {
  x: number;
  y: number;
}

interface TripleDef {
  index: number;
  category: string;
  tokenIds: string[];
}

interface BlockerRef {
  sourceTripleIndex: number;
  sourceTokenIndex: number;
}

const GRID_SIZE = 13;
const OVERLAP_EPSILON = 0.1;

const DIFFICULTY_MASK_RATIO: Record<DifficultyBand, number> = {
  A: 0.45,
  B: 0.6,
  C: 0.75,
  D: 0.9,
  E: 1,
};

const LAYER_DEPTH_BY_DIFFICULTY: Record<DifficultyBand, number> = {
  A: 3,
  B: 4,
  C: 5,
  D: 6,
  E: 7,
};

const CATEGORY_COLOR_SEED = [
  '#22c55e',
  '#f97316',
  '#14b8a6',
  '#eab308',
  '#ef4444',
  '#3b82f6',
  '#f59e0b',
  '#06b6d4',
  '#84cc16',
  '#8b5cf6',
  '#10b981',
  '#ec4899',
];

function mulberry32(seed: number) {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function weightedComplexity(rand: () => number, band: DifficultyBand): number {
  const weights = DIFFICULTY_COMPLEXITY_WEIGHTS[band];
  const roll = rand();
  let cumulative = 0;
  for (const entry of weights) {
    cumulative += entry.w;
    if (roll <= cumulative) return entry.c;
  }
  return 0;
}

function normalizePoints(points: Point[]): Point[] {
  const map = new Map<string, Point>();
  for (const p of points) {
    if (p.x < 0 || p.x >= GRID_SIZE || p.y < 0 || p.y >= GRID_SIZE) continue;
    map.set(`${p.x}:${p.y}`, p);
  }
  return Array.from(map.values());
}

export function getPatternMask(pattern: PatternName): Point[] {
  if (pattern === 'Custom') return [];
  const points: Point[] = [];
  const c = (GRID_SIZE - 1) / 2;
  const n = GRID_SIZE;

  if (pattern === 'Square') {
    for (let y = 2; y <= n - 3; y += 1) {
      for (let x = 2; x <= n - 3; x += 1) {
        points.push({ x, y });
      }
    }
    return normalizePoints(points);
  }

  if (pattern === 'Pyramid') {
    for (let y = 1; y <= n - 2; y += 1) {
      const half = Math.floor((y + 1) / 2);
      for (let x = c - half; x <= c + half; x += 1) {
        points.push({ x, y: n - 1 - y });
      }
    }
    return normalizePoints(points);
  }

  if (pattern === 'X-Shape') {
    for (let y = 1; y <= n - 2; y += 1) {
      for (let x = 1; x <= n - 2; x += 1) {
        if (Math.abs(x - y) <= 1 || Math.abs((x + y) - (n - 1)) <= 1) {
          points.push({ x, y });
        }
      }
    }
    return normalizePoints(points);
  }

  if (pattern === 'Heart') {
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const nx = (x - c) / c;
        const ny = ((n - 1 - y) - c) / c;
        const v = (nx * nx + ny * ny - 0.72) ** 3 - nx * nx * ny * ny * ny;
        if (v <= 0.01) points.push({ x, y });
      }
    }
    return normalizePoints(points);
  }

  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const leftWing = ((x - 3.2) ** 2) / 6 + ((y - 4.6) ** 2) / 11 <= 1;
      const rightWing = ((x - 8.8) ** 2) / 6 + ((y - 4.6) ** 2) / 11 <= 1;
      const body = Math.abs(x - c) <= 1 && y >= 3 && y <= 10;
      const lower = ((x - c) ** 2) / 14 + ((y - 9.2) ** 2) / 6 <= 1;
      if (leftWing || rightWing || body || lower) points.push({ x, y });
    }
  }
  return normalizePoints(points);
}

export function getPatternMaskForDifficulty(pattern: PatternName, difficulty: DifficultyBand): Point[] {
  const base = getPatternMask(pattern);
  const ratio = DIFFICULTY_MASK_RATIO[difficulty] ?? 1;
  if (ratio >= 0.999) return base;

  const pointSet = new Set(base.map((p) => `${p.x}:${p.y}`));
  const boundary: Point[] = [];
  const interior: Point[] = [];

  for (const p of base) {
    const neighbors = [
      `${p.x + 1}:${p.y}`,
      `${p.x - 1}:${p.y}`,
      `${p.x}:${p.y + 1}`,
      `${p.x}:${p.y - 1}`,
    ];
    const isBoundary = neighbors.some((key) => !pointSet.has(key));
    if (isBoundary) boundary.push(p);
    else interior.push(p);
  }

  const targetCount = Math.max(boundary.length + 3, Math.round(base.length * ratio));
  if (targetCount >= base.length) return base;

  const cx = (GRID_SIZE - 1) / 2;
  const cy = (GRID_SIZE - 1) / 2;
  const scoredInterior = interior
    .map((p) => ({
      p,
      score: Math.abs(p.x - cx) + Math.abs(p.y - cy),
    }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.p);

  const keep = [...boundary];
  for (const p of scoredInterior) {
    if (keep.length >= targetCount) break;
    keep.push(p);
  }

  return normalizePoints(keep);
}

function pickRandomPoint(mask: Point[], rand: () => number): Point {
  return mask[Math.floor(rand() * mask.length)] ?? { x: 6, y: 6 };
}

function ensureLayerStructure(tiles: EditorTile[], depth: number): EditorLayer[] {
  const map = new Map<number, EditorTile[]>();
  for (const tile of tiles) {
    if (!map.has(tile.z)) map.set(tile.z, []);
    map.get(tile.z)!.push(tile);
  }

  const layers: EditorLayer[] = [];
  for (let z = 0; z < depth; z += 1) {
    layers.push({ z, visible: true, tiles: map.get(z) ?? [] });
  }
  return layers;
}

function trayCount(tray: Map<string, number>): number {
  let total = 0;
  tray.forEach((v) => {
    total += v;
  });
  return total;
}

function pushToTray(tray: Map<string, number>, category: string): void {
  const next = (tray.get(category) ?? 0) + 1;
  if (next >= 3) {
    const remain = next - 3;
    if (remain === 0) tray.delete(category);
    else tray.set(category, remain);
    return;
  }
  tray.set(category, next);
}

export function autoGenerateLevel(metadata: LevelMetadata, customMask?: Point[]): AutoGenerateResult {
  const seedBase = `${metadata.levelId}|${metadata.difficulty}|${metadata.pattern}|${metadata.targetOrders.join(',')}`;
  const rand = mulberry32(hashString(seedBase));
  const triplesCount = DIFFICULTY_TRIPLES[metadata.difficulty] ?? 8;
  const layerDepth = LAYER_DEPTH_BY_DIFFICULTY[metadata.difficulty];
  const mask =
    customMask && customMask.length > 0
      ? customMask
      : getPatternMaskForDifficulty(metadata.pattern, metadata.difficulty);

  const categoryPool = metadata.targetOrders.length > 0 ? metadata.targetOrders : ['Fruit', 'Animal', 'Vehicle', 'Sports'];

  const triples: TripleDef[] = Array.from({ length: triplesCount }, (_, idx) => {
    const category = categoryPool[idx % categoryPool.length];
    return {
      index: idx,
      category,
      tokenIds: [`tr-${idx}-0`, `tr-${idx}-1`, `tr-${idx}-2`],
    };
  });

  const blockersByTriple: BlockerRef[][] = Array.from({ length: triplesCount }, () => []);
  const usedBlockerTokenCount = Array.from({ length: triplesCount }, () => 0);
  const complexitySequence: number[] = [];

  const tray = new Map<string, number>();
  let maxTrayBlockers = 0;
  let consecutiveC2 = 0;

  for (let i = 0; i < triplesCount; i += 1) {
    let c = weightedComplexity(rand, metadata.difficulty);
    if (consecutiveC2 >= 2 && c === 2) c = 1;

    const attemptBlockers = (want: number): BlockerRef[] => {
      const refs: BlockerRef[] = [];
      for (let j = i + 1; j < triplesCount && refs.length < want; j += 1) {
        if (usedBlockerTokenCount[j] >= 2) continue;
        refs.push({ sourceTripleIndex: j, sourceTokenIndex: usedBlockerTokenCount[j] });
      }
      return refs;
    };

    let refs = attemptBlockers(c);
    while (refs.length < c && c > 0) {
      c -= 1;
      refs = attemptBlockers(c);
    }

    while (c > 0) {
      const temp = new Map(tray);
      for (const ref of refs) {
        const blockerCategory = triples[ref.sourceTripleIndex].category;
        pushToTray(temp, blockerCategory);
      }
      if (trayCount(temp) <= 4) break;
      c -= 1;
      refs = attemptBlockers(c);
    }

    blockersByTriple[i] = refs;
    refs.forEach((ref) => {
      usedBlockerTokenCount[ref.sourceTripleIndex] += 1;
      pushToTray(tray, triples[ref.sourceTripleIndex].category);
    });

    maxTrayBlockers = Math.max(maxTrayBlockers, trayCount(tray));

    for (let k = 0; k < 3; k += 1) {
      pushToTray(tray, triples[i].category);
    }

    complexitySequence.push(c);
    consecutiveC2 = c === 2 ? consecutiveC2 + 1 : 0;
  }

  const baseLayer = Array.from({ length: triplesCount }, (_, i) => Math.floor((i * layerDepth) / triplesCount));
  const placed = new Map<string, EditorTile>();

  for (let i = 0; i < triplesCount; i += 1) {
    const triple = triples[i];
    const z = baseLayer[i];

    for (let t = 0; t < 3; t += 1) {
      const id = triple.tokenIds[t];
      if (placed.has(id)) continue;
      const p = pickRandomPoint(mask, rand);
      placed.set(id, { id, x: p.x, y: p.y, z, category: triple.category });
    }

    const ownTiles = triple.tokenIds.map((id) => placed.get(id)).filter(Boolean) as EditorTile[];
    const anchors = ownTiles.length > 0 ? ownTiles : [{ id: 'fallback', x: 6, y: 6, z, category: triple.category }];

    blockersByTriple[i].forEach((ref, index) => {
      const tokenId = triples[ref.sourceTripleIndex].tokenIds[ref.sourceTokenIndex];
      if (placed.has(tokenId)) return;
      const anchor = anchors[index % anchors.length];
      const blockerZ = Math.min(layerDepth - 1, anchor.z + 1);
      placed.set(tokenId, {
        id: tokenId,
        x: anchor.x,
        y: anchor.y,
        z: blockerZ,
        category: triples[ref.sourceTripleIndex].category,
      });
    });
  }

  const tiles = Array.from(placed.values());
  const layers = ensureLayerStructure(tiles, layerDepth);

  return {
    layers,
    complexitySequence,
    maxTrayBlockers,
    pattern: metadata.pattern,
  };
}

export function flattenLayers(layers: EditorLayer[]): EditorTile[] {
  return layers.flatMap((layer) => layer.tiles);
}

export function isTileBlocked(tile: EditorTile, tiles: EditorTile[], visibleLayers?: Set<number>): boolean {
  for (const other of tiles) {
    if (other.id === tile.id) continue;
    if (other.z !== tile.z + 1) continue;
    if (visibleLayers && !visibleLayers.has(other.z)) continue;
    if (Math.abs(other.x - tile.x) <= OVERLAP_EPSILON && Math.abs(other.y - tile.y) <= OVERLAP_EPSILON) {
      return true;
    }
  }
  return false;
}

export function exportToLevelJson(levelId: string, difficulty: DifficultyBand, layers: EditorLayer[]): ExportLevelJson {
  return {
    level_id: levelId,
    difficulty,
    layers: layers
      .map((layer) => ({
        z: layer.z,
        tiles: layer.tiles.map((tile) => ({ id: tile.id, x: tile.x, y: tile.y, category: tile.category })),
      }))
      .filter((layer) => layer.tiles.length > 0),
  };
}

export function importFromLevelJson(input: ExportLevelJson): EditorLayer[] {
  const highestLayer = input.layers.reduce((max, layer) => Math.max(max, layer.z), 0);
  const layers: EditorLayer[] = [];
  for (let z = 0; z <= highestLayer; z += 1) {
    const found = input.layers.find((layer) => layer.z === z);
    layers.push({
      z,
      visible: true,
      tiles: (found?.tiles ?? []).map((tile) => ({ ...tile, z })),
    });
  }
  return layers;
}

export function solveWithTrayLimit(layers: EditorLayer[], trayLimit = 7): SolvabilityResult {
  const tiles = flattenLayers(layers);
  const n = tiles.length;

  if (n === 0) {
    return { solvable: true, exploredNodes: 0, message: 'Board empty.' };
  }

  const indexById = new Map<string, number>();
  tiles.forEach((tile, idx) => indexById.set(tile.id, idx));

  const topMask = (1n << BigInt(n)) - 1n;
  const memo = new Set<string>();
  const maxNodes = 180000;
  let exploredNodes = 0;

  const trayToKey = (tray: Map<string, number>) =>
    Array.from(tray.entries())
      .filter(([, v]) => v > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join('|');

  const getAvailable = (mask: bigint): number[] => {
    const available: number[] = [];
    for (let i = 0; i < n; i += 1) {
      if (((mask >> BigInt(i)) & 1n) === 0n) continue;
      const tile = tiles[i];
      let blocked = false;
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        if (((mask >> BigInt(j)) & 1n) === 0n) continue;
        const other = tiles[j];
        if (other.z !== tile.z + 1) continue;
        if (Math.abs(other.x - tile.x) <= OVERLAP_EPSILON && Math.abs(other.y - tile.y) <= OVERLAP_EPSILON) {
          blocked = true;
          break;
        }
      }
      if (!blocked) available.push(i);
    }
    return available;
  };

  const dfs = (mask: bigint, tray: Map<string, number>): boolean => {
    exploredNodes += 1;
    if (exploredNodes > maxNodes) return false;
    if (mask === 0n && trayCount(tray) === 0) return true;

    const key = `${mask.toString(36)}::${trayToKey(tray)}`;
    if (memo.has(key)) return false;
    memo.add(key);

    const available = getAvailable(mask);
    if (available.length === 0) return false;

    available.sort((a, b) => {
      const ac = tray.get(tiles[a].category) ?? 0;
      const bc = tray.get(tiles[b].category) ?? 0;
      return bc - ac;
    });

    for (const idx of available) {
      const nextMask = mask & ~(1n << BigInt(idx));
      const nextTray = new Map(tray);
      pushToTray(nextTray, tiles[idx].category);
      if (trayCount(nextTray) > trayLimit) continue;
      if (dfs(nextMask, nextTray)) return true;
    }

    return false;
  };

  const isSolvable = dfs(topMask, new Map());
  const exhausted = exploredNodes > maxNodes;
  const message = exhausted
    ? `Stopped after ${maxNodes.toLocaleString()} states; no guaranteed solution found in search budget.`
    : isSolvable
      ? 'Solvable under 7-slot tray constraint.'
      : 'No solution found under 7-slot tray constraint.';

  return {
    solvable: isSolvable,
    exploredNodes,
    message,
  };
}

export function getCategoryColor(category: string): string {
  const idx = hashString(category) % CATEGORY_COLOR_SEED.length;
  return CATEGORY_COLOR_SEED[idx];
}

export function reindexLayers(layers: EditorLayer[]): EditorLayer[] {
  const sorted = [...layers].sort((a, b) => a.z - b.z);
  return sorted.map((layer, z) => ({
    z,
    visible: layer.visible,
    tiles: layer.tiles.map((tile) => ({ ...tile, z })),
  }));
}

export function moveTilesToLayer(layers: EditorLayer[], tileIds: Set<string>, targetZ: number): EditorLayer[] {
  const next = layers.map((layer) => ({ ...layer, tiles: [...layer.tiles] }));
  const moved: EditorTile[] = [];

  for (const layer of next) {
    const keep: EditorTile[] = [];
    for (const tile of layer.tiles) {
      if (tileIds.has(tile.id)) {
        moved.push({ ...tile, z: targetZ });
      } else {
        keep.push(tile);
      }
    }
    layer.tiles = keep;
  }

  const target = next.find((layer) => layer.z === targetZ);
  if (target) target.tiles.push(...moved);
  return next;
}

export function updateCategoryForTiles(layers: EditorLayer[], tileIds: Set<string>, category: string): EditorLayer[] {
  return layers.map((layer) => ({
    ...layer,
    tiles: layer.tiles.map((tile) => (tileIds.has(tile.id) ? { ...tile, category } : tile)),
  }));
}

export function removeTiles(layers: EditorLayer[], tileIds: Set<string>): EditorLayer[] {
  return layers.map((layer) => ({
    ...layer,
    tiles: layer.tiles.filter((tile) => !tileIds.has(tile.id)),
  }));
}

export function ensureLayerCount(layers: EditorLayer[], count: number): EditorLayer[] {
  const next = reindexLayers(layers);
  const grow = [...next];
  while (grow.length < count) {
    grow.push({ z: grow.length, visible: true, tiles: [] });
  }
  return grow.slice(0, count).map((layer, z) => ({
    z,
    visible: layer.visible,
    tiles: layer.tiles.map((tile) => ({ ...tile, z })),
  }));
}
