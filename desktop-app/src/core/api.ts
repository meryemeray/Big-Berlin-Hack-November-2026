import type { EnforceAction, NutriGrade } from '../../../shared/contracts.ts';
import type { CodeKind, LockCodesResult, LockResult, LockStatus, ProtectionState } from './lock.ts';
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
  modelUninstall: 'model:uninstall',
  /** main → renderer: progress updates while downloading / importing the fine-tuned model. */
  modelDownloadProgress: 'model:download-progress',
  /** main → renderer: the Help menu item was chosen. */
  showHelp: 'app:show-help',

  lockStatus: 'lock:status',
  /** Allowed while locked: is the local model running, so filters stay applied? */
  lockProtection: 'lock:protection',
  lockBeginSetup: 'lock:begin-setup',
  lockDismissSetup: 'lock:dismiss-setup',
  lockSubmitSetup: 'lock:submit-setup',
  lockCancelSetupStep: 'lock:cancel-setup-step',
  lockFinishSetup: 'lock:finish-setup',
  lockUnlock: 'lock:unlock',
  lockSendCode: 'lock:send-code',
  lockVerifyCode: 'lock:verify-code',
  lockNow: 'lock:lock-now',
  lockBeginStepUp: 'lock:begin-step-up',
  lockCancelStepUp: 'lock:cancel-step-up',
  lockSetStrictMode: 'lock:set-strict-mode',
  lockNewBackupCodes: 'lock:new-backup-codes',
  lockRemove: 'lock:remove',
  /** renderer → main (send, not invoke): the user did something, push back the idle lock. */
  lockActivity: 'lock:activity',
  /** main → renderer: the lock changed by itself (idle, sleep) or after an action. */
  lockChanged: 'lock:changed',
} as const;

/** Channels that work while the app is locked. Unlocked-only lock settings are intentionally excluded. */
export const LOCK_CHANNELS: ReadonlySet<string> = new Set([
  IPC.lockStatus,
  IPC.lockProtection,
  IPC.lockBeginSetup,
  IPC.lockDismissSetup,
  IPC.lockSubmitSetup,
  IPC.lockCancelSetupStep,
  IPC.lockFinishSetup,
  IPC.lockUnlock,
  IPC.lockSendCode,
  IPC.lockVerifyCode,
  IPC.lockNow,
]);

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
    /** Removes a downloaded Ollama model and any local GGUF weights from userData/models. */
    uninstall(modelId: string): Promise<Result<ModelStatus>>;
    onDownloadProgress(listener: (progress: ModelDownloadProgress) => void): void;
  };
  /** The local app lock. Secrets never come back: only the status. */
  lock: {
    status(): Promise<LockStatus>;
    /** Whether filtering keeps going while locked (the local model is running). */
    protection(): Promise<ProtectionState>;
    /** From the App lock page, when no lock is set up yet. */
    beginSetup(): Promise<LockResult>;
    /** "Set up later". */
    dismissSetup(): Promise<LockResult>;
    /** Setup step 1: texts a code to confirm the number. */
    submitSetup(password: string, phone: string): Promise<LockResult>;
    cancelSetupStep(): Promise<LockResult>;
    /** Setup step 2: returns the backup codes, shown once. */
    finishSetup(code: string): Promise<LockCodesResult>;
    unlock(password: string): Promise<LockResult>;
    sendCode(): Promise<LockResult>;
    /** The second factor, for unlocking or a strict-mode fresh code. */
    verifyCode(kind: CodeKind, code: string): Promise<LockResult>;
    lockNow(): Promise<LockResult>;
    beginStepUp(): Promise<LockResult>;
    cancelStepUp(): Promise<LockResult>;
    setStrictMode(on: boolean): Promise<LockResult>;
    newBackupCodes(): Promise<LockCodesResult>;
    remove(): Promise<LockResult>;
    activity(): void;
    onChange(listener: (status: LockStatus) => void): void;
  };
  /** Called when the user picks Help › NutriGuard Help in the menu bar. */
  onShowHelp(listener: () => void): void;
}
