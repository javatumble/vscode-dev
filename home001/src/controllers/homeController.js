function createHomeController({ homeRepository, maintenanceRepository }) {
  return {
    index(req, res) {
      res.render("homes/index", {
        title: "Homes",
        homes: homeRepository.listForUser(req.user.id),
      });
    },
    create(req, res) {
      const home = homeRepository.create({
        userId: req.user.id,
        ...req.validated,
      });
      res.redirect(`/homes/${home.id}`);
    },
    show(req, res) {
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const search = String(req.query.search || "").slice(0, 100);
      const limit = 12;
      const assets = maintenanceRepository.listAssets(
        req.home.id,
        req.user.id,
        { search, limit, offset: (page - 1) * limit },
      );
      const count = maintenanceRepository.countAssets(
        req.home.id,
        req.user.id,
        search,
      );
      res.render("homes/show", {
        title: req.home.name,
        assets,
        search,
        page,
        pages: Math.max(1, Math.ceil(count / limit)),
      });
    },
  };
}

module.exports = { createHomeController };
