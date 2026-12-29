import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import AutofillField from "../models/autofill-field";
import AutofillPageDetails from "../models/autofill-page-details";

import { ClefChoiceQuestion, ClefFieldSlots } from "./clef-types";

const NON_FILLABLE_INPUT_TYPES = new Set([
  "hidden",
  "submit",
  "button",
  "image",
  "reset",
  "file",
  "range",
  "color",
]);

const MAX_ATTR_LENGTH = 120;
const MAX_SELECT_OPTIONS_PREVIEW = 14;
const MAX_SELECT_OPTION_TEXT_LENGTH = 28;

export interface SanitizedFieldDescriptor {
  questionKey: string;
  fieldKey: string;
  opid: string;
  index: number;
  tag: string;
  type: string;
  id?: string;
  name?: string;
  placeholder?: string;
  autocomplete?: string;
  title?: string;
  labelTag?: string;
  labelAria?: string;
  labelLeft?: string;
  labelTop?: string;
  labelRight?: string;
  maxLength?: number;
  formOpid?: string;
  selectOptionsPreview?: string[];
  field: AutofillField;
}

export interface SerializedPageForClef {
  candidates: SanitizedFieldDescriptor[];
  stateJson: string;
  formSignature: string;
}

function cleanText(raw: string | null | undefined, maxLen = MAX_ATTR_LENGTH): string | undefined {
  if (!raw || typeof raw !== "string") {
    return undefined;
  }
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (!collapsed) {
    return undefined;
  }
  return collapsed.length > maxLen ? collapsed.slice(0, maxLen) : collapsed;
}

function extractSelectPreview(field: AutofillField): string[] | undefined {
  const options = field.selectInfo?.options;
  if (!Array.isArray(options) || options.length === 0) {
    return undefined;
  }
  const preview: string[] = [];
  for (let i = 0; i < Math.min(options.length, MAX_SELECT_OPTIONS_PREVIEW); i++) {
    const opt = options[i];
    if (Array.isArray(opt)) {
      const label = cleanText(String(opt[0] ?? opt[1] ?? ""), MAX_SELECT_OPTION_TEXT_LENGTH);
      if (label) {
        preview.push(label);
      }
    }
  }
  return preview.length > 0 ? preview : undefined;
}

/**
 * Checks whether a DOM field is eligible for Clef classification and value injection.
 */
export function isCandidateFieldForClef(field: AutofillField, onlyEmptyFields: boolean): boolean {
  if (!field || field.opid == null) {
    return false;
  }
  if (field.disabled || field.readonly || field["aria-disabled"] || field["aria-hidden"]) {
    return false;
  }
  const type = (field.type ?? "text").toLowerCase();
  if (NON_FILLABLE_INPUT_TYPES.has(type)) {
    return false;
  }
  if (!field.viewable && field.tagName?.toLowerCase() !== "select" && type !== "select-one") {
    return false;
  }
  if (onlyEmptyFields && typeof field.value === "string" && field.value.trim().length > 0) {
    // Note: <select> elements often have a placeholder default value, so only skip non-selects
    if (type !== "select-one" && field.tagName?.toLowerCase() !== "select") {
      return false;
    }
  }
  return true;
}

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function safeOriginAndPath(rawUrl: string): { origin: string; pathname: string } {
  try {
    const parsed = new URL(rawUrl);
    return { origin: parsed.origin, pathname: parsed.pathname };
  } catch {
    return { origin: "unknown", pathname: "/" };
  }
}

export function buildFieldStructuralKey(field: AutofillField, index: number): string {
  const parts = [
    String(index),
    (field.tagName ?? "").toLowerCase(),
    (field.type ?? "").toLowerCase(),
    cleanText(field.htmlID, 64) ?? "",
    cleanText(field.htmlName, 64) ?? "",
    cleanText(field.autoCompleteType, 48) ?? "",
    cleanText(field.placeholder, 48) ?? "",
    cleanText(field["label-tag"], 48) ?? "",
  ];
  return parts.join("|");
}

/**
 * Serializes AutofillPageDetails into a privacy-safe JSON state string for Cloudflare Clef.
 * Current field values (`field.value`) and query strings are NEVER included.
 */
