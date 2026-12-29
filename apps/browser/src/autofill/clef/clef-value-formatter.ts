import { FieldType } from "@bitwarden/common/vault/enums";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";

import AutofillField from "../models/autofill-field";

import { ClefFieldSlot, ClefFieldSlots } from "./clef-types";

const CJK_REGEX = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;

const JAPANESE_PREFECTURES: ReadonlyArray<readonly [kanji: string, short: string, romaji: string, jis: string]> = [
  ["北海道", "北海道", "hokkaido", "01"],
  ["青森県", "青森", "aomori", "02"],
  ["岩手県", "岩手", "iwate", "03"],
  ["宮城県", "宮城", "miyagi", "04"],
  ["秋田県", "秋田", "akita", "05"],
  ["山形県", "山形", "yamagata", "06"],
  ["福島県", "福島", "fukushima", "07"],
  ["茨城県", "茨城", "ibaraki", "08"],
  ["栃木県", "栃木", "tochigi", "09"],
  ["群馬県", "群馬", "gunma", "10"],
  ["埼玉県", "埼玉", "saitama", "11"],
  ["千葉県", "千葉", "chiba", "12"],
  ["東京都", "東京", "tokyo", "13"],
  ["神奈川県", "神奈川", "kanagawa", "14"],
  ["新潟県", "新潟", "niigata", "15"],
  ["富山県", "富山", "toyama", "16"],
  ["石川県", "石川", "ishikawa", "17"],
  ["福井県", "福井", "fukui", "18"],
  ["山梨県", "山梨", "yamanashi", "19"],
  ["長野県", "長野", "nagano", "20"],
  ["岐阜県", "岐阜", "gifu", "21"],
  ["静岡県", "静岡", "shizuoka", "22"],
  ["愛知県", "愛知", "aichi", "23"],
  ["三重県", "三重", "mie", "24"],
  ["滋賀県", "滋賀", "shiga", "25"],
  ["京都府", "京都", "kyoto", "26"],
  ["大阪府", "大阪", "osaka", "27"],
  ["兵庫県", "兵庫", "hyogo", "28"],
  ["奈良県", "奈良", "nara", "29"],
  ["和歌山県", "和歌山", "wakayama", "30"],
  ["鳥取県", "鳥取", "tottori", "31"],
  ["島根県", "島根", "shimane", "32"],
  ["岡山県", "岡山", "okayama", "33"],
  ["広島県", "広島", "hiroshima", "34"],
  ["山口県", "山口", "yamaguchi", "35"],
  ["徳島県", "徳島", "tokushima", "36"],
  ["香川県", "香川", "kagawa", "37"],
  ["愛媛県", "愛媛", "ehime", "38"],
  ["高知県", "高知", "kochi", "39"],
  ["福岡県", "福岡", "fukuoka", "40"],
  ["佐賀県", "佐賀", "saga", "41"],
  ["長崎県", "長崎", "nagasaki", "42"],
  ["熊本県", "熊本", "kumamoto", "43"],
  ["大分県", "大分", "oita", "44"],
  ["宮崎県", "宮崎", "miyazaki", "45"],
  ["鹿児島県", "鹿児島", "kagoshima", "46"],
  ["沖縄県", "沖縄", "okinawa", "47"],
];

const COUNTRY_SYNONYMS: ReadonlyArray<readonly string[]> = [
  ["jp", "jpn", "japan", "日本", "日本国", "392"],
  ["us", "usa", "united states", "united states of america", "アメリカ", "米国"],
  ["gb", "gbr", "uk", "united kingdom", "イギリス", "英国"],
  ["kr", "kor", "south korea", "korea", "韓国", "大韓民国"],
  ["cn", "chn", "china", "中国", "中華人民共和国"],
  ["tw", "twn", "taiwan", "台湾"],
  ["hk", "hkg", "hong kong", "香港"],
  ["sg", "sgp", "singapore", "シンガポール"],
  ["au", "aus", "australia", "オーストラリア"],
  ["ca", "can", "canada", "カナダ"],
  ["de", "deu", "germany", "ドイツ"],
  ["fr", "fra", "france", "フランス"],
];

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

function isSelectField(field: AutofillField): boolean {
  return (
    field.type === "select-one" ||
    field.tagName?.toLowerCase() === "select" ||
    Array.isArray(field.selectInfo?.options)
  );
}

