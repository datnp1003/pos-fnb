import type { Locale } from "./index";
import { en } from "./en";

const dictionaries: Record<Locale, typeof en> = { en };

export function getDictionary(locale: Locale) {
  return dictionaries[locale];
}

export type Dictionary = typeof en;
