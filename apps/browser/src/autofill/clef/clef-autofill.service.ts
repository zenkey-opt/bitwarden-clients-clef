import { firstValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AutofillSettingsServiceAbstraction } from "@bitwarden/common/autofill/services/autofill-settings.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { AnimationControlService } from "@bitwarden/common/platform/abstractions/animation-control.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { UserId } from "@bitwarden/common/types/guid";
import { TotpService } from "@bitwarden/common/vault/abstractions/totp.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import { BrowserApi } from "../../platform/browser/browser-api";
import { AutofillOutcome } from "../enums/autofill-outcome.enum";
import AutofillField from "../models/autofill-field";
import AutofillScript from "../models/autofill-script";
import { AUTOFILL_DENIED, AutofillOrchestrator } from "../orchestration";
import { PageDetail } from "../services/abstractions/autofill.service";
import AutofillService from "../services/autofill.service";

import { ClefApiClient } from "./clef-api.client";
import { buildCriteriaForCipher, serializePageDetailsForClef } from "./clef-dom-serializer";
import { ClefSettingsService } from "./clef-settings.service";
import {
  ClefAutofillResult,
  ClefErrorCodes,
  ClefFieldClassification,
  ClefFieldSlot,
  ClefFieldSlots,
} from "./clef-types";
import { resolveValueForClefSlot } from "./clef-value-formatter";

export type UpdateLastUsedCallback = (cipherId: string, userId: UserId) => Promise<void>;

export type SendTabFillMessageFn = (
  tab: chrome.tabs.Tab,
  message: Record<string, unknown>,
  options?: { frameId?: number },
) => Promise<unknown> | void;

export class ClefAutofillService {
  constructor(
    private readonly clefSettingsService: ClefSettingsService,
    private readonly clefApiClient: ClefApiClient,
    private readonly autofillOrchestrator: Pick<AutofillOrchestrator, "collectPageDetails">,
    private readonly autofillSettingsService: AutofillSettingsServiceAbstraction,
    private readonly totpService: TotpService,
    private readonly billingAccountProfileStateService: BillingAccountProfileStateService,
    private readonly accountService: AccountService,
    private readonly eventCollectionService: EventCollectionService,
    private readonly animationControlService: AnimationControlService,
    private readonly logService: LogService,
    private readonly updateLastUsedDate?: UpdateLastUsedCallback,
    private readonly sendTabMessage: SendTabFillMessageFn = (tab, msg, opts) =>
      BrowserApi.tabSendMessage(tab, msg, opts),
  ) {}

