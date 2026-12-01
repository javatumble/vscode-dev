const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function getAppSecret(dataDir) {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;

  const secretPath = path.join(dataDir, ".secret");
  if (fs.existsSync(secretPath))
    return fs.readFileSync(secretPath, "utf8").trim();

  const secret = crypto.randomBytes(48).toString("base64url");
  fs.writeFileSync(secretPath, secret, { mode: 0o600 });
  return secret;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

function verifyPassword(password, storedHash) {
  const [saltHex, hashHex] = String(storedHash).split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(
    password,
    Buffer.from(saltHex, "hex"),
    expected.length,
  );
  return (
    expected.length === actual.length &&
    crypto.timingSafeEqual(expected, actual)
  );
}

function deriveKey(secret) {
  return crypto.scryptSync(secret, "finance-dashboard-v1", 32);
}

function encrypt(value, key) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(value), "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");
}

function decrypt(value, key) {
  if (!value) return "";
  const [iv, tag, encrypted] = value
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8",
  );
}

function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
}

module.exports = {
  decrypt,
  deriveKey,
  encrypt,
  getAppSecret,
  hashPassword,
  safeEqual,
  tokenHash,
  verifyPassword,
};
