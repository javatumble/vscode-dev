const jwt = require("jsonwebtoken");

function getSecret() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }
  return process.env.JWT_SECRET;
}

function signToken(userId) {
  return jwt.sign({ sub: userId }, getSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    issuer: "taskflow-api",
    audience: "taskflow-web",
  });
}

function verifyToken(token) {
  return jwt.verify(token, getSecret(), {
    issuer: "taskflow-api",
    audience: "taskflow-web",
  });
}

module.exports = { signToken, verifyToken };
