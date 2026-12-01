function createAuthController({ userRepository, passwordService }) {
  return {
    showLogin(req, res) {
      res.render("auth/login", { title: "Sign in", error: null });
    },
    showRegister(req, res) {
      res.render("auth/register", { title: "Create account", error: null });
    },
    async register(req, res, next) {
      try {
        if (userRepository.findByEmail(req.validated.email)) {
          return res
            .status(422)
            .render("auth/register", {
              title: "Create account",
              error: "An account already uses that email.",
            });
        }
        const passwordHash = await passwordService.hashPassword(
          req.validated.password,
        );
        const user = userRepository.create({ ...req.validated, passwordHash });
        req.session.regenerate((error) => {
          if (error) return next(error);
          req.session.userId = user.id;
          res.redirect("/homes");
        });
      } catch (error) {
        next(error);
      }
    },
    async login(req, res, next) {
      try {
        const user = userRepository.findByEmail(req.validated.email);
        if (
          !user ||
          !(await passwordService.verifyPassword(
            req.validated.password,
            user.password_hash,
          ))
        ) {
          return res
            .status(401)
            .render("auth/login", {
              title: "Sign in",
              error: "Email or password is incorrect.",
            });
        }
        req.session.regenerate((error) => {
          if (error) return next(error);
          req.session.userId = user.id;
          res.redirect("/");
        });
      } catch (error) {
        next(error);
      }
    },
    logout(req, res, next) {
      req.session.destroy((error) => {
        if (error) return next(error);
        res.clearCookie("maintenance.sid");
        res.redirect("/login");
      });
    },
  };
}

module.exports = { createAuthController };
