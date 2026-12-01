const { createHash } = require("node:crypto");
const path = require("node:path");
const express = require("express");
const { audit } = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { csrfProtection } = require("../middleware/csrf");
const { createUpload, validateSignature } = require("../middleware/upload");

function attachmentRoutes({ db, storage, config }) {
  const router = express.Router();
  const upload = createUpload(config.maxUploadBytes);
  router.use(requireAuth);

  router.post(
    "/items/:id/attachments",
    requireRole("owner", "editor"),
    upload.single("evidence"),
    csrfProtection(config),
    async (req, res, next) => {
      let storageKey;
      try {
        const item = db
          .prepare("SELECT id FROM items WHERE id = ? AND household_id = ?")
          .get(req.params.id, req.user.householdId);
        if (!item) return next();
        if (!req.file) throw new Error("Choose an evidence file to upload.");
        if (!validateSignature(req.file))
          throw new Error("The file contents do not match its type.");
        const extension = path.extname(req.file.originalname).toLowerCase();
        storageKey = await storage.put(req.file.buffer, extension);
        const sha256 = createHash("sha256")
          .update(req.file.buffer)
          .digest("hex");
        const save = db.transaction(() => {
          const result = db
            .prepare(
              `INSERT INTO attachments
          (household_id, item_id, storage_key, original_name, mime_type, byte_size, sha256, uploaded_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              req.user.householdId,
              item.id,
              storageKey,
              req.file.originalname.replace(/[\r\n]/g, "").slice(0, 255),
              req.file.mimetype,
              req.file.size,
              sha256,
              req.user.id,
            );
          audit(db, {
            householdId: req.user.householdId,
            userId: req.user.id,
            action: "attachment.uploaded",
            entityType: "attachment",
            entityId: result.lastInsertRowid,
            details: { itemId: item.id, sha256 },
            ip: req.ip,
          });
        });
        save();
        res.redirect(`/items/${item.id}`);
      } catch (error) {
        if (storageKey) await storage.delete(storageKey);
        next(error);
      }
    },
  );

  router.get("/attachments/:id/download", (req, res, next) => {
    const attachment = db
      .prepare("SELECT * FROM attachments WHERE id = ? AND household_id = ?")
      .get(req.params.id, req.user.householdId);
    if (!attachment) return next();
    res.set({
      "Content-Type": attachment.mime_type,
      "Content-Length": String(attachment.byte_size),
      "Content-Disposition": `attachment; filename="${attachment.original_name.replace(/["\\\r\n]/g, "_")}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    storage
      .createReadStream(attachment.storage_key)
      .on("error", next)
      .pipe(res);
  });

  router.post(
    "/attachments/:id/delete",
    requireRole("owner", "editor"),
    async (req, res, next) => {
      const attachment = db
        .prepare("SELECT * FROM attachments WHERE id = ? AND household_id = ?")
        .get(req.params.id, req.user.householdId);
      if (!attachment) return next();
      db.transaction(() => {
        db.prepare(
          "DELETE FROM attachments WHERE id = ? AND household_id = ?",
        ).run(attachment.id, req.user.householdId);
        audit(db, {
          householdId: req.user.householdId,
          userId: req.user.id,
          action: "attachment.deleted",
          entityType: "attachment",
          entityId: attachment.id,
          details: { itemId: attachment.item_id },
          ip: req.ip,
        });
      })();
      await storage.delete(attachment.storage_key);
      res.redirect(`/items/${attachment.item_id}`);
    },
  );

  return router;
}

module.exports = { attachmentRoutes };
