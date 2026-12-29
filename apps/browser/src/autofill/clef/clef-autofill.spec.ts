import { of } from "rxjs";

import { CipherType, FieldType } from "@bitwarden/common/vault/enums";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";

import { AutofillOutcome } from "../enums/autofill-outcome.enum";
import AutofillField from "../models/autofill-field";
import AutofillPageDetails from "../models/autofill-page-details";

import { ClefApiClient } from "./clef-api.client";
import { ClefAutofillService } from "./clef-autofill.service";
import { isClefMenuId, parseClefMenuId, buildClefCipherMenuItemId, CLEF_MENU_IDENTITY_ID } from "./clef-context-menu";
import { buildCriteriaForCipher, serializePageDetailsForClef } from "./clef-dom-serializer";
import { ClefSettingsService } from "./clef-settings.service";
import {
  ClefConnectionModes,
  ClefFieldSlots,
  ClefModels,
  ClefSettings,
  DEFAULT_CLEF_SETTINGS,
} from "./clef-types";
import { resolveValueForClefSlot, splitJapanesePhone } from "./clef-value-formatter";

function makeField(partial: Partial<AutofillField> & { opid: string }): AutofillField {
  return {
    elementNumber: 0,
    viewable: true,
    htmlID: null,
    htmlName: null,
    htmlClass: null,
    tabindex: null,
    title: null,
    tagName: "input",
    type: "text",
    ...partial,
  } as AutofillField;
}

