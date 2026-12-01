const config = require("../config");
const { openDatabase, migrate } = require("./database");
const { createUserRepository } = require("../repositories/userRepository");
const { createHomeRepository } = require("../repositories/homeRepository");
const {
  createMaintenanceRepository,
} = require("../repositories/maintenanceRepository");
const { createMaintenanceService } = require("../services/maintenanceService");
const { hashPassword } = require("../services/passwordService");

async function seed() {
  const database = openDatabase(config.DATABASE_PATH);
  migrate(database);
  const users = createUserRepository(database);
  if (users.findByEmail("demo@example.com")) {
    console.log("Seed data already exists");
    database.close();
    return;
  }

  const homes = createHomeRepository(database);
  const maintenance = createMaintenanceRepository(database);
  const service = createMaintenanceService(maintenance);
  const user = users.create({
    name: "Demo Homeowner",
    email: "demo@example.com",
    passwordHash: await hashPassword("DemoPassword123!"),
  });
  const home = homes.create({
    userId: user.id,
    name: "Maple Street",
    address: "42 Maple Street",
  });
  const furnaceId = maintenance.createAsset({
    homeId: home.id,
    name: "Basement furnace",
    category: "HVAC",
    manufacturer: "Northwind",
    model: "HE-96",
    serialNumber: "NW-2048",
    installedOn: "2022-09-15",
    warrantyExpiresOn: "2032-09-15",
    serviceProvider: "Neighborhood Heating",
    notes: "16x25x1 filter",
  });
  const detectorId = maintenance.createAsset({
    homeId: home.id,
    name: "Upstairs smoke detectors",
    category: "Smoke detector",
    installedOn: "2024-03-10",
  });
  service.createTask(furnaceId, {
    title: "Replace furnace filter",
    notes: "Use MERV 8 filter",
    recurrenceValue: 3,
    recurrenceUnit: "months",
    lastCompletedOn: "",
    firstDueOn: "2026-11-15",
    estimatedCost: 24.99,
    serviceProvider: "",
  });
  service.createTask(detectorId, {
    title: "Test alarms and replace batteries",
    notes: "",
    recurrenceValue: 6,
    recurrenceUnit: "months",
    lastCompletedOn: "2026-04-01",
    firstDueOn: "2026-10-01",
    estimatedCost: 18,
    serviceProvider: "",
  });
  maintenance.createDocument({
    assetId: furnaceId,
    name: "Manufacturer warranty",
    documentType: "Warranty",
    referenceUrl: "https://example.com/warranty",
    issuedOn: "2022-09-15",
    expiresOn: "2032-09-15",
    notes: "Parts warranty",
  });
  database.close();
  console.log("Seeded demo@example.com / DemoPassword123!");
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
