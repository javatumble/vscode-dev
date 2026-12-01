document.querySelectorAll("[data-now]").forEach((input) => {
  input.value = new Date().toISOString();
});
document.querySelectorAll("[data-idempotency]").forEach((input) => {
  input.value = crypto.randomUUID();
});
document
  .querySelector("[data-print]")
  ?.addEventListener("click", () => window.print());

const chart = document.querySelector("#weight-chart");
if (chart) {
  const values = chart.dataset.values
    .split(",")
    .map(Number)
    .filter(Number.isFinite);
  const ratio = window.devicePixelRatio || 1;
  const width = chart.clientWidth;
  const height = chart.clientHeight;
  chart.width = width * ratio;
  chart.height = height * ratio;
  const context = chart.getContext("2d");
  context.scale(ratio, ratio);
  if (values.length) {
    const minimum = Math.min(...values) - 1;
    const maximum = Math.max(...values) + 1;
    const x = (index) =>
      20 + (index / Math.max(values.length - 1, 1)) * (width - 40);
    const y = (value) =>
      height -
      20 -
      ((value - minimum) / Math.max(maximum - minimum, 1)) * (height - 40);
    context.strokeStyle = "#176b57";
    context.lineWidth = 3;
    context.beginPath();
    values.forEach((value, index) =>
      index
        ? context.lineTo(x(index), y(value))
        : context.moveTo(x(index), y(value)),
    );
    context.stroke();
    context.fillStyle = "#176b57";
    values.forEach((value, index) => {
      context.beginPath();
      context.arc(x(index), y(value), 4, 0, Math.PI * 2);
      context.fill();
    });
  }
}
