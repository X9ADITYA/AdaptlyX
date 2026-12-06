const MODEL_NAME = "gemini-4-hydrogen";
const FALLBACK_MODEL_NAME = "gemini-3.5-flash-lite";
const REQUEST_TIMEOUT_MS = 20000;
const PRIMARY_COOLDOWN_MS = 10 * 60 * 1000;
const PRIMARY_COOLDOWN_KEY = "geminiPrimaryCooldownUntil";
const FALLBACK_HTTP_STATUSES = new Set([404, 429, 500, 503]);
let primaryCooldownUntil = 0;
let primaryCooldownReady;
let consentWrites = Promise.resolve();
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
const ALLOWED_LANGUAGES = ["English", "Hindi", "Marathi"];
const MAX_TRANSLATION_BATCH_SIZE = 40;
const TRANSLATION_CACHE_PREFIX = "adaptlyx-translation-";
const PENDING_VOICE_TRANSCRIPT_KEY = "pendingVoiceTranscript";
const SETTINGS_SCHEMA = {
  type: "OBJECT",
  properties: {
    fontScale: { type: "NUMBER" },
    highContrast: { type: "BOOLEAN" },
    largeButtons: { type: "BOOLEAN" },
    focusMode: { type: "BOOLEAN" },
    language: { type: "STRING", enum: ALLOWED_LANGUAGES },
    simplifyText: { type: "BOOLEAN" },
    lineSpacing: { type: "NUMBER" },
    dyslexiaFont: { type: "BOOLEAN" }
  },
  required: [
    "fontScale",
    "highContrast",
    "largeButtons",
    "focusMode",
    "language",
    "simplifyText",
    "lineSpacing",
    "dyslexiaFont"
  ]
};
const TRANSLATION_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      i: { type: "INTEGER" },
      text: { type: "STRING" }
    },
    required: ["i", "text"]
  }
};
const SYSTEM_INSTRUCTION = "You convert a user's description of their difficulties using websites into a JSON settings object. Only output JSON matching the schema. Be generous: if the user says they cannot read small text, set fontScale to at least 1.5. If they mention a language, set it. If they say they are confused or not comfortable, set simplifyText and focusMode to true. Merge with currentSettings; do not reset values the user did not mention.";

class AdaptlyxRequestError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.status = details.status;
    this.model = details.model;
    this.serverMessage = details.serverMessage;
  }
}

function normalizeSettings(candidate, fallback) {
  const input = candidate && typeof candidate === "object" && !Array.isArray(candidate)
    ? candidate
    : {};

  function numberSetting(name, minimum, maximum) {
    const value = input[name];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return fallback[name];
    }
    return Math.min(maximum, Math.max(minimum, value));
  }

  function booleanSetting(name) {
    return typeof input[name] === "boolean" ? input[name] : fallback[name];
  }

  return {
    fontScale: numberSetting("fontScale", 1, 2),
    highContrast: booleanSetting("highContrast"),
    largeButtons: booleanSetting("largeButtons"),
    focusMode: booleanSetting("focusMode"),
    language: ALLOWED_LANGUAGES.includes(input.language) ? input.language : fallback.language,
    simplifyText: booleanSetting("simplifyText"),
    lineSpacing: numberSetting("lineSpacing", 1, 2),
    dyslexiaFont: booleanSetting("dyslexiaFont")
  };
}

async function getApiKey() {
  let stored;
  try {
    stored = await chrome.storage.local.get("geminiApiKey");
  } catch {
    throw new AdaptlyxRequestError("STORAGE_ERROR", "Could not read the API key from this device.");
  }

  if (!stored.geminiApiKey || typeof stored.geminiApiKey !== "string") {
    throw new AdaptlyxRequestError("MISSING_API_KEY", "Add your Gemini API key in Adaptlyx Options.");
  }
  return stored.geminiApiKey;
}

async function getHttpError(response, modelName, apiKey) {
  let responseBody = "";
  try {
    responseBody = await response.text();
  } catch {
    responseBody = "";
  }

  const status = response.status;
  let message = `Gemini returned HTTP ${status}. Try again or use a Quick profile.`;
  if (status === 401 || status === 403) {
    message = "Your API key looks invalid. Check it on the Options page.";
  } else if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(responseBody)) {
    message = "Gemini rejected the API key (HTTP 400). Check it on the Options page.";
  } else if (status === 429 || status === 500 || status === 503) {
    message = "Gemini is busy. Try again or use a Quick profile.";
  }

  return new AdaptlyxRequestError(
    "HTTP_ERROR",
    message,
    { status, model: modelName, serverMessage: redactApiKey(responseBody || response.statusText, apiKey) }
  );
}

function redactApiKey(text, apiKey) {
  return text.split(apiKey).join("[redacted]");
}