function combinedFieldHints(field: AutofillField): string {
  return [
    field.placeholder,
    field["label-tag"],
    field["label-left"],
    field["label-top"],
    field["label-right"],
    field["label-aria"],
    field.htmlName,
    field.htmlID,
    field.title,
  ]
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .join(" ");
}

export function hiraganaToKatakana(text: string): string {
  return text.replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
}

export function katakanaToHiragana(text: string): string {
  return text.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function adaptKanaScript(value: string, field: AutofillField): string {
  const hints = combinedFieldHints(field);
  if (/ひらがな|平仮名|ふりがな/.test(hints) && !/カタカナ|片仮名|フリガナ/.test(hints)) {
    return katakanaToHiragana(value);
  }
  if (/カタカナ|片仮名|フリガナ|カナ/.test(hints)) {
    return hiraganaToKatakana(value);
  }
  return value;
}

function findCustomFieldByPatterns(
  fields: FieldView[] | null | undefined,
  patterns: RegExp[],
): string | null {
  if (!fields?.length) {
    return null;
  }
  for (const f of fields) {
    const name = f.name?.trim();
    const val = f.value?.trim();
    if (!name || !val) {
      continue;
    }
    if (patterns.some((rx) => rx.test(name))) {
      return val;
    }
  }
  return null;
}

function resolveFurigana(
  cipher: CipherView,
  part: "full" | "last" | "first",
  field: AutofillField,
): string | null {
  const fields = cipher.fields;
  const lastKana = findCustomFieldByPatterns(fields, [
    /^(セイ|せい|姓カナ|姓かな|姓フリガナ|姓ふりがな|last[_\s-]*kana|family[_\s-]*kana)$/i,
  ]);
  const firstKana = findCustomFieldByPatterns(fields, [
    /^(メイ|めい|名カナ|名かな|名フリガナ|名ふりがな|first[_\s-]*kana|given[_\s-]*kana)$/i,
  ]);
  const fullKana = findCustomFieldByPatterns(fields, [
    /^(フリガナ|ふりがな|カナ|かな|氏名カナ|氏名かな|furigana|kana|name[_\s-]*kana)$/i,
  ]);

  let raw: string | null = null;
  if (part === "full") {
    if (fullKana) {
      raw = fullKana;
    } else if (lastKana || firstKana) {
      raw = [lastKana, firstKana].filter(Boolean).join(" ");
    }
  } else if (part === "last") {
    if (lastKana) {
      raw = lastKana;
    } else if (fullKana) {
      const tokens = fullKana.split(/[\s　]+/);
      raw = tokens[0] ?? null;
    }
  } else {
    if (firstKana) {
      raw = firstKana;
    } else if (fullKana) {
      const tokens = fullKana.split(/[\s　]+/);
      raw = tokens.length > 1 ? tokens.slice(1).join(" ") : null;
    }
  }

  return raw ? adaptKanaScript(raw, field) : null;
}

function splitPostalCode(postal: string | null | undefined): [string, string] | null {
  if (!postal) {
    return null;
  }
  const hyphenMatch = postal.trim().match(/^(\d{3})[-\sー－](\d{4})$/);
  if (hyphenMatch) {
    return [hyphenMatch[1], hyphenMatch[2]];
  }
  const digits = postal.replace(/\D/g, "");
  if (digits.length === 7) {
    return [digits.slice(0, 3), digits.slice(3, 7)];
  }
  return null;
}

function formatFullPostalCode(postal: string | null | undefined, field: AutofillField): string | null {
  if (!postal?.trim()) {
    return null;
  }
  const digits = postal.replace(/\D/g, "");
  const hints = combinedFieldHints(field);
  const prefersNoHyphen =
    field.maxLength === 7 ||
    /ハイフンなし|ハイフン不要|\b\d{7}\b/.test(hints);
  const prefersHyphen = /\d{3}-\d{4}|ハイフンあり/.test(hints) && field.maxLength !== 7;

  if (digits.length === 7) {
    if (prefersNoHyphen) {
      return digits;
    }
    if (prefersHyphen) {
      return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    }
  }
  return postal.trim();
}

export function splitJapanesePhone(phone: string | null | undefined): [string, string, string] | null {
  if (!phone?.trim()) {
    return null;
  }
  const cleaned = phone.trim().replace(/^\+81[-\s]?/, "0");
  const delimited = cleaned.split(/[-\s()ー－]+/).filter((p) => /^\d+$/.test(p));
  if (delimited.length === 3) {
    return [delimited[0], delimited[1], delimited[2]];
  }
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 11) {
    // 090/080/070/050-XXXX-XXXX
    return [digits.slice(0, 3), digits.slice(3, 7), digits.slice(7, 11)];
  }
  if (digits.length === 10) {
    if (/^0[36]/.test(digits)) {
      // Tokyo (03) / Osaka (06): 2-4-4
      return [digits.slice(0, 2), digits.slice(2, 6), digits.slice(6, 10)];
    }
    if (/^0120|^0800/.test(digits)) {
      return [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7, 10)];
    }
    // Standard regional 3-3-4
    return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 10)];
  }
  return null;
}

