const DEFAULT_SETTINGS = {
  fontScale: 1.0,
  highContrast: false,
  largeButtons: false,
  focusMode: false,
  language: "English",
  simplifyText: false,
  lineSpacing: 1.0,
  dyslexiaFont: false
};

const QUICK_PROFILES = {
  elderly: {
    fontScale: 1.6,
    largeButtons: true,
    lineSpacing: 1.6,
    focusMode: true
  },
  lowVision: {
    fontScale: 1.8,
    highContrast: true,
    largeButtons: true
  },
  dyslexia: {
    dyslexiaFont: true,
    lineSpacing: 1.8,
    fontScale: 1.2
  },
  marathiSimple: {
    language: "Marathi",
    simplifyText: true,
    fontScale: 1.4,
    focusMode: true
  }
};

let settings = { ...DEFAULT_SETTINGS };
const status = document.getElementById("status");
const changesSection = document.getElementById("changes-section");
const changesList = document.getElementById("changes-list");
const adaptSummary = document.getElementById("adapt-summary");
const adaptButton = document.getElementById("adapt-button");

function showStatus(message) {
  status.textContent = message;
}

function clearAdaptSummary() {
  adaptSummary.textContent = "";
  adaptSummary.hidden = true;
}

function describeSettings(value) {
  const changes = [];
  if (value.fontScale > 1) {
    changes.push(`text size to ${Math.round(value.fontScale * 100)}%`);
  }
  if (value.highContrast) {
    changes.push("high contrast");
  }
  if (value.largeButtons) {
    changes.push("larger buttons");
  }
  if (value.lineSpacing > 1) {
    changes.push(`line spacing to ${Math.round(value.lineSpacing * 100)}%`);
  }
  if (value.dyslexiaFont) {
    changes.push("a dyslexia-friendly font");
  }
  if (value.focusMode) {
    changes.push("focus mode");
  }
  if (value.language !== DEFAULT_SETTINGS.language) {
    changes.push(`${value.language} language`);
  }
  if (value.simplifyText) {
    changes.push("simpler wording");
  }

  return changes.length
    ? `Your preferences now include ${changes.join(", ")}.`
    : "Your current settings already match that request.";
}

async function saveAndApplySettings() {
  try {
    await chrome.storage.sync.set({ settings });
  } catch (error) {
    showStatus(`Could not save settings: ${error.message}`);
    return;
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (tab && tab.id !== undefined) {
      await chrome.tabs.sendMessage(tab.id, {
        type: "APPLY_SETTINGS",
        settings
      });
    }

    showStatus("Settings saved.");
  } catch (error) {
    showStatus(`Settings saved, but could not be applied to this page: ${error.message}`);
  }
}

function updateChip(button, enabled) {
  button.setAttribute("aria-pressed", String(enabled));
}

function updateControls() {
  document.querySelectorAll(".chip").forEach((button) => {
    const setting = button.dataset.setting;
    updateChip(
      button,
      setting === "fontScale"
        ? settings.fontScale > DEFAULT_SETTINGS.fontScale
        : settings[setting]
    );
  });
  document.getElementById("language").value = settings.language;
  updateWhatChanged();
}

function updateWhatChanged() {
  const changes = [];

  if (settings.fontScale > 1) {
    changes.push(`Text +${Math.round((settings.fontScale - 1) * 100)}%`);
  }
  if (settings.highContrast) {
    changes.push("High contrast");
  }
  if (settings.largeButtons) {
    changes.push("Large buttons");
  }
  if (settings.lineSpacing > 1) {
    changes.push(`Line spacing +${Math.round((settings.lineSpacing - 1) * 100)}%`);
  }
  if (settings.dyslexiaFont) {
    changes.push("Dyslexia-friendly font");
  }
  if (settings.focusMode) {
    changes.push("Focus mode");
  }
  if (settings.simplifyText) {
    changes.push("Simple words");
  }
  if (settings.language !== DEFAULT_SETTINGS.language) {
    changes.push(settings.language);
  }

  changesList.replaceChildren();
  changes.forEach((change) => {
    const chip = document.createElement("span");
    chip.className = "change-chip";
    chip.textContent = change;
    changesList.appendChild(chip);
  });
  changesSection.hidden = changes.length === 0;
}

