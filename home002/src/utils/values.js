const UNITS = ["g", "kg", "ml", "l", "item", "pack", "can", "jar"];

function text(value, name, max = 120) {
  const result = String(value || "").trim();
  if (!result || result.length > max)
    throw new Error(
      `${name} is required and must be at most ${max} characters`,
    );
  return result;
}

function optionalText(value, max = 500) {
  const result = String(value || "").trim();
  if (result.length > max)
    throw new Error(`Text must be at most ${max} characters`);
  return result || null;
}

function quantityToMilli(value, name = "Quantity") {
  const number = Number(value);
  const milli = Math.round(number * 1000);
  if (!Number.isFinite(number) || milli <= 0 || milli > Number.MAX_SAFE_INTEGER)
    throw new Error(`${name} must be positive`);
  return milli;
}

function moneyToCents(value) {
  const number = Number(value || 0);
  const cents = Math.round(number * 100);
  if (!Number.isFinite(number) || cents < 0 || cents > Number.MAX_SAFE_INTEGER)
    throw new Error("Price must be zero or greater");
  return cents;
}

function date(value, name) {
  if (!value) return null;
  const result = String(value);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    Number.isNaN(Date.parse(`${result}T00:00:00Z`))
  )
    throw new Error(`${name} must be a valid date`);
  return result;
}

function unit(value) {
  if (!UNITS.includes(value)) throw new Error("Choose a valid unit");
  return value;
}

function formatQuantity(milli) {
  return (milli / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 });
}

module.exports = {
  UNITS,
  text,
  optionalText,
  quantityToMilli,
  moneyToCents,
  date,
  unit,
  formatQuantity,
};
