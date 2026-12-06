import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../config.js";
import { AdaptlyxRequestError, requestJsonWithModel } from "../gemini-client.js";

const request = () =>
  requestJsonWithModel(
    config.MODEL_NAME,
    "Return JSON.",
    "Make text larger.",
    { type: "OBJECT" },
    "test-api-key"
  );

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Gemini client", () => {
  it("parses a successful JSON response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"fontScale":1.5}' }] } }]
        })
      })
    );

    await expect(request()).resolves.toEqual({ fontScale: 1.5 });
  });

  it("reports a timed-out request", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError"))
            );
          })
      )
    );

    const pendingRequest = request();
    const assertion = expect(pendingRequest).rejects.toMatchObject({
      code: "REQUEST_TIMEOUT"
    });
    await vi.advanceTimersByTimeAsync(config.REQUEST_TIMEOUT_MS);
    await assertion;
  });

  it("surfaces HTTP failures without exposing the API key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        text: async () => "Invalid test-api-key"
      })
    );

    await expect(request()).rejects.toMatchObject({
      code: "HTTP_ERROR",
      status: 403,
      serverMessage: "Invalid [redacted]"
    });
  });

  it("identifies network failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Network unavailable")));

    const error = await request().catch((reason) => reason);
    expect(error).toBeInstanceOf(AdaptlyxRequestError);
    expect(error.code).toBe("NETWORK_ERROR");
  });
});
