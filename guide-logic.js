import { config } from "./config.js";

const FIELD_SELECTOR = "input, select, textarea";
const EXCLUDED_INPUT_TYPES = new Set(["hidden", "submit", "button", "reset", "image"]);

/**
 * Checks whether one control can be included in the form guide.
 * @param {Element} control Form control to check.
 * @param {(element: Element) => boolean} isVisible Visibility check used by the guide UI.
 * @returns {boolean} Whether the control is eligible.
 */
export function isGuidedField(control, isVisible) {
  if (control.disabled || !isVisible(control)) {
    return false;
  }
  if (control.tagName.toLowerCase() === "input") {
    const type = (control.getAttribute("type") || "text").toLowerCase();
    return !EXCLUDED_INPUT_TYPES.has(type);
  }
  return true;
}

/**
 * Lists forms with at least two enabled, visible, guide-eligible controls.
 * @param {Document} documentRef Document containing the forms.
 * @param {(element: Element) => boolean} isVisible Visibility check used by the guide UI.
 * @returns {{form: HTMLFormElement, controls: Element[]}[]} Forms eligible for guided mode.
 */
export function listGuidedForms(documentRef, isVisible) {
  return Array.from(documentRef.querySelectorAll("form"))
    .filter(isVisible)
    .map((form) => ({
      form,
      controls: Array.from(form.querySelectorAll(FIELD_SELECTOR)).filter((control) =>
        isGuidedField(control, isVisible)
      )
    }))
    .filter(({ controls }) => controls.length >= 2);
}

/**
 * Normalizes the language settings accepted by the form guide.
 * @param {unknown} language Saved language value.
 * @returns {string} A supported language or English.
 */
export function guideLanguage(language) {
  return config.ALLOWED_LANGUAGES.includes(language) ? language : "English";
}
