import { describe, expect, it } from "vitest";
import { listGuidedForms } from "../guide-logic.js";

describe("guided-mode form listing", () => {
  it("lists visible eligible controls and excludes disabled and non-entry inputs", () => {
    document.body.innerHTML = `
      <form>
        <label for="name">Patient name</label>
        <input id="name" name="patientName" required>
        <label for="date">Preferred date</label>
        <input id="date" name="preferredDate" type="date">
        <input type="hidden" name="token">
        <input type="submit" value="Submit">
        <input name="disabled" disabled>
      </form>
      <form>
        <input name="single-field">
      </form>
    `;

    const forms = listGuidedForms(document, (element) => element.isConnected && !element.hidden);

    expect(forms).toHaveLength(1);
    expect(forms[0].controls.map((control) => control.name)).toEqual([
      "patientName",
      "preferredDate"
    ]);
  });
});