describe("Cloudflare Clef Autofill Module", () => {
  describe("serializePageDetailsForClef", () => {
    it("never leaks field.value or URL query strings into stateJson", () => {
      const cipher = new CipherView();
      cipher.type = CipherType.Login;

      const pageDetails: AutofillPageDetails = {
        title: "Sign In",
        url: "https://portal.example.jp/auth/login?secret_token=NEVER_LEAK_ME",
        documentUrl: "https://portal.example.jp/auth/login?secret_token=NEVER_LEAK_ME",
        forms: {},
        collectedTimestamp: 1000,
        fields: [
          makeField({
            opid: "__0",
            htmlID: "login_id",
            placeholder: "メールアドレス",
            value: "existing-sensitive-user-input@example.jp",
          }),
          makeField({
            opid: "__1",
            type: "password",
            htmlName: "pwd",
            value: "SuperSecretPassword123!",
          }),
          makeField({
            opid: "__2",
            type: "hidden",
            htmlName: "csrf_token",
            value: "CSRF_HIDDEN_SECRET",
          }),
        ],
      };

      const serialized = serializePageDetailsForClef(pageDetails, cipher, false);
      expect(serialized.candidates).toHaveLength(2);
      expect(serialized.stateJson).not.toContain("NEVER_LEAK_ME");
      expect(serialized.stateJson).not.toContain("existing-sensitive-user-input");
      expect(serialized.stateJson).not.toContain("SuperSecretPassword123!");
      expect(serialized.stateJson).not.toContain("CSRF_HIDDEN_SECRET");
      expect(serialized.stateJson).toContain("メールアドレス");
    });
  });

  describe("ClefApiClient", () => {
    it("calls Cloudflare Workers AI direct REST endpoint and unwraps result.answers", async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          result: {
            model: "@cf/cloudflare/clef-flash",
            answers: {
              f_0: {
                type: "choice",
                choice: ClefFieldSlots.LoginUsername,
                probabilities: {
                  [ClefFieldSlots.LoginUsername]: 0.96,
                  [ClefFieldSlots.None]: 0.04,
                },
                confidence: 0.94,
              },
            },
          },
        }),
      });

      const client = new ClefApiClient(mockFetch as unknown as typeof fetch);
      const settings: ClefSettings = {
        ...DEFAULT_CLEF_SETTINGS,
        connectionMode: ClefConnectionModes.Direct,
        cloudflareAccountId: "acc_12345",
        cloudflareApiToken: "tok_secret",
        model: ClefModels.ClefFlash,
      };

      const cipher = new CipherView();
      cipher.type = CipherType.Login;
      const pageDetails: AutofillPageDetails = {
        title: "Login",
        url: "https://example.com/login",
        documentUrl: "https://example.com/login",
        forms: {},
        collectedTimestamp: 1,
        fields: [makeField({ opid: "__0", htmlName: "member_code", "label-tag": "会員ID" })],
      };

      const serialized = serializePageDetailsForClef(pageDetails, cipher, false);
      const criteria = buildCriteriaForCipher(cipher);
      const classified = await client.classifyFields(
        settings,
        serialized.stateJson,
        serialized.candidates,
        criteria,
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [calledUrl, init] = mockFetch.mock.calls[0];
      expect(calledUrl).toBe(
        "https://api.cloudflare.com/client/v4/accounts/acc_12345/ai/run/@cf/cloudflare/clef-flash",
      );
      expect(init.headers.Authorization).toBe("Bearer tok_secret");

      const firstKey = serialized.candidates[0].fieldKey;
      expect(classified[firstKey]).toEqual({
        slot: ClefFieldSlots.LoginUsername,
        probability: 0.96,
        confidence: 0.94,
      });
    });

    it("supports Cloudflare Worker proxy direct answers envelope", async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          answers: {
            f_0: {
              type: "choice",
              choice: ClefFieldSlots.CardCvv,
              probabilities: { [ClefFieldSlots.CardCvv]: 0.91 },
              confidence: 0.89,
            },
          },
        }),
      });

      const client = new ClefApiClient(mockFetch as unknown as typeof fetch);
      const settings: ClefSettings = {
        ...DEFAULT_CLEF_SETTINGS,
        connectionMode: ClefConnectionModes.Worker,
        workerEndpointUrl: "https://clef-proxy.example.workers.dev/decide",
        workerAuthToken: "worker_bearer_1",
      };

      const res = await client.queryDecisions(settings, "{}", {
        f_0: {
          type: "choice",
          instructions: "test",
          criteria: { [ClefFieldSlots.CardCvv]: "cvv", [ClefFieldSlots.None]: "none" },
        },
      });
      expect(res.answers.f_0.choice).toBe(ClefFieldSlots.CardCvv);
    });
  });

  describe("resolveValueForClefSlot (Japanese & Card forms)", () => {
    it("formats Japanese split postal code, split phone, prefecture <select>, and furigana", () => {
      const cipher = new CipherView();
      cipher.type = CipherType.Identity;
      const id = new IdentityView();
      id.lastName = "山田";
      id.firstName = "太郎";
      id.postalCode = "150-0001";
      id.state = "Tokyo";
      id.city = "渋谷区";
      id.address1 = "神宮前1-2-3";
      id.phone = "09012345678";
      cipher.identity = id;

      const kanaField = new FieldView();
      kanaField.type = FieldType.Text;
      kanaField.name = "フリガナ";
      kanaField.value = "やまだ たろう";
      cipher.fields = [kanaField];

      const present = new Set([
        ClefFieldSlots.IdentityFullName,
        ClefFieldSlots.IdentityPostalPart1,
        ClefFieldSlots.IdentityPostalPart2,
        ClefFieldSlots.IdentityState,
        ClefFieldSlots.IdentityPhonePart1,
        ClefFieldSlots.IdentityPhonePart2,
        ClefFieldSlots.IdentityPhonePart3,
        ClefFieldSlots.IdentityFuriganaLast,
      ]);

      expect(
        resolveValueForClefSlot({
          field: makeField({ opid: "1" }),
          slot: ClefFieldSlots.IdentityFullName,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("山田 太郎");

      expect(
        resolveValueForClefSlot({
          field: makeField({ opid: "2" }),
          slot: ClefFieldSlots.IdentityPostalPart1,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("150");

      expect(
        resolveValueForClefSlot({
          field: makeField({ opid: "3" }),
          slot: ClefFieldSlots.IdentityPostalPart2,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("0001");

      // Prefecture <select> where option text is 東京都 and value is JIS code "13"
      const prefSelect = makeField({
        opid: "4",
        tagName: "select",
        type: "select-one",
        selectInfo: {
          options: [
            ["選択してください", ""],
            ["東京都", "13"],
            ["大阪府", "27"],
          ],
        },
      });
      expect(
        resolveValueForClefSlot({
          field: prefSelect,
          slot: ClefFieldSlots.IdentityState,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("13");

      // Furigana auto-converted from Hiragana custom field ("やまだ") to Katakana ("ヤマダ")
      const kanaInput = makeField({
        opid: "5",
        "label-tag": "セイ（カタカナ）",
      });
      expect(
        resolveValueForClefSlot({
          field: kanaInput,
          slot: ClefFieldSlots.IdentityFuriganaLast,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("ヤマダ");

      expect(splitJapanesePhone("0312345678")).toEqual(["03", "1234", "5678"]);
      expect(splitJapanesePhone("090-1234-5678")).toEqual(["090", "1234", "5678"]);
    });

    it("formats split and combined credit card fields", () => {
      const cipher = new CipherView();
      cipher.type = CipherType.Card;
      const card = new CardView();
      card.cardholderName = "TARO YAMADA";
      card.number = "4111 2222 3333 4444";
      card.expMonth = "4";
      card.expYear = "2029";
      card.code = "123";
      cipher.card = card;

      const present = new Set([ClefFieldSlots.CardExpCombined]);
      expect(
        resolveValueForClefSlot({
          field: makeField({ opid: "c1", placeholder: "MM/YY" }),
          slot: ClefFieldSlots.CardExpCombined,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("04/29");

      expect(
        resolveValueForClefSlot({
          field: makeField({ opid: "c2" }),
          slot: ClefFieldSlots.CardNumberPart3,
          cipher,
          presentSlotsInFrame: present,
        }),
      ).toBe("3333");
    });
  });

  describe("ClefAutofillService end-to-end orchestration", () => {
    it("classifies page fields via Clef, caches mapping, and dispatches fillForm script", async () => {
      let cachedEntry: any = null;
      const mockSettingsService = {
        getSettings: jest.fn().mockResolvedValue({
          ...DEFAULT_CLEF_SETTINGS,
          cloudflareAccountId: "acc_1",
          cloudflareApiToken: "tok_1",
        }),
        isConfigured: jest.fn().mockReturnValue(true),
        getCachedMapping: jest.fn().mockImplementation(async () => cachedEntry),
        setCachedMapping: jest.fn().mockImplementation(async (_sig, entry) => {
          cachedEntry = entry;
        }),
      } as unknown as ClefSettingsService;

      const mockApiClient = {
        classifyFields: jest.fn().mockImplementation(async (_s, _state, candidates) => ({
          [candidates[0].fieldKey]: {
            slot: ClefFieldSlots.LoginUsername,
            probability: 0.95,
            confidence: 0.93,
          },
          [candidates[1].fieldKey]: {
            slot: ClefFieldSlots.LoginPassword,
            probability: 0.99,
            confidence: 0.98,
          },
        })),
      } as unknown as ClefApiClient;

      const tab = { id: 42, url: "https://app.example.jp/signin" } as chrome.tabs.Tab;
      const mockOrchestrator = {
        collectPageDetails: jest.fn().mockResolvedValue([
          {
            frameId: 0,
            tab,
            details: {
              title: "Sign In",
              url: "https://app.example.jp/signin",
              documentUrl: "https://app.example.jp/signin",
              forms: {},
              collectedTimestamp: 1,
              fields: [
                makeField({ opid: "__0", htmlName: "field_a", "label-left": "社員番号" }),
                makeField({ opid: "__1", type: "password", htmlName: "field_b" }),
              ],
            },
          },
        ]),
      };

      const sentMessages: Array<{ msg: any; opts: any }> = [];
      const service = new ClefAutofillService(
        mockSettingsService,
        mockApiClient,
        mockOrchestrator,
        { autoCopyTotp$: of(true) } as any,
        { getCode$: jest.fn().mockReturnValue(of({ code: "654321" })) } as any,
        { hasPremiumFromAnySource$: jest.fn().mockReturnValue(of(true)) } as any,
        { activeAccount$: of({ id: "user_1" }) } as any,
        { collect: jest.fn().mockResolvedValue(undefined) } as any,
        { enableAutofillAnimation$: of(true) } as any,
        { warning: jest.fn() } as any,
        jest.fn().mockResolvedValue(undefined),
        (_t, msg, opts) => {
          sentMessages.push({ msg, opts });
        },
      );

      const cipher = new CipherView();
      cipher.id = "cipher_1";
      cipher.type = CipherType.Login;
      const login = new LoginView();
      login.username = "E-10293";
      login.password = "CorrectHorseBatteryStaple";
      login.totp = "JBSWY3DPEHPK3PXP";
      cipher.login = login;

      const result1 = await service.autofillTabWithClef(tab, cipher);
      expect(result1.outcome).toBe(AutofillOutcome.Filled);
      expect(result1.filledFieldCount).toBe(2);
      expect("totp" in result1 ? result1.totp : undefined).toBe("654321");
      expect(result1.usedCache).toBe(false);
      expect(sentMessages).toHaveLength(1);
      expect(sentMessages[0].msg.command).toBe("fillForm");
      expect(sentMessages[0].msg.fillScript.script).toContainEqual([
        "fill_by_opid",
        "__0",
        "E-10293",
      ]);
      expect(sentMessages[0].msg.fillScript.script).toContainEqual([
        "fill_by_opid",
        "__1",
        "CorrectHorseBatteryStaple",
      ]);

      // Second fill on identical form hits cache without calling API
      const result2 = await service.autofillTabWithClef(tab, cipher);
      expect(result2.outcome).toBe(AutofillOutcome.Filled);
      expect(result2.usedCache).toBe(true);
      expect(mockApiClient.classifyFields).toHaveBeenCalledTimes(1);
    });
  });

  describe("clef-context-menu helpers", () => {
    it("encodes and parses Clef menu item IDs cleanly", () => {
      const id = buildClefCipherMenuItemId(CLEF_MENU_IDENTITY_ID, "cipher-uuid-123");
      expect(isClefMenuId(id)).toBe(true);
      expect(parseClefMenuId(id)).toEqual({
        parentCategory: CLEF_MENU_IDENTITY_ID,
        cipherOrActionId: "cipher-uuid-123",
      });
    });
  });
});
