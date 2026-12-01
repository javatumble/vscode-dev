const { openDatabase } = require("./index");
const { migrate } = require("./migrate");

const crops = [
  [
    "Tomato",
    8,
    6,
    1,
    2,
    null,
    null,
    75,
    45,
    "kg",
    3.5,
    ["Roma", 75],
    ["Cherry", 65],
  ],
  [
    "Lettuce",
    6,
    4,
    0,
    2,
    -4,
    6,
    45,
    25,
    "heads",
    1,
    ["Butterhead", 50],
    ["Loose Leaf", 40],
  ],
  [
    "Carrot",
    null,
    null,
    null,
    null,
    -3,
    10,
    70,
    5,
    "kg",
    0.12,
    ["Nantes", 68],
    ["Danvers", 75],
  ],
  [
    "Bush Bean",
    null,
    null,
    null,
    null,
    1,
    12,
    55,
    15,
    "kg",
    0.35,
    ["Provider", 52],
    ["Contender", 55],
  ],
  [
    "Broccoli",
    8,
    6,
    -2,
    2,
    -4,
    4,
    70,
    45,
    "kg",
    0.5,
    ["Calabrese", 75],
    ["Green Magic", 60],
  ],
  [
    "Basil",
    6,
    4,
    1,
    3,
    2,
    10,
    60,
    25,
    "bunches",
    4,
    ["Genovese", 60],
    ["Thai", 65],
  ],
];

function seed(database) {
  const insertCrop = database.prepare(`
    INSERT OR IGNORE INTO crops
      (name, indoor_start_min_weeks, indoor_start_max_weeks, transplant_min_weeks, transplant_max_weeks,
       direct_sow_start_weeks, direct_sow_end_weeks, maturity_days, spacing_cm, yield_unit, default_yield_per_plant)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertVariety = database.prepare(
    "INSERT OR IGNORE INTO varieties (crop_id, name, maturity_days) VALUES (?, ?, ?)",
  );

  database.transaction(() => {
    for (const [
      name,
      indoorMin,
      indoorMax,
      transplantMin,
      transplantMax,
      directMin,
      directMax,
      maturity,
      spacing,
      unit,
      expectedYield,
      ...varieties
    ] of crops) {
      insertCrop.run(
        name,
        indoorMin,
        indoorMax,
        transplantMin,
        transplantMax,
        directMin,
        directMax,
        maturity,
        spacing,
        unit,
        expectedYield,
      );
      const crop = database
        .prepare("SELECT id FROM crops WHERE name = ?")
        .get(name);
      for (const [variety, varietyMaturity] of varieties)
        insertVariety.run(crop.id, variety, varietyMaturity);
    }
  })();
}

if (require.main === module) {
  const database = openDatabase();
  migrate(database);
  seed(database);
  database.close();
  console.log("Crop catalog seeded");
}

module.exports = { seed };