function formatFullPhone(phone: string | null | undefined, field: AutofillField): string | null {
  if (!phone?.trim()) {
    return null;
  }
  const digits = phone.trim().replace(/^\+81[-\s]?/, "0").replace(/\D/g, "");
  const hints = combinedFieldHints(field);
  const prefersNoHyphen =
    field.maxLength === 11 ||
    field.maxLength === 10 ||
    /ハイフンなし|ハイフン不要|\b0\d{9,10}\b/.test(hints);

  if (prefersNoHyphen && digits.length >= 10) {
    return digits;
  }
  if (/\d{2,4}-\d{2,4}-\d{4}|ハイフンあり/.test(hints) && !phone.includes("-")) {
    const parts = splitJapanesePhone(phone);
    if (parts) {
      return parts.join("-");
    }
  }
  return phone.trim();
}

function splitCardNumber(cardNumber: string | null | undefined): string[] | null {
  if (!cardNumber) {
    return null;
  }
  const digits = cardNumber.replace(/\D/g, "");
  if (digits.length === 16) {
    return [digits.slice(0, 4), digits.slice(4, 8), digits.slice(8, 12), digits.slice(12, 16)];
  }
  if (digits.length === 15) {
    // Amex 4-6-5
    return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 15)];
  }
  if (digits.length === 14) {
    // Diners 4-6-4
    return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 14)];
  }
  return null;
}

function matchSelectOption(
  field: AutofillField,
  candidates: string[],
  allowSubstring = false,
): string | null {
  const options: Array<[string, string]> | undefined = field.selectInfo?.options;
  if (!Array.isArray(options) || options.length === 0) {
    return null;
  }

  const normalizedCandidates = candidates
    .map((c) => c.trim().toLowerCase())
    .filter((c) => c.length > 0);

  for (const target of normalizedCandidates) {
    for (const opt of options) {
      if (!Array.isArray(opt)) {
        continue;
      }
      const text = String(opt[0] ?? "").trim();
      const val = String(opt[1] ?? opt[0] ?? "");
      const textLower = text.toLowerCase();
      const valLower = val.trim().toLowerCase();
      // Angular reactive select values sometimes look like "1: 2028"
      const strippedValLower = valLower.includes(":")
        ? valLower.slice(valLower.indexOf(":") + 1).trim()
        : valLower;

      if (textLower === target || valLower === target || strippedValLower === target) {
        return val;
      }
    }
  }

  if (allowSubstring) {
    for (const target of normalizedCandidates) {
      if (target.length < 2) {
        continue;
      }
      for (const opt of options) {
        if (!Array.isArray(opt)) {
          continue;
        }
        const text = String(opt[0] ?? "").trim().toLowerCase();
        const val = String(opt[1] ?? opt[0] ?? "");
        if (text.includes(target)) {
          return val;
        }
      }
    }
  }

  return null;
}

function formatStateValue(rawState: string | null | undefined, field: AutofillField): string | null {
  if (!rawState?.trim()) {
    return null;
  }
  const trimmed = rawState.trim();
  const lower = trimmed.toLowerCase().replace(/\s+prefecture$/, "");
  const prefEntry = JAPANESE_PREFECTURES.find(
    ([kanji, short, romaji, jis]) =>
      kanji === trimmed || short === trimmed || romaji === lower || jis === trimmed,
  );

  if (isSelectField(field)) {
    const candidates = prefEntry
      ? [prefEntry[0], prefEntry[1], prefEntry[2], prefEntry[3], String(Number(prefEntry[3]))]
      : [trimmed];
    return matchSelectOption(field, candidates, true);
  }

  return prefEntry ? prefEntry[0] : trimmed;
}