async function restoreDefaults() {
  clearAdaptSummary();
  settings = { ...DEFAULT_SETTINGS };
  updateControls();
  await saveAndApplySettings();
}

async function adaptFromDescription() {
  const userText = document.getElementById("request").value.trim();
  if (!userText) {
    showStatus("Describe what you would like changed first.");
    return;
  }

  clearAdaptSummary();
  adaptButton.disabled = true;
  adaptButton.textContent = "Adapting…";
  showStatus("Sending your request to Gemini…");

  try {
    const response = await chrome.runtime.sendMessage({
      type: "NL_REQUEST",
      userText,
      currentSettings: settings
    });

    if (!response || !response.success || !response.settings) {
      const errorMessage = response && response.message
        ? response.message
        : "Adaptlyx could not complete this request.";
      showStatus(`${errorMessage} Quick profiles still work.`);
      return;
    }

    settings = { ...DEFAULT_SETTINGS, ...response.settings };
    updateControls();
    adaptSummary.textContent = describeSettings(settings);
    adaptSummary.hidden = false;

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id !== undefined) {
        await chrome.tabs.sendMessage(tab.id, {
          type: "APPLY_SETTINGS",
          settings
        });
      }
      showStatus(response.fallbackNotice
        ? `Adapted using the fallback model. ${response.fallbackNotice}`
        : "Adapted and saved.");
    } catch (error) {
      showStatus(`Settings saved, but could not be applied to this page: ${error.message}`);
    }
  } catch (error) {
    showStatus(`Couldn't contact Adaptlyx: ${error.message}. Quick profiles still work.`);
  } finally {
    adaptButton.disabled = false;
    adaptButton.textContent = "Adapt this website";
  }
}

document.querySelectorAll(".chip").forEach((button) => {
  button.addEventListener("click", async () => {
    clearAdaptSummary();
    const setting = button.dataset.setting;
    const enabled = button.getAttribute("aria-pressed") !== "true";

    if (setting === "fontScale") {
      settings.fontScale = enabled ? 1.25 : DEFAULT_SETTINGS.fontScale;
    } else {
      settings[setting] = enabled;
    }

    updateControls();
    await saveAndApplySettings();
  });
});

document.getElementById("language").addEventListener("change", async (event) => {
  clearAdaptSummary();
  settings.language = event.target.value;
  updateWhatChanged();
  await saveAndApplySettings();
});

document.querySelectorAll(".profile-button").forEach((button) => {
  button.addEventListener("click", async () => {
    clearAdaptSummary();
    const profile = QUICK_PROFILES[button.dataset.profile];
    if (!profile) {
      showStatus("This quick profile is not available.");
      return;
    }

    settings = { ...DEFAULT_SETTINGS, ...profile };
    updateControls();
    await saveAndApplySettings();
  });
});

document.getElementById("original-button").addEventListener("click", async () => {
  clearAdaptSummary();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id !== undefined) {
      await chrome.tabs.sendMessage(tab.id, { type: "RESET" });
    }
    showStatus("Original page restored.");
  } catch (error) {
    showStatus(`Could not restore this page: ${error.message}`);
  }
});

document.getElementById("reset-button").addEventListener("click", async () => {
  await restoreDefaults();
});

adaptButton.addEventListener("click", adaptFromDescription);

chrome.storage.sync.get("settings").then(({ settings: savedSettings }) => {
  if (savedSettings) {
    settings = { ...DEFAULT_SETTINGS, ...savedSettings };
  }

  updateControls();
}).catch((error) => {
  showStatus(`Could not load settings: ${error.message}`);
});