async function requestJsonWithModel(modelName, systemInstruction, userText, responseSchema, apiKey) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let result;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }]
          },
          contents: [{
            role: "user",
            parts: [{ text: userText }]
          }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema,
            thinkingConfig: {
              thinkingLevel: "low"
            }
          }
        })
      }
    );
    if (!response.ok) {
      throw await getHttpError(response, modelName, apiKey);
    }
    result = await response.json();
  } catch (error) {
    if (error instanceof AdaptlyxRequestError) {
      throw error;
    }
    const details = { model: modelName, serverMessage: redactApiKey(String(error), apiKey) };
    if (controller.signal.aborted) {
      throw new AdaptlyxRequestError("REQUEST_TIMEOUT", "Gemini took too long. Try again or use a Quick profile.", details);
    }
    if (error instanceof TypeError) {
      throw new AdaptlyxRequestError("NETWORK_ERROR", "Couldn't reach Gemini. Check your connection or use a Quick profile.", details);
    }
    throw new AdaptlyxRequestError(
      "INVALID_RESPONSE",
      "Gemini returned an unreadable response. Try again.",
      details
    );
  } finally {
    clearTimeout(timeout);
  }

  const responseText = result
    && result.candidates
    && result.candidates[0]
    && result.candidates[0].content
    && Array.isArray(result.candidates[0].content.parts)
    && result.candidates[0].content.parts[0]
    && typeof result.candidates[0].content.parts[0].text === "string"
    ? result.candidates[0].content.parts[0].text.trim()
    : "";
  if (!responseText) {
    throw new AdaptlyxRequestError(
      "INVALID_RESPONSE",
      "Gemini returned no result. Try rephrasing your request.",
      { model: modelName }
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(responseText);
  } catch (error) {
    throw new AdaptlyxRequestError(
      "INVALID_JSON",
      "Gemini returned unreadable results. Try again.",
      { model: modelName, serverMessage: redactApiKey(String(error), apiKey) }
    );
  }
  return parsed;
}

function logModelError(error) {
  console.error("Adaptlyx Gemini request failed", error.model, error.status || error.code, error.serverMessage || error.message);
}

async function requestWithFallback(systemInstruction, userText, responseSchema, apiKey, origin) {
  primaryCooldownReady ??= chrome.storage.session.get(PRIMARY_COOLDOWN_KEY).then((stored) => {
    primaryCooldownUntil = Number(stored[PRIMARY_COOLDOWN_KEY]) || 0;
  }).catch(() => {
    console.warn("Adaptlyx could not read the Gemini cooldown from session storage.");
  });
  await primaryCooldownReady;

  if (Date.now() >= primaryCooldownUntil) {
    if (origin) {
      await requireTranslationConsent(origin);
    }
    try {
      const result = await requestJsonWithModel(MODEL_NAME, systemInstruction, userText, responseSchema, apiKey);
      return { result, fallbackNotice: "" };
    } catch (error) {
      if (!(error instanceof AdaptlyxRequestError)
          || (!FALLBACK_HTTP_STATUSES.has(error.status)
            && error.code !== "NETWORK_ERROR" && error.code !== "REQUEST_TIMEOUT")) {
        throw error;
      }
      logModelError(error);
      if (error.status === 429) {
        primaryCooldownUntil = Date.now() + PRIMARY_COOLDOWN_MS;
        try {
          await chrome.storage.session.set({ [PRIMARY_COOLDOWN_KEY]: primaryCooldownUntil });
        } catch {
          console.warn("Adaptlyx could not save the Gemini cooldown to session storage.");
        }
      }
    }
  }

  if (origin) {
    await requireTranslationConsent(origin);
  }
  const result = await requestJsonWithModel(FALLBACK_MODEL_NAME, systemInstruction, userText, responseSchema, apiKey);
  return { result, fallbackNotice: "Adapted with the backup model." };
}

async function requestSettings(userText, currentSettings, apiKey) {
  const prompt = `currentSettings: ${JSON.stringify(currentSettings)}\n\nUser request: ${userText}`;
  const request = await requestWithFallback(
    SYSTEM_INSTRUCTION,
    prompt,
    SETTINGS_SCHEMA,
    apiKey
  );
  if (!request.result || typeof request.result !== "object" || Array.isArray(request.result)) {
    throw new AdaptlyxRequestError(
      "INVALID_JSON",
      "Gemini returned settings in an unreadable format."
    );
  }
  return {
    settings: normalizeSettings(request.result, currentSettings),
    fallbackNotice: request.fallbackNotice
  };
}

