export type DifficultyBand = 'A' | 'B' | 'C' | 'D' | 'E';

export interface EditorTile {
  id: string;
  x: number;
  y: number;
  z: number;
  category: string;
  item?: string;
}

export interface EditorLayer {
  z: number;
  visible: boolean;
  tiles: EditorTile[];
}

export interface LevelMetadata {
  levelId: string;
  difficulty: DifficultyBand;
  targetOrders: string[];
  pattern: PatternName;
}

export interface ExportLevelJson {
  level_id: string;
  difficulty: DifficultyBand;
  layers: Array<{
    z: number;
    tiles: Array<{
      id: string;
      x: number;
      y: number;
      category: string;
    }>;
  }>;
}

export interface CategoryLibraryEntry {
  category: string;
  items: string[];
}

export type PatternName = 'Heart' | 'Butterfly' | 'Pyramid' | 'Square' | 'X-Shape' | 'Custom';

export interface SolvabilityResult {
  solvable: boolean;
  exploredNodes: number;
  message: string;
}

export interface AutoGenerateResult {
  layers: EditorLayer[];
  complexitySequence: number[];
  maxTrayBlockers: number;
  pattern: PatternName;
}
