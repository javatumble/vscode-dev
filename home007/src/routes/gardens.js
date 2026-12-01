const express = require("express");
const { parse } = require("csv-parse/sync");
const { stringify } = require("csv-stringify/sync");
const { authorizedGarden, requireAuth } = require("../middleware/auth");
const {
  calculatePlantingWindows,
  expectedHarvestDate,
  recurringDates,
  successionDates,
} = require("../services/planning");
const { compareYield } = require("../services/yields");

function positiveInteger(value, fallback = null) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function gardenRouter(database) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/", (request, response) => {
    const gardens = database
      .prepare(
        `SELECT g.* FROM gardens g JOIN household_members hm ON hm.household_id = g.household_id WHERE hm.user_id = ? ORDER BY g.name`,
      )
      .all(request.session.userId);
    response.render("gardens", { title: "Your gardens", gardens });
  });

  router.get("/:gardenId", (request, response) =>
    renderGarden(database, request, response),
  );
  router.get("/:gardenId/print", (request, response) =>
    renderGarden(database, request, response, true),
  );

  router.post("/:gardenId/settings", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    if (!garden) return response.sendStatus(404);
    database
      .prepare(
        "UPDATE gardens SET growing_zone = ?, hemisphere = ?, last_frost_date = ?, first_frost_date = ? WHERE id = ?",
      )
      .run(
        request.body.zone || null,
        request.body.hemisphere === "south" ? "south" : "north",
        request.body.lastFrost || null,
        request.body.firstFrost || null,
        garden.id,
      );
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/beds", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    const width = positiveInteger(request.body.widthCm);
    const length = positiveInteger(request.body.lengthCm);
    if (!garden) return response.sendStatus(404);
    if (!request.body.name || !width || !length)
      return response
        .status(422)
        .send("A name and positive bed dimensions are required.");
    database
      .prepare(
        "INSERT INTO beds (garden_id, name, width_cm, length_cm, position_row, position_column) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        garden.id,
        request.body.name.trim(),
        width,
        length,
        positiveInteger(request.body.row, 1),
        positiveInteger(request.body.column, 1),
      );
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/sowings", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    const variety = database
      .prepare(
        "SELECT v.*, c.maturity_days crop_maturity FROM varieties v JOIN crops c ON c.id = v.crop_id WHERE v.id = ?",
      )
      .get(request.body.varietyId);
    const seedLot =
      request.body.seedLotId && garden
        ? database
            .prepare(
              "SELECT id FROM seed_lots WHERE id = ? AND household_id = ?",
            )
            .get(request.body.seedLotId, garden.household_id)
        : null;
    const quantity = positiveInteger(request.body.quantity);
    if (!garden) return response.sendStatus(404);
    if (
      !variety ||
      !quantity ||
      !["indoor", "direct"].includes(request.body.method)
    )
      return response
        .status(422)
        .send("Valid variety, method, and quantity are required.");
    let dates;
    try {
      const count = positiveInteger(request.body.successionCount, 1);
      const interval = positiveInteger(request.body.successionInterval, 14);
      const through = require("../services/planning").addDays(
        request.body.plannedDate,
        interval * (count - 1),
      );
      dates = successionDates(request.body.plannedDate, through, interval);
    } catch {
      return response.status(422).send("Use a valid planting date.");
    }
    const insert = database.prepare(`INSERT INTO sowings
      (garden_id, bed_id, variety_id, seed_lot_id, method, planned_date, quantity, succession_group, expected_maturity_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    database.transaction(() =>
      dates.forEach((date) =>
        insert.run(
          garden.id,
          request.body.bedId || null,
          variety.id,
          seedLot?.id || null,
          request.body.method,
          date,
          quantity,
          dates.length > 1 ? `${variety.id}-${request.body.plannedDate}` : null,
          expectedHarvestDate(
            date,
            variety.maturity_days ?? variety.crop_maturity,
          ),
        ),
      ),
    )();
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/sowings/:sowingId/status", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    if (!garden) return response.sendStatus(404);
    const status = ["planned", "sown", "transplanted", "finished"].includes(
      request.body.status,
    )
      ? request.body.status
      : null;
    if (!status)
      return response.status(422).send("Choose a valid planting status.");
    const result = database
      .prepare(
        "UPDATE sowings SET actual_date = ?, status = ? WHERE id = ? AND garden_id = ?",
      )
      .run(
        request.body.actualDate || null,
        status,
        request.params.sowingId,
        garden.id,
      );
    if (!result.changes) return response.sendStatus(404);
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/seed-lots", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    const variety = database
      .prepare("SELECT id FROM varieties WHERE id = ?")
      .get(request.body.varietyId);
    if (!garden) return response.sendStatus(404);
    if (!variety) return response.status(422).send("Choose a valid variety.");
    database
      .prepare(
        "INSERT INTO seed_lots (household_id, variety_id, supplier, lot_code, packed_year, quantity, germination_percent, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        garden.household_id,
        variety.id,
        request.body.supplier || null,
        request.body.lotCode || null,
        positiveInteger(request.body.packedYear),
        positiveInteger(request.body.quantity),
        request.body.germinationPercent
          ? Number(request.body.germinationPercent)
          : null,
        request.body.notes || null,
      );
    response.redirect(`/gardens/${garden.id}#records`);
  });

  router.post(
    "/:gardenId/sowings/:sowingId/transplant",
    (request, response) => {
      const garden = authorizedGarden(
        database,
        request.session.userId,
        request.params.gardenId,
      );
      const sowing =
        garden &&
        database
          .prepare("SELECT id FROM sowings WHERE id = ? AND garden_id = ?")
          .get(request.params.sowingId, garden.id);
      if (!sowing) return response.sendStatus(404);
      database
        .prepare(
          `INSERT INTO transplants (sowing_id, bed_id, planned_date, actual_date, quantity, spacing_cm) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(sowing_id) DO UPDATE SET bed_id=excluded.bed_id, planned_date=excluded.planned_date, actual_date=excluded.actual_date, quantity=excluded.quantity, spacing_cm=excluded.spacing_cm`,
        )
        .run(
          sowing.id,
          request.body.bedId,
          request.body.plannedDate || null,
          request.body.actualDate || null,
          positiveInteger(request.body.quantity),
          positiveInteger(request.body.spacingCm),
        );
      database
        .prepare("UPDATE sowings SET status = 'transplanted' WHERE id = ?")
        .run(sowing.id);
      response.redirect(`/gardens/${garden.id}`);
    },
  );

  router.post("/:gardenId/tasks", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    if (!garden) return response.sendStatus(404);
    if (!request.body.title || !request.body.dueDate)
      return response.status(422).send("Task title and due date are required.");
    database
      .prepare(
        "INSERT INTO care_tasks (garden_id, sowing_id, title, due_date, recurrence_days, notes) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        garden.id,
        request.body.sowingId || null,
        request.body.title.trim(),
        request.body.dueDate,
        positiveInteger(request.body.recurrenceDays),
        request.body.notes || null,
      );
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/tasks/:taskId/complete", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    if (!garden) return response.sendStatus(404);
    database
      .prepare(
        "UPDATE care_tasks SET completed_at = CURRENT_TIMESTAMP WHERE id = ? AND garden_id = ?",
      )
      .run(request.params.taskId, garden.id);
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/harvests", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    const sowing =
      garden &&
      database
        .prepare("SELECT id FROM sowings WHERE id = ? AND garden_id = ?")
        .get(request.body.sowingId, garden.id);
    const quantity = Number(request.body.quantity);
    if (!sowing) return response.sendStatus(404);
    if (
      !Number.isFinite(quantity) ||
      quantity < 0 ||
      !request.body.unit ||
      !request.body.harvestedAt
    )
      return response.status(422).send("Valid harvest details are required.");
    database
      .prepare(
        "INSERT INTO harvests (sowing_id, harvested_at, quantity, unit, notes) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        sowing.id,
        request.body.harvestedAt,
        quantity,
        request.body.unit.trim(),
        request.body.notes || null,
      );
    response.redirect(`/gardens/${garden.id}`);
  });

  router.post("/:gardenId/notes", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    if (!garden) return response.sendStatus(404);
    if (!request.body.body?.trim())
      return response.status(422).send("Note text is required.");
    database
      .prepare(
        "INSERT INTO notes (garden_id, sowing_id, body) VALUES (?, ?, ?)",
      )
      .run(garden.id, request.body.sowingId || null, request.body.body.trim());
    response.redirect(`/gardens/${garden.id}`);
  });

  router.get("/:gardenId/export.csv", (request, response) => {
    const garden = authorizedGarden(
      database,
      request.session.userId,
      request.params.gardenId,
    );
    if (!garden) return response.sendStatus(404);
    const rows = database
      .prepare(
        `SELECT c.name crop, v.name variety, s.method, s.planned_date, s.actual_date, s.quantity, b.name bed, s.succession_group
      FROM sowings s JOIN varieties v ON v.id=s.variety_id JOIN crops c ON c.id=v.crop_id LEFT JOIN beds b ON b.id=s.bed_id WHERE s.garden_id=? ORDER BY s.planned_date`,
      )
      .all(garden.id);
    const columns = [
      "crop",
      "variety",
      "method",
      "planned_date",
      "actual_date",
      "quantity",
      "bed",
      "succession_group",
    ];
    response
      .attachment(
        `${garden.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-sowings.csv`,
      )
      .type("text/csv")
      .send(stringify(rows, { header: true, columns }));
  });

  router.post(
    "/:gardenId/import",
    express.text({ type: ["text/csv", "text/plain"], limit: "1mb" }),
    (request, response) => {
      const garden = authorizedGarden(
        database,
        request.session.userId,
        request.params.gardenId,
      );
      if (!garden) return response.sendStatus(404);
      try {
        const csv =
          typeof request.body === "string"
            ? request.body
            : request.body.csvData;
        const rows = parse(csv, {
          columns: true,
          skip_empty_lines: true,
          trim: true,
        });
        const findVariety = database.prepare(
          "SELECT v.id, COALESCE(v.maturity_days,c.maturity_days) maturity FROM varieties v JOIN crops c ON c.id=v.crop_id WHERE c.name=? COLLATE NOCASE AND v.name=? COLLATE NOCASE",
        );
        const findBed = database.prepare(
          "SELECT id FROM beds WHERE garden_id=? AND name=? COLLATE NOCASE",
        );
        const insert = database.prepare(
          "INSERT INTO sowings (garden_id, bed_id, variety_id, method, planned_date, actual_date, quantity, succession_group, expected_maturity_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        );
        database.transaction(() =>
          rows.forEach((row) => {
            const variety = findVariety.get(row.crop, row.variety);
            if (!variety || !["indoor", "direct"].includes(row.method))
              throw new Error("Unknown crop, variety, or method");
            const bed = row.bed ? findBed.get(garden.id, row.bed) : null;
            insert.run(
              garden.id,
              bed?.id || null,
              variety.id,
              row.method,
              row.planned_date,
              row.actual_date || null,
              positiveInteger(row.quantity, 1),
              row.succession_group || null,
              expectedHarvestDate(row.planned_date, variety.maturity),
            );
          }),
        )();
        response.redirect(`/gardens/${garden.id}`);
      } catch (error) {
        response.status(422).send(`CSV import failed: ${error.message}`);
      }
    },
  );

  return router;
}

