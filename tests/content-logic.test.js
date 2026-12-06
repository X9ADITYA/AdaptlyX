import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectVisibleTextCandidates,
  restoreTextElement,
  scaleTextElement,
  setHighContrast
} from "../content-logic.js";

describe("content adaptation logic", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("enlarges text and restores its original inline font style", () => {
    const element = document.createElement("p");
    element.textContent = "Readable text";
    element.style.setProperty("font-size", "16px", "important");
    document.body.append(element);
    const originals = new WeakMap();

    scaleTextElement(element, 1.5, originals, window.getComputedStyle.bind(window));
    expect(element.style.getPropertyValue("font-size")).toBe("24px");
    expect(element.style.getPropertyPriority("font-size")).toBe("important");

    restoreTextElement(element, originals);
    expect(element.style.getPropertyValue("font-size")).toBe("16px");
    expect(element.style.getPropertyPriority("font-size")).toBe("important");
    expect(element.hasAttribute("data-adaptlyx-orig")).toBe(false);
  });

  it("toggles high contrast on and back off", () => {
    const root = document.documentElement;

    setHighContrast(root, true);
    expect(root.classList.contains("adaptlyx-high-contrast")).toBe(true);

    setHighContrast(root, false);
    expect(root.classList.contains("adaptlyx-high-contrast")).toBe(false);
  });

  it("extracts visible page text without including form values", () => {
    document.body.innerHTML = `
      <p>Visible page instructions</p>
      <label for="name">Name label</label>
      <input id="name" value="Private input value">
      <textarea>Private textarea content</textarea>
      <select><option>Private option text</option></select>
      <p hidden>Hidden page text</p>
    `;
    const rect = { top: 10, left: 10, bottom: 40, right: 200, width: 190, height: 30 };
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([rect]);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(rect);

    const candidates = collectVisibleTextCandidates([document.body], document, window, new Map());
    const text = candidates.map(({ source }) => source);

    expect(text).toContain("Visible page instructions");
    expect(text).toContain("Name label");
    expect(text).not.toContain("Private input value");
    expect(text).not.toContain("Private textarea content");
    expect(text).not.toContain("Private option text");
    expect(text).not.toContain("Hidden page text");
  });
});
