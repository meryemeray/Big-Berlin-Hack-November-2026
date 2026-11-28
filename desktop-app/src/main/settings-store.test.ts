import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultSettings, setRule } from '../core/settings.ts';
import { SettingsStore } from './settings-store.ts';

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'nutriguard-settings-'));
  file = join(dir, 'nested', 'settings.json');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('SettingsStore', () => {
  it('returns defaults on first launch without writing', async () => {
    const store = new SettingsStore(file);
    expect(await store.get()).toEqual(defaultSettings());
    await expect(stat(file)).rejects.toThrow();
  });

  it('persists updates and reloads them', async () => {
    const diet = setRule(defaultSettings().diet, 'political_outrage_bait', 'skip');
    await new SettingsStore(file).update({ diet });
    const reloaded = await new SettingsStore(file).get();
    expect(reloaded.diet.rules.political_outrage_bait).toBe('skip');
    expect(reloaded.diet.preset).toBe('custom');
    // No temp files left behind.
    expect(await readdir(join(dir, 'nested'))).toEqual(['settings.json']);
  });

  it('keeps the file private to the user', async () => {
    await new SettingsStore(file).update({});
    if (process.platform !== 'win32') {
      expect((await stat(file)).mode & 0o777).toBe(0o600);
    }
  });

  it('serializes concurrent updates', async () => {
    const store = new SettingsStore(file);
    await Promise.all([
      store.update({ model: { modelId: 'base-lfm2-350m' } }),
      store.update({ model: { bridgeUrl: 'http://localhost:9000' } }),
    ]);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    expect(saved.model).toEqual({ bridgeUrl: 'http://localhost:9000', modelId: 'base-lfm2-350m' });
  });

  it('recovers from a corrupt file and keeps a copy', async () => {
    await new SettingsStore(file).update({});
    await writeFile(file, '{ not json');
    expect(await new SettingsStore(file).get()).toEqual(defaultSettings());
    expect(await readFile(`${file}.corrupt`, 'utf8')).toBe('{ not json');
  });
});
