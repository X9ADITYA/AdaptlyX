const apiKeyInput = document.getElementById("api-key");
const confirmation = document.getElementById("confirmation");
const prewarmButton = document.getElementById("prewarm-button");
const prewarmStatus = document.getElementById("prewarm-status");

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

prewarmButton.addEventListener("click", async () => {
  prewarmButton.disabled = true;
  prewarmButton.textContent = "Pre-warming…";
  prewarmStatus.textContent = "Finding the open demo page…";

  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const extensionUrl = chrome.runtime.getURL("");
    const targetTab = tabs
      .filter((tab) =>
        tab.id !== undefined
        && typeof tab.url === "string"
        && /^(https?:|file:)/.test(tab.url)
        && !tab.url.startsWith(extensionUrl)
      )
      .sort((left, right) => (right.lastAccessed || 0) - (left.lastAccessed || 0))[0];

    if (!targetTab) {
      prewarmStatus.textContent = "Open the demo page in a browser tab, then try again.";
      return;
    }

    const response = await chrome.tabs.sendMessage(targetTab.id, {
      type: "PREWARM_TRANSLATION"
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
