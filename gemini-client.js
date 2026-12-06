import { config } from "./config.js";

/**
 * Error raised for Gemini client failures.
 */
export class AdaptlyxRequestError extends Error {
  /**
   * @param {string} code Stable error code.
   * @param {string} message User-facing error.
   * @param {{status?: number, model?: string, serverMessage?: string}} [details] Diagnostic context.
   */
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.status = details.status;
    this.model = details.model;
    this.serverMessage = details.serverMessage;
  }
}

function redactApiKey(text, apiKey) {
  return text.split(apiKey).join("[redacted]");
}

async function getHttpError(response, modelName, apiKey) {
  let responseBody;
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

  return new AdaptlyxRequestError("HTTP_ERROR", message, {
    status,
    model: modelName,
    serverMessage: redactApiKey(responseBody || response.statusText, apiKey)
  });
}

/**
 * Sends one schema-constrained Gemini request and validates its JSON response.
 * @param {string} modelName Gemini model name.
 * @param {string} systemInstruction System prompt.
 * @param {string} userText User prompt.
 * @param {object} responseSchema Gemini response schema.
 * @param {string} apiKey User's API key.
 * @returns {Promise<unknown>} Parsed JSON result.
 */
export async function requestJsonWithModel(
  modelName,
  systemInstruction,
  userText,
  responseSchema,
  apiKey
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.REQUEST_TIMEOUT_MS);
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
          contents: [
            {
              role: "user",
              parts: [{ text: userText }]
            }
          ],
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
      throw new AdaptlyxRequestError(
        "REQUEST_TIMEOUT",
        "Gemini took too long. Try again or use a Quick profile.",
        details
      );
    }
    if (error instanceof TypeError) {
      throw new AdaptlyxRequestError(
        "NETWORK_ERROR",
        "Couldn't reach Gemini. Check your connection or use a Quick profile.",
        details
      );
    }
    throw new AdaptlyxRequestError(
      "INVALID_RESPONSE",
      "Gemini returned an unreadable response. Try again.",
      details
    );
  } finally {
    clearTimeout(timeout);
  }

  const responseText =
    result &&
    result.candidates &&
    result.candidates[0] &&
    result.candidates[0].content &&
    Array.isArray(result.candidates[0].content.parts) &&
    result.candidates[0].content.parts[0] &&
    typeof result.candidates[0].content.parts[0].text === "string"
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
