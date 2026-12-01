function requireAuth(req, res, next) {
  if (!req.session.user_id) {
    const error = new Error("Authentication required");
    error.status = 401;
    return next(error);
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.session.role)) {
      const error = new Error("You do not have permission for this action");
      error.status = 403;
      return next(error);
    }
    next();
  };
}

function requireHousehold(req, res, next) {
  if (Number(req.params.householdId) !== req.session.household_id) {
    const error = new Error("Record not found");
    error.status = 404;
    return next(error);
  }
  next();
}

module.exports = { requireAuth, requireRole, requireHousehold };