function formatCountryValue(
  rawCountry: string | null | undefined,
  field: AutofillField,
): string | null {
  if (!rawCountry?.trim()) {
    return null;
  }
  const trimmed = rawCountry.trim();
  const lower = trimmed.toLowerCase();
  const group = COUNTRY_SYNONYMS.find((synonyms) => synonyms.includes(lower));
  const candidates = group ? [trimmed, ...group] : [trimmed];

  if (isSelectField(field)) {
    return matchSelectOption(field, candidates, false);
  }
  return trimmed;
}

function formatCardExpMonth(card: CardView, field: AutofillField): string | null {
  if (!card.expMonth?.trim()) {
    return null;
  }
  const monthNum = parseInt(card.expMonth.trim(), 10);
  if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
    return card.expMonth.trim();
  }
  const padded = String(monthNum).padStart(2, "0");
  const unpadded = String(monthNum);
  const monthEn = MONTH_NAMES[monthNum - 1];

  if (isSelectField(field)) {
    const matched = matchSelectOption(field, [
      padded,
      unpadded,
      `${unpadded}月`,
      `${padded}月`,
      monthEn,
      monthEn.slice(0, 3),
    ]);
    if (matched != null) {
      return matched;
    }
    const options = field.selectInfo?.options;
    if (Array.isArray(options)) {
      if (options.length === 12 && options[monthNum - 1]?.[1] != null) {
        return String(options[monthNum - 1][1]);
      }
      if (options.length === 13 && options[monthNum]?.[1] != null) {
        return String(options[monthNum][1]);
      }
    }
    return null;
  }

  const hints = combinedFieldHints(field).toLowerCase();
  if (field.maxLength === 2 || hints.includes("mm")) {
    return padded;
  }
  return unpadded;
}

function formatCardExpYear(card: CardView, field: AutofillField): string | null {
  if (!card.expYear?.trim()) {
    return null;
  }
  const raw = card.expYear.trim().replace(/\D/g, "");
  if (!raw) {
    return null;
  }
  const century = String(new Date().getFullYear()).slice(0, 2);
  const year4 = raw.length === 2 ? `${century}${raw}` : raw.slice(-4);
  const year2 = year4.slice(-2);

  if (isSelectField(field)) {
    return matchSelectOption(field, [year4, year2, `${year4}年`, `${year2}年`]);
  }

  const hints = combinedFieldHints(field).toLowerCase();
  if (field.maxLength === 2 || (hints.includes("yy") && !hints.includes("yyyy"))) {
    return year2;
  }
  if (field.maxLength === 4 || hints.includes("yyyy")) {
    return year4;
  }
  return raw;
}

function formatCardExpCombined(card: CardView, field: AutofillField): string | null {
  if (!card.expMonth?.trim() || !card.expYear?.trim()) {
    return null;
  }
  const monthNum = parseInt(card.expMonth.trim(), 10);
  if (!Number.isFinite(monthNum)) {
    return null;
  }
  const mm = String(monthNum).padStart(2, "0");
  const rawYear = card.expYear.trim().replace(/\D/g, "");
  const century = String(new Date().getFullYear()).slice(0, 2);
  const yyyy = rawYear.length === 2 ? `${century}${rawYear}` : rawYear.slice(-4);
  const yy = yyyy.slice(-2);

  const hints = combinedFieldHints(field);
  const use4DigitYear = /yyyy/i.test(hints) || field.maxLength === 7;
  const yearPart = use4DigitYear ? yyyy : yy;
  const noDelimiter = field.maxLength === 4 || /\bmmyy\b/i.test(hints);
  const delimiter = noDelimiter ? "" : hints.includes("-") ? "-" : "/";

  if (/yy[/-]?mm/i.test(hints)) {
    return `${yearPart}${delimiter}${mm}`;
  }
  return `${mm}${delimiter}${yearPart}`;
}

