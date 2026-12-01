document.querySelector(".menu-button")?.addEventListener("click", (event) => {
  const expanded = event.currentTarget.getAttribute("aria-expanded") === "true";
  event.currentTarget.setAttribute("aria-expanded", String(!expanded));
  document.querySelector("#primary-nav").classList.toggle("is-open", !expanded);
});

document
  .querySelector("[data-print]")
  ?.addEventListener("click", () => window.print());

document.querySelectorAll(".dose-form").forEach((form) =>
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    const response = await fetch(form.action, {
      method: "POST",
      body: new URLSearchParams(new FormData(form)),
      headers: { Accept: "application/json" },
    });
    if (response.ok) window.location.reload();
    else {
      button.disabled = false;
      button.textContent = "Try again";
    }
  }),
);
