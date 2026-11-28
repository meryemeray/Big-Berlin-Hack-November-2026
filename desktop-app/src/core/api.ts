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
} as const;

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** GET /health of the local bridge, trimmed to what the app shows. */
export interface ModelStatus {
  bridgeUrl: string;
  activeModel: string;
  backend: string;
  availableModels: string[];
  cacheSize: number;
}

/** POST /classify, trimmed to what the "Try your filters" card shows. */
export interface TestVerdict {
  grade: NutriGrade;
  action: EnforceAction;
  title: string;
  explanation: string;
  healthScore: number;
  confidence: number;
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
  };
}
