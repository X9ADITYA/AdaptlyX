import(chrome.runtime.getURL("content-main.js")).catch((error) => {
  console.error("Adaptlyx content script failed to load:", error);
});
