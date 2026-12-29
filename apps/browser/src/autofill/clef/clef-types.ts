import { FillResult } from "../types/fill-result";

export const ClefConnectionModes = {
  Direct: "direct",
  Worker: "worker",
} as const;

export type ClefConnectionMode = (typeof ClefConnectionModes)[keyof typeof ClefConnectionModes];

export const ClefModels = {
  ClefFlash: "@cf/cloudflare/clef-flash",
  Clef: "@cf/cloudflare/clef",
  Clef2: "@cf/cloudflare/clef-2",
} as const;

export type ClefModel = (typeof ClefModels)[keyof typeof ClefModels];

export interface ClefSettings {
  enabled: boolean;
  connectionMode: ClefConnectionMode;
  cloudflareAccountId: string;
  cloudflareApiToken: string;
  model: string;
  workerEndpointUrl: string;
  workerAuthToken: string;
  confidenceThreshold: number;
  enableDomCache: boolean;
  onlyEmptyFields: boolean;
}

export const DEFAULT_CLEF_SETTINGS: Readonly<ClefSettings> = Object.freeze({
  enabled: true,
  connectionMode: ClefConnectionModes.Worker,
  cloudflareAccountId: "",
  cloudflareApiToken: "",
  model: ClefModels.ClefFlash,
  workerEndpointUrl: "",
  workerAuthToken: "",
  confidenceThreshold: 0.45,
  enableDomCache: true,
  onlyEmptyFields: false,
});

export const ClefFieldSlots = {
  None: "none",

  // Login slots
  LoginUsername: "login_username",
  LoginPassword: "login_password",
  LoginNewPassword: "login_new_password",
  LoginTotp: "login_totp",

  // Credit Card slots
  CardHolderName: "card_holder_name",
  CardNumber: "card_number",
  CardNumberPart1: "card_number_part1",
  CardNumberPart2: "card_number_part2",
  CardNumberPart3: "card_number_part3",
  CardNumberPart4: "card_number_part4",
  CardExpCombined: "card_exp_combined",
  CardExpMonth: "card_exp_month",
  CardExpYear: "card_exp_year",
  CardCvv: "card_cvv",
  CardBrand: "card_brand",

  // Identity / Address / Japanese form slots
  IdentityTitle: "identity_title",
  IdentityFullName: "identity_full_name",
  IdentityLastName: "identity_last_name",
  IdentityFirstName: "identity_first_name",
  IdentityMiddleName: "identity_middle_name",
  IdentityFuriganaFull: "identity_furigana_full",
  IdentityFuriganaLast: "identity_furigana_last",
  IdentityFuriganaFirst: "identity_furigana_first",
  IdentityUsername: "identity_username",
  IdentityCompany: "identity_company",
  IdentityEmail: "identity_email",
  IdentityPhoneFull: "identity_phone_full",
  IdentityPhonePart1: "identity_phone_part1",
  IdentityPhonePart2: "identity_phone_part2",
  IdentityPhonePart3: "identity_phone_part3",
  IdentityPostalFull: "identity_postal_full",
  IdentityPostalPart1: "identity_postal_part1",
  IdentityPostalPart2: "identity_postal_part2",
  IdentityCountry: "identity_country",
  IdentityState: "identity_state",
  IdentityCity: "identity_city",
  IdentityAddress1: "identity_address1",
  IdentityAddress2: "identity_address2",
  IdentityAddress3: "identity_address3",
  IdentityFullAddress: "identity_full_address",
  IdentitySsn: "identity_ssn",
  IdentityPassport: "identity_passport",
  IdentityLicense: "identity_license",
} as const;

export type BuiltInClefFieldSlot = (typeof ClefFieldSlots)[keyof typeof ClefFieldSlots];
export type CustomClefFieldSlot = `custom_${number}`;
export type ClefFieldSlot = BuiltInClefFieldSlot | CustomClefFieldSlot;

export interface ClefChoiceQuestion {
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
}

export interface ClefDecisionRequest {
  model?: string;
  state: string;
  questions: Record<string, ClefChoiceQuestion>;
}

export interface ClefChoiceAnswer {
  type: "choice";
  choice: string;
  probabilities?: Record<string, number>;
  confidence?: number;
}

export interface ClefDecisionResultPayload {
  model?: string;
  answers: Record<string, ClefChoiceAnswer>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

export interface ClefWorkersAiEnvelope {
  result?: ClefDecisionResultPayload;
  answers?: Record<string, ClefChoiceAnswer>;
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
}

export interface ClefFieldClassification {
  slot: ClefFieldSlot;
  probability: number;
  confidence: number;
}

export interface ClefCachedFormMapping {
  updatedAt: number;
  /** Maps field descriptor key (index + signature) to resolved semantic slot */
  slotsByFieldKey: Record<string, ClefFieldClassification>;
}

export const ClefErrorCodes = {
  Disabled: "clef_disabled",
  NotConfigured: "clef_not_configured",
  ApiError: "clef_api_error",
  NoMatchingFields: "clef_no_matching_fields",
} as const;

export type ClefErrorCode = (typeof ClefErrorCodes)[keyof typeof ClefErrorCodes];

export type ClefAutofillResult = FillResult & {
  filledFieldCount?: number;
  usedCache?: boolean;
  clefErrorCode?: ClefErrorCode;
  clefErrorMessage?: string;
};

export interface ClefConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  model?: string;
  selectedChoice?: string;
  message: string;
}

export const CLEF_FILL_CIPHER_FOR_POPUP_COMMAND = "clefFillCipherForPopup";
export const CLEF_TEST_CONNECTION_COMMAND = "clefTestConnection";
export const CLEF_LOAD_ACTION = "clef-autofill";
