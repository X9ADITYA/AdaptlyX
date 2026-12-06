const sample = document.getElementById("sample");
const previewButtons = document.querySelectorAll("[data-preview]");
const sectionLinks = document.querySelectorAll(".sidebar nav a");

previewButtons.forEach((button) => {
  button.addEventListener("click", () => {
    sample.dataset.style = button.dataset.preview;
    previewButtons.forEach((option) => {
      option.setAttribute("aria-pressed", String(option === button));
    });
  });
});

function markCurrentSection() {
  const hash = window.location.hash || "#overview";
  sectionLinks.forEach((link) => {
    if (link.hash === hash) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

window.addEventListener("hashchange", markCurrentSection);
markCurrentSection();
