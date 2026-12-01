const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { LocalStorageAdapter } = require("../src/storage/local");

describe("local storage adapter", () => {
  let root;
  let storage;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "hearth-storage-"));
    storage = new LocalStorageAdapter(root);
  });

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  test("uses randomized keys and rejects traversal", async () => {
    const key = await storage.put(Buffer.from("%PDF-test"), ".pdf");
    expect(key).toMatch(/^[a-f0-9]{48}\.pdf$/);
    expect(fs.readFileSync(storage.resolve(key), "utf8")).toBe("%PDF-test");
    expect(() => storage.resolve("../private.pdf")).toThrow(
      "Invalid storage key",
    );
  });
});