function formatFullName(identity: IdentityView): string | null {
  const first = identity.firstName?.trim() ?? "";
  const middle = identity.middleName?.trim() ?? "";
  const last = identity.lastName?.trim() ?? "";
  if (!first && !last) {
    return null;
  }
  if (CJK_REGEX.test(first) || CJK_REGEX.test(last)) {
    return [last, middle, first].filter((p) => p.length > 0).join(" ");
  }
  return [first, middle, last].filter((p) => p.length > 0).join(" ");
}

function formatFullAddress(
  identity: IdentityView,
  presentSlotsInFrame: ReadonlySet<ClefFieldSlot>,
): string | null {
  const includeState = !presentSlotsInFrame.has(ClefFieldSlots.IdentityState);
  const includeCity = !presentSlotsInFrame.has(ClefFieldSlots.IdentityCity);

  const isJapanese =
    CJK_REGEX.test(identity.state ?? "") ||
    CJK_REGEX.test(identity.city ?? "") ||
    CJK_REGEX.test(identity.address1 ?? "");

  const parts = isJapanese
    ? [
        includeState ? identity.state?.trim() : "",
        includeCity ? identity.city?.trim() : "",
        identity.address1?.trim(),
        identity.address2?.trim(),
        identity.address3?.trim(),
      ].filter((p): p is string => !!p && p.length > 0)
    : [
        identity.address1?.trim(),
        identity.address2?.trim(),
        identity.address3?.trim(),
        includeCity ? identity.city?.trim() : "",
        includeState ? identity.state?.trim() : "",
      ].filter((p): p is string => !!p && p.length > 0);

  if (parts.length === 0) {
    return null;
  }
  return isJapanese ? parts.join(" ") : parts.join(", ");
}

function resolveCustomFieldValue(
  cipher: CipherView,
  customIndex: number,
  field: AutofillField,
): string | null {
  const customField = cipher.fields?.[customIndex];
  if (!customField) {
    return null;
  }
  let rawVal: string | null = null;
  if (customField.type === FieldType.Linked) {
    if (customField.linkedId == null) {
      return null;
    }
    const linked = cipher.linkedFieldValue(customField.linkedId);
    rawVal = linked != null ? String(linked) : null;
  } else if (customField.type === FieldType.Boolean) {
    rawVal = customField.value ?? "false";
  } else {
    rawVal = customField.value ?? null;
  }

  if (!rawVal) {
    return null;
  }
  if (isSelectField(field)) {
    return matchSelectOption(field, [rawVal], true);
  }
  return rawVal;
}

export interface ResolveFieldValueContext {
  field: AutofillField;
  slot: ClefFieldSlot;
  cipher: CipherView;
  presentSlotsInFrame: ReadonlySet<ClefFieldSlot>;
  totpCode?: string | null;
  totpSlotIndex?: number;
  totpSlotTotal?: number;
}

/**
 * Resolves the concrete DOM value to inject into `field` for a Clef-classified semantic `slot`.
 */
