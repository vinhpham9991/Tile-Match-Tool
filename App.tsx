import { AnimatePresence, motion } from 'framer-motion';
import {
  CircleHelp,
  CheckCircle2,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Layers,
  Play,
  Plus,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_LIBRARY } from './data/objectLibrary';
import type { DifficultyBand, EditorLayer, EditorTile, ExportLevelJson, LevelMetadata, PatternName } from './types/level-editor';
import {
  autoGenerateLevel,
  exportToLevelJson,
  flattenLayers,
  getCategoryColor,
  getPatternMaskForDifficulty,
  importFromLevelJson,
  isTileBlocked,
  moveTilesToLayer,
  type Point,
  reindexLayers,
  removeTiles,
  solveWithTrayLimit,
  updateCategoryForTiles,
} from './utils/levelEditorLogic';
import type { DragEvent, MouseEvent, ReactNode } from 'react';

const GRID = 13;
const CELL_SIZE = 42;
const HALF_LAYER_SHIFT = CELL_SIZE * 0.5;

type Mode = 'edit' | 'playtest';

interface PlaytestState {
  tiles: EditorTile[];
  tray: string[];
  status: 'playing' | 'win' | 'lose';
}

type DifficultyMaskMap = Record<DifficultyBand, Set<string>>;

interface CustomPatternState {
  name: string;
  cols: number;
  rows: number;
  masks: DifficultyMaskMap;
}
interface CustomLayoutEntry extends CustomPatternState {
  id: string;
}
type CustomEditorMode = 'create' | 'edit';

const PATTERNS: PatternName[] = ['Heart', 'Butterfly', 'Pyramid', 'Square', 'X-Shape', 'Custom'];
const DIFFICULTIES: DifficultyBand[] = ['A', 'B', 'C', 'D', 'E'];

