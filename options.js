const apiKeyInput = document.getElementById("api-key");
const confirmation = document.getElementById("confirmation");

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