export function resolveValueForClefSlot(ctx: ResolveFieldValueContext): string | null {
  const { field, slot, cipher, presentSlotsInFrame } = ctx;

  if (slot === ClefFieldSlots.None) {
    return null;
  }

  if (slot.startsWith("custom_")) {
    const idx = parseInt(slot.slice("custom_".length), 10);
    return Number.isFinite(idx) ? resolveCustomFieldValue(cipher, idx, field) : null;
  }

  // Login slots
  if (slot === ClefFieldSlots.LoginUsername) {
    return cipher.login?.username ?? null;
  }
  if (slot === ClefFieldSlots.LoginPassword || slot === ClefFieldSlots.LoginNewPassword) {
    return cipher.login?.password ?? null;
  }
  if (slot === ClefFieldSlots.LoginTotp) {
    const code = ctx.totpCode?.trim();
    if (!code) {
      return null;
    }
    if (
      ctx.totpSlotTotal != null &&
      ctx.totpSlotIndex != null &&
      ctx.totpSlotTotal === code.length
    ) {
      return code.charAt(ctx.totpSlotIndex);
    }
    return code;
  }

  // Card slots
  if (cipher.card) {
    const card = cipher.card;
    switch (slot) {
      case ClefFieldSlots.CardHolderName:
        return card.cardholderName ?? null;
      case ClefFieldSlots.CardNumber: {
        if (!card.number) {
          return null;
        }
        const digits = card.number.replace(/[\s-]/g, "");
        return digits || null;
      }
      case ClefFieldSlots.CardNumberPart1:
        return splitCardNumber(card.number)?.[0] ?? null;
      case ClefFieldSlots.CardNumberPart2:
        return splitCardNumber(card.number)?.[1] ?? null;
      case ClefFieldSlots.CardNumberPart3:
        return splitCardNumber(card.number)?.[2] ?? null;
      case ClefFieldSlots.CardNumberPart4:
        return splitCardNumber(card.number)?.[3] ?? null;
      case ClefFieldSlots.CardExpMonth:
        return formatCardExpMonth(card, field);
      case ClefFieldSlots.CardExpYear:
        return formatCardExpYear(card, field);
      case ClefFieldSlots.CardExpCombined:
        return formatCardExpCombined(card, field);
      case ClefFieldSlots.CardCvv:
        return card.code ?? null;
      case ClefFieldSlots.CardBrand:
        return isSelectField(field) && card.brand
          ? matchSelectOption(field, [card.brand], true)
          : (card.brand ?? null);
    }
  }

  // Identity slots
  if (cipher.identity) {
    const id = cipher.identity;
    let raw: string | null = null;
    switch (slot) {
      case ClefFieldSlots.IdentityTitle:
        raw = id.title ?? null;
        return isSelectField(field) && raw ? matchSelectOption(field, [raw], true) : raw;
      case ClefFieldSlots.IdentityFullName:
        return formatFullName(id);
      case ClefFieldSlots.IdentityLastName:
        return id.lastName ?? null;
      case ClefFieldSlots.IdentityFirstName:
        return id.firstName ?? null;
      case ClefFieldSlots.IdentityMiddleName:
        return id.middleName ?? null;
      case ClefFieldSlots.IdentityFuriganaFull:
        return resolveFurigana(cipher, "full", field);
      case ClefFieldSlots.IdentityFuriganaLast:
        return resolveFurigana(cipher, "last", field);
      case ClefFieldSlots.IdentityFuriganaFirst:
        return resolveFurigana(cipher, "first", field);
      case ClefFieldSlots.IdentityUsername:
        return id.username ?? null;
      case ClefFieldSlots.IdentityCompany:
        return id.company ?? null;
      case ClefFieldSlots.IdentityEmail:
        return id.email ?? null;
      case ClefFieldSlots.IdentityPhoneFull:
        return formatFullPhone(id.phone, field);
      case ClefFieldSlots.IdentityPhonePart1:
        return splitJapanesePhone(id.phone)?.[0] ?? null;
      case ClefFieldSlots.IdentityPhonePart2:
        return splitJapanesePhone(id.phone)?.[1] ?? null;
      case ClefFieldSlots.IdentityPhonePart3:
        return splitJapanesePhone(id.phone)?.[2] ?? null;
      case ClefFieldSlots.IdentityPostalFull:
        return formatFullPostalCode(id.postalCode, field);
      case ClefFieldSlots.IdentityPostalPart1:
        return splitPostalCode(id.postalCode)?.[0] ?? null;
      case ClefFieldSlots.IdentityPostalPart2:
        return splitPostalCode(id.postalCode)?.[1] ?? null;
      case ClefFieldSlots.IdentityCountry:
        return formatCountryValue(id.country, field);
      case ClefFieldSlots.IdentityState:
        return formatStateValue(id.state, field);
      case ClefFieldSlots.IdentityCity:
        return id.city ?? null;
      case ClefFieldSlots.IdentityAddress1:
        return id.address1 ?? null;
      case ClefFieldSlots.IdentityAddress2:
        return id.address2 ?? null;
      case ClefFieldSlots.IdentityAddress3:
        return id.address3 ?? null;
      case ClefFieldSlots.IdentityFullAddress:
        return formatFullAddress(id, presentSlotsInFrame);
      case ClefFieldSlots.IdentitySsn:
        return id.ssn ?? null;
      case ClefFieldSlots.IdentityPassport:
        return id.passportNumber ?? null;
      case ClefFieldSlots.IdentityLicense:
        return id.licenseNumber ?? null;
    }
  }

  return null;
}
