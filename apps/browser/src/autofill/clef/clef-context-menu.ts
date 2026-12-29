import {
  CREATE_CARD_ID,
  CREATE_IDENTITY_ID,
  CREATE_LOGIN_ID,
  NOOP_COMMAND_SUFFIX,
  ROOT_ID,
  SEPARATOR_ID,
} from "@bitwarden/common/autofill/constants";
import { CipherType } from "@bitwarden/common/vault/enums";

import { InitContextMenuItems } from "../browser/abstractions/main-context-menu-handler";

import { getClefStrings } from "./clef-i18n";

export const CLEF_MENU_PREFIX = "clef:";
export const CLEF_MENU_ROOT_ID = "clef:root";
export const CLEF_MENU_SEPARATOR_ID = "clef:separator";
export const CLEF_MENU_LOGIN_ID = "clef:login";
export const CLEF_MENU_IDENTITY_ID = "clef:identity";
export const CLEF_MENU_CARD_ID = "clef:card";

export interface ParsedClefMenuClick {
  parentCategory: typeof CLEF_MENU_LOGIN_ID | typeof CLEF_MENU_IDENTITY_ID | typeof CLEF_MENU_CARD_ID;
  cipherOrActionId: string;
}

export function isClefMenuId(id: string | number | undefined): boolean {
  return typeof id === "string" && id.startsWith(CLEF_MENU_PREFIX);
}

export function buildClefCipherMenuItemId(parentCategoryId: string, optionId: string): string {
  return `${parentCategoryId}__${optionId}`;
}

export function parseClefMenuId(id: string): ParsedClefMenuClick | null {
  const separatorIdx = id.indexOf("__");
  if (separatorIdx === -1) {
    return null;
  }
  const parentCategory = id.slice(0, separatorIdx);
  const cipherOrActionId = id.slice(separatorIdx + 2);
  if (
    parentCategory !== CLEF_MENU_LOGIN_ID &&
    parentCategory !== CLEF_MENU_IDENTITY_ID &&
    parentCategory !== CLEF_MENU_CARD_ID
  ) {
    return null;
  }
  if (!cipherOrActionId) {
    return null;
  }
  return { parentCategory, cipherOrActionId };
}

export function clefParentCategoryToCipherType(
  parentCategory: ParsedClefMenuClick["parentCategory"],
): CipherType {
  switch (parentCategory) {
    case CLEF_MENU_IDENTITY_ID:
      return CipherType.Identity;
    case CLEF_MENU_CARD_ID:
      return CipherType.Card;
    default:
      return CipherType.Login;
  }
}

export function clefInitContextMenuItems(locale?: string | null): InitContextMenuItems[] {
  const t = getClefStrings(locale);
  return [
    {
      id: CLEF_MENU_SEPARATOR_ID,
      type: "separator",
      parentId: ROOT_ID,
      requiresUnblockedUri: true,
    },
    {
      id: CLEF_MENU_ROOT_ID,
      parentId: ROOT_ID,
      title: t.contextMenuRoot,
      requiresUnblockedUri: true,
    },
    {
      id: CLEF_MENU_LOGIN_ID,
      parentId: CLEF_MENU_ROOT_ID,
      title: t.contextMenuLogin,
      requiresUnblockedUri: true,
    },
    {
      id: CLEF_MENU_IDENTITY_ID,
      parentId: CLEF_MENU_ROOT_ID,
      title: t.contextMenuIdentity,
      requiresUnblockedUri: true,
    },
    {
      id: CLEF_MENU_CARD_ID,
      parentId: CLEF_MENU_ROOT_ID,
      title: t.contextMenuCard,
      requiresUnblockedUri: true,
    },
  ];
}

export function clefNoItemsMenuEntries(
  categoryId: typeof CLEF_MENU_LOGIN_ID | typeof CLEF_MENU_IDENTITY_ID | typeof CLEF_MENU_CARD_ID,
  noticeTitle: string,
  addTitle: string,
): chrome.contextMenus.CreateProperties[] {
  const createActionId =
    categoryId === CLEF_MENU_LOGIN_ID
      ? CREATE_LOGIN_ID
      : categoryId === CLEF_MENU_IDENTITY_ID
        ? CREATE_IDENTITY_ID
        : CREATE_CARD_ID;

  return [
    {
      id: buildClefCipherMenuItemId(categoryId, "NOTICE"),
      enabled: false,
      parentId: categoryId,
      title: noticeTitle,
      type: "normal",
    },
    {
      id: buildClefCipherMenuItemId(categoryId, SEPARATOR_ID),
      parentId: categoryId,
      type: "separator",
    },
    {
      id: buildClefCipherMenuItemId(categoryId, createActionId),
      parentId: categoryId,
      title: addTitle,
      type: "normal",
    },
  ];
}

export function isClefNoopAction(cipherOrActionId: string): boolean {
  return cipherOrActionId === NOOP_COMMAND_SUFFIX;
}
