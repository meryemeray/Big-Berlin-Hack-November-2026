import type { ModelStatus, NutriGuardApi, Result } from '../core/api.ts';
import type { LockStatus } from '../core/lock.ts';
import type { AppSettings, SettingsPatch } from '../core/settings.ts';

type Listener<T> = (value: T) => void;

/** Asked before a save; false cancels it (e.g. strict mode and no fresh code). */
export type SaveGuard = (current: AppSettings, patch: SettingsPatch) => Promise<boolean>;

/** The app lock's status, kept fresh from every lock action and main-process event. */
export class LockState {
  private readonly listeners = new Set<Listener<LockStatus>>();

  constructor(public current: LockStatus) {}

  subscribe(listener: Listener<LockStatus>): void {
    this.listeners.add(listener);
    listener(this.current);
  }

  set(status: LockStatus): void {
    this.current = status;
    for (const listener of this.listeners) listener(status);
  }
}

/**
 * Settings as the renderer sees them. Changes apply locally right away, then the main
 * process validates and saves them; its copy wins. Only the newest save may update
 * the UI, so fast clicks never flicker back to an older state.
 */
export class SettingsState {
  private readonly listeners = new Set<Listener<AppSettings>>();
  private latest = 0;

  constructor(
    private readonly api: NutriGuardApi,
    public current: AppSettings,
    private readonly onSave: (ok: boolean) => void,
    private readonly guard?: SaveGuard,
  ) {}

  subscribe(listener: Listener<AppSettings>): void {
    this.listeners.add(listener);
    listener(this.current);
  }

  async update(patch: SettingsPatch): Promise<void> {
    if (this.guard && !(await this.guard(this.current, patch))) {
      this.set(this.current); // put the controls back the way they were
      return;
    }
    const request = ++this.latest;
    this.set({
      ...this.current,
      diet: patch.diet ?? this.current.diet,
      model: { ...this.current.model, ...patch.model },
    });
    try {
      const saved = await this.api.settings.update(patch);
      if (request === this.latest) this.set(saved);
      this.onSave(true);
    } catch {
      this.onSave(false);
      if (request === this.latest) await this.reload();
    }
  }

  /** Picks up changes the main process made itself (e.g. after switching models). */
  async reload(): Promise<void> {
    this.set(await this.api.settings.get());
  }

  private set(settings: AppSettings): void {
    this.current = settings;
    for (const listener of this.listeners) listener(settings);
  }
}

/** null while the first check is running. */
export type ModelState = Result<ModelStatus> | null;

/** Polls the local bridge so the sidebar and model page always show its real state. */
export class ModelMonitor {
  state: ModelState = null;
  private readonly listeners = new Set<Listener<ModelState>>();
  private seq = 0;

  constructor(private readonly api: NutriGuardApi) {}

  subscribe(listener: Listener<ModelState>): void {
    this.listeners.add(listener);
    listener(this.state);
  }

  start(intervalMs: number): void {
    void this.refresh();
    window.setInterval(() => {
      if (!document.hidden) void this.refresh();
    }, intervalMs);
  }

  /** Newest request wins, so a slow answer about an old address can't overwrite a new one. */
  async refresh(): Promise<ModelState> {
    return this.run(() => this.api.model.status());
  }

  async run(action: () => Promise<Result<ModelStatus>>): Promise<ModelState> {
    const request = ++this.seq;
    const result = await action();
    if (request === this.seq) this.set(result);
    return result;
  }

  private set(state: ModelState): void {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
}
