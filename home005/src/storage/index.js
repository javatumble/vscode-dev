const { LocalStorageAdapter } = require("./local");

// Adapters implement put(buffer, extension), createReadStream(key), and delete(key).
function createStorage(config) {
  return new LocalStorageAdapter(config.dataDir);
}

module.exports = { createStorage };
