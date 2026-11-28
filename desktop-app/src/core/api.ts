import type { EnforceAction, NutriGrade } from '../../../shared/contracts.ts';
import type { AppSettings, SettingsPatch } from './settings.ts';

/** IPC channels between the renderer (through the preload bridge) and the main process. */
export const IPC = {
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  modelStatus: 'model:status',
  modelSelect: 'model:select',
  modelClearCache: 'model:clear-cache',
  modelTest: 'model:test',
  modelDownload: 'model:download',
  /** main → renderer: progress updates while downloading / importing the fine-tuned model. */
  modelDownloadProgress: 'model:download-progress',
  /** main → renderer: the Help menu item was chosen. */
  showHelp: 'app:show-help',
} as const;

export type ModelDownloadPhase = 'downloading' | 'importing' | 'switching' | 'ready' | 'error';

export interface ModelDownloadProgress {
  phase: ModelDownloadPhase;
  message: string;
  /** 0–100 when Content-Length is known during download. */
  percent?: number;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Which local bridge answers:
 * - `registry`: ml/experiments/nutriscore-v2/serve_local.py, lists models and can switch.
 * - `slm`: ml/distil-content-guard/serve_local(_mps).py, runs the one fine-tuned model.
 */
export type BridgeKind = 'registry' | 'slm';

/** GET /health of the local bridge, trimmed to what the app shows. */
export interface ModelStatus {
  bridgeUrl: string;
  kind: BridgeKind;
  activeModel: string;
  /** Where it runs, e.g. "heuristic", "mps", "cpu". */
  backend: string;
  /** Models that can actually run on this machine. */
  availableModels: string[];
  canSwitch: boolean;
  /** null when the bridge has no result cache. */
  cacheSize: number | null;
}

/** POST /classify, trimmed to what the "Try your filters" card shows. */
export interface TestVerdict {
  /** null when the bridge doesn't grade (the fine-tuned model reports health only). */
  grade: NutriGrade | null;
  action: EnforceAction;
  title: string;
  explanation: string;
  healthScore: number;
  confidence: number | null;
  modelId: string;
  inferenceMs: number;
}

export const MAX_TEST_TEXT = 2000;

/** Exposed to the renderer as `window.nutriguard` by the preload script. */
export interface NutriGuardApi {
  platform: string;
  settings: {
    get(): Promise<AppSettings>;
    update(patch: SettingsPatch): Promise<AppSettings>;
  };
  model: {
    /** Checks the bridge and re-applies the user's chosen model if the bridge forgot it. */
    status(): Promise<Result<ModelStatus>>;
    select(modelId: string): Promise<Result<ModelStatus>>;
    clearCache(): Promise<Result<ModelStatus>>;
    /** Classifies a sample post with the saved filters. */
    test(text: string): Promise<Result<TestVerdict>>;
    /** Downloads the fine-tuned LFM2.5-350M GGUF, imports it into Ollama, and activates it. */
    downloadFineTuned(): Promise<Result<ModelStatus>>;
    onDownloadProgress(listener: (progress: ModelDownloadProgress) => void): void;
  };
  /** Called when the user picks Help › NutriGuard Help in the menu bar. */
  onShowHelp(listener: () => void): void;
}
