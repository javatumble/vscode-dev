function compareYield(quantityPlanted, expectedPerPlant, actualQuantity) {
  if (expectedPerPlant == null)
    return {
      expected: null,
      actual: actualQuantity,
      difference: null,
      percent: null,
    };
  const expected = quantityPlanted * expectedPerPlant;
  const difference = actualQuantity - expected;
  return {
    expected,
    actual: actualQuantity,
    difference,
    percent: expected === 0 ? null : (difference / expected) * 100,
  };
}

module.exports = { compareYield };
