document.querySelectorAll('[data-dialog-open]').forEach((button) => {
  button.addEventListener('click', () => document.getElementById(button.dataset.dialogOpen).showModal());
});
document.querySelectorAll('[data-dialog-close]').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

const chart = document.getElementById('usage-chart');
const table = document.getElementById('usage-data');
if (chart && table) {
  const rows = [...table.tBodies[0].rows];
  const values = rows.map((row) => Number(row.cells[1].dataset.value));
  const labels = rows.map((row) => row.cells[0].textContent.trim());
  const ratio = window.devicePixelRatio || 1;
  const width = chart.clientWidth;
  const height = chart.clientHeight;
  chart.width = width * ratio;
  chart.height = height * ratio;
  const context = chart.getContext('2d');
  context.scale(ratio, ratio);
  const padding = 30;
  const max = Math.max(...values, 1);
  const step = (width - padding * 2) / Math.max(values.length - 1, 1);
  context.strokeStyle = '#0d766e';
  context.lineWidth = 3;
  context.beginPath();
  values.forEach((value, index) => {
    const x = padding + index * step;
    const y = height - padding - (value / max) * (height - padding * 2);
    if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
  });
  context.stroke();
  context.fillStyle = '#0d766e';
  values.forEach((value, index) => {
    const x = padding + index * step;
    const y = height - padding - (value / max) * (height - padding * 2);
    context.beginPath(); context.arc(x, y, 4, 0, Math.PI * 2); context.fill();
  });
  context.fillStyle = '#53625f';
  context.font = '12px Georgia';
  context.fillText(labels[0] || '', padding, height - 8);
  if (labels.length > 1) context.fillText(labels.at(-1), Math.max(padding, width - 100), height - 8);
}