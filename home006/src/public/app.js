document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll("[data-filter]")
      .forEach((item) => item.classList.toggle("active", item === button));
    document.querySelectorAll("[data-calendar] [data-kind]").forEach((item) => {
      item.hidden =
        button.dataset.filter !== "all" &&
        item.dataset.kind !== button.dataset.filter;
    });
  });
});

document
  .querySelector("[data-print]")
  ?.addEventListener("click", () => window.print());
