const AppError = require("../utils/appError");

function notFound(request, _response, next) {
  next(
    new AppError(
      `Route ${request.method} ${request.originalUrl} was not found`,
      404,
    ),
  );
}

function normalizeError(error) {
  if (error.name === "ValidationError") {
    return new AppError(
      Object.values(error.errors)
        .map((item) => item.message)
        .join(". "),
      400,
    );
  }
  if (error.name === "StrictModeError" || error.name === "CastError") {
    return new AppError("The request contains invalid data", 400);
  }
  if (error.code === 11000) {
    return new AppError("An account with that email already exists", 409);
  }
  return error;
}

function errorHandler(error, _request, response, _next) {
  const normalized = normalizeError(error);
  const statusCode = normalized.statusCode || 500;
  const message = normalized.isOperational
    ? normalized.message
    : "An unexpected error occurred";

  if (process.env.NODE_ENV !== "test" && !normalized.isOperational) {
    console.error(normalized);
  }
  response
    .status(statusCode)
    .json({ status: normalized.status || "error", message });
}

module.exports = { notFound, errorHandler };
