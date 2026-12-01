document.addEventListener("submit", (event) => {
  const form = event.target;
  if (
    !(form instanceof HTMLFormElement) ||
    form.method.toLowerCase() !== "post"
  )
    return;
  const button = form.querySelector('button[type="submit"]');
  if (button) {
    button.setAttribute("aria-busy", "true");
    button.textContent = "Working…";
  }
});

document.querySelectorAll('.segmented input[type="radio"]').forEach((radio) => {
  radio.addEventListener("change", () => radio.form.requestSubmit());
});
