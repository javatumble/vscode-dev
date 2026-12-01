const assert = require("node:assert/strict");
const test = require("node:test");
const { restrictTo } = require("../src/middleware/auth");
const { signToken, verifyToken } = require("../src/utils/jwt");

process.env.JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
process.env.JWT_EXPIRES_IN = "5m";

test("signed tokens retain the user subject and required claims", () => {
  const token = signToken("user-123");
  const payload = verifyToken(token);

  assert.equal(payload.sub, "user-123");
  assert.equal(payload.iss, "taskflow-api");
  assert.equal(payload.aud, "taskflow-web");
});

test("restrictTo allows a listed role", () => {
  let allowed = false;
  restrictTo("admin")({ user: { role: "admin" } }, {}, (error) => {
    assert.equal(error, undefined);
    allowed = true;
  });
  assert.equal(allowed, true);
});

test("restrictTo rejects an unlisted role", () => {
  restrictTo("admin")({ user: { role: "user" } }, {}, (error) => {
    assert.equal(error.statusCode, 403);
    assert.equal(error.isOperational, true);
  });
});
