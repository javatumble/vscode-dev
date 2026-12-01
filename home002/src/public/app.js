document
  .querySelector("[data-nav-toggle]")
  ?.addEventListener("click", (event) => {
    const navigation = document.querySelector("[data-nav]");
    const expanded =
      event.currentTarget.getAttribute("aria-expanded") === "true";
    event.currentTarget.setAttribute("aria-expanded", String(!expanded));
    navigation.classList.toggle("open", !expanded);
  });

document.querySelectorAll("[data-dialog-open]").forEach((button) =>
  button.addEventListener("click", () => {
    document.getElementById(button.dataset.dialogOpen)?.showModal();
  }),
);

document
  .querySelectorAll("[data-dialog-close]")
  .forEach((button) =>
    button.addEventListener("click", () => button.closest("dialog").close()),
  );

document.querySelectorAll("dialog").forEach((dialog) =>
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }),
);

const actionDialog = document.getElementById("batch-action");
document.querySelectorAll("[data-action-product]").forEach((button) =>
  button.addEventListener("click", () => {
    const form = actionDialog.querySelector("[data-action-form]");
    form.action = `/products/${button.dataset.actionProduct}/action`;
    form.querySelector("[data-batch-id]").value = button.dataset.actionBatch;
    form.querySelector("[data-action-title]").textContent =
      button.dataset.actionName;
    form.querySelector("[data-action-unit]").textContent =
      button.dataset.actionUnit;
    actionDialog.showModal();
  }),
);

document.querySelectorAll('input[name="type"]').forEach((input) =>
  input.addEventListener("change", () => {
    document.querySelector("[data-adjustment]").hidden =
      input.value !== "adjust";
  }),
);
