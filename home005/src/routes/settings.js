const express = require("express");
const { audit } = require("../db");
const { requireRole } = require("../middleware/auth");

function settingsRoutes({ db }) {
  const router = express.Router();
  router.use(requireRole("owner"));

  router.get("/settings", (req, res) => {
    const members = db
      .prepare(
        `SELECT u.id, u.display_name, u.email, hm.role FROM household_members hm
      JOIN users u ON u.id = hm.user_id WHERE hm.household_id = ? ORDER BY u.display_name`,
      )
      .all(req.user.householdId);
    const events = db
      .prepare(
        `SELECT ae.*, u.display_name FROM audit_events ae LEFT JOIN users u ON u.id = ae.user_id
      WHERE ae.household_id = ? ORDER BY ae.created_at DESC LIMIT 100`,
      )
      .all(req.user.householdId);
    res.render("settings", {
      title: "Household settings",
      members,
      events,
      error: null,
    });
  });

  router.post("/settings/members/:id/role", (req, res) => {
    const role = req.body.role;
    if (!["owner", "editor", "viewer"].includes(role))
      return res
        .status(400)
        .render("error", {
          title: "Invalid role",
          message: "Choose a valid household role.",
        });
    if (Number(req.params.id) === req.user.id && role !== "owner")
      return res
        .status(400)
        .render("error", {
          title: "Role not changed",
          message: "You cannot remove your own owner access.",
        });
    const result = db
      .prepare(
        "UPDATE household_members SET role = ? WHERE household_id = ? AND user_id = ?",
      )
      .run(role, req.user.householdId, req.params.id);
    if (!result.changes)
      return res
        .status(404)
        .render("error", {
          title: "Member not found",
          message: "That member does not belong to this household.",
        });
    audit(db, {
      householdId: req.user.householdId,
      userId: req.user.id,
      action: "member.role_changed",
      entityType: "user",
      entityId: Number(req.params.id),
      details: { role },
      ip: req.ip,
    });
    res.redirect("/settings");
  });

  return router;
}

module.exports = { settingsRoutes };
