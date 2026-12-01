document.querySelectorAll("[data-dialog-open]").forEach((button) => {
  button.addEventListener("click", () =>
    document.getElementById(button.dataset.dialogOpen)?.showModal(),
  );
});
document.querySelectorAll("[data-dialog-close]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog")?.close());
});
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab, updateHash = true) {
  tabs.forEach((candidate) => {
    const selected = candidate === tab;
    candidate.setAttribute("aria-selected", String(selected));
    candidate.tabIndex = selected ? 0 : -1;
    const panel = document.querySelector(
      `[data-panel="${candidate.dataset.tab}"]`,
    );
    if (panel) panel.hidden = !selected;
  });
  if (updateHash) history.replaceState(null, "", `#${tab.dataset.tab}`);
}
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(index + offset + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});
const hashTab = tabs.find(
  (tab) => `#${tab.dataset.tab}` === window.location.hash,
);
if (hashTab) selectTab(hashTab, false);
document
  .querySelector("[data-print]")
  ?.addEventListener("click", () => window.print());
