import { describe, expect, it } from "vitest";
import { isSiteAllowed } from "../site-consent.js";

describe("translation site allowlist", () => {
  it("allows only exact origins present in the stored allowlist", () => {
    const allowedOrigins = ["https://example.com", "file:///demo/hospital.html"];

    expect(isSiteAllowed("https://example.com", allowedOrigins)).toBe(true);
    expect(isSiteAllowed("https://sub.example.com", allowedOrigins)).toBe(false);
    expect(isSiteAllowed("https://example.com", [])).toBe(false);
    expect(isSiteAllowed(null, allowedOrigins)).toBe(false);
    expect(isSiteAllowed("https://example.com", "https://example.com")).toBe(false);
  });
});
