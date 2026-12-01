function loadUser(userRepository) {
  return (req, res, next) => {
    req.user = req.session.userId
      ? userRepository.findById(req.session.userId)
      : null;
    res.locals.currentUser = req.user;
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) return res.redirect("/login");
  next();
}

function requireHomeMember(homeRepository) {
  return (req, res, next) => {
    const home = homeRepository.findForMember(
      Number(req.params.homeId),
      req.user.id,
    );
    if (!home) {
      const error = new Error("Home not found");
      error.status = 404;
      return next(error);
    }
    req.home = home;
    res.locals.home = home;
    next();
  };
}

module.exports = { loadUser, requireAuth, requireHomeMember };
