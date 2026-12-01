function text(value, max = 5000) {
  return String(value || "")
    .trim()
    .slice(0, max);
}

function required(value, name, max = 200) {
  const result = text(value, max);
  if (!result) throw new Error(`${name} is required.`);
  return result;
}

function optionalDate(value, name) {
  if (!value) return null;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  ) {
    throw new Error(`${name} must be a valid date.`);
  }
  return value;
}

function moneyToCents(value, name) {
  if (value === "" || value === undefined) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value))
    throw new Error(`${name} must be a positive amount.`);
  const cents = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(cents)) throw new Error(`${name} is too large.`);
  return cents;
}

function positiveId(value, name) {
  if (value === "" || value === undefined) return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`${name} is invalid.`);
  return id;
}

module.exports = { moneyToCents, optionalDate, positiveId, required, text };
