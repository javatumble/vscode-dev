function requireAuth(req, res, next) {
  if (!req.session.user) return res.redirect("/login");
  req.user = req.session.user;
  res.locals.user = req.user;
  next();
}

function requireEditor(req, res, next) {
  if (!["owner", "editor"].includes(req.user.role))
    return res
      .status(403)
      .render("error", {
        title: "Not authorized",
        message: "Your household role is read-only.",
      });
  next();
}

module.exports = { requireAuth, requireEditor };
