"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "./index";
import { getDictionary, type Dictionary } from "./dictionaries";

type I18nValue = {
  locale: Locale;
  t: Dictionary;
};

const englishValue: I18nValue = {
  locale: "en",
  t: getDictionary("en"),
};

const I18nContext = createContext<I18nValue>(englishValue);

export function I18nProvider({ children }: { children: ReactNode }) {
  return (
    <I18nContext.Provider value={englishValue}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
