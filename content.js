const DEFAULT_SETTINGS = {
  fontScale: 1,
  highContrast: false,
  largeButtons: false,
  focusMode: false,
  language: "English",
  simplifyText: false,
  lineSpacing: 1,
  dyslexiaFont: false
};

const TEXT_SELECTOR = [
  "p", "li", "a", "span", "td", "th", "label",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "button", "input", "select", "textarea"
].join(",");

const ADAPTLYX_CSS = `
html.adaptlyx-high-contrast {
  color: var(--adaptlyx-text) !important;
  background-color: var(--adaptlyx-background) !important;
}

html.adaptlyx-high-contrast body,
html.adaptlyx-high-contrast body *:not(img):not(video) {
  color: var(--adaptlyx-text) !important;
  background-color: var(--adaptlyx-background) !important;
}

html.adaptlyx-high-contrast body a,
html.adaptlyx-high-contrast body a *:not(img):not(video) {
  color: var(--adaptlyx-link) !important;
}

html.adaptlyx-high-contrast body a:visited,
html.adaptlyx-high-contrast body a:visited *:not(img):not(video) {
  color: var(--adaptlyx-visited-link) !important;
}

html.adaptlyx-high-contrast body :focus,
html.adaptlyx-high-contrast body :focus-visible {
  outline: 3px solid var(--adaptlyx-focus) !important;
  outline-offset: 2px !important;
}

html.adaptlyx-large-buttons body button,
html.adaptlyx-large-buttons body a,
html.adaptlyx-large-buttons body input[type="submit"],
html.adaptlyx-large-buttons body select {
  min-height: 44px !important;
  padding: 0.6em 0.9em !important;
  font-size: 1.1em !important;
}

html.adaptlyx-large-buttons body a {
  display: inline-block !important;
}

html.adaptlyx-line-spacing body,
html.adaptlyx-line-spacing body * {
  line-height: var(--adaptlyx-line-spacing) !important;
}

html.adaptlyx-dyslexia-font body,
html.adaptlyx-dyslexia-font body *:not(img):not(video) {
  font-family: Arial, Verdana, Tahoma, sans-serif !important;
  letter-spacing: 0.06em !important;
}

html.adaptlyx-scaled-text body {
  overflow-wrap: anywhere !important;
}
`;

const ORIGINAL_INLINE_STYLES = new WeakMap();
const ORIGINAL_ROOT_VARIABLES = new Map();
const BASE_CLASSES = new Set(
  ["adaptlyx-high-contrast", "adaptlyx-large-buttons", "adaptlyx-line-spacing", "adaptlyx-dyslexia-font", "adaptlyx-scaled-text"]
    .filter((name) => document.documentElement.classList.contains(name))
);

let settings = { ...DEFAULT_SETTINGS };
let isAdapted = false;
let fontObserver = null;
let observerTimer = 0;
const pendingMutationRoots = new Set();
let scaleFrame = 0;
let scalingVersion = 0;
let scalingStack = [];
let scalingNodes = [];
let scalingNodeIndex = -1;
let scalingMode = "scale";
let scalingBusy = false;
let scalingPendingRoots = [];
let adaptationStyle = null;
let controlHost = null;
let controlButton = null;

function normalizeSettings(input) {
  const next = { ...DEFAULT_SETTINGS, ...(input || {}) };

  if (!Number.isFinite(next.fontScale)) {
    next.fontScale = DEFAULT_SETTINGS.fontScale;
  }
  if (!Number.isFinite(next.lineSpacing)) {
    next.lineSpacing = DEFAULT_SETTINGS.lineSpacing;
  }

  next.fontScale = Math.min(2, Math.max(1, next.fontScale));
  next.lineSpacing = Math.min(2, Math.max(1, next.lineSpacing));
  next.highContrast = next.highContrast === true;
  next.largeButtons = next.largeButtons === true;
  next.focusMode = next.focusMode === true;
  next.simplifyText = next.simplifyText === true;
  next.dyslexiaFont = next.dyslexiaFont === true;

  return next;
}

function ensureAdaptationStyle() {
  if (!adaptationStyle || !adaptationStyle.isConnected) {
    adaptationStyle = document.createElement("style");
    adaptationStyle.id = "adaptlyx-style";
    adaptationStyle.textContent = ADAPTLYX_CSS;
    (document.head || document.documentElement).appendChild(adaptationStyle);
  }
}

function setRootVariable(name, value) {
  const rootStyle = document.documentElement.style;
  if (!ORIGINAL_ROOT_VARIABLES.has(name)) {
    ORIGINAL_ROOT_VARIABLES.set(name, {
      value: rootStyle.getPropertyValue(name),
      priority: rootStyle.getPropertyPriority(name)
    });
  }
  rootStyle.setProperty(name, value);
}