function renderGarden(database, request, response, print = false) {
  const garden = authorizedGarden(
    database,
    request.session.userId,
    request.params.gardenId,
  );
  if (!garden) return response.sendStatus(404);
  const beds = database
    .prepare(
      "SELECT * FROM beds WHERE garden_id = ? ORDER BY position_row, position_column",
    )
    .all(garden.id);
  const sowings = database
    .prepare(
      `SELECT s.*, v.name variety, c.name crop, c.yield_unit, c.default_yield_per_plant, b.name bed,
    COALESCE(SUM(h.quantity),0) actual_yield FROM sowings s JOIN varieties v ON v.id=s.variety_id JOIN crops c ON c.id=v.crop_id
    LEFT JOIN beds b ON b.id=s.bed_id LEFT JOIN harvests h ON h.sowing_id=s.id WHERE s.garden_id=? GROUP BY s.id ORDER BY s.planned_date`,
    )
    .all(garden.id)
    .map((sowing) => ({
      ...sowing,
      yield: compareYield(
        sowing.quantity,
        sowing.default_yield_per_plant,
        sowing.actual_yield,
      ),
    }));
  const tasks = database
    .prepare(
      "SELECT * FROM care_tasks WHERE garden_id=? ORDER BY completed_at IS NOT NULL, due_date",
    )
    .all(garden.id)
    .map((task) => ({
      ...task,
      upcoming:
        task.recurrence_days && !task.completed_at
          ? recurringDates(
              task.due_date,
              task.recurrence_days,
              require("../services/planning").addDays(
                task.due_date,
                task.recurrence_days * 3,
              ),
            )
          : [task.due_date],
    }));
  const crops = database
    .prepare("SELECT * FROM crops ORDER BY name")
    .all()
    .map((crop) => ({
      ...crop,
      windows: calculatePlantingWindows(garden, crop),
    }));
  const varieties = database
    .prepare(
      "SELECT v.*, c.name crop FROM varieties v JOIN crops c ON c.id=v.crop_id ORDER BY c.name,v.name",
    )
    .all();
  const seedLots = database
    .prepare(
      `SELECT sl.*, v.name variety, c.name crop FROM seed_lots sl JOIN varieties v ON v.id=sl.variety_id
    JOIN crops c ON c.id=v.crop_id WHERE sl.household_id=? ORDER BY c.name,v.name,sl.packed_year DESC`,
    )
    .all(garden.household_id);
  const notes = database
    .prepare(
      "SELECT * FROM notes WHERE garden_id=? ORDER BY noted_at DESC LIMIT 20",
    )
    .all(garden.id);
  response.render(print ? "print" : "garden", {
    title: garden.name,
    garden,
    beds,
    sowings,
    tasks,
    crops,
    varieties,
    seedLots,
    notes,
  });
}

module.exports = { gardenRouter };