function makeId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `tile-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function makeCustomLayout(seedPattern: PatternName = 'Heart', name = 'My Pattern'): CustomLayoutEntry {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    cols: GRID,
    rows: GRID,
    masks: buildDefaultCustomMasks(seedPattern),
  };
}

function emptyLayers(count = 3): EditorLayer[] {
  return Array.from({ length: count }, (_, z) => ({ z, visible: true, tiles: [] }));
}

function keyToPoint(key: string): Point {
  const [xRaw, yRaw] = key.split(':');
  return { x: Number(xRaw), y: Number(yRaw) };
}

function pointsToKeySet(points: Point[]): Set<string> {
  return new Set(points.map((point) => `${point.x}:${point.y}`));
}

function buildDefaultCustomMasks(seedPattern: PatternName = 'Heart'): DifficultyMaskMap {
  return {
    A: pointsToKeySet(getPatternMaskForDifficulty(seedPattern, 'A')),
    B: pointsToKeySet(getPatternMaskForDifficulty(seedPattern, 'B')),
    C: pointsToKeySet(getPatternMaskForDifficulty(seedPattern, 'C')),
    D: pointsToKeySet(getPatternMaskForDifficulty(seedPattern, 'D')),
    E: pointsToKeySet(getPatternMaskForDifficulty(seedPattern, 'E')),
  };
}

function cloneMaskMap(source: DifficultyMaskMap): DifficultyMaskMap {
  return {
    A: new Set(source.A),
    B: new Set(source.B),
    C: new Set(source.C),
    D: new Set(source.D),
    E: new Set(source.E),
  };
}

function TipsPopup({ utility, usage }: { utility: string; usage: string }) {
  return (
    <span className="group relative inline-flex items-center">
      <span className="inline-flex cursor-help items-center gap-1 text-amber-300">
        (!) <CircleHelp size={13} />
      </span>
      <span className="pointer-events-none absolute left-full top-1/2 z-30 ml-2 w-64 -translate-y-1/2 rounded-lg border border-slate-600 bg-slate-900/95 p-2 text-[11px] text-slate-200 opacity-0 shadow-xl transition group-hover:opacity-100">
        <span className="block font-semibold text-amber-200">Cong dung</span>
        <span className="block text-slate-300">{utility}</span>
        <span className="mt-1 block font-semibold text-amber-200">Cach dung</span>
        <span className="block text-slate-300">{usage}</span>
      </span>
    </span>
  );
}

function SectionTitle({
  title,
  utility,
  usage,
  action,
}: {
  title: string;
  utility: string;
  usage: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
        {title} <TipsPopup utility={utility} usage={usage} />
      </h2>
      {action}
    </div>
  );
}

function App() {
  const [metadata, setMetadata] = useState<LevelMetadata>({
    levelId: 'LVL-001',
    difficulty: 'A',
    targetOrders: ['Fruit', 'Animal'],
    pattern: 'Heart',
  });
  const [layers, setLayers] = useState<EditorLayer[]>(emptyLayers(4));
  const [activeLayer, setActiveLayer] = useState(0);
  const [selectedTileIds, setSelectedTileIds] = useState<Set<string>>(new Set());
  const [hoverCategory, setHoverCategory] = useState<string>('');
  const [selectedLibraryCategory, setSelectedLibraryCategory] = useState(CATEGORY_LIBRARY[0].category);
  const [complexityInfo, setComplexityInfo] = useState('');
  const [validationInfo, setValidationInfo] = useState('');
  const [mode, setMode] = useState<Mode>('edit');
  const [playtest, setPlaytest] = useState<PlaytestState | null>(null);
  const [customLayouts, setCustomLayouts] = useState<CustomLayoutEntry[]>([makeCustomLayout('Heart', 'My Pattern')]);
  const [activeCustomLayoutId, setActiveCustomLayoutId] = useState<string>('');
  const [customDraft, setCustomDraft] = useState<CustomPatternState>({
    name: 'My Pattern',
    cols: GRID,
    rows: GRID,
    masks: buildDefaultCustomMasks('Heart'),
  });
  const [isCustomPatternOpen, setIsCustomPatternOpen] = useState(false);
  const [customEditorMode, setCustomEditorMode] = useState<CustomEditorMode>('create');
  const [patternEditDifficulty, setPatternEditDifficulty] = useState<DifficultyBand>('A');
  const [patternError, setPatternError] = useState('');
  const [isPaintingPattern, setIsPaintingPattern] = useState(false);
  const [paintValue, setPaintValue] = useState<boolean>(true);

  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeCustomLayoutId && customLayouts.length > 0) {
      setActiveCustomLayoutId(customLayouts[0].id);
      return;
    }
    if (activeCustomLayoutId && !customLayouts.some((layout) => layout.id === activeCustomLayoutId)) {
      setActiveCustomLayoutId(customLayouts[0]?.id ?? '');
    }
  }, [activeCustomLayoutId, customLayouts]);

  const activeCustomLayout = useMemo(
    () => customLayouts.find((layout) => layout.id === activeCustomLayoutId) ?? customLayouts[0],
    [activeCustomLayoutId, customLayouts],
  );

  const availableCustomDifficulties = useMemo(
    () => (activeCustomLayout ? DIFFICULTIES.filter((difficulty) => activeCustomLayout.masks[difficulty].size > 0) : []),
    [activeCustomLayout],
  );
  const availableDifficultyOptions =
    metadata.pattern === 'Custom' ? (availableCustomDifficulties.length > 0 ? availableCustomDifficulties : ['A']) : DIFFICULTIES;

  const maskPoints = useMemo(() => {
    if (metadata.pattern === 'Custom') {
      if (!activeCustomLayout) return [];
      if (activeCustomLayout.masks[metadata.difficulty].size === 0) return [];
      return Array.from(activeCustomLayout.masks[metadata.difficulty]).map((key) => keyToPoint(key));
    }
    return getPatternMaskForDifficulty(metadata.pattern, metadata.difficulty);
  }, [activeCustomLayout, metadata.pattern, metadata.difficulty]);
  const maskSet = useMemo(() => new Set(maskPoints.map((p) => `${p.x}:${p.y}`)), [maskPoints]);
  const allTiles = useMemo(() => flattenLayers(layers), [layers]);
  const visibleLayers = useMemo(() => new Set(layers.filter((l) => l.visible).map((l) => l.z)), [layers]);
  const highestVisibleLayer = useMemo(
    () => layers.reduce((max, layer) => (layer.visible && layer.tiles.length > 0 ? Math.max(max, layer.z) : max), -1),
    [layers],
  );
  const boardCols = metadata.pattern === 'Custom' ? (activeCustomLayout?.cols ?? GRID) : GRID;
  const boardRows = metadata.pattern === 'Custom' ? (activeCustomLayout?.rows ?? GRID) : GRID;
  const boardTopPadding = useMemo(() => 16 + (layers.length - 1) * HALF_LAYER_SHIFT + 8, [layers.length]);
  const boardWidth = boardCols * CELL_SIZE + 24;
  const boardHeight = boardRows * CELL_SIZE + boardTopPadding + 24;

  const blockedMap = useMemo(() => {
    const out = new Map<string, boolean>();
    allTiles.forEach((tile) => {
      out.set(tile.id, isTileBlocked(tile, allTiles, visibleLayers));
    });
    return out;
  }, [allTiles, visibleLayers]);

  const selectedCount = selectedTileIds.size;

  const applyTargetOrdersToggle = (category: string) => {
    setMetadata((prev) => {
      const exists = prev.targetOrders.includes(category);
      if (exists) {
        return { ...prev, targetOrders: prev.targetOrders.filter((x) => x !== category) };
      }
      const next = [...prev.targetOrders, category].slice(0, 5);
      return { ...prev, targetOrders: next };
    });
  };

  const openCustomPatternEditor = (mode: CustomEditorMode) => {
    setPatternError('');
    setCustomEditorMode(mode);
    const selectedLayout = activeCustomLayout ?? makeCustomLayout('Heart', 'My Pattern');
    const seed =
      mode === 'edit' && metadata.pattern === 'Custom' && activeCustomLayout
        ? selectedLayout
        : {
            name: `Custom ${customLayouts.length + 1}`,
            cols: GRID,
            rows: GRID,
            masks: buildDefaultCustomMasks(metadata.pattern === 'Custom' ? 'Heart' : metadata.pattern),
          };
    setCustomDraft({
      name: seed.name,
      cols: seed.cols,
      rows: seed.rows,
      masks: cloneMaskMap(seed.masks),
    });
    const draftAvailable = DIFFICULTIES.filter((difficulty) => seed.masks[difficulty].size > 0);
    setPatternEditDifficulty(draftAvailable.includes(metadata.difficulty) ? metadata.difficulty : (draftAvailable[0] ?? 'A'));
    setIsCustomPatternOpen(true);
  };

  const createCustomLayout = () => {
    openCustomPatternEditor('create');
  };

  const deleteActiveCustomLayout = () => {
    if (!activeCustomLayout) return;
    setCustomLayouts((prev) => {
      const remaining = prev.filter((layout) => layout.id !== activeCustomLayout.id);
      if (remaining.length === 0) {
        setMetadata((meta) => ({ ...meta, pattern: 'Heart', difficulty: 'A' }));
        setValidationInfo(`Deleted ${activeCustomLayout.name}. Switched pattern to Heart.`);
        return [];
      }
      setActiveCustomLayoutId(remaining[0].id);
      if (metadata.pattern === 'Custom') {
        const available = DIFFICULTIES.filter((difficulty) => remaining[0].masks[difficulty].size > 0);
        setMetadata((meta) => ({ ...meta, difficulty: (available[0] ?? 'A') as DifficultyBand }));
      }
      setValidationInfo(`Deleted ${activeCustomLayout.name}.`);
      return remaining;
    });
  };

  const setDraftPatternCell = (x: number, y: number, enabled: boolean) => {
    const key = `${x}:${y}`;
    setCustomDraft((prev) => {
      const nextMasks = cloneMaskMap(prev.masks);
      const current = nextMasks[patternEditDifficulty];
      if (enabled) current.add(key);
      else current.delete(key);
      return { ...prev, masks: nextMasks };
    });
  };

  const resizeCustomDraftGrid = (nextCols: number, nextRows: number) => {
    const cols = Math.max(4, Math.min(30, Math.floor(nextCols || GRID)));
    const rows = Math.max(4, Math.min(40, Math.floor(nextRows || GRID)));
    setCustomDraft((prev) => {
      const nextMasks = cloneMaskMap(prev.masks);
      for (const difficulty of DIFFICULTIES) {
        const filtered = new Set<string>();
        for (const key of nextMasks[difficulty]) {
          const p = keyToPoint(key);
          if (p.x >= 0 && p.x < cols && p.y >= 0 && p.y < rows) {
            filtered.add(key);
          }
        }
        nextMasks[difficulty] = filtered;
      }
      return {
        ...prev,
        cols,
        rows,
        masks: nextMasks,
      };
    });
  };

  const resetCustomPatternDraft = () => {
    setCustomDraft((prev) => ({
      ...prev,
      masks: {
        A: new Set<string>(),
        B: new Set<string>(),
        C: new Set<string>(),
        D: new Set<string>(),
        E: new Set<string>(),
      },
    }));
    setPatternError('');
  };

  const cancelCustomPatternDraft = () => {
    setIsCustomPatternOpen(false);
    setPatternError('');
  };

  const confirmCustomPatternDraft = () => {
    const trimmedName = customDraft.name.trim();
    if (!trimmedName) {
      setPatternError('Please enter a pattern name.');
      return;
    }
    const hasAnyDifficulty = DIFFICULTIES.some((difficulty) => customDraft.masks[difficulty].size > 0);
    if (!hasAnyDifficulty) {
      setPatternError('Please draw at least one difficulty layout before confirm.');
      return;
    }
    if (customEditorMode === 'create') {
      const created: CustomLayoutEntry = {
        id: makeCustomLayout().id,
        name: trimmedName,
        cols: customDraft.cols,
        rows: customDraft.rows,
        masks: cloneMaskMap(customDraft.masks),
      };
      setCustomLayouts((prev) => [...prev, created]);
      setActiveCustomLayoutId(created.id);
      setMetadata((prev) => ({ ...prev, pattern: 'Custom', difficulty: 'A' }));
    } else if (activeCustomLayout) {
      setCustomLayouts((prev) =>
        prev.map((layout) =>
          layout.id === activeCustomLayout.id
            ? {
                ...layout,
                name: trimmedName,
                cols: customDraft.cols,
                rows: customDraft.rows,
                masks: cloneMaskMap(customDraft.masks),
              }
            : layout,
        ),
      );
      setMetadata((prev) => ({ ...prev, pattern: 'Custom' }));
    }
    setIsCustomPatternOpen(false);
    setPatternError('');
    setValidationInfo(`Custom pattern "${trimmedName}" saved.`);
  };

  useEffect(() => {
    const stopPaint = () => setIsPaintingPattern(false);
    window.addEventListener('mouseup', stopPaint);
    return () => {
      window.removeEventListener('mouseup', stopPaint);
    };
  }, []);

  useEffect(() => {
    if (metadata.pattern !== 'Custom') return;
    if (!activeCustomLayout) {
      setMetadata((prev) => ({ ...prev, pattern: 'Heart', difficulty: 'A' }));
      return;
    }
    if (availableDifficultyOptions.includes(metadata.difficulty)) return;
    setMetadata((prev) => ({ ...prev, difficulty: availableDifficultyOptions[0] as DifficultyBand }));
  }, [activeCustomLayout, availableDifficultyOptions, metadata.difficulty, metadata.pattern]);

  const addLayer = () => {
    setLayers((prev) => [...prev, { z: prev.length, visible: true, tiles: [] }]);
    setActiveLayer(layers.length);
  };

  const removeLayer = (z: number) => {
    setLayers((prev) => {
      const target = prev.find((layer) => layer.z === z);
      if (!target || target.tiles.length > 0 || prev.length <= 1) return prev;
      const next = prev.filter((layer) => layer.z !== z);
      return reindexLayers(next);
    });
    setActiveLayer((cur) => Math.max(0, Math.min(cur, layers.length - 2)));
  };

  const toggleLayerVisibility = (z: number) => {
    setLayers((prev) => prev.map((layer) => (layer.z === z ? { ...layer, visible: !layer.visible } : layer)));
  };

  const placeTile = (x: number, y: number, category: string, item?: string) => {
    setLayers((prev) =>
      prev.map((layer) => {
        if (layer.z !== activeLayer) return layer;
        return {
          ...layer,
          tiles: [...layer.tiles, { id: makeId(), x, y, z: activeLayer, category, item }],
        };
      }),
    );
  };

  const moveTile = (tileId: string, x: number, y: number) => {
    setLayers((prev) =>
      prev.map((layer) => ({
        ...layer,
        tiles: layer.tiles.map((tile) => (tile.id === tileId ? { ...tile, x, y } : tile)),
      })),
    );
  };

  const onCanvasDrop = (event: DragEvent<HTMLDivElement>, x: number, y: number) => {
    event.preventDefault();
    const payload = event.dataTransfer.getData('application/json');
    if (!payload) return;

    try {
      const data = JSON.parse(payload) as { type: 'library' | 'tile'; category?: string; item?: string; tileId?: string };
      if (data.type === 'library' && data.category) {
        placeTile(x, y, data.category, data.item);
      }
      if (data.type === 'tile' && data.tileId) {
        moveTile(data.tileId, x, y);
      }
    } catch {
      // ignore malformed payload
    }
  };

  const onTileClick = (tileId: string, event: MouseEvent<HTMLDivElement>) => {
    if (mode === 'playtest') return;
    setSelectedTileIds((prev) => {
      const next = new Set(prev);
      if (event.shiftKey || event.metaKey || event.ctrlKey) {
        if (next.has(tileId)) next.delete(tileId);
        else next.add(tileId);
        return next;
      }
      if (next.size === 1 && next.has(tileId)) return new Set();
      return new Set([tileId]);
    });
  };

  const exportJson = () => {
    const payload = exportToLevelJson(metadata.levelId, metadata.difficulty, layers);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${metadata.levelId || 'level'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text) as ExportLevelJson;
    const importedLayers = importFromLevelJson(parsed);
    setLayers(importedLayers);
    setActiveLayer(0);
    setSelectedTileIds(new Set());
    setMetadata((prev) => ({ ...prev, levelId: parsed.level_id ?? prev.levelId, difficulty: parsed.difficulty ?? prev.difficulty }));
    setValidationInfo('Imported level JSON.');
  };

  const runAutoGenerate = () => {
    const customMask = metadata.pattern === 'Custom' ? maskPoints : undefined;
    if (metadata.pattern === 'Custom' && (!customMask || customMask.length === 0)) {
      setValidationInfo('Custom pattern has no cells for current difficulty. Please edit and confirm pattern.');
      return;
    }
    const generated = autoGenerateLevel(metadata, customMask);
    setLayers(generated.layers);
    setSelectedTileIds(new Set());
    setActiveLayer(0);
    setComplexityInfo(
      `Complexity sequence: [${generated.complexitySequence.join(', ')}] | Max blockers in tray: ${generated.maxTrayBlockers}`,
    );
    setValidationInfo('Auto-generation completed with backward layering and multiples-of-3 triples.');
  };

  const checkSolvability = () => {
    const result = solveWithTrayLimit(layers, 7);
    setValidationInfo(`${result.message} Explored states: ${result.exploredNodes.toLocaleString()}.`);
  };

  const applyCategoryToSelection = (category: string) => {
    if (selectedTileIds.size === 0) return;
    setLayers((prev) => updateCategoryForTiles(prev, selectedTileIds, category));
  };

  const moveSelectionToLayer = (targetZ: number) => {
    if (selectedTileIds.size === 0) return;
    setLayers((prev) => moveTilesToLayer(prev, selectedTileIds, targetZ));
    setActiveLayer(targetZ);
  };

  const deleteSelection = () => {
    if (selectedTileIds.size === 0) return;
    setLayers((prev) => removeTiles(prev, selectedTileIds));
    setSelectedTileIds(new Set());
  };

  const togglePlaytest = () => {
    if (mode === 'edit') {
      setMode('playtest');
      setPlaytest({ tiles: flattenLayers(layers), tray: [], status: 'playing' });
      return;
    }
    setMode('edit');
    setPlaytest(null);
  };

  const pickInPlaytest = (tileId: string) => {
    setPlaytest((prev) => {
      if (!prev || prev.status !== 'playing') return prev;
      const tile = prev.tiles.find((t) => t.id === tileId);
      if (!tile) return prev;
      if (isTileBlocked(tile, prev.tiles)) return prev;

      const nextTiles = prev.tiles.filter((t) => t.id !== tileId);
      const nextTray = [...prev.tray, tile.category];
      const counts = new Map<string, number>();
      nextTray.forEach((cat) => counts.set(cat, (counts.get(cat) ?? 0) + 1));

      const reducedTray: string[] = [];
      counts.forEach((count, category) => {
        const remain = count % 3;
        for (let i = 0; i < remain; i += 1) reducedTray.push(category);
      });

      if (reducedTray.length > 7) {
        return { tiles: nextTiles, tray: reducedTray, status: 'lose' };
      }

      if (nextTiles.length === 0 && reducedTray.length === 0) {
        return { tiles: [], tray: [], status: 'win' };
      }

      return { tiles: nextTiles, tray: reducedTray, status: 'playing' };
    });
  };

  const playBlockedSet = useMemo(() => {
    const set = new Set<string>();
    if (!playtest) return set;
    playtest.tiles.forEach((tile) => {
      if (isTileBlocked(tile, playtest.tiles)) set.add(tile.id);
    });
    return set;
  }, [playtest]);

  const activeDraftMaskCount = useMemo(
    () => customDraft.masks[patternEditDifficulty].size,
    [customDraft.masks, patternEditDifficulty],
  );
  const previewDeviceWidth = 204;
  const previewDeviceHeight = Math.round((previewDeviceWidth * 1600) / 900);
  const previewViewportPadding = 8;
  const previewGap = 2;
  const previewViewportWidth = previewDeviceWidth - previewViewportPadding * 2;
  const previewViewportHeight = previewDeviceHeight - previewViewportPadding * 2;
  const previewCellSize = Math.max(
    2,
    Math.floor(
      Math.min(
        (previewViewportWidth - Math.max(0, customDraft.cols - 1) * previewGap) / Math.max(1, customDraft.cols),
        (previewViewportHeight - Math.max(0, customDraft.rows - 1) * previewGap) / Math.max(1, customDraft.rows),
      ),
    ),
  );
  const previewGridWidth = customDraft.cols * previewCellSize + Math.max(0, customDraft.cols - 1) * previewGap;
  const previewGridHeight = customDraft.rows * previewCellSize + Math.max(0, customDraft.rows - 1) * previewGap;

  const stagePreviewDeviceWidth = 220;
  const stagePreviewDeviceHeight = Math.round((stagePreviewDeviceWidth * 1600) / 900);
  const stagePreviewPadding = 8;
  const stagePreviewGap = 2;
  const stagePreviewViewportWidth = stagePreviewDeviceWidth - stagePreviewPadding * 2;
  const stagePreviewViewportHeight = stagePreviewDeviceHeight - stagePreviewPadding * 2;
  const stagePreviewCellSize = Math.max(
    2,
    Math.floor(
      Math.min(
        (stagePreviewViewportWidth - Math.max(0, boardCols - 1) * stagePreviewGap) / Math.max(1, boardCols),
        (stagePreviewViewportHeight - Math.max(0, boardRows - 1) * stagePreviewGap) / Math.max(1, boardRows),
      ),
    ),
  );
  const stagePreviewGridWidth = boardCols * stagePreviewCellSize + Math.max(0, boardCols - 1) * stagePreviewGap;
  const stagePreviewGridHeight = boardRows * stagePreviewCellSize + Math.max(0, boardRows - 1) * stagePreviewGap;
  const stagePreviewTopTilesByCell = useMemo(() => {
    const cellMap = new Map<string, EditorTile>();
    allTiles
      .filter((tile) => visibleLayers.has(tile.z))
      .forEach((tile) => {
        const key = `${tile.x}:${tile.y}`;
        const existing = cellMap.get(key);
        if (!existing || tile.z > existing.z) {
          cellMap.set(key, tile);
        }
      });
    return cellMap;
  }, [allTiles, visibleLayers]);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100">
      <div className="mx-auto flex max-w-[1800px] flex-col gap-4 p-4 lg:p-6">
        <header className="rounded-2xl border border-slate-700 bg-slate-800/80 p-4 shadow-lg backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">Layered Tile Match Level Editor</h1>
              <p className="text-sm text-slate-300">Backward solvability generation, 7-slot tray validation, and instant playtest.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={runAutoGenerate}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/30"
              >
                <Sparkles size={16} /> Auto-Generate
              </button>
              <button
                type="button"
                onClick={checkSolvability}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/25"
              >
                <CheckCircle2 size={16} /> Check Solvability
              </button>
              <button
                type="button"
                onClick={togglePlaytest}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-500/30"
              >
                <Play size={16} /> {mode === 'edit' ? 'Playtest' : 'Back To Edit'}
              </button>
            </div>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          <aside className="space-y-4">
            <section className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">
              <SectionTitle
                title="Level Metadata"
                utility="Define level identity, target difficulty, board pattern, and order goals."
                usage="Set metadata first, then generate or draw tiles. Use Custom Pattern Editor to create your own shape per difficulty."
                action={
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={createCustomLayout}
                      className="rounded-md border border-emerald-500/60 px-2 py-1 text-xs text-emerald-100 hover:border-emerald-300"
                    >
                      + Custom
                    </button>
                    {metadata.pattern === 'Custom' && activeCustomLayout ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openCustomPatternEditor('edit')}
                          className="rounded-md border border-slate-500 px-2 py-1 text-xs text-slate-100 hover:border-cyan-300"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={deleteActiveCustomLayout}
                          className="rounded-md border border-rose-500/60 px-2 py-1 text-xs text-rose-100 hover:border-rose-300"
                        >
                          Delete
                        </button>
                      </>
                    ) : null}
                  </div>
                }
              />
              <div className="space-y-3">
                <input
                  value={metadata.levelId}
                  onChange={(e) => setMetadata((prev) => ({ ...prev, levelId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
                  placeholder="Level ID"
                />
                <select
                  value={metadata.difficulty}
                  onChange={(e) => setMetadata((prev) => ({ ...prev, difficulty: e.target.value as DifficultyBand }))}
                  className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
                >
                  {availableDifficultyOptions.map((d) => (
                    <option key={d} value={d}>
                      Difficulty {d}
                    </option>
                  ))}
                </select>
                <select
                  value={metadata.pattern}
                  onChange={(e) => {
                    const nextPattern = e.target.value as PatternName;
                    if (nextPattern === 'Custom') {
                      if (customLayouts.length === 0) {
                        openCustomPatternEditor('create');
                        return;
                      }
                      const nextActiveId = activeCustomLayout?.id ?? customLayouts[0].id;
                      const nextActiveLayout = customLayouts.find((layout) => layout.id === nextActiveId) ?? customLayouts[0];
                      const nextDifficulties = DIFFICULTIES.filter((difficulty) => nextActiveLayout.masks[difficulty].size > 0);
                      setActiveCustomLayoutId(nextActiveLayout.id);
                      setMetadata((prev) => ({
                        ...prev,
                        pattern: 'Custom',
                        difficulty: (nextDifficulties[0] ?? 'A') as DifficultyBand,
                      }));
                      return;
                    }
                    setMetadata((prev) => ({ ...prev, pattern: nextPattern }));
                  }}
                  className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
                >
                  {PATTERNS.map((pattern) => (
                    <option key={pattern} value={pattern}>
                      {pattern === 'Custom' ? `Custom (${activeCustomLayout?.name ?? 'None'})` : pattern}
                    </option>
                  ))}
                </select>
                {metadata.pattern === 'Custom' && customLayouts.length > 0 ? (
                  <select
                    value={activeCustomLayout?.id ?? ''}
                    onChange={(e) => setActiveCustomLayoutId(e.target.value)}
                    className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
                  >
                    {customLayouts.map((layout) => (
                      <option key={layout.id} value={layout.id}>
                        {layout.name} ({layout.cols}x{layout.rows})
                      </option>
                    ))}
                  </select>
                ) : null}
              {metadata.pattern === 'Custom' ? (
                <p className="text-xs text-slate-400">
                  Using custom pattern: <span className="text-cyan-200">{activeCustomLayout?.name ?? 'N/A'}</span> ({maskPoints.length}{' '}
                  cells for Difficulty {metadata.difficulty}, source grid {activeCustomLayout?.cols ?? GRID}x
                  {activeCustomLayout?.rows ?? GRID}, available difficulties:{' '}
                  {availableCustomDifficulties.join(', ') || 'A'})
                </p>
              ) : null}
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-400">Target Orders (max 5)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORY_LIBRARY.map((entry) => {
                      const active = metadata.targetOrders.includes(entry.category);
                      return (
                        <button
                          key={entry.category}
                          type="button"
                          onClick={() => applyTargetOrdersToggle(entry.category)}
                          className={`rounded-full border px-2 py-1 text-xs ${
                            active
                              ? 'border-emerald-300/70 bg-emerald-500/25 text-emerald-100'
                              : 'border-slate-600 bg-slate-900 text-slate-300'
                          }`}
                        >
                          {entry.category}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">
              <SectionTitle
                title="Layer Manager"
                utility="Manage stack order and visibility across Z layers."
                usage="Z0 is bottom, larger Z is upper. Add Layer creates a new top layer (Z max + 1). Select active layer before placing tiles."
                action={
                  <button
                    type="button"
                    onClick={addLayer}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-500 px-2 py-1 text-xs text-slate-100"
                  >
                    <Plus size={14} /> Add
                  </button>
                }
              />
              <p className="mb-2 text-[11px] text-slate-400">Stack guide: Z0 = Bottom, Z{layers.length - 1} = Top.</p>
              <div className="space-y-2">
                {layers.map((layer) => (
                  <div key={layer.z} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/60 px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => toggleLayerVisibility(layer.z)}
                      className="text-slate-300 hover:text-slate-100"
                      title="Toggle visibility"
                    >
                      {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveLayer(layer.z)}
                      className={`flex-1 rounded px-2 py-1 text-left text-xs ${
                        layer.z === activeLayer ? 'bg-cyan-500/25 text-cyan-100' : 'text-slate-300'
                      }`}
                    >
                      Layer Z{layer.z} {layer.z === 0 ? '(Bottom)' : layer.z === layers.length - 1 ? '(Top)' : ''} ({layer.tiles.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLayer(layer.z)}
                      disabled={layer.tiles.length > 0 || layers.length <= 1}
                      className="text-slate-400 hover:text-rose-200 disabled:opacity-30"
                      title={layer.tiles.length > 0 ? 'Only empty layers can be removed' : 'Remove layer'}
                    >
                      <XCircle size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">
              <SectionTitle
                title="Object Library"
                utility="Provide draggable objects grouped by category for tile placement."
                usage="Select a category, then drag any object into valid pattern cells on canvas."
              />
              <select
                value={selectedLibraryCategory}
                onChange={(e) => setSelectedLibraryCategory(e.target.value)}
                className="mb-3 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
              >
                {CATEGORY_LIBRARY.map((entry) => (
                  <option key={entry.category} value={entry.category}>
                    {entry.category}
                  </option>
                ))}
              </select>
              <div className="grid max-h-56 grid-cols-2 gap-2 overflow-auto pr-1">
                {CATEGORY_LIBRARY.find((entry) => entry.category === selectedLibraryCategory)?.items.map((item) => (
                  <button
                    key={item}
                    type="button"
                    draggable={mode === 'edit'}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({ type: 'library', category: selectedLibraryCategory, item }),
                      );
                    }}
                    className="rounded-lg border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 hover:border-cyan-300"
                  >
                    {item}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Drag items into the canvas. Merge key uses the tile category.</p>
            </section>

            <section className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">
              <SectionTitle
                title="Controls"
                utility="Run generation, validation, testing, and JSON IO workflows."
                usage="Generate level first, validate solvability, then playtest and export/import as needed."
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportJson}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-500 px-2 py-1 text-xs text-slate-100"
                >
                  <Download size={14} /> Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-500 px-2 py-1 text-xs text-slate-100"
                >
                  <Upload size={14} /> Import
                </button>
                <input
                  ref={importRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void importJson(file);
                    event.currentTarget.value = '';
                  }}
                />
              </div>
              {complexityInfo ? <p className="mt-2 text-xs text-slate-300">{complexityInfo}</p> : null}
              {validationInfo ? <p className="mt-2 text-xs text-emerald-200">{validationInfo}</p> : null}
            </section>
          </aside>

          <section className="rounded-2xl border border-slate-700 bg-slate-800/70 p-3 lg:p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-600 px-2 py-1">
                <Layers size={13} /> Active Layer Z{activeLayer}
              </span>
              <span className="rounded-full border border-slate-600 px-2 py-1">Pattern cells: {maskPoints.length}</span>
              <span className="rounded-full border border-slate-600 px-2 py-1">Tiles: {allTiles.length}</span>
            </div>

            {mode === 'edit' && selectedCount > 0 ? (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-600 bg-slate-900/70 p-2 text-xs">
                <span>{selectedCount} selected</span>
                <select
                  className="rounded border border-slate-600 bg-slate-900 px-2 py-1"
                  onChange={(e) => applyCategoryToSelection(e.target.value)}
                  defaultValue=""
                >
                  <option value="" disabled>
                    Change Category
                  </option>
                  {CATEGORY_LIBRARY.map((entry) => (
                    <option key={entry.category} value={entry.category}>
                      {entry.category}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded border border-slate-600 bg-slate-900 px-2 py-1"
                  onChange={(e) => moveSelectionToLayer(Number(e.target.value))}
                  defaultValue=""
                >
                  <option value="" disabled>
                    Move To Layer
                  </option>
                  {layers.map((layer) => (
                    <option key={layer.z} value={layer.z}>
                      Z{layer.z}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={deleteSelection}
                  className="inline-flex items-center gap-1 rounded border border-rose-400/60 px-2 py-1 text-rose-100"
                >
                  <Eraser size={12} /> Delete
                </button>
              </div>
            ) : null}

            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_250px]">
              <div
                className="relative overflow-auto rounded-xl border border-slate-700 bg-[radial-gradient(circle_at_20%_20%,rgba(34,197,94,0.15),transparent_40%),radial-gradient(circle_at_80%_10%,rgba(14,165,233,0.12),transparent_38%),#0f172a] p-3"
                style={{ minHeight: 650 }}
              >
                <div className="relative mx-auto" style={{ width: boardWidth, height: boardHeight }}>
                  {Array.from({ length: boardCols * boardRows }, (_, idx) => {
                    const x = idx % boardCols;
                    const y = Math.floor(idx / boardCols);
                    const inMask = maskSet.has(`${x}:${y}`);
                    return (
                      <div
                        key={`cell-${x}-${y}`}
                        onDragOver={(e) => {
                          if (mode === 'edit' && inMask) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (mode === 'edit' && inMask) onCanvasDrop(e, x, y);
                        }}
                        className={`absolute rounded-md border ${
                          inMask
                            ? 'border-slate-700/60 bg-slate-800/35'
                            : 'border-transparent bg-transparent opacity-25'
                        }`}
                        style={{
                          left: x * CELL_SIZE + 12,
                          top: y * CELL_SIZE + boardTopPadding,
                          width: CELL_SIZE - 2,
                          height: CELL_SIZE - 2,
                        }}
                      />
                    );
                  })}

                  <AnimatePresence>
                    {(mode === 'playtest' ? playtest?.tiles ?? [] : allTiles)
                      .filter((tile) => (mode === 'playtest' ? true : visibleLayers.has(tile.z)))
                      .sort((a, b) => a.z - b.z)
                      .map((tile) => {
                        const blocked = mode === 'playtest' ? playBlockedSet.has(tile.id) : blockedMap.get(tile.id) ?? false;
                        const selected = selectedTileIds.has(tile.id);
                        const hoveredMatch = hoverCategory !== '' && hoverCategory === tile.category;
                        const isActiveLayerTile = tile.z === activeLayer;
                        const hasVisibleLayerAbove = highestVisibleLayer > tile.z;
                        const isBelowActive = tile.z < activeLayer;
                        const color = getCategoryColor(tile.category);
                        let layerOpacity = 1;
                        if (mode === 'edit') {
                          if (isActiveLayerTile) layerOpacity = 1;
                          else if (isBelowActive) layerOpacity = 0.2;
                          else layerOpacity = 0.65;
                          if (hasVisibleLayerAbove && tile.z < highestVisibleLayer) {
                            layerOpacity = Math.min(layerOpacity, 0.24);
                          }
                        }
                        return (
                          <motion.div
                            key={tile.id}
                            layout
                            initial={{ opacity: 0, scale: 0.85 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.85 }}
                            transition={{ duration: 0.18 }}
                            draggable={mode === 'edit'}
                            onDragStartCapture={(event) => {
                              event.dataTransfer.setData('application/json', JSON.stringify({ type: 'tile', tileId: tile.id }));
                            }}
                            onMouseEnter={() => setHoverCategory(tile.category)}
                            onMouseLeave={() => setHoverCategory('')}
                            onClick={(event) => {
                              if (mode === 'playtest') pickInPlaytest(tile.id);
                              else onTileClick(tile.id, event);
                            }}
                            className={`absolute flex cursor-pointer items-center justify-center rounded-lg border text-[10px] font-semibold leading-tight shadow-lg ${
                              blocked ? 'grayscale brightness-75' : ''
                            } ${selected ? 'ring-2 ring-cyan-300' : ''} ${hoveredMatch ? 'ring-2 ring-amber-300' : ''}`}
                            style={{
                              left: tile.x * CELL_SIZE + 12,
                              top: tile.y * CELL_SIZE + boardTopPadding - tile.z * HALF_LAYER_SHIFT,
                              width: CELL_SIZE - 6,
                              height: CELL_SIZE - 6,
                              borderColor: `${color}aa`,
                              background: `linear-gradient(145deg, ${color}66, #0f172a 70%)`,
                              opacity: layerOpacity,
                              filter: mode === 'edit' && isActiveLayerTile ? 'saturate(1.15) brightness(1.06)' : undefined,
                              boxShadow:
                                mode === 'edit' && isActiveLayerTile
                                  ? `0 0 0 1px ${color}77, 0 10px 20px rgba(2,6,23,0.55)`
                                  : undefined,
                              zIndex: 100 + tile.z,
                            }}
                          >
                            <span className="px-1 text-center text-[9px] text-white">{tile.item ?? tile.category}</span>
                          </motion.div>
                        );
                      })}
                  </AnimatePresence>
                </div>
              </div>

              <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-3">
                <div className="mb-2 text-xs text-slate-300">Mobile Preview (900x1600)</div>
                <div className="mx-auto w-[236px] rounded-[22px] border border-slate-600 bg-slate-900 p-2">
                  <div
                    className="relative overflow-hidden rounded-[16px] border border-slate-700 bg-slate-950"
                    style={{ width: stagePreviewDeviceWidth, height: stagePreviewDeviceHeight }}
                  >
                    <div className="absolute inset-2 flex items-center justify-center overflow-hidden rounded-md border border-slate-800">
                      <div
                        className="grid"
                        style={{
                          gridTemplateColumns: `repeat(${boardCols}, ${stagePreviewCellSize}px)`,
                          gap: `${stagePreviewGap}px`,
                          width: stagePreviewGridWidth,
                          height: stagePreviewGridHeight,
                        }}
                      >
                        {Array.from({ length: boardCols * boardRows }, (_, idx) => {
                          const x = idx % boardCols;
                          const y = Math.floor(idx / boardCols);
                          const key = `${x}:${y}`;
                          const inMask = maskSet.has(key);
                          const topTile = stagePreviewTopTilesByCell.get(key);
                          const tileColor = topTile ? getCategoryColor(topTile.category) : '';
                          return (
                            <div
                              key={`stage-preview-${key}`}
                              className="rounded-[2px] border"
                              style={{
                                width: stagePreviewCellSize,
                                height: stagePreviewCellSize,
                                borderColor: inMask ? '#334155' : '#1e293b',
                                background: topTile
                                  ? `linear-gradient(145deg, ${tileColor}aa, #0f172a 70%)`
                                  : inMask
                                    ? '#0f172a'
                                    : '#0b1221',
                                opacity: inMask || topTile ? 1 : 0.55,
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Live preview of current board on 900x1600 ratio: pattern {boardCols}x{boardRows}, tiles {allTiles.length}.
                </p>
              </div>
            </div>

            {mode === 'playtest' && playtest ? (
              <div className="mt-3 rounded-lg border border-slate-600 bg-slate-900/80 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>Tray ({playtest.tray.length}/7)</span>
                  <span>
                    {playtest.status === 'playing' && 'Playing'}
                    {playtest.status === 'win' && 'Win: level is clearable'}
                    {playtest.status === 'lose' && 'Lose: tray overflow'}
                  </span>
                </div>
                <div className="flex min-h-10 flex-wrap gap-1">
                  {playtest.tray.map((category, idx) => (
                    <span key={`${category}-${idx}`} className="rounded border border-slate-500 bg-slate-800 px-2 py-1 text-[11px]">
                      {category}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </div>

        {isCustomPatternOpen ? (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4">
            <div className="w-full max-w-6xl rounded-xl border border-slate-600 bg-slate-900 p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-slate-100">Custom Pattern Editor</h3>
                <button
                  type="button"
                  onClick={cancelCustomPatternDraft}
                  className="rounded border border-slate-500 px-2 py-1 text-xs text-slate-200"
                >
                  Close
                </button>
              </div>

              <div className="mb-3 grid gap-3 lg:grid-cols-[1fr_auto_auto]">
                <input
                  value={customDraft.name}
                  onChange={(event) => setCustomDraft((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="Pattern Name"
                  className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm"
                />
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-300">
                    Cols
                    <input
                      type="number"
                      min={4}
                      max={30}
                      value={customDraft.cols}
                      onChange={(event) => resizeCustomDraftGrid(Number(event.target.value), customDraft.rows)}
                      className="ml-1 w-16 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="text-xs text-slate-300">
                    Rows
                    <input
                      type="number"
                      min={4}
                      max={40}
                      value={customDraft.rows}
                      onChange={(event) => resizeCustomDraftGrid(customDraft.cols, Number(event.target.value))}
                      className="ml-1 w-16 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs"
                    />
                  </label>
                  <span className="rounded border border-slate-600 px-2 py-1 text-[11px] text-slate-300">
                    Grid: {customDraft.cols}x{customDraft.rows}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {DIFFICULTIES.map((difficulty) => (
                    <button
                      key={difficulty}
                      type="button"
                      onClick={() => setPatternEditDifficulty(difficulty)}
                      className={`rounded border px-2 py-1 text-xs ${
                        patternEditDifficulty === difficulty
                          ? 'border-cyan-300 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-600 text-slate-300'
                      }`}
                    >
                      Difficulty {difficulty} ({customDraft.masks[difficulty].size})
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div
                    className="mx-auto grid w-fit gap-1"
                    style={{ gridTemplateColumns: `repeat(${customDraft.cols}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: customDraft.cols * customDraft.rows }, (_, idx) => {
                      const x = idx % customDraft.cols;
                      const y = Math.floor(idx / customDraft.cols);
                      const key = `${x}:${y}`;
                      const active = customDraft.masks[patternEditDifficulty].has(key);
                      return (
                        <button
                          key={`draft-${key}`}
                          type="button"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            const nextValue = !active;
                            setPaintValue(nextValue);
                            setIsPaintingPattern(true);
                            setDraftPatternCell(x, y, nextValue);
                          }}
                          onMouseEnter={() => {
                            if (!isPaintingPattern) return;
                            setDraftPatternCell(x, y, paintValue);
                          }}
                          onMouseUp={() => setIsPaintingPattern(false)}
                          className={`h-6 w-6 rounded border transition ${
                            active
                              ? 'border-cyan-300 bg-cyan-500/40'
                              : 'border-slate-700 bg-slate-900 hover:border-slate-500'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <div className="mb-2 text-xs text-slate-300">Mobile Preview (900x1600)</div>
                  <div className="mx-auto w-[220px] rounded-[22px] border border-slate-600 bg-slate-900 p-2">
                    <div
                      className="relative overflow-hidden rounded-[16px] border border-slate-700 bg-slate-950"
                      style={{ width: previewDeviceWidth, height: previewDeviceHeight }}
                    >
                      <div className="absolute inset-2 flex items-center justify-center overflow-hidden rounded-md border border-slate-800">
                        <div
                          className="grid"
                          style={{
                            gridTemplateColumns: `repeat(${customDraft.cols}, ${previewCellSize}px)`,
                            gap: `${previewGap}px`,
                            width: previewGridWidth,
                            height: previewGridHeight,
                          }}
                        >
                          {Array.from({ length: customDraft.cols * customDraft.rows }, (_, idx) => {
                            const x = idx % customDraft.cols;
                            const y = Math.floor(idx / customDraft.cols);
                            const key = `${x}:${y}`;
                            const active = customDraft.masks[patternEditDifficulty].has(key);
                            return (
                              <div
                                key={`preview-${key}`}
                                className={`rounded-[2px] border ${active ? 'border-cyan-300 bg-cyan-500/60' : 'border-slate-800 bg-slate-900'}`}
                                style={{ width: previewCellSize, height: previewCellSize }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Active cells: {activeDraftMaskCount}. Auto-scaled preview in 900x1600 frame (grid {customDraft.cols}x{customDraft.rows},
                    cell {previewCellSize}px), always centered.
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-400">
                  You can fill one or multiple difficulty tabs. Confirm works as long as at least one tab has cells.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={resetCustomPatternDraft}
                    className="rounded border border-rose-400/60 px-3 py-1.5 text-xs text-rose-100"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={cancelCustomPatternDraft}
                    className="rounded border border-slate-500 px-3 py-1.5 text-xs text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmCustomPatternDraft}
                    className="rounded border border-emerald-400/70 bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-100"
                  >
                    Confirm
                  </button>
                </div>
              </div>
              {patternError ? <p className="mt-2 text-xs text-rose-300">{patternError}</p> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default App;
