const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

class LocalStorageAdapter {
  constructor(root) {
    this.root = path.resolve(root, "uploads");
    fs.mkdirSync(this.root, { recursive: true });
  }

  async put(buffer, extension) {
    const key = `${randomBytes(24).toString("hex")}${extension}`;
    await fs.promises.writeFile(this.resolve(key), buffer, {
      flag: "wx",
      mode: 0o600,
    });
    return key;
  }

  createReadStream(key) {
    return fs.createReadStream(this.resolve(key));
  }

  async delete(key) {
    await fs.promises.rm(this.resolve(key), { force: true });
  }

  resolve(key) {
    if (!/^[a-f0-9]{48}\.(pdf|png|jpe?g)$/.test(key))
      throw new Error("Invalid storage key");
    const candidate = path.resolve(this.root, key);
    if (path.dirname(candidate) !== this.root)
      throw new Error("Invalid storage path");
    return candidate;
  }
}

module.exports = { LocalStorageAdapter };