export function serializePageDetailsForClef(
  pageDetails: AutofillPageDetails,
  cipher: CipherView,
  onlyEmptyFields: boolean,
): SerializedPageForClef {
  const { origin, pathname } = safeOriginAndPath(pageDetails.url || pageDetails.documentUrl || "");
  const candidates: SanitizedFieldDescriptor[] = [];

  const fields = pageDetails.fields ?? [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!isCandidateFieldForClef(field, onlyEmptyFields)) {
      continue;
    }

    const candidateIndex = candidates.length;
    const descriptor: SanitizedFieldDescriptor = {
      questionKey: `f_${candidateIndex}`,
      fieldKey: buildFieldStructuralKey(field, candidateIndex),
      opid: field.opid,
      index: candidateIndex,
      tag: (field.tagName ?? "input").toLowerCase(),
      type: (field.type ?? "text").toLowerCase(),
      id: cleanText(field.htmlID),
      name: cleanText(field.htmlName),
      placeholder: cleanText(field.placeholder),
      autocomplete: cleanText(field.autoCompleteType),
      title: cleanText(field.title),
      labelTag: cleanText(field["label-tag"]),
      labelAria: cleanText(field["label-aria"]),
      labelLeft: cleanText(field["label-left"]),
      labelTop: cleanText(field["label-top"]),
      labelRight: cleanText(field["label-right"], 64),
      maxLength:
        typeof field.maxLength === "number" && field.maxLength > 0 && field.maxLength < 1000
          ? field.maxLength
          : undefined,
      formOpid: cleanText(field.form, 32),
      selectOptionsPreview: extractSelectPreview(field),
      field,
    };
    candidates.push(descriptor);
  }

  const customFieldNames = (cipher.fields ?? [])
    .map((f) => cleanText(f.name, 64) ?? "")
    .filter((name) => name.length > 0);

  const signatureSource = JSON.stringify({
    origin,
    pathname,
    cipherType: cipher.type,
    customFieldNames,
    fields: candidates.map((c) => c.fieldKey),
  });
  const formSignature = `${origin}${pathname}#${cipher.type}#${fnv1aHash(signatureSource)}`;

  const formsSummary = Object.entries(pageDetails.forms ?? {}).map(([opid, form]) => ({
    formOpid: opid,
    id: cleanText(form.htmlID, 64),
    name: cleanText(form.htmlName, 64),
    actionPath: form.htmlAction ? safeOriginAndPath(form.htmlAction).pathname : undefined,
  }));

  const statePayload = {
    page: {
      origin,
      pathname,
      title: cleanText(pageDetails.title, 120),
    },
    forms: formsSummary.length > 0 ? formsSummary : undefined,
    fields: candidates.map((c) => ({
      key: c.questionKey,
      order: c.index,
      tag: c.tag,
      type: c.type,
      id: c.id,
      name: c.name,
      placeholder: c.placeholder,
      autocomplete: c.autocomplete,
      title: c.title,
      labelTag: c.labelTag,
      labelAria: c.labelAria,
      labelLeft: c.labelLeft,
      labelTop: c.labelTop,
      labelRight: c.labelRight,
      maxLength: c.maxLength,
      formOpid: c.formOpid,
      selectOptions: c.selectOptionsPreview,
    })),
  };

  return {
    candidates,
    stateJson: JSON.stringify(statePayload),
    formSignature,
  };
}

/**
 * Builds the `criteria` dictionary for Clef `choice` questions scoped to the selected cipher type
 * plus any custom fields defined on the cipher (only field names, never secret values).
 */