function restoreRootVariables() {
  const rootStyle = document.documentElement.style;
  ORIGINAL_ROOT_VARIABLES.forEach((original, name) => {
    if (original.value) {
      rootStyle.setProperty(name, original.value, original.priority);
    } else {
      rootStyle.removeProperty(name);
    }
  });
  ORIGINAL_ROOT_VARIABLES.clear();
}

function hasDirectText(element) {
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()) {
      return true;
    }
  }
  return false;
}

function isTextBearing(element) {
  return element.matches(TEXT_SELECTOR) || (element.tagName === "DIV" && hasDirectText(element));
}

function isAdaptlyxFontElement(element) {
  return element.hasAttribute("data-adaptlyx-orig");
}

function scaleFont(element) {
  if (!isTextBearing(element)) {
    return;
  }

  let original = ORIGINAL_INLINE_STYLES.get(element);
  if (!original) {
    const computedFontSize = getComputedStyle(element).fontSize;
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
    ORIGINAL_INLINE_STYLES.set(element, original);
    element.setAttribute("data-adaptlyx-orig", computedFontSize);
  }

  const originalSize = Number.parseFloat(original.computedFontSize);
  element.style.setProperty("font-size", `${originalSize * settings.fontScale}px`, "important");
}

function restoreFont(element) {
  const original = ORIGINAL_INLINE_STYLES.get(element);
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
  ORIGINAL_INLINE_STYLES.delete(element);
}

function queueFontWork(roots, mode, append) {
  const validRoots = roots.filter((root) => root && root.nodeType === Node.ELEMENT_NODE);
  if (append && scalingBusy) {
    scalingPendingRoots.push(...validRoots);
    return;
  }

  scalingVersion += 1;
  if (scaleFrame) {
    cancelAnimationFrame(scaleFrame);
  }

  scalingBusy = true;
  scalingPendingRoots = [];
  scalingMode = mode;
  scalingStack = validRoots;
  scalingNodes = [];
  scalingNodeIndex = -1;
  const version = scalingVersion;

  function processFrame() {
    if (version !== scalingVersion) {
      return;
    }

    let remaining = 180;
    if (scalingMode === "scale") {
      while (remaining > 0 && scalingStack.length) {
        const element = scalingStack.pop();
        scalingNodes.push(element);
        for (let child = element.lastElementChild; child; child = child.previousElementSibling) {
          scalingStack.push(child);
        }
        remaining -= 1;
      }

      if (!scalingStack.length) {
        scalingNodes.reverse();
        scalingNodeIndex = 0;
        scalingMode = "apply";
      }
    }

    if (scalingMode === "restore") {
      while (remaining > 0 && scalingStack.length) {
        const element = scalingStack.pop();
        if (isAdaptlyxFontElement(element)) {
          restoreFont(element);
        }
        for (let child = element.lastElementChild; child; child = child.previousElementSibling) {
          scalingStack.push(child);
        }
        remaining -= 1;
      }
    } else if (scalingMode === "apply") {
      const end = Math.min(scalingNodes.length, scalingNodeIndex + remaining);
      while (scalingNodeIndex < end) {
        scaleFont(scalingNodes[scalingNodeIndex]);
        scalingNodeIndex += 1;
      }
    }

    const hasMore = scalingStack.length > 0 ||
      (scalingMode === "apply" && scalingNodeIndex < scalingNodes.length);
    if (hasMore) {
      scaleFrame = requestAnimationFrame(processFrame);
    } else {
      scaleFrame = 0;
      scalingBusy = false;
      scalingStack = [];
      scalingNodes = [];
      scalingNodeIndex = -1;
      if (scalingPendingRoots.length) {
        const pendingRoots = scalingPendingRoots;
        scalingPendingRoots = [];
        queueFontWork(pendingRoots, "scale");
      }
    }
  }

  scaleFrame = requestAnimationFrame(processFrame);
}

function queueFullFontScaling() {
  queueFontWork([document.documentElement], settings.fontScale === 1 ? "restore" : "scale");
}

function startFontObserver() {
  if (fontObserver) {
    return;
  }

  fontObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.target.nodeType === Node.TEXT_NODE && mutation.target.parentElement) {
        pendingMutationRoots.add(mutation.target.parentElement);
      }

      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          pendingMutationRoots.add(node);
        } else if (node.nodeType === Node.TEXT_NODE && node.parentElement) {
          pendingMutationRoots.add(node.parentElement);
        }
      });
    });

    if (!pendingMutationRoots.size) {
      return;
    }

    clearTimeout(observerTimer);
    observerTimer = setTimeout(() => {
      if (isAdapted && settings.fontScale !== 1) {
        queueFontWork(Array.from(pendingMutationRoots), "scale", true);
      }
      pendingMutationRoots.clear();
    }, 100);
  });

  fontObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function stopFontObserver() {
  if (fontObserver) {
    fontObserver.disconnect();
    fontObserver = null;
  }
  clearTimeout(observerTimer);
  observerTimer = 0;
  pendingMutationRoots.clear();
}

