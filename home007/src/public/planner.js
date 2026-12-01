document.querySelectorAll("[data-bed-view]").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll("[data-bed-view]")
      .forEach((item) =>
        item.setAttribute("aria-pressed", String(item === button)),
      );
    document.querySelectorAll("[data-bed-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.bedPanel !== button.dataset.bedView;
    });
  });
});

const csvFile = document.querySelector("[data-csv-file]");
const csvText = document.querySelector("[data-csv-text]");
if (csvFile && csvText)
  csvFile.addEventListener("change", async () => {
    csvText.value = csvFile.files[0] ? await csvFile.files[0].text() : "";
  });
document
  .querySelector("[data-print]")
  ?.addEventListener("click", () => window.print());
