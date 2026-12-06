const apiKeyInput = document.getElementById("api-key");
const confirmation = document.getElementById("confirmation");
const prewarmButton = document.getElementById("prewarm-button");
const prewarmStatus = document.getElementById("prewarm-status");
const originList = document.getElementById("consented-origins");
const emptyOrigins = document.getElementById("no-consented-origins");
const forgetOrigins = document.getElementById("forget-origins");
const consentStatus = document.getElementById("consent-status");

function renderConsentedOrigins(value) {
  const origins = Array.isArray(value) ? value : [];
  originList.replaceChildren(...origins.map((origin) => {
    const item = document.createElement("li");
    item.textContent = origin;
    return item;
  }));
  originList.hidden = origins.length === 0;
  emptyOrigins.hidden = origins.length > 0;
}

chrome.storage.local.get("consentedOrigins").then(({ consentedOrigins }) => {
  renderConsentedOrigins(consentedOrigins);
}).catch(() => {
  consentStatus.textContent = "Could not load allowed sites.";
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.consentedOrigins) {
    renderConsentedOrigins(changes.consentedOrigins.newValue);
  }
});

forgetOrigins.addEventListener("click", async () => {
  try {
    const response = await chrome.runtime.sendMessage({ type: "FORGET_TRANSLATION_CONSENT" });
    consentStatus.textContent = response?.success ? "All sites forgotten." : "Could not forget allowed sites.";
  } catch {
    consentStatus.textContent = "Could not forget allowed sites.";
  }
});

chrome.storage.local.get("geminiApiKey").then(({ geminiApiKey }) => {
  apiKeyInput.value = geminiApiKey || "";
}).catch((error) => {
  confirmation.textContent = `Could not load API key: ${error.message}`;
});

document.getElementById("save-button").addEventListener("click", async () => {
  try {
    await chrome.storage.local.set({ geminiApiKey: apiKeyInput.value.trim() });
    confirmation.textContent = "API key saved on this device.";
  } catch (error) {
    confirmation.textContent = `Could not save API key: ${error.message}`;
  }
});

async function getPrewarmTarget() {
  const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (currentTab?.url !== chrome.runtime.getURL("options.html")) {
    return currentTab;
  }

  // Options occupies its own tab. Only consider active tabs in other windows.
  const activeTabs = await chrome.tabs.query({ active: true, windowType: "normal" });
  return activeTabs
    .filter((tab) => tab.windowId !== currentTab.windowId)
    .sort((left, right) => (right.lastAccessed || 0) - (left.lastAccessed || 0))[0];
}

prewarmButton.addEventListener("click", async () => {
  prewarmButton.disabled = true;
  prewarmButton.textContent = "Pre-warming…";
  prewarmStatus.textContent = "Finding the open demo page…";

  try {
    const targetTab = await getPrewarmTarget();
    const demoRequired = "Open the hospital demo page first, then press Pre-warm.";
    if (targetTab?.id === undefined || !/^(https?:|file:)/.test(targetTab.url)
        || !new URL(targetTab.url).pathname.endsWith("/demo/hospital.html")) {
      prewarmStatus.textContent = demoRequired;
      return;
    }
    if (!window.confirm("Allow this site to send visible text to Google Gemini and pre-warm the hospital demo? Form field values are excluded. You can revoke permission in Options.")) {
      prewarmStatus.textContent = "Pre-warm cancelled.";
      return;
    }
    const confirmedTab = await getPrewarmTarget();
    if (confirmedTab?.id !== targetTab.id || confirmedTab.url !== targetTab.url) {
      prewarmStatus.textContent = demoRequired;
      return;
    }

    const response = await chrome.tabs.sendMessage(targetTab.id, {
      type: "PREWARM_TRANSLATION",
      confirmedUrl: targetTab.url
    });
    prewarmStatus.textContent = response && response.message
      ? response.message
      : "Could not pre-warm the demo page.";
  } catch (error) {
    prewarmStatus.textContent = `Could not pre-warm the open page: ${error.message}`;
  } finally {
    prewarmButton.disabled = false;
    prewarmButton.textContent = "Pre-warm demo";
  }
});
