(function () {
  "use strict";

  const HOST_ID = "adaptlyx-guide-host";
  const FIELD_SELECTOR = "input, select, textarea";
  const EXCLUDED_INPUT_TYPES = new Set(["hidden", "submit", "button", "reset", "image"]);
  const EXPLANATIONS = {
    specialty: {
      English: "Choose the department you want to visit.",
      Hindi: "आप जिस विभाग में जाना चाहते हैं, उसे चुनें।",
      Marathi: "तुम्हाला ज्या विभागात जायचे आहे तो निवडा।"
    },
    preferredDate: {
      English: "Choose a date that works for your visit.",
      Hindi: "अपनी मुलाक़ात के लिए सुविधाजनक तारीख चुनें।",
      Marathi: "तुमच्या भेटीसाठी सोयीची तारीख निवडा।"
    },
    patientName: {
      English: "Enter the patient's name.",
      Hindi: "मरीज़ का नाम दर्ज करें।",
      Marathi: "रुग्णाचे नाव लिहा।"
    },
    phone: {
      English: "Enter a phone number for appointment contact.",
      Hindi: "अपॉइंटमेंट के संपर्क के लिए फ़ोन नंबर दर्ज करें।",
      Marathi: "भेटीच्या संपर्कासाठी दूरध्वनी क्रमांक लिहा।"
    }
  };
  const COPY = {
    English: {
      counter: (step, total) => `Step ${step} of ${total}`,
      required: "This field is required.",
      back: "Back",
      next: "Next",
      close: "Close",
      finish: "Review your details, then press the form's submit button yourself.",
      generic: (label) => `Fill in: ${label}`,
      fallbackLabel: "Form field",
      settingsError: "Saved language settings could not be loaded; showing English.",
      readAloud: "Read aloud",
      marathiVoiceFallback: "Marathi voice not available, using Hindi voice.",
      noVoice: "No matching voice is available on this device.",
      speechError: "Speech could not be played. Try again."
    },
    Hindi: {
      counter: (step, total) => `चरण ${step} / ${total}`,
      required: "यह जानकारी आवश्यक है।",
      back: "पीछे",
      next: "आगे",
      close: "बंद करें",
      finish: "अपनी जानकारी जाँचें, फिर फ़ॉर्म का सबमिट बटन स्वयं दबाएँ।",
      generic: (label) => `यह भरें: ${label}`,
      fallbackLabel: "फ़ॉर्म फ़ील्ड",
      settingsError: "भाषा की सेटिंग नहीं मिल सकी; अंग्रेज़ी दिखाई जा रही है।",
      readAloud: "ज़ोर से पढ़ें",
      marathiVoiceFallback: "मराठी आवाज़ उपलब्ध नहीं है; हिंदी आवाज़ का उपयोग हो रहा है।",
      noVoice: "इस भाषा की आवाज़ इस डिवाइस पर उपलब्ध नहीं है।",
      speechError: "पाठ नहीं पढ़ा जा सका। फिर से कोशिश करें।"
    },
    Marathi: {
      counter: (step, total) => `पायरी ${step} / ${total}`,
      required: "ही माहिती आवश्यक आहे.",
      back: "मागे",
      next: "पुढे",
      close: "बंद करा",
      finish: "तुमची माहिती तपासा आणि नंतर अर्जाचे सबमिट बटण स्वतः दाबा।",
      generic: (label) => `हे भरा: ${label}`,
      fallbackLabel: "अर्जातील घटक",
      settingsError: "भाषेची सेटिंग मिळाली नाही; इंग्रजी दाखवली जात आहे।",
      readAloud: "मोठ्याने वाचा",
      marathiVoiceFallback: "मराठी आवाज उपलब्ध नाही; हिंदी आवाज वापरला जात आहे।",
      noVoice: "या भाषेतील आवाज या उपकरणावर उपलब्ध नाही।",
      speechError: "मजकूर वाचता आला नाही. पुन्हा प्रयत्न करा।"
    }
  };

  let host = null;
  let shadow = null;
  let trigger = null;
  let activeTour = null;
  let tourStarting = false;
  let lateFormTimer = 0;

  function normalizeText(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  function isVisible(element) {
    if (!element || !element.isConnected || element.closest('[aria-hidden="true"]')) {
      return false;
    }
    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && element.getClientRects().length > 0;
  }

  function isEligibleField(control) {
    if (control.disabled || !isVisible(control)) {
      return false;
    }
    if (control.tagName.toLowerCase() === "input") {
      const type = (control.getAttribute("type") || "text").toLowerCase();
      return !EXCLUDED_INPUT_TYPES.has(type);
    }
    return true;
  }

  function getEligibleForms() {
    return Array.from(document.querySelectorAll("form"))
      .filter(isVisible)
      .map((form) => ({
        form,
        controls: Array.from(form.querySelectorAll(FIELD_SELECTOR)).filter(isEligibleField)
      }))
      .filter(({ controls }) => controls.length >= 2);
  }

  function chooseForm(forms) {
    const viewportMiddle = window.innerHeight / 2;
    return forms.reduce((closest, candidate) => {
      const rect = candidate.form.getBoundingClientRect();
      const distance = Math.abs(rect.top + rect.height / 2 - viewportMiddle);
      return !closest || distance < closest.distance
        ? { candidate, distance }
        : closest;
    }, null).candidate;
  }

  function textFromLabel(element) {
    return element ? normalizeText(element.textContent) : "";
  }

  function getControlLabel(control, copy) {
    const id = control.getAttribute("id");
    if (id) {
      const explicitLabel = Array.from(document.querySelectorAll("label[for]"))
        .find((label) => label.htmlFor === id);
      const explicitText = textFromLabel(explicitLabel);
      if (explicitText) {
        return explicitText;
      }
    }

    const wrappingText = textFromLabel(control.closest("label"));
    if (wrappingText) {
      return wrappingText;
    }

    const ariaLabel = normalizeText(control.getAttribute("aria-label"));
    if (ariaLabel) {
      return ariaLabel;
    }

    const labelledBy = control.getAttribute("aria-labelledby");
    if (labelledBy) {
      const labelledText = labelledBy.split(/\s+/)
        .map((labelId) => document.getElementById(labelId))
        .filter(Boolean)
        .map(textFromLabel)
        .filter(Boolean)
        .join(" ");
      if (labelledText) {
        return normalizeText(labelledText);
      }
    }

    const placeholder = normalizeText(control.getAttribute("placeholder"));
    if (placeholder) {
      return placeholder;
    }

    const name = normalizeText(control.getAttribute("name"));
    if (name) {
      return name;
    }

    if (control.tagName.toLowerCase() === "button") {
      const buttonText = textFromLabel(control);
      if (buttonText) {
        return buttonText;
      }
    }

    return copy.fallbackLabel;
  }

  function getExplanation(control, label, language, copy) {
    const keys = [control.getAttribute("name"), control.getAttribute("id")].filter(Boolean);
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(EXPLANATIONS, key)) {
        return EXPLANATIONS[key][language];
      }
    }
    return copy.generic(label);
  }

  function findSubmitControl(form) {
    return Array.from(form.querySelectorAll("button, input[type='submit'], input[type='image']"))
      .find((control) => {
        if (control.disabled || !isVisible(control)) {
          return false;
        }
        if (control.tagName.toLowerCase() === "button") {
          const type = (control.getAttribute("type") || "submit").toLowerCase();
          return type === "submit";
        }
        return true;
      }) || null;
  }

  function makeSteps(form, controls, language, copy) {
    const steps = controls.map((control) => {
      const label = getControlLabel(control, copy);
      return {
        target: control,
        label,
        explanation: getExplanation(control, label, language, copy),
        required: control.hasAttribute("required"),
        isFinal: false
      };
    });

    const submitControl = findSubmitControl(form);
    let submitLabel = submitControl ? getControlLabel(submitControl, copy) : "";
    if (submitControl && submitControl.tagName.toLowerCase() === "button" &&
        submitLabel === copy.fallbackLabel) {
      submitLabel = textFromLabel(submitControl) || submitLabel;
    }

    steps.push({
      target: submitControl,
      label: submitLabel || copy.next,
      explanation: copy.finish,
      required: Boolean(submitControl && submitControl.hasAttribute("required")),
      isFinal: true
    });
    return steps;
  }

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function renderHost() {
    if (host || document.getElementById(HOST_ID)) {
      return;
    }

    host = document.createElement("div");
    host.id = HOST_ID;
    const hostStyle = document.createElement("style");
    hostStyle.textContent = `
      :host {
        all: initial;
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }
      *, *::before, *::after { box-sizing: border-box; }
      .trigger, .card, .card button {
        font-family: Arial, Helvetica, sans-serif;
        font-size: 18px;
        line-height: 1.4;
      }
      .trigger {
        position: fixed;
        left: 20px;
        bottom: 20px;
        min-height: 48px;
        padding: 10px 18px;
        border: 2px solid #fff;
        border-radius: 8px;
        background: #4F46E5;
        color: #fff;
        font-weight: 700;
        box-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);
        cursor: pointer;
        pointer-events: auto;
      }
      .ring {
        position: absolute;
        z-index: 1;
        display: none;
        border: 4px solid #4F46E5;
        border-radius: 5px;
        box-shadow: 0 0 0 4px #fff;
        pointer-events: none;
      }
      .card {
        position: fixed;
        z-index: 2;
        width: min(380px, calc(100vw - 32px));
        max-height: min(70vh, 560px);
        overflow: auto;
        padding: 18px;
        border: 2px solid #4F46E5;
        border-radius: 10px;
        background: #fff;
        color: #172033;
        box-shadow: 0 8px 28px rgba(15, 23, 42, 0.3);
        pointer-events: auto;
      }
      .card:focus {
        outline: 3px solid #111827;
        outline-offset: 3px;
      }
      .step-live { margin: 0; }
      .counter {
        margin: 0 0 8px;
        color: #3730A3;
        font-weight: 700;
      }
      .step-label {
        margin: 0 0 8px;
        font-size: 21px;
        line-height: 1.35;
      }
      .explanation { margin: 0 0 10px; }
      .required {
        margin: 0 0 12px;
        color: #7C2D12;
        font-weight: 700;
      }
      .settings-warning {
        margin: 0 0 12px;
        color: #7C2D12;
      }
      .speech-status {
        margin: 10px 0 0;
        color: #3730A3;
      }
      .card button[hidden], .speech-status[hidden] { display: none; }
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 12px;
      }
      .card button {
        min-width: 76px;
        min-height: 48px;
        padding: 8px 12px;
        border: 2px solid #4F46E5;
        border-radius: 6px;
        background: #fff;
        color: #312E81;
        font-weight: 700;
        cursor: pointer;
      }
      .card button.next {
        background: #4F46E5;
        color: #fff;
      }
      .card button:disabled {
        border-color: #9CA3AF;
        background: #E5E7EB;
        color: #4B5563;
        cursor: not-allowed;
      }
      button:focus-visible {
        outline: 3px solid #111827;
        outline-offset: 3px;
      }
      @media (max-width: 420px) {
        .trigger { left: 12px; bottom: 12px; }
        .card { padding: 14px; }
      }
    `;
    shadow = host.attachShadow({ mode: "open" });
    shadow.appendChild(hostStyle);
    trigger = createElement("button", "trigger", "Guide me");
    trigger.type = "button";
    trigger.setAttribute("aria-label", "Guide me through this form");
    trigger.addEventListener("click", startTour);
    shadow.appendChild(trigger);
    document.documentElement.appendChild(host);
  }

  function overlapArea(first, second) {
    const width = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
    const height = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
    return width * height;
  }

  function positionCard(tour, targetRect) {
    const above = targetRect.top > window.innerHeight / 2;
    const leftOfTarget = targetRect.left + targetRect.width / 2 > window.innerWidth / 2;
    const positions = [
      [above, leftOfTarget],
      [above, !leftOfTarget],
      [!above, leftOfTarget],
      [!above, !leftOfTarget]
    ];
    let bestPosition = positions[0];
    let smallestOverlap = Infinity;

    positions.forEach((position) => {
      tour.card.style.top = position[0] ? "16px" : "auto";
      tour.card.style.bottom = position[0] ? "auto" : "16px";
      tour.card.style.left = position[1] ? "16px" : "auto";
      tour.card.style.right = position[1] ? "auto" : "16px";
      const overlap = overlapArea(tour.card.getBoundingClientRect(), targetRect);
      if (overlap < smallestOverlap) {
        smallestOverlap = overlap;
        bestPosition = position;
      }
      if (overlap === 0) {
        bestPosition = position;
        smallestOverlap = 0;
      }
    });

    tour.card.style.top = bestPosition[0] ? "16px" : "auto";
    tour.card.style.bottom = bestPosition[0] ? "auto" : "16px";
    tour.card.style.left = bestPosition[1] ? "16px" : "auto";
    tour.card.style.right = bestPosition[1] ? "auto" : "16px";
  }

  function updateRingPosition(tour) {
    if (!tour.ring || !tour.step.target || !tour.step.target.isConnected ||
        !isVisible(tour.step.target)) {
      if (tour.ring) {
        tour.ring.style.display = "none";
      }
      return;
    }

    const rect = tour.step.target.getBoundingClientRect();
    tour.ring.style.display = "block";
    tour.ring.style.left = `${rect.left}px`;
    tour.ring.style.top = `${rect.top}px`;
    tour.ring.style.width = `${rect.width}px`;
    tour.ring.style.height = `${rect.height}px`;

    positionCard(tour, rect);
  }

  function scheduleRingUpdate(tour) {
    if (activeTour !== tour || tour.frame) {
      return;
    }
    tour.frame = window.requestAnimationFrame(() => {
      tour.frame = 0;
      if (activeTour === tour) {
        updateRingPosition(tour);
      }
    });
  }

  function updateStep(tour) {
    if (activeTour !== tour) {
      return;
    }
    const step = tour.steps[tour.index];
    if (step.target && !step.target.isConnected) {
      closeTour();
      return;
    }
    tour.step = step;
    const formatterLocale = {
      English: "en-IN",
      Hindi: "hi-IN",
      Marathi: "mr-IN"
    }[tour.language];
    const formatNumber = (number) => new Intl.NumberFormat(formatterLocale).format(number);
    tour.counter.textContent = tour.copy.counter(
      formatNumber(tour.index + 1),
      formatNumber(tour.steps.length)
    );
    tour.label.textContent = step.label;
    tour.explanation.textContent = step.explanation;
    tour.required.hidden = !step.required;
    tour.required.textContent = tour.copy.required;
    tour.back.disabled = tour.index === 0;
    tour.next.disabled = tour.index === tour.steps.length - 1;
    if (tour.settingsWarning) {
      tour.settingsWarning.hidden = !tour.settingsError;
    }
    if (step.target && typeof step.target.scrollIntoView === "function") {
      step.target.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    }
    updateRingPosition(tour);
  }

  function getSpeechSynthesis() {
    const synthesis = window.speechSynthesis;
    if (!synthesis || typeof synthesis.getVoices !== "function" ||
        typeof synthesis.speak !== "function" ||
        typeof window.SpeechSynthesisUtterance !== "function") {
      return null;
    }
    return synthesis;
  }

  function waitForVoices(tour) {
    const synthesis = tour.speechSynthesis;
    const voices = synthesis.getVoices();
    if (voices.length) {
      return Promise.resolve(voices);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (result) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(wait.timer);
        synthesis.removeEventListener("voiceschanged", onVoicesChanged);
        if (tour.voiceWait === wait) {
          tour.voiceWait = null;
        }
        if (result) {
          resolve(result);
          return;
        }
        try {
          resolve(synthesis.getVoices());
        } catch (error) {
          reject(error);
        }
      };
      const onVoicesChanged = () => finish();
      const wait = {
        timer: 0,
        cancel: () => finish([])
      };
      tour.voiceWait = wait;
      wait.timer = window.setTimeout(() => finish(), 5000);
      synthesis.addEventListener("voiceschanged", onVoicesChanged);
    });
  }

  function showSpeechStatus(tour, message) {
    tour.speechStatus.textContent = message;
    tour.speechStatus.hidden = !message;
  }

  function stopSpeech(tour) {
    tour.speechGeneration += 1;
    if (tour.voiceWait) {
      tour.voiceWait.cancel();
    }
    if (tour.utterance) {
      tour.speechSynthesis.cancel();
      tour.utterance = null;
    }
    if (tour.speechStatus) {
      showSpeechStatus(tour, "");
    }
  }

  async function speakCurrentStep(tour) {
    stopSpeech(tour);
    const request = tour.speechGeneration;
    let voices;
    try {
      voices = await waitForVoices(tour);
    } catch (error) {
      if (activeTour === tour && request === tour.speechGeneration) {
        console.error("Adaptlyx guide could not load speech voices:", error);
        showSpeechStatus(tour, tour.copy.speechError);
      }
      return;
    }
    if (activeTour !== tour || request !== tour.speechGeneration) {
      return;
    }

    const languageCode = {
      English: "en-IN",
      Hindi: "hi-IN",
      Marathi: "mr-IN"
    }[tour.language];
    let voice = voices.find((candidate) =>
      candidate.lang.toLowerCase() === languageCode.toLowerCase()
    );
    if (!voice && tour.language === "Marathi") {
      voice = voices.find((candidate) => candidate.lang.toLowerCase() === "hi-in");
      if (voice) {
        showSpeechStatus(tour, tour.copy.marathiVoiceFallback);
      }
    }
    if (!voice) {
      showSpeechStatus(tour, tour.copy.noVoice);
      return;
    }

    try {
      const utterance = new window.SpeechSynthesisUtterance(
        `${tour.step.label}. ${tour.step.explanation}`
      );
      utterance.lang = voice.lang;
      utterance.voice = voice;
      utterance.onend = () => {
        if (activeTour === tour && request === tour.speechGeneration &&
            tour.utterance === utterance) {
          tour.utterance = null;
        }
      };
      utterance.onerror = (event) => {
        if (activeTour === tour && request === tour.speechGeneration) {
          tour.utterance = null;
          console.error("Adaptlyx guide speech playback failed:", event.error);
          showSpeechStatus(tour, tour.copy.speechError);
        }
      };
      tour.utterance = utterance;
      tour.speechSynthesis.speak(utterance);
    } catch (error) {
      tour.utterance = null;
      console.error("Adaptlyx guide could not start speech playback:", error);
      showSpeechStatus(tour, tour.copy.speechError);
    }
  }

  function closeTour() {
    const tour = activeTour;
    if (!tour) {
      return;
    }
    stopSpeech(tour);
    activeTour = null;
    window.removeEventListener("scroll", tour.onViewportChange, true);
    window.removeEventListener("resize", tour.onViewportChange);
    shadow.removeEventListener("keydown", tour.onKeyDown);
    if (tour.frame) {
      window.cancelAnimationFrame(tour.frame);
    }
    if (tour.refreshFrame) {
      window.cancelAnimationFrame(tour.refreshFrame);
    }
    if (tour.formObserver) {
      tour.formObserver.disconnect();
    }
    if (tour.documentObserver) {
      tour.documentObserver.disconnect();
    }
    tour.ring.remove();
    tour.card.remove();
    if (trigger && trigger.isConnected) {
      trigger.focus();
    }
  }

  function moveStep(direction) {
    const tour = activeTour;
    if (!tour) {
      return;
    }
    stopSpeech(tour);
    const nextIndex = tour.index + direction;
    if (nextIndex < 0 || nextIndex >= tour.steps.length) {
      return;
    }
    tour.index = nextIndex;
    updateStep(tour);
  }

  function refreshTourSteps(tour) {
    if (activeTour !== tour) {
      return;
    }
    if (!tour.form.isConnected) {
      closeTour();
      return;
    }

    const oldSteps = tour.steps;
    const oldIndex = tour.index;
    const oldStep = oldSteps[oldIndex];
    const controls = Array.from(tour.form.querySelectorAll(FIELD_SELECTOR)).filter(isEligibleField);
    const nextSteps = makeSteps(tour.form, controls, tour.language, tour.copy);
    let nextIndex;

    if (oldStep.isFinal) {
      nextIndex = nextSteps.length - 1;
    } else {
      nextIndex = nextSteps.findIndex((step) => step.target === oldStep.target);
      if (nextIndex < 0) {
        const nextSurvivingStep = oldSteps.slice(oldIndex + 1)
          .find((step) => !step.isFinal && controls.includes(step.target));
        nextIndex = nextSurvivingStep
          ? nextSteps.findIndex((step) => step.target === nextSurvivingStep.target)
          : nextSteps.length - 1;
      }
    }

    stopSpeech(tour);
    tour.steps = nextSteps;
    tour.index = Math.max(0, nextIndex);
    updateStep(tour);
  }

  function scheduleTourRefresh(tour) {
    if (activeTour !== tour || tour.refreshFrame) {
      return;
    }
    tour.refreshFrame = window.requestAnimationFrame(() => {
      tour.refreshFrame = 0;
      refreshTourSteps(tour);
    });
  }

  function observeTourChanges(tour) {
    if (typeof MutationObserver !== "function") {
      return;
    }

    tour.formObserver = new MutationObserver((records) => {
      const relevant = records.some((record) => {
        if (record.type !== "attributes") {
          return true;
        }
        return record.target.matches(`${FIELD_SELECTOR}, label`) ||
          Boolean(record.target.closest("label"));
      });
      if (relevant) {
        scheduleTourRefresh(tour);
      }
    });
    tour.formObserver.observe(tour.form, {
      attributes: true,
      attributeFilter: [
        "aria-hidden", "class", "disabled", "for", "id", "name",
        "placeholder", "required", "style", "type"
      ],
      characterData: true,
      childList: true,
      subtree: true
    });

    tour.documentObserver = new MutationObserver((records) => {
      const formRemoved = records.some((record) =>
        Array.from(record.removedNodes).some((node) =>
          node === tour.form || (typeof node.contains === "function" && node.contains(tour.form))
        )
      );
      if (formRemoved && !tour.form.isConnected) {
        closeTour();
      }
    });
    tour.documentObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  async function startTour() {
    if (tourStarting || activeTour) {
      return;
    }
    const forms = getEligibleForms();
    if (!forms.length) {
      if (host) {
        host.remove();
        host = null;
        shadow = null;
        trigger = null;
      }
      return;
    }

    tourStarting = true;
    if (lateFormTimer) {
      window.clearTimeout(lateFormTimer);
      lateFormTimer = 0;
    }
    trigger.disabled = true;
    let language = "English";
    let settingsError = false;
    try {
      const stored = await chrome.storage.sync.get("settings");
      const savedLanguage = stored && stored.settings && stored.settings.language;
      if (savedLanguage === "Hindi" || savedLanguage === "Marathi") {
        language = savedLanguage;
      }
    } catch (error) {
      settingsError = true;
      console.error("Adaptlyx guide could not load the saved language setting:", error);
    }

    const copy = COPY[language];
    const speechSynthesis = getSpeechSynthesis();
    const chosenForm = chooseForm(forms);
    const steps = makeSteps(chosenForm.form, chosenForm.controls, language, copy);
    const ring = createElement("div", "ring");
    ring.setAttribute("aria-hidden", "true");
    const card = createElement("section", "card");
    card.tabIndex = -1;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Adaptlyx form guide");

    const liveRegion = createElement("div", "step-live");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.setAttribute("aria-atomic", "true");
    const counter = createElement("p", "counter");
    const label = createElement("h2", "step-label");
    const explanation = createElement("p", "explanation");
    const required = createElement("p", "required");
    const settingsWarning = createElement("p", "settings-warning", copy.settingsError);
    settingsWarning.hidden = true;
    const speechStatus = createElement("p", "speech-status");
    speechStatus.setAttribute("role", "status");
    speechStatus.setAttribute("aria-live", "polite");
    liveRegion.append(counter, label, explanation, required);
    card.append(liveRegion, settingsWarning, speechStatus);

    const actions = createElement("div", "actions");
    const readAloud = createElement("button", "", copy.readAloud);
    readAloud.type = "button";
    readAloud.setAttribute("aria-label", copy.readAloud);
    readAloud.hidden = !speechSynthesis;
    readAloud.addEventListener("click", () => speakCurrentStep(tour));
    const back = createElement("button", "", copy.back);
    back.type = "button";
    back.addEventListener("click", () => moveStep(-1));
    const next = createElement("button", "next", copy.next);
    next.type = "button";
    next.addEventListener("click", () => moveStep(1));
    const close = createElement("button", "", copy.close);
    close.type = "button";
    close.addEventListener("click", closeTour);
    actions.append(readAloud, back, next, close);
    card.appendChild(actions);

    const tour = {
      card,
      form: chosenForm.form,
      ring,
      steps,
      index: 0,
      step: steps[0],
      copy,
      language,
      counter,
      label,
      explanation,
      required,
      settingsWarning,
      speechStatus,
      settingsError,
      speechSynthesis,
      voiceWait: null,
      utterance: null,
      speechGeneration: 0,
      back,
      next,
      frame: 0,
      refreshFrame: 0,
      formObserver: null,
      documentObserver: null,
      onViewportChange: null,
      onKeyDown: null
    };
    tour.onViewportChange = () => scheduleRingUpdate(tour);
    tour.onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeTour();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        moveStep(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveStep(-1);
      } else if (event.key === "Enter" && event.target === card) {
        event.preventDefault();
        moveStep(1);
      }
    };

    activeTour = tour;
    observeTourChanges(tour);
    shadow.append(ring, card);
    shadow.addEventListener("keydown", tour.onKeyDown);
    window.addEventListener("scroll", tour.onViewportChange, true);
    window.addEventListener("resize", tour.onViewportChange);
    updateStep(tour);
    card.focus();
    trigger.disabled = false;
    tourStarting = false;
  }

  function checkForForms() {
    if (window.top !== window.self) {
      return;
    }
    if (getEligibleForms().length) {
      renderHost();
    } else if (host && !activeTour) {
      host.remove();
      host = null;
      shadow = null;
      trigger = null;
    }
  }

  if (window.top === window.self) {
    checkForForms();
    lateFormTimer = window.setTimeout(() => {
      lateFormTimer = 0;
      checkForForms();
    }, 1500);
  }
})();
