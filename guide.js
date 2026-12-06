import(chrome.runtime.getURL("guide-main.js")).catch((error) => {
  console.error("Adaptlyx guide script failed to load:", error);
});
