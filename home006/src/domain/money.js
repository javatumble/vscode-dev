function parseMoney(value) {
  const match = String(value)
    .trim()
    .match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match)
    throw new Error(
      "Enter a monetary amount with no more than two decimal places.",
    );
  const minor =
    Number(match[2]) * 100 + Number((match[3] || "").padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) throw new Error("Amount is too large.");
  return match[1] ? -minor : minor;
}

function formatMoney(minor, currency = "USD", locale = "en-US") {
  if (!Number.isSafeInteger(minor))
    throw new TypeError("Money must be an integer in minor units.");
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    minor / 100,
  );
}

function allocateMoney(totalMinor, shares) {
  if (
    !Number.isSafeInteger(totalMinor) ||
    shares.some((share) => !Number.isInteger(share))
  ) {
    throw new TypeError("Money and shares must be integers.");
  }
  const denominator = shares.reduce((sum, share) => sum + share, 0);
  if (denominator <= 0)
    throw new Error("At least one positive share is required.");
  const allocations = shares.map((share) =>
    Math.floor((totalMinor * share) / denominator),
  );
  let remainder =
    totalMinor - allocations.reduce((sum, value) => sum + value, 0);
  for (let index = 0; remainder > 0; index = (index + 1) % allocations.length) {
    if (shares[index] > 0) {
      allocations[index] += 1;
      remainder -= 1;
    }
  }
  return allocations;
}

module.exports = { parseMoney, formatMoney, allocateMoney };
