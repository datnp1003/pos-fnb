import type { Locale } from "@/i18n/index";
import { getDictionary } from "@/i18n/dictionaries";

export async function getLocale(): Promise<Locale> {
  return "en";
}

export async function getServerDictionary() {
  return getDictionary("en");
}