function setAdaptedClasses() {
  const root = document.documentElement;
  const classes = {
    "adaptlyx-high-contrast": settings.highContrast,
    "adaptlyx-large-buttons": settings.largeButtons,
    "adaptlyx-line-spacing": settings.lineSpacing !== 1,
    "adaptlyx-dyslexia-font": settings.dyslexiaFont,
    "adaptlyx-scaled-text": settings.fontScale !== 1
  };

  Object.entries(classes).forEach(([name, enabled]) => {
    if (enabled) {
      root.classList.add(name);
    } else {
      root.classList.remove(name);
    }
  });

  setRootVariable("--adaptlyx-text", "#f7f7f7");
  setRootVariable("--adaptlyx-background", "#111111");
  setRootVariable("--adaptlyx-link", "#70d7ff");
  setRootVariable("--adaptlyx-visited-link", "#e0aaff");
  setRootVariable("--adaptlyx-focus", "#ffd54a");
  setRootVariable("--adaptlyx-line-spacing", String(settings.lineSpacing));
}

function updateControlLabel() {
  if (!controlButton) {
    return;
  }

  controlButton.textContent = isAdapted
    ? "Adapted ✓ · Show original"
    : "Original · Adapt page";
  controlButton.setAttribute("aria-pressed", String(isAdapted));
}

function showOriginal(keepControl) {
  isAdapted = false;
  stopFontObserver();
  if (scaleFrame) {
    cancelAnimationFrame(scaleFrame);
    scaleFrame = 0;
  }
  scalingVersion += 1;
  scalingBusy = false;
  scalingPendingRoots = [];
  scalingStack = [];
  scalingNodes = [];
  scalingNodeIndex = -1;

  if (adaptationStyle && adaptationStyle.isConnected) {
    adaptationStyle.remove();
  }
  adaptationStyle = null;

  ["adaptlyx-high-contrast", "adaptlyx-large-buttons", "adaptlyx-line-spacing", "adaptlyx-dyslexia-font", "adaptlyx-scaled-text"]
    .forEach((name) => {
      if (BASE_CLASSES.has(name)) {
        document.documentElement.classList.add(name);
      } else {
        document.documentElement.classList.remove(name);
      }
    });
  restoreRootVariables();
  queueFontWork([document.documentElement], "restore");

  if (!keepControl && controlHost) {
    controlHost.remove();
    controlHost = null;
    controlButton = null;
  } else {
    updateControlLabel();
  }
}

function applySettings(input) {
  settings = normalizeSettings(input);
  isAdapted = true;
  ensureAdaptationStyle();
  setAdaptedClasses();
  if (settings.fontScale !== 1) {
    queueFullFontScaling();
    startFontObserver();
  } else {
    stopFontObserver();
    queueFullFontScaling();
  }
  createFloatingControl();
  updateControlLabel();
}

function createFloatingControl() {
  if (controlHost || !document.documentElement) {
    return;
  }

  controlHost = document.createElement("div");
  controlHost.id = "adaptlyx-control";
  controlHost.style.setProperty("all", "initial", "important");
  controlHost.style.setProperty("position", "fixed", "important");
  controlHost.style.setProperty("right", "16px", "important");
  controlHost.style.setProperty("bottom", "16px", "important");
  controlHost.style.setProperty("z-index", "2147483647", "important");

  const shadow = controlHost.attachShadow({ mode: "closed" });
  controlButton = document.createElement("button");
  controlButton.type = "button";
  controlButton.style.cssText = [
    "all: initial",
    "display: block",
    "padding: 11px 16px",
    "border: 0",
    "border-radius: 999px",
    "background: #4038c9",
    "color: #fff",
    "box-shadow: 0 3px 14px rgba(0,0,0,.28)",
    "font: 600 14px/1.2 Arial, sans-serif",
    "cursor: pointer",
    "white-space: nowrap"
  ].join(";");
  controlButton.addEventListener("click", () => {
    if (isAdapted) {
      showOriginal(true);
    } else {
      applySettings(settings);
    }
  });
  shadow.appendChild(controlButton);
  document.documentElement.appendChild(controlHost);
  updateControlLabel();
}

chrome.runtime.onMessage.addListener((message) => {
  const type = typeof message === "string" ? message : message && message.type;
  if (type === "APPLY_SETTINGS") {
    applySettings(message.settings);
  } else if (type === "RESET") {
    showOriginal(false);
  }
});

createFloatingControl();
chrome.storage.sync.get("settings").then(({ settings: savedSettings }) => {
  if (savedSettings) {
    applySettings(savedSettings);
  }
}).catch((error) => {
  console.error("Adaptlyx could not load saved settings:", error);
});
