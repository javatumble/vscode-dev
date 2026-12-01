document.querySelectorAll("form[data-confirm]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});

document
  .querySelector("[data-print]")
  ?.addEventListener("click", () => window.print());

const sensitiveToggle = document.querySelector("#include-sensitive");
const sensitiveConfirm = document.querySelector("#sensitive-confirm");
if (sensitiveToggle && sensitiveConfirm) {
  sensitiveToggle.addEventListener("change", () => {
    sensitiveConfirm.hidden = !sensitiveToggle.checked;
    sensitiveConfirm.querySelector("input").required = sensitiveToggle.checked;
  });
}