export function buildCriteriaForCipher(cipher: CipherView): Record<string, string> {
  const criteria: Record<string, string> = {
    [ClefFieldSlots.None]:
      "Unrelated field, search bar, promo/coupon code, comment, quantity, CSRF/honeypot, or no match",
  };

  if (cipher.type === CipherType.Login) {
    criteria[ClefFieldSlots.LoginUsername] =
      "Login identifier: username, user ID, member ID, login email address, or login phone number (ログインID・ユーザー名・メールアドレス・会員番号)";
    criteria[ClefFieldSlots.LoginPassword] =
      "Current account password input for signing in (パスワード)";
    criteria[ClefFieldSlots.LoginNewPassword] =
      "New password or password confirmation input on sign-up or password change (新しいパスワード・確認用パスワード)";
    criteria[ClefFieldSlots.LoginTotp] =
      "Two-factor authentication code, TOTP, one-time passcode, or single OTP digit box (認証コード・ワンタイムパスワード・2段階認証)";
  } else if (cipher.type === CipherType.Card) {
    criteria[ClefFieldSlots.CardHolderName] =
      "Cardholder name printed on credit/debit card (カード名義人)";
    criteria[ClefFieldSlots.CardNumber] =
      "Full credit or debit card number input (カード番号 14-19桁)";
    criteria[ClefFieldSlots.CardNumberPart1] =
      "1st 4-digit block of a split credit card number (カード番号1枠目)";
    criteria[ClefFieldSlots.CardNumberPart2] =
      "2nd block of a split credit card number (カード番号2枠目)";
    criteria[ClefFieldSlots.CardNumberPart3] =
      "3rd block of a split credit card number (カード番号3枠目)";
    criteria[ClefFieldSlots.CardNumberPart4] =
      "4th block of a split credit card number (カード番号4枠目)";
    criteria[ClefFieldSlots.CardExpCombined] =
      "Combined card expiration month and year in a single input such as MM/YY or MM/YYYY (有効期限 月/年 一体型)";
    criteria[ClefFieldSlots.CardExpMonth] =
      "Card expiration month input or dropdown MM (有効期限の「月」)";
    criteria[ClefFieldSlots.CardExpYear] =
      "Card expiration year input or dropdown YY/YYYY (有効期限の「年」)";
    criteria[ClefFieldSlots.CardCvv] =
      "Card security code, CVV, CVC, or CSC 3-4 digits (セキュリティコード)";
    criteria[ClefFieldSlots.CardBrand] =
      "Card brand/network selector such as Visa, Mastercard, JCB, Amex (カードブランド)";
  } else if (cipher.type === CipherType.Identity) {
    criteria[ClefFieldSlots.IdentityTitle] = "Honorific prefix or title such as Mr., Ms. (敬称)";
    criteria[ClefFieldSlots.IdentityFullName] =
      "Combined full name in a single field, Kanji/Romaji, NOT furigana/kana (氏名・お名前 フルネーム一体型)";
    criteria[ClefFieldSlots.IdentityLastName] =
      "Family name / surname / last name only, NOT furigana/kana (姓・苗字)";
    criteria[ClefFieldSlots.IdentityFirstName] =
      "Given name / first name only, NOT furigana/kana (名・下の名前)";
    criteria[ClefFieldSlots.IdentityMiddleName] = "Middle name (ミドルネーム)";
    criteria[ClefFieldSlots.IdentityFuriganaFull] =
      "Combined full name reading in Katakana or Hiragana (フリガナ・ふりがな フルネーム一体型)";
    criteria[ClefFieldSlots.IdentityFuriganaLast] =
      "Family name reading in Katakana or Hiragana (セイ・せい・姓フリガナ)";
    criteria[ClefFieldSlots.IdentityFuriganaFirst] =
      "Given name reading in Katakana or Hiragana (メイ・めい・名フリガナ)";
    criteria[ClefFieldSlots.IdentityCompany] =
      "Company, organization, employer, or school name (会社名・法人名・勤務先)";
    criteria[ClefFieldSlots.IdentityUsername] = "Account username, handle, or user ID (ユーザー名)";
    criteria[ClefFieldSlots.IdentityEmail] =
      "Email address or confirm email address (メールアドレス)";
    criteria[ClefFieldSlots.IdentityPhoneFull] =
      "Full telephone or mobile phone number in a single field (電話番号 一体型)";
    criteria[ClefFieldSlots.IdentityPhonePart1] =
      "1st part of split phone number: area/mobile prefix e.g. 090 or 03 (電話番号1枠目・市外局番)";
    criteria[ClefFieldSlots.IdentityPhonePart2] =
      "2nd/middle part of split phone number: local exchange (電話番号2枠目・市内局番)";
    criteria[ClefFieldSlots.IdentityPhonePart3] =
      "3rd/last part of split phone number: subscriber number (電話番号3枠目・加入者番号)";
    criteria[ClefFieldSlots.IdentityPostalFull] =
      "Full postal code or ZIP code in a single field e.g. 123-4567 or 1234567 (郵便番号 一体型)";
    criteria[ClefFieldSlots.IdentityPostalPart1] =
      "1st 3-digit part of split Japanese postal code e.g. 123 (郵便番号 上3桁)";
    criteria[ClefFieldSlots.IdentityPostalPart2] =
      "2nd 4-digit part of split Japanese postal code e.g. 4567 (郵便番号 下4桁)";
    criteria[ClefFieldSlots.IdentityCountry] = "Country or region input/dropdown (国・地域)";
    criteria[ClefFieldSlots.IdentityState] =
      "Prefecture, state, or province input/dropdown (都道府県・州)";
    criteria[ClefFieldSlots.IdentityCity] =
      "City, ward, town, or municipality (市区町村・郡)";
    criteria[ClefFieldSlots.IdentityAddress1] =
      "Street address line 1, town area and block/house number (町名・番地・丁目)";
    criteria[ClefFieldSlots.IdentityAddress2] =
      "Address line 2: building name, apartment, suite, floor, room number (建物名・マンション名・部屋番号)";
    criteria[ClefFieldSlots.IdentityAddress3] = "Address line 3 or additional delivery location";
    criteria[ClefFieldSlots.IdentityFullAddress] =
      "Single combined street address field covering city/street/building together (住所 一体型)";
    criteria[ClefFieldSlots.IdentitySsn] =
      "Social Security Number, My Number, or national tax ID (マイナンバー・SSN)";
    criteria[ClefFieldSlots.IdentityPassport] = "Passport number (パスポート番号)";
    criteria[ClefFieldSlots.IdentityLicense] = "Driver's license number (運転免許証番号)";
  }

  // Add non-furigana custom fields dynamically by their label name (never their value!)
  const customFields = cipher.fields ?? [];
  for (let i = 0; i < customFields.length; i++) {
    const fieldName = cleanText(customFields[i]?.name, 64);
    if (!fieldName) {
      continue;
    }
    criteria[`custom_${i}`] = `Custom vault field named "${fieldName}"`;
  }

  return criteria;
}

export function buildQuestionsForCandidates(
  candidates: SanitizedFieldDescriptor[],
  criteria: Record<string, string>,
): Record<string, ClefChoiceQuestion> {
  const questions: Record<string, ClefChoiceQuestion> = {};
  for (const candidate of candidates) {
    questions[candidate.questionKey] = {
      type: "choice",
      instructions: `Classify form field "${candidate.questionKey}" (order=${candidate.index}, tag=${candidate.tag}, type=${candidate.type}) into the most appropriate autofill data slot based on its labels, attributes, and surrounding fields in state.`,
      criteria,
    };
  }
  return questions;
}
