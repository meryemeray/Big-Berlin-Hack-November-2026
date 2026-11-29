import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  type AppSettings,
  defaultSettings,
  mergeSettings,
  normalizeSettings,
} from '../core/settings.ts';

/**
 * Settings as a JSON file in the app's user-data folder. Updates are serialized and
 * written atomically (temp file + rename), so a crash never leaves a half-written file.
 */
export class SettingsStore {
  private loaded: Promise<AppSettings> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  get(): Promise<AppSettings> {
    this.loaded ??= this.read();
    return this.loaded;
  }

  /** Merges a (possibly untrusted) patch, persists it and returns the saved settings. */
  update(patch: unknown): Promise<AppSettings> {
    const run = this.queue.then(async () => {
      const next = mergeSettings(await this.get(), patch);
      await this.write(next);
      this.loaded = Promise.resolve(next);
      return next;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async getStrictMode(): Promise<boolean> {
    return (await this.get()).diet.strictModeLocked;
  }

  /**
   * The only way to change `diet.strictModeLocked`: called by the app lock, never by a
   * renderer patch (mergeSettings keeps the current value).
   */
  setStrictMode(on: boolean): Promise<void> {
    const run = this.queue.then(async () => {
      const current = await this.get();
      const next: AppSettings = { ...current, diet: { ...current.diet, strictModeLocked: on } };
      await this.write(next);
      this.loaded = Promise.resolve(next);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<AppSettings> {
    let text: string;
    try {
      text = await readFile(this.filePath, 'utf8');
    } catch {
      return defaultSettings(); // first launch
    }
    try {
      return normalizeSettings(JSON.parse(text));
    } catch {
      // Keep the broken file for debugging and start over with defaults.
      await rename(this.filePath, `${this.filePath}.corrupt`).catch(() => undefined);
      return defaultSettings();
    }
  }

  private async write(settings: AppSettings): Promise<void> {
    // Owner-only permissions (0700 dir / 0600 file) because saved filters can reveal sensitive
    // personal triggers (e.g. ED recovery or custom blocked words).
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const temp = `${this.filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      await writeFile(temp, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      await rename(temp, this.filePath);
    } catch (error) {
      await rm(temp, { force: true }).catch(() => undefined);
      throw error;
    }
  }
}