async function hashTranslation(url, text, language, simplifyText) {
  const value = JSON.stringify([url, text, language, simplifyText]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const hash = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `${TRANSLATION_CACHE_PREFIX}${hash}`;
}

function validateTranslationResults(result, requestedItems) {
  if (!Array.isArray(result)) {
    throw new AdaptlyxRequestError(
      "INVALID_TRANSLATION",
      "Gemini returned translations in an unreadable format."
    );
  }

  const byIndex = new Map();
  result.forEach((item) => {
    if (item && Number.isInteger(item.i) && typeof item.text === "string" && item.text.trim()) {
      byIndex.set(item.i, item.text);
    }
  });

  const translations = new Map();
  requestedItems.forEach((item) => {
    const translation = byIndex.get(item.i);
    if (!translation) {
      throw new AdaptlyxRequestError(
        "INVALID_TRANSLATION",
        "Gemini did not return every translation in the batch."
      );
    }
    translations.set(item.i, translation);
  });
  return translations;
}

function senderConsentOrigin(sender) {
  if (!sender.tab || sender.frameId !== 0 || !sender.url) {
    return null;
  }
  const url = new URL(sender.url);
  if (url.protocol === "file:") {
    return "file://" + url.pathname;
  }
  return ["https:", "http:"].includes(url.protocol) ? url.origin : null;
}

async function readConsentedOrigins() {
  const { consentedOrigins } = await chrome.storage.local.get("consentedOrigins");
  return Array.isArray(consentedOrigins) ? consentedOrigins : [];
}

function updateTranslationConsent(message, sender) {
  const update = consentWrites.then(async () => {
    if (message.type === "FORGET_TRANSLATION_CONSENT") {
      if (sender.url !== chrome.runtime.getURL("options.html")) {
        throw new AdaptlyxRequestError("CONSENT_DENIED", "Manage site permissions in Adaptlyx Options.");
      }
      await chrome.storage.local.set({ consentedOrigins: [] });
    } else {
      const origin = senderConsentOrigin(sender);
      if (!origin || origin !== message.origin) {
        throw new AdaptlyxRequestError("CONSENT_DENIED", "Could not allow translation for this site.");
      }
      const origins = await readConsentedOrigins();
      if (!origins.includes(origin)) {
        await chrome.storage.local.set({ consentedOrigins: [...origins, origin] });
      }
    }
    return { success: true };
  });
  consentWrites = update.catch(() => {});
  return update;
}

async function requireTranslationConsent(origin) {
  if (!origin || !(await readConsentedOrigins()).includes(origin)) {
    throw new AdaptlyxRequestError("CONSENT_DENIED", "Allow translation on this site first.");
  }
}

async function handleTranslationBatch(message, sender) {
  const origin = senderConsentOrigin(sender);
  await requireTranslationConsent(origin);
  if (!ALLOWED_LANGUAGES.includes(message.language)) {
    throw new AdaptlyxRequestError("INVALID_LANGUAGE", "Choose English, Hindi, or Marathi.");
  }
  if (!Array.isArray(message.items) || message.items.length > MAX_TRANSLATION_BATCH_SIZE) {
    throw new AdaptlyxRequestError(
      "INVALID_BATCH",
      `Translation batches must contain between 1 and ${MAX_TRANSLATION_BATCH_SIZE} items.`
    );
  }

  const items = message.items.filter((item) =>
    item
    && Number.isInteger(item.i)
    && typeof item.text === "string"
    && item.text.trim().length >= 3
  ).map((item) => ({ i: item.i, text: item.text }));
  if (!items.length) {
    return { success: true, items: [], fallbackNotice: "" };
  }
  if (new Set(items.map((item) => item.i)).size !== items.length) {
    throw new AdaptlyxRequestError("INVALID_BATCH", "Translation batch item IDs must be unique.");
  }

  const url = typeof message.url === "string" ? message.url : "";
  const language = message.language;
  const simplifyText = message.simplifyText === true;
  const cacheKeys = await Promise.all(items.map((item) =>
    hashTranslation(url, item.text, language, simplifyText)
  ));

  let cached;
  try {
    cached = await chrome.storage.local.get(cacheKeys);
  } catch {
    throw new AdaptlyxRequestError("CACHE_ERROR", "Could not read the local translation cache.");
  }

  const translations = new Map();
  const cacheMisses = [];
  items.forEach((item, index) => {
    const value = cached[cacheKeys[index]];
    if (typeof value === "string" && value.trim()) {
      translations.set(item.i, value);
    } else {
      cacheMisses.push(item);
    }
  });

  let fallbackNotice = "";
  if (cacheMisses.length) {
    const apiKey = await getApiKey();
    const systemInstruction = `Rewrite each item in simple, everyday ${language} that a person with low literacy can understand. Keep meaning, numbers, names, dates, and medical or legal facts exact. Return only a JSON array of objects with the same integer i and translated text. Do not add, remove, combine, or reorder items.`;
    const prompt = `language: ${language}\nsimplifyText: ${simplifyText}\nitems: ${JSON.stringify(cacheMisses)}`;
    const request = await requestWithFallback(
      systemInstruction,
      prompt,
      TRANSLATION_SCHEMA,
      apiKey,
      origin
    );
    const batchTranslations = validateTranslationResults(request.result, cacheMisses);
    const cacheValues = {};
    cacheMisses.forEach((item) => {
      const translation = batchTranslations.get(item.i);
      translations.set(item.i, translation);
      const itemIndex = items.findIndex((entry) => entry.i === item.i);
      cacheValues[cacheKeys[itemIndex]] = translation;
    });

    try {
      await chrome.storage.local.set(cacheValues);
    } catch {
      throw new AdaptlyxRequestError("CACHE_ERROR", "Could not save translations to the local cache.");
    }
    fallbackNotice = request.fallbackNotice;
  }

  return {
    success: true,
    items: items.map((item) => ({ i: item.i, text: translations.get(item.i) })),
    fallbackNotice
  };
}

async function handleNaturalLanguageRequest(message) {
  const userText = typeof message.userText === "string" ? message.userText.trim() : "";
  if (!userText) {
    throw new AdaptlyxRequestError("EMPTY_REQUEST", "Describe what you would like changed first.");
  }

  const currentSettings = normalizeSettings(message.currentSettings, DEFAULT_SETTINGS);
  const apiKey = await getApiKey();
  const request = await requestSettings(userText, currentSettings, apiKey);
  if (Number.isFinite(message.replyDeadline) && Date.now() >= message.replyDeadline) {
    throw new AdaptlyxRequestError("REPLY_EXPIRED", "No reply. Try again or use a Quick profile.");
  }

  try {
    await chrome.storage.sync.set({ settings: request.settings });
  } catch {
    throw new AdaptlyxRequestError("SYNC_STORAGE_ERROR", "Could not save your updated settings.");
  }

  return {
    success: true,
    settings: request.settings,
    fallbackNotice: request.fallbackNotice
  };
}

async function handleVoiceTranscript(message) {
  const transcript = typeof message.transcript === "string" ? message.transcript.trim() : "";
  if (!transcript) {
    throw new AdaptlyxRequestError("EMPTY_TRANSCRIPT", "No speech was captured. Try again or type your request.");
  }
  if (transcript.length > 1200) {
    throw new AdaptlyxRequestError("TRANSCRIPT_TOO_LONG", "The voice request is too long. Please try a shorter request.");
  }

  let returnTabId;
  try {
    const stored = await chrome.storage.session.get("voiceReturnTabId");
    returnTabId = Number.isInteger(stored.voiceReturnTabId)
      ? stored.voiceReturnTabId
      : undefined;
    await chrome.storage.session.set({
      [PENDING_VOICE_TRANSCRIPT_KEY]: transcript
    });
    await chrome.storage.session.remove("voiceReturnTabId");
  } catch {
    throw new AdaptlyxRequestError("VOICE_STORAGE_ERROR", "Could not pass the voice request back to Adaptlyx.");
  }

  let responseMessage = "Voice request received. Open the page you want to adapt, then reopen Adaptlyx.";
  if (returnTabId !== undefined) {
    try {
      await chrome.tabs.update(returnTabId, { active: true });
      responseMessage = "Voice request received. Return to your page and reopen Adaptlyx to continue.";
    } catch (error) {
      responseMessage = `Voice request saved, but couldn't return to the original tab: ${error.message}. Reopen Adaptlyx on the page you want to adapt.`;
    }
  }

  return {
    success: true,
    message: responseMessage
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !["NL_REQUEST", "TRANSLATE_BATCH", "VOICE_TRANSCRIPT",
    "GRANT_TRANSLATION_CONSENT", "FORGET_TRANSLATION_CONSENT"].includes(message.type)) {
    return;
  }

  let request;
  if (message.type === "NL_REQUEST") {
    request = handleNaturalLanguageRequest(message);
  } else if (message.type === "TRANSLATE_BATCH") {
    request = handleTranslationBatch(message, sender);
  } else if (message.type === "VOICE_TRANSCRIPT") {
    request = handleVoiceTranscript(message);
  } else {
    request = updateTranslationConsent(message, sender);
  }

  request
    .then(sendResponse)
    .catch((error) => {
      if (error instanceof AdaptlyxRequestError) {
        if (error.model) {
          logModelError(error);
        } else {
          console.error("Adaptlyx request failed", error.code, error.message);
        }
        sendResponse({
          success: false,
          code: error.code,
          status: error.status,
          message: error.message
        });
      } else {
        console.error("Adaptlyx request failed unexpectedly.");
        sendResponse({
          success: false,
          code: "UNKNOWN_ERROR",
          message: "Adaptlyx could not complete this request."
        });
      }
    });

  return true;
});
