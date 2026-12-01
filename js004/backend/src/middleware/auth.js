const User = require("../models/User");
const AppError = require("../utils/appError");
const { verifyToken } = require("../utils/jwt");

async function protect(request, _response, next) {
  const authorization = request.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return next(new AppError("Authentication is required", 401));
  }

  try {
    const token = authorization.slice(7).trim();
    const payload = verifyToken(token);
    const user = await User.findById(payload.sub).select("+active");
    if (!user || !user.active) {
      return next(
        new AppError("The user for this token no longer exists", 401),
      );
    }
    request.user = user;
    return next();
  } catch (error) {
    if (error.isOperational) return next(error);
    return next(new AppError("Invalid or expired authentication token", 401));
  }
}

function restrictTo(...roles) {
  return (request, _response, next) => {
    if (!roles.includes(request.user.role)) {
      return next(
        new AppError("You do not have permission for this action", 403),
      );
    }
    return next();
  };
}

module.exports = { protect, restrictTo };
