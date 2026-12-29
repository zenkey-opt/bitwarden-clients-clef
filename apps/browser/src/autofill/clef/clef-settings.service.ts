import { firstValueFrom, map, Observable } from "rxjs";

import {
  AUTOFILL_SETTINGS_DISK,
  GlobalState,
  KeyDefinition,
  StateProvider,
} from "@bitwarden/common/platform/state";

import {
  ClefCachedFormMapping,
  ClefConnectionModes,
  ClefModels,
  ClefSettings,
  DEFAULT_CLEF_SETTINGS,
} from "./clef-types";

const MAX_CACHE_ENTRIES = 200;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function sanitizeSettings(raw: Partial<ClefSettings> | null | undefined): ClefSettings {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_CLEF_SETTINGS };
  }

  const thresholdNum = Number(raw.confidenceThreshold);
  const confidenceThreshold = Number.isFinite(thresholdNum)
    ? Math.min(0.95, Math.max(0.05, thresholdNum))
    : DEFAULT_CLEF_SETTINGS.confidenceThreshold;

  const connectionMode =
    raw.connectionMode === ClefConnectionModes.Worker
      ? ClefConnectionModes.Worker
      : ClefConnectionModes.Direct;

  const model =
    typeof raw.model === "string" && raw.model.trim().length > 0
      ? raw.model.trim()
      : ClefModels.ClefFlash;

  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_CLEF_SETTINGS.enabled,
    connectionMode,
    cloudflareAccountId:
      typeof raw.cloudflareAccountId === "string" ? raw.cloudflareAccountId.trim() : "",
    cloudflareApiToken:
      typeof raw.cloudflareApiToken === "string" ? raw.cloudflareApiToken.trim() : "",
    model,
    workerEndpointUrl:
      typeof raw.workerEndpointUrl === "string" ? raw.workerEndpointUrl.trim() : "",
    workerAuthToken: typeof raw.workerAuthToken === "string" ? raw.workerAuthToken.trim() : "",
    confidenceThreshold,
    enableDomCache:
      typeof raw.enableDomCache === "boolean"
        ? raw.enableDomCache
        : DEFAULT_CLEF_SETTINGS.enableDomCache,
    onlyEmptyFields:
      typeof raw.onlyEmptyFields === "boolean"
        ? raw.onlyEmptyFields
        : DEFAULT_CLEF_SETTINGS.onlyEmptyFields,
  };
}

const CLEF_SETTINGS_KEY = new KeyDefinition<ClefSettings>(AUTOFILL_SETTINGS_DISK, "clefSettings", {
  deserializer: (value) => sanitizeSettings(value),
});

const CLEF_DOM_CACHE_KEY = new KeyDefinition<Record<string, ClefCachedFormMapping>>(
  AUTOFILL_SETTINGS_DISK,
  "clefDomMappingCache",
  {
    deserializer: (value) => (value && typeof value === "object" ? value : {}),
  },
);

export class ClefSettingsService {
  private readonly settingsState: GlobalState<ClefSettings>;
  private readonly cacheState: GlobalState<Record<string, ClefCachedFormMapping>>;
  readonly settings$: Observable<ClefSettings>;

  constructor(stateProvider: StateProvider) {
    this.settingsState = stateProvider.getGlobal(CLEF_SETTINGS_KEY);
    this.cacheState = stateProvider.getGlobal(CLEF_DOM_CACHE_KEY);
    this.settings$ = this.settingsState.state$.pipe(map((s) => sanitizeSettings(s)));
  }

  async getSettings(): Promise<ClefSettings> {
    return await firstValueFrom(this.settings$);
  }

  async saveSettings(next: Partial<ClefSettings>): Promise<ClefSettings> {
    let saved: ClefSettings = { ...DEFAULT_CLEF_SETTINGS };
    await this.settingsState.update((current) => {
      saved = sanitizeSettings({ ...sanitizeSettings(current), ...next });
      return saved;
    });
    return saved;
  }

  isConfigured(settings: ClefSettings): boolean {
    if (settings.connectionMode === ClefConnectionModes.Worker) {
      return settings.workerEndpointUrl.length > 0;
    }
    return settings.cloudflareAccountId.length > 0 && settings.cloudflareApiToken.length > 0;
  }

  async getCachedMapping(
    signature: string,
    now: number = Date.now(),
  ): Promise<ClefCachedFormMapping | null> {
    const all = (await firstValueFrom(this.cacheState.state$)) ?? {};
    const entry = all[signature];
    if (!entry) {
      return null;
    }
    if (now - entry.updatedAt > CACHE_TTL_MS) {
      return null;
    }
    return entry;
  }

  async setCachedMapping(
    signature: string,
    mapping: ClefCachedFormMapping,
    now: number = Date.now(),
  ): Promise<void> {
    await this.cacheState.update((current) => {
      const next: Record<string, ClefCachedFormMapping> = {};
      const entries = Object.entries(current ?? {}).filter(
        ([key, item]) => key !== signature && item && now - item.updatedAt <= CACHE_TTL_MS,
      );
      entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);

      for (const [key, item] of entries.slice(0, MAX_CACHE_ENTRIES - 1)) {
        next[key] = item;
      }
      next[signature] = {
        updatedAt: now,
        slotsByFieldKey: mapping.slotsByFieldKey,
      };
      return next;
    });
  }

  async clearCache(): Promise<void> {
    await this.cacheState.update(() => ({}));
  }
}
