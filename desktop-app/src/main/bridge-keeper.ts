import type { ModelStatus, Result } from '../core/api.ts';
import type { ProtectionState } from '../core/lock.ts';
import { fallbackModel, preferredModel } from '../core/models.ts';
import type { AppSettings } from '../core/settings.ts';
import type { BridgeClient } from './bridge-client.ts';

/** How often the bridge is checked in the background, locked or not. */
export const KEEPER_INTERVAL_MS = 15_000;

type Bridge = Pick<BridgeClient, 'status' | 'pushDiet' | 'selectModel'>;

/**
 * Keeps the local bridge in step with the saved settings, whether or not the app is
 * unlocked: pushes the filters once the bridge is (back) online and re-applies the chosen
 * model after a bridge restart. The browser extension filters through the bridge, so this
 * keeps your filters applied while Sift is locked ("logged out").
 */
export class BridgeKeeper {
  private syncedBridgeUrl: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private online: boolean | null = null;

  constructor(
    private readonly settings: { get(): Promise<AppSettings> },
    private readonly bridge: Bridge,
    /** Signs pushes so the bridge takes them while locked or in strict mode. */
    private readonly token: () => string | null,
  ) {}

  /** Checks the bridge now; what the Local model page shows. */
  async check(): Promise<Result<ModelStatus>> {
    const { model, diet } = await this.settings.get();
    const status = await this.bridge.status(model.bridgeUrl);
    this.online = status.ok;
    if (!status.ok) {
      this.syncedBridgeUrl = null;
      return status;
    }

    // Push the saved filters once on startup and whenever the bridge comes back online.
    // Only mark synced after a confirmed push so transient failures retry on the next tick.
    if (this.syncedBridgeUrl !== model.bridgeUrl) {
      this.syncedBridgeUrl = model.bridgeUrl;
      void this.bridge
        .pushDiet(model.bridgeUrl, diet, this.token())
        .then((res) => {
          if (!res.ok || !res.data.synced) this.syncedBridgeUrl = null;
        })
        .catch(() => {
          this.syncedBridgeUrl = null;
        });
    }

    // The bridge only keeps its active model in memory: re-apply the user's pick after a restart,
    // upgraded to our latest fine-tuned model once that's installed (see preferredModel).
    // Signed with the app lock token so the bridge accepts it while locked or in strict mode.
    const { activeModel, availableModels, canSwitch } = status.data;
    const wanted = preferredModel(model.modelId, availableModels);
    if (wanted && wanted !== activeModel && availableModels.includes(wanted)) {
      return this.bridge.selectModel(model.bridgeUrl, wanted, this.token());
    }
    // The active model is gone (for example uninstalled while the bridge was unreachable):
    // move to another installed model so posts aren't sent to a deleted Ollama tag.
    if (canSwitch && activeModel && !availableModels.includes(activeModel)) {
      const fallback = fallbackModel(availableModels);
      if (fallback) return this.bridge.selectModel(model.bridgeUrl, fallback, this.token());
    }
    return status;
  }

  /** For the lock screen: does filtering keep going? From the last check, nothing private. */
  protection(): ProtectionState {
    return this.online === null ? 'checking' : this.online ? 'on' : 'offline';
  }

  /** After a save: push right away, without blocking the save if the bridge is offline. */
  push(saved: AppSettings): void {
    void this.bridge
      .pushDiet(saved.model.bridgeUrl, saved.diet, this.token())
      .then((res) => {
        this.syncedBridgeUrl = res.ok && res.data.synced ? saved.model.bridgeUrl : null;
      })
      .catch(() => {
        this.syncedBridgeUrl = null;
      });
  }

  start(intervalMs = KEEPER_INTERVAL_MS): void {
    this.stop();
    void this.check().catch(() => undefined);
    this.timer = setInterval(() => void this.check().catch(() => undefined), intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
