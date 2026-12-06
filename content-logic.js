import { config } from "./config.js";

/**
 * Applies a font scale while retaining the element's original inline style.
 * @param {Element} element Element to scale.
 * @param {number} fontScale Scale to apply.
 * @param {WeakMap<Element, object>} originals Original style records.
 * @param {(element: Element) => CSSStyleDeclaration} getComputedStyleFn Computed-style accessor.
 */
export function scaleTextElement(element, fontScale, originals, getComputedStyleFn) {
  const hasDirectText = Array.from(element.childNodes).some(
    (node) =>
      node.nodeType === element.ownerDocument.defaultView.Node.TEXT_NODE && node.nodeValue.trim()
  );
  const isTextBearing =
    element.matches(config.TEXT_SELECTOR) || (element.tagName === "DIV" && hasDirectText);
  if (!isTextBearing) {
    return;
  }

  let original = originals.get(element);
  if (!original) {
    const computedFontSize = getComputedStyleFn(element).fontSize;
    const size = Number.parseFloat(computedFontSize);
    if (!Number.isFinite(size)) {
      return;
    }

    original = {
      inlineValue: element.style.getPropertyValue("font-size"),
      inlinePriority: element.style.getPropertyPriority("font-size"),
      priorDataValue: element.getAttribute("data-adaptlyx-orig"),
      computedFontSize
    };
    originals.set(element, original);
    element.setAttribute("data-adaptlyx-orig", computedFontSize);
  }

  const originalSize = Number.parseFloat(original.computedFontSize);
  element.style.setProperty("font-size", `${originalSize * fontScale}px`, "important");
}

/**
 * Restores the inline font style saved by {@link scaleTextElement}.
 * @param {Element} element Element to restore.
 * @param {WeakMap<Element, object>} originals Original style records.
 */
export function restoreTextElement(element, originals) {
  const original = originals.get(element);
  if (!original) {
    return;
  }

  if (original.inlineValue) {
    element.style.setProperty("font-size", original.inlineValue, original.inlinePriority);
  } else {
    element.style.removeProperty("font-size");
  }

  if (original.priorDataValue === null) {
    element.removeAttribute("data-adaptlyx-orig");
  } else {
    element.setAttribute("data-adaptlyx-orig", original.priorDataValue);
  }
  originals.delete(element);
}

/**
 * Enables or disables Adaptlyx's high-contrast root class.
 * @param {Element} root Document root element.
 * @param {boolean} enabled Whether high contrast is enabled.
 */
export function setHighContrast(root, enabled) {
  root.classList.toggle("adaptlyx-high-contrast", enabled);
}

/**
 * Returns eligible visible text nodes without reading any form control values.
 * @param {Node[]} roots Subtrees to inspect.
 * @param {Document} documentRef Document containing the nodes.
 * @param {Window} windowRef Window used for visibility and viewport checks.
 * @param {Map<Text, string>} originalTextNodes Original text saved before translation.
 * @returns {{node: Text, source: string, inViewport: boolean}[]} Visible text candidates.
 */
export function collectVisibleTextCandidates(roots, documentRef, windowRef, originalTextNodes) {
  const candidates = [];
  const visited = new Set();
  const visibilityCache = new Map();

  function candidateFor(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest(config.TRANSLATION_EXCLUDED_SELECTOR)) {
      return null;
    }

    const element = parent.closest(config.TRANSLATABLE_SELECTOR);
    if (!element || element.closest("[hidden], [aria-hidden='true'], [inert]")) {
      return null;
    }

    let visible = visibilityCache.get(element);
    if (visible === undefined) {
      visible = element.isConnected && element.getClientRects().length > 0;
      for (let current = element; visible && current; current = current.parentElement) {
        const style = windowRef.getComputedStyle(current);
        visible =
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.visibility !== "collapse" &&
          Number.parseFloat(style.opacity) !== 0;
        if (current === documentRef.body) {
          break;
        }
      }
      visibilityCache.set(element, visible);
    }
    if (!visible) {
      return null;
    }

    const source = originalTextNodes.has(node) ? originalTextNodes.get(node) : node.nodeValue;
    if (!source || source.trim().length < 3) {
      return null;
    }

    const rect = element.getBoundingClientRect();
    return {
      node,
      source,
      inViewport:
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < windowRef.innerHeight &&
        rect.left < windowRef.innerWidth
    };
  }

  roots.forEach((root) => {
    if (!root) {
      return;
    }
    if (root.nodeType === windowRef.Node.TEXT_NODE) {
      const candidate = candidateFor(root);
      if (candidate && !visited.has(root)) {
        visited.add(root);
        candidates.push(candidate);
      }
      return;
    }
    if (root.nodeType !== windowRef.Node.ELEMENT_NODE) {
      return;
    }

    const walker = documentRef.createTreeWalker(root, windowRef.NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (visited.has(node)) {
        continue;
      }
      const candidate = candidateFor(node);
      if (!candidate) {
        continue;
      }
      visited.add(node);
      candidates.push(candidate);
    }
  });

  return candidates;
}
