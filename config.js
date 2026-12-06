/**
 * Shared defaults and limits used by the extension.
 * @type {Readonly<{
 *   DEFAULT_SETTINGS: Readonly<Record<string, string | number | boolean>>,
 *   ALLOWED_LANGUAGES: readonly string[],
 *   MODEL_NAME: string,
 *   FALLBACK_MODEL_NAME: string,
 *   REQUEST_TIMEOUT_MS: number,
 *   PRIMARY_COOLDOWN_MS: number,
 *   PRIMARY_COOLDOWN_KEY: string,
 *   FALLBACK_HTTP_STATUSES: readonly number[],
 *   MAX_TRANSLATION_BATCH_SIZE: number,
 *   MAX_TRANSLATIONS_PER_PAGE: number,
 *   TRANSLATION_BATCH_SIZE: number,
 *   UPDATE_INTERVAL_MS: number,
 *   URL_CHECK_INTERVAL_MS: number,
 *   TEXT_SELECTOR: string,
 *   TRANSLATABLE_SELECTOR: string,
 *   TRANSLATION_EXCLUDED_SELECTOR: string
 * }>}
 */
export const config = Object.freeze({
  DEFAULT_SETTINGS: Object.freeze({
    fontScale: 1,
    highContrast: false,
    largeButtons: false,
    focusMode: false,
    language: "English",
    simplifyText: false,
    lineSpacing: 1,
    dyslexiaFont: false
  }),
  ALLOWED_LANGUAGES: Object.freeze(["English", "Hindi", "Marathi"]),
  MODEL_NAME: "gemini-4-hydrogen",
  FALLBACK_MODEL_NAME: "gemini-3.5-flash-lite",
  REQUEST_TIMEOUT_MS: 20000,
  PRIMARY_COOLDOWN_MS: 10 * 60 * 1000,
  PRIMARY_COOLDOWN_KEY: "geminiPrimaryCooldownUntil",
  FALLBACK_HTTP_STATUSES: Object.freeze([404, 429, 500, 503]),
  MAX_TRANSLATION_BATCH_SIZE: 40,
  MAX_TRANSLATIONS_PER_PAGE: 120,
  TRANSLATION_BATCH_SIZE: 40,
  UPDATE_INTERVAL_MS: 500,
  URL_CHECK_INTERVAL_MS: 1000,
  TEXT_SELECTOR: [
    "p",
    "li",
    "a",
    "span",
    "td",
    "th",
    "label",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "button",
    "input",
    "select",
    "textarea"
  ].join(","),
  TRANSLATABLE_SELECTOR: "h1,h2,h3,h4,h5,h6,p,li,label,button,a,td,th,span",
  TRANSLATION_EXCLUDED_SELECTOR:
    "script,style,noscript,template,input,textarea,select,option,output,svg,[contenteditable],[role='textbox']"
});
