function parseMoney(value) {
  const normalized = String(value ?? "")
    .trim()
    .replace(/[$,]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized))
    throw new Error(
      "Enter a valid amount with no more than two decimal places.",
    );
  const negative = normalized.startsWith("-");
  const [whole, fraction = ""] = normalized.replace("-", "").split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) throw new Error("Amount is too large.");
  return negative ? -minor : minor;
}

function formatMoney(minor, locale = "en-US", currency = "USD") {
  if (!Number.isSafeInteger(minor))
    throw new TypeError("Money must be integer minor units.");
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    minor / 100,
  );
}

module.exports = { parseMoney, formatMoney };
