class PantryRepository {
  constructor(db) {
    this.db = db;
  }

  userByEmail(email) {
    return this.db
      .prepare(
        `
      SELECT u.*, hm.household_id, h.name AS household_name
      FROM users u JOIN household_members hm ON hm.user_id = u.id JOIN households h ON h.id = hm.household_id
      WHERE u.email = ? COLLATE NOCASE ORDER BY hm.household_id LIMIT 1
    `,
      )
      .get(email);
  }

  createAccount({ email, passwordHash, displayName, householdName }) {
    return this.db
      .transaction(() => {
        const userId = this.db
          .prepare(
            "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
          )
          .run(email, passwordHash, displayName).lastInsertRowid;
        const householdId = this.db
          .prepare("INSERT INTO households (name) VALUES (?)")
          .run(householdName).lastInsertRowid;
        this.db
          .prepare(
            "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'owner')",
          )
          .run(householdId, userId);
        this.db
          .prepare(
            "INSERT INTO storage_locations (household_id, name) VALUES (?, 'Pantry'), (?, 'Fridge'), (?, 'Freezer')",
          )
          .run(householdId, householdId, householdId);
        return { userId, householdId };
      })
      .immediate();
  }

  locations(householdId) {
    return this.db
      .prepare(
        "SELECT * FROM storage_locations WHERE household_id = ? ORDER BY name",
      )
      .all(householdId);
  }

  products(householdId) {
    return this.db
      .prepare(
        "SELECT * FROM products WHERE household_id = ? AND archived_at IS NULL ORDER BY name, unit",
      )
      .all(householdId);
  }

  createProduct({ householdId, name, category, unit, lowStockMilli }) {
    return this.db
      .prepare(
        `
      INSERT INTO products (household_id, name, category, unit, low_stock_milli) VALUES (?, ?, ?, ?, ?)
    `,
      )
      .run(householdId, name, category, unit, lowStockMilli).lastInsertRowid;
  }

  findOrCreateProduct({
    householdId,
    name,
    category,
    unit,
    lowStockMilli = 0,
  }) {
    const existing = this.db
      .prepare(
        "SELECT id FROM products WHERE household_id = ? AND name = ? AND unit = ?",
      )
      .get(householdId, name, unit);
    return (
      existing?.id ||
      this.createProduct({ householdId, name, category, unit, lowStockMilli })
    );
  }

  inventory(householdId, filters) {
    const clauses = [
      "b.household_id = ?",
      "b.quantity_milli > 0",
      "p.archived_at IS NULL",
    ];
    const parameters = [householdId];
    if (filters.q) {
      clauses.push("(p.name LIKE ? OR p.category LIKE ?)");
      parameters.push(`%${filters.q}%`, `%${filters.q}%`);
    }
    if (filters.locationId) {
      clauses.push("b.location_id = ?");
      parameters.push(filters.locationId);
    }
    if (filters.status === "expired")
      clauses.push("COALESCE(b.use_by_date, b.best_before_date) < date('now')");
    if (filters.status === "soon")
      clauses.push(
        "COALESCE(b.use_by_date, b.best_before_date) BETWEEN date('now') AND date('now', '+7 days')",
      );
    const total = this.db
      .prepare(
        `SELECT COUNT(*) AS count FROM inventory_batches b JOIN products p ON p.id = b.product_id WHERE ${clauses.join(" AND ")}`,
      )
      .get(...parameters).count;
    const rows = this.db
      .prepare(
        `
      SELECT b.*, p.name, p.category, p.unit, l.name AS location_name,
             COALESCE(b.use_by_date, b.best_before_date) AS expiry_date
      FROM inventory_batches b JOIN products p ON p.id = b.product_id JOIN storage_locations l ON l.id = b.location_id
      WHERE ${clauses.join(" AND ")}
      ORDER BY COALESCE(b.use_by_date, b.best_before_date, '9999-12-31'), p.name, b.id
      LIMIT ? OFFSET ?
    `,
      )
      .all(...parameters, filters.limit, filters.offset);
    return { rows, total };
  }

  dashboard(householdId) {
    return this.db
      .prepare(
        `
      SELECT
        SUM(CASE WHEN quantity_milli > 0 THEN 1 ELSE 0 END) AS batches,
        SUM(CASE WHEN quantity_milli > 0 AND COALESCE(use_by_date, best_before_date) < date('now') THEN 1 ELSE 0 END) AS expired,
        SUM(CASE WHEN quantity_milli > 0 AND COALESCE(use_by_date, best_before_date) BETWEEN date('now') AND date('now', '+7 days') THEN 1 ELSE 0 END) AS expiring
      FROM inventory_batches WHERE household_id = ?
    `,
      )
      .get(householdId);
  }

  shoppingList(householdId) {
    return this.db
      .prepare(
        `
      SELECT p.id, p.name, p.unit, p.low_stock_milli, COALESCE(SUM(b.quantity_milli), 0) AS quantity_milli
      FROM products p LEFT JOIN inventory_batches b ON b.product_id = p.id
      WHERE p.household_id = ? AND p.archived_at IS NULL
      GROUP BY p.id HAVING quantity_milli <= p.low_stock_milli
      ORDER BY (p.low_stock_milli - quantity_milli) DESC, p.name
    `,
      )
      .all(householdId);
  }

  wasteByMonth(householdId, months = 12) {
    return this.db
      .prepare(
        `
      WITH RECURSIVE months(month) AS (
        SELECT strftime('%Y-%m', 'now', 'start of month', ?) UNION ALL
        SELECT strftime('%Y-%m', month || '-01', '+1 month') FROM months WHERE month < strftime('%Y-%m', 'now')
      )
      SELECT months.month, COALESCE(SUM(e.waste_cost_cents), 0) AS waste_cost_cents,
             COALESCE(SUM(-e.quantity_delta_milli), 0) AS waste_quantity_milli
      FROM months LEFT JOIN inventory_events e ON e.household_id = ? AND strftime('%Y-%m', e.created_at) = months.month AND e.waste_cost_cents > 0
      GROUP BY months.month ORDER BY months.month DESC
    `,
      )
      .all(`-${months - 1} months`, householdId);
  }

  events(householdId, limit = 100) {
    return this.db
      .prepare(
        `
      SELECT e.*, c.event_type, c.note, c.created_at, p.name, p.unit, u.display_name
      FROM inventory_events e JOIN inventory_commands c ON c.id = e.command_id
      JOIN products p ON p.id = e.product_id JOIN users u ON u.id = c.user_id
      WHERE e.household_id = ? ORDER BY e.id DESC LIMIT ?
    `,
      )
      .all(householdId, limit);
  }

  exportRows(householdId) {
    return this.db
      .prepare(
        `
      SELECT p.name, p.category, p.unit, l.name AS location, b.quantity_milli, b.purchase_date,
             b.best_before_date, b.use_by_date, b.price_cents
      FROM inventory_batches b JOIN products p ON p.id = b.product_id JOIN storage_locations l ON l.id = b.location_id
      WHERE b.household_id = ? AND b.quantity_milli > 0 ORDER BY p.name, b.id
    `,
      )
      .all(householdId);
  }
}

module.exports = { PantryRepository };