  async autofillTabWithClef(tab: chrome.tabs.Tab, cipher: CipherView): Promise<ClefAutofillResult> {
    const tabUrl = tab?.url;
    if (!tab || tab.id == null || !tabUrl || !cipher) {
      return AUTOFILL_DENIED;
    }

    const settings = await this.clefSettingsService.getSettings();
    if (!settings.enabled) {
      return {
        outcome: AutofillOutcome.Absent,
        clefErrorCode: ClefErrorCodes.Disabled,
      };
    }

    if (!this.clefSettingsService.isConfigured(settings)) {
      return {
        outcome: AutofillOutcome.Absent,
        clefErrorCode: ClefErrorCodes.NotConfigured,
      };
    }

    const pageDetailsList: PageDetail[] = await this.autofillOrchestrator.collectPageDetails(tab);
    if (!pageDetailsList || pageDetailsList.length === 0) {
      return {
        outcome: AutofillOutcome.Absent,
        clefErrorCode: ClefErrorCodes.NoMatchingFields,
      };
    }

    const activeAccount = await firstValueFrom(this.accountService.activeAccount$);
    let canAccessPremium = false;
    if (activeAccount?.id) {
      canAccessPremium = await firstValueFrom(
        this.billingAccountProfileStateService.hasPremiumFromAnySource$(activeAccount.id),
      );
    }
    const canUseTotp = Boolean(canAccessPremium || cipher.organizationUseTotp);
    let resolvedTotpCode: string | null = null;
    if (canUseTotp && cipher.type === CipherType.Login && cipher.login?.totp) {
      const totpResp = await firstValueFrom(this.totpService.getCode$(cipher.login.totp));
      resolvedTotpCode = totpResp?.code ?? null;
    }

    const showAnimations =
      (await firstValueFrom(this.animationControlService.enableAutofillAnimation$)) ?? true;

    let totalFilledFields = 0;
    let usedCacheAny = false;
    let encounteredApiError: string | undefined;
    const frameOutcomes: AutofillOutcome[] = [];

    const criteria = buildCriteriaForCipher(cipher);

    for (const pd of pageDetailsList) {
      if (pd.tab?.id !== tab.id || pd.tab?.url !== tabUrl) {
        frameOutcomes.push(AutofillOutcome.Denied);
        continue;
      }

      const serialized = serializePageDetailsForClef(pd.details, cipher, settings.onlyEmptyFields);
      if (serialized.candidates.length === 0) {
        frameOutcomes.push(AutofillOutcome.Absent);
        continue;
      }

      let classifications: Record<string, ClefFieldClassification> | null = null;

      if (settings.enableDomCache) {
        const cached = await this.clefSettingsService.getCachedMapping(serialized.formSignature);
        if (cached?.slotsByFieldKey) {
          classifications = cached.slotsByFieldKey;
          usedCacheAny = true;
        }
      }

      if (!classifications) {
        try {
          classifications = await this.clefApiClient.classifyFields(
            settings,
            serialized.stateJson,
            serialized.candidates,
            criteria,
          );
          if (settings.enableDomCache && Object.keys(classifications).length > 0) {
            await this.clefSettingsService.setCachedMapping(serialized.formSignature, {
              updatedAt: Date.now(),
              slotsByFieldKey: classifications,
            });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logService.warning(`[ClefAutofillService] Clef API call failed: ${message}`);
          encounteredApiError = message;
          frameOutcomes.push(AutofillOutcome.Absent);
          continue;
        }
      }

      // Filter candidates exceeding confidenceThreshold
      const accepted: Array<{ field: AutofillField; slot: ClefFieldSlot }> = [];
      for (const candidate of serialized.candidates) {
        const decision = classifications[candidate.fieldKey];
        if (!decision || decision.slot === ClefFieldSlots.None) {
          continue;
        }
        const effectiveScore = Math.max(decision.probability ?? 0, decision.confidence ?? 0);
        if (effectiveScore < settings.confidenceThreshold) {
          continue;
        }
        accepted.push({ field: candidate.field, slot: decision.slot });
      }

      if (accepted.length === 0) {
        frameOutcomes.push(AutofillOutcome.Absent);
        continue;
      }

      const presentSlotsInFrame = new Set<ClefFieldSlot>(accepted.map((a) => a.slot));
      const totpEntries = accepted.filter((a) => a.slot === ClefFieldSlots.LoginTotp);
      let totpSeenIndex = 0;

      const fillScript = new AutofillScript();
      fillScript.properties.delay_between_operations = 20;

      if (cipher.type === CipherType.Login) {
        fillScript.requiresInsecurePageConfirmation = this.checkInsecureHttpDowngrade(
          pd.details.url,
          cipher,
        );
        fillScript.untrustedIframe = this.checkUntrustedIframe(tabUrl, pd.details.url, pd.frameId);
      }

      let frameFilledCount = 0;
      for (const item of accepted) {
        const isTotp = item.slot === ClefFieldSlots.LoginTotp;
        const currentTotpIndex = isTotp ? totpSeenIndex++ : undefined;
        const value = resolveValueForClefSlot({
          field: item.field,
          slot: item.slot,
          cipher,
          presentSlotsInFrame,
          totpCode: resolvedTotpCode,
          totpSlotIndex: currentTotpIndex,
          totpSlotTotal: isTotp ? totpEntries.length : undefined,
        });

        if (value == null || value === "") {
          continue;
        }

        AutofillService.fillByOpid(fillScript, item.field, value);
        frameFilledCount++;
      }

      if (frameFilledCount === 0 || fillScript.script.length === 0) {
        frameOutcomes.push(AutofillOutcome.Absent);
        continue;
      }

      totalFilledFields += frameFilledCount;
      void this.sendTabMessage(
        tab,
        {
          command: "fillForm",
          fillScript,
          url: tabUrl,
          pageDetailsUrl: pd.details.url,
          showAnimations,
        },
        { frameId: pd.frameId },
      );
      frameOutcomes.push(AutofillOutcome.Filled);
    }

    if (
      frameOutcomes.includes(AutofillOutcome.Denied) &&
      !frameOutcomes.includes(AutofillOutcome.Filled)
    ) {
      return AUTOFILL_DENIED;
    }

    const filled = frameOutcomes.includes(AutofillOutcome.Filled);
    if (filled) {
      if (activeAccount?.id && this.updateLastUsedDate) {
        await this.updateLastUsedDate(cipher.id, activeAccount.id);
      }
      await this.eventCollectionService.collect(EventType.Cipher_ClientAutofilled, cipher.id);
    }

    const canAutoCopyTotp = canUseTotp
      ? await firstValueFrom(this.autofillSettingsService.autoCopyTotp$)
      : false;

    if (!filled) {
      return {
        outcome: AutofillOutcome.Absent,
        totp: resolvedTotpCode ?? undefined,
        canAutoCopyTotp: resolvedTotpCode ? canAutoCopyTotp : undefined,
        clefErrorCode: encounteredApiError
          ? ClefErrorCodes.ApiError
          : ClefErrorCodes.NoMatchingFields,
        clefErrorMessage: encounteredApiError,
      };
    }

    return {
      outcome: AutofillOutcome.Filled,
      totp: resolvedTotpCode ?? undefined,
      canAutoCopyTotp: resolvedTotpCode ? canAutoCopyTotp : undefined,
      filledFieldCount: totalFilledFields,
      usedCache: usedCacheAny,
    };
  }

  private checkInsecureHttpDowngrade(pageUrl: string, cipher: CipherView): boolean {
    if (!pageUrl?.startsWith("http://")) {
      return false;
    }
    const pageHost = Utils.getHostname(pageUrl);
    if (!pageHost) {
      return false;
    }
    return (cipher.login?.uris ?? []).some(
      (u) => u.uri?.startsWith("https://") && Utils.getHostname(u.uri) === pageHost,
    );
  }

  private checkUntrustedIframe(tabUrl: string, frameUrl: string, frameId: number): boolean {
    if (!frameId || frameId === 0) {
      return false;
    }
    const tabDomain = Utils.getDomain(tabUrl);
    const frameDomain = Utils.getDomain(frameUrl);
    return Boolean(tabDomain && frameDomain && tabDomain !== frameDomain);
  }
}
