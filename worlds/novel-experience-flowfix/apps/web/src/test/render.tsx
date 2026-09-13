/**
 * Shared render helper for the component/a11y unit suite (NOVA-64).
 *
 * Wraps the unit-under-test in the providers the Mystery primitives + landing
 * sections actually depend on — i18n (for NL/EN string switching) and a router
 * (for `<Link>`/`useNavigate`) — using a FRESH i18next instance per call so a
 * test that switches language can't leak into the next one.
 */
import React, { type ReactElement } from "react";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { createInstance, type i18n as I18n } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../i18n/locales/en.json";
import nl from "../i18n/locales/nl.json";

export type Lang = "en" | "nl";

/** Build a synchronous (no detector / no localStorage) i18n instance for tests. */
export function makeI18n(lng: Lang = "en"): I18n {
  const instance = createInstance();
  instance.use(initReactI18next).init({
    resources: { en: { translation: en }, nl: { translation: nl } },
    lng,
    fallbackLng: "nl",
    defaultNS: "translation",
    interpolation: { escapeValue: false },
  });
  return instance;
}

interface Options extends Omit<RenderOptions, "wrapper"> {
  lang?: Lang;
  route?: string;
}

/** Render `ui` inside Router + i18n providers; returns RTL utils plus the `i18n`. */
export function renderWithProviders(
  ui: ReactElement,
  { lang = "en", route = "/", ...options }: Options = {}
): RenderResult & { i18n: I18n } {
  const i18n = makeI18n(lang);
  const utils = render(
    <MemoryRouter initialEntries={[route]}>
      <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
    </MemoryRouter>,
    options
  );
  return { ...utils, i18n };
}
