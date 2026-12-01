module.exports = {
  testEnvironment: "node",
  clearMocks: true,
  collectCoverageFrom: [
    "src/**/*.js",
    "!src/server.js",
    "!src/db/migrate.js",
    "!src/db/seed.js",
  ],
  coveragePathIgnorePatterns: ["/node_modules/"],
};
