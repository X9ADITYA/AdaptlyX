# Adaptlyx

Adaptlyx is a Chrome extension prototype that helps people read and navigate ordinary web pages. Choose a Quick profile, adjust individual settings, or describe the changes you want in your own words. The included CityCare hospital demo shows how reading controls, Marathi translation, and guided form explanations work together.

## Install from the Google Drive ZIP

1. Open the shared Google Drive link, download `Adaptlyx-extension.zip`, and extract it to a folder. On Windows, right-click the ZIP and choose **Extract All**.
2. Open Google Chrome, enter `chrome://extensions` in the address bar, and turn on **Developer mode**.
3. Click **Load unpacked**. Select the extracted folder that directly contains `manifest.json`. If extraction created an outer folder, open it and select the inner folder with the manifest.
4. Click the puzzle-piece **Extensions** icon in Chrome, then pin **Adaptlyx** for easy access. Open or refresh an ordinary website before trying the popup.
5. For the bundled demo, open [demo/hospital.html](demo/hospital.html) from the extracted folder in Chrome. If the extension does not appear on that local page, open Adaptlyx’s **Details** at `chrome://extensions`, enable **Allow access to file URLs**, and refresh the demo tab.
6. To use Gemini features, open **Options** from the popup, save your own Google Gemini API key, and stay connected to the internet. Quick profiles that only change styling, manual styling controls, and the guide work without a Gemini key.

The extension runs directly from the extracted folder. Keep that folder in place while the extension is installed. No build step or package installation is required.

## Run tests and lint

For development, install the project dependencies and run the test suite and lint checks:

```sh
npm ci
npm test
npm run lint
```

Tests use Vitest with jsdom and cover reversible page styling, visible-text extraction, translation consent, Gemini request handling, and guided-form field selection. GitHub Actions runs lint and tests on pushes and pull requests.

## Two-minute reviewer walkthrough

1. Open the hospital demo, then open Adaptlyx and choose **Low vision**. Look for larger text and buttons, high contrast, and the **What changed** summary.
2. Choose **Show original** to restore the page. The floating **Adapt page** control can reapply your settings when it is available.
3. Choose **Guide me** on the demo page. Use **Next**, **Back**, or **Read aloud** to explore the form step by step. Use fictional data if you choose to try the local demo form.
4. If a Gemini key is configured, choose **Marathi + simple** or type “Make the text bigger and show it in Marathi,” then click **Adapt this website**. Open a different site to see how saved styles apply while page-text translation waits for site permission.
5. Use **Reset** to restore default settings. To clear translation permissions, use **Options → Sites allowed to send text → Forget all**.

## Features

### Reading controls and Quick profiles

- **Large text**, **High contrast**, **Focus mode**, and **Simple language** are available directly from the popup. Focus mode emphasizes the main reading area and reduces visual distractions where the page structure allows it.
- Presets and natural-language requests can also adjust button size, line spacing, and the font style.
- **Page language** supports English, Hindi, and Marathi. Choose English with Simple language to simplify eligible English text.

| Quick profile | What it applies |
| --- | --- |
| **Elderly** | Larger text and buttons, wider line spacing, and Focus mode. |
| **Low vision** | Larger text and buttons with high contrast. |
| **Dyslexia** | A dyslexia-friendly font setting, wider line spacing, and larger text. |
| **Marathi + simple** | Marathi and simpler wording, with larger text and Focus mode. New text processing requires Gemini. |

### Typed and spoken requests

- Choose an example request or describe the changes you want. Gemini interprets the text and returns settings that the extension validates before applying them.
- **Speak** supports English (India), Hindi (India), and Marathi (India). Voice input uses Chrome’s speech recognition and can fall back to a dedicated voice input page when required.
- **What changed** lists active adaptations. **Show original** restores the original view without clearing saved preferences. **Reset** returns the preferences to defaults. The floating page control lets you switch between views when present.

### Translation, consent, and reliability

- Translation and simplification use batches of eligible visible text. Adaptlyx applies saved styles on a new page while waiting for permission to send that site’s text.
- Applying translation or simplification from the popup allows the current site. On sites without permission, choose **Allow on this site** or **Not now** in the page notice. Permissions are per website origin and per individual file for local pages.
- A local cache reuses translations for previously processed text. From **Options**, **Pre-warm demo** prepares translations after confirmation when the hospital demo is the active tab in a separate Chrome window. Select Hindi, Marathi, or Simple language first.
- Preferences are saved in Chrome sync storage. Adaptlyx detects in-page URL changes and can reapply focus, scaling, and authorized translation on supported dynamic pages.
- Each Gemini model request has a 20-second timeout. Eligible network errors and certain HTTP errors trigger a backup model. A primary-model rate limit causes a 10-minute cooldown. The popup stops waiting after 25 seconds, and local Quick profiles remain available if Gemini is down.

### Guided form mode

- **Guide me** finds an eligible visible form, highlights its current field, scrolls it into view, and shows its label, explanation, required status, and step count.
- Use **Back**, **Next**, **Close**, or **Escape** to move through or exit the guide. The CityCare demo includes explanations for department, preferred date, patient name, and phone number in English, Hindi, and Marathi. Other eligible forms can use guidance based on their labels.
- **Read aloud** uses browser speech synthesis when a matching voice is available. The reader enters values and decides whether to submit. The guide itself explains fields and leaves data entry and submission to the reader.

## Privacy and storage

- The extension sends typed requests and recognized voice transcripts to Gemini to generate settings. Chrome’s speech recognition handles microphone input.
- The translation collector excludes form field values, passwords, editable regions, and hidden text. Visible text outside those controls may contain personal information, so allow translation only on pages you are comfortable sharing with Gemini.
- The page URL helps key the local translation cache. Gemini receives eligible text plus translation instructions.
- The Gemini API key, translation cache, and site permissions are stored locally. The service worker sends the key in the API request header and removes it from logged API error details. The ZIP contains no bundled API key.
- The form on the hospital demo simulates submission locally. It leaves appointment information on the device.

## Architecture

```text
Typed or spoken request > Service worker > Gemini > Validated preferences
Quick profile or toggle  > Saved preferences > Content script > Page styles
Eligible page text      > Site consent > Service worker > Cache or Gemini
Visible form            > Guide > Field highlight and optional read-aloud
```

Adaptlyx uses Chrome Manifest V3, vanilla JavaScript, HTML, CSS, Google Gemini, and browser speech APIs. [popup.js](popup.js) handles the controls, [content.js](content.js) adapts the page, [background.js](background.js) manages Gemini and local translation caching, and [guide.js](guide.js) runs the form tour.

## Troubleshooting and limitations

| If you see this | What to try |
| --- | --- |
| Chrome cannot load the extension | Extract the ZIP first and select the folder that contains `manifest.json`. |
| Settings saved but the page did not change | Reload Adaptlyx at `chrome://extensions`, then refresh the page. Enable file URL access for the local demo. |
| The page stays in English | Check **Page language** or **Simple language**, site permission, and the Gemini API key in **Options**. |
| Gemini is busy, over quota, or times out | Use a styling Quick profile or try again later. For diagnostics, inspect the extension’s service worker at `chrome://extensions`. |
| Voice input or read-aloud is unavailable | Check Chrome’s microphone permission for voice input and the device’s installed voices for read-aloud. Type a request or read the guide text as an alternative. |

Coverage varies on protected browser pages, embedded frames, shadow DOM content, and some dynamic sites. Adaptlyx targets Chrome and calls Gemini directly with the user’s local key. Translation quality varies by page and language. Check important medical, legal, or emergency wording against its original source.
