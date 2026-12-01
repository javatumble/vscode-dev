const path = require("node:path");
const multer = require("multer");

const TYPES = {
  ".pdf": { mime: "application/pdf", signatures: [Buffer.from("%PDF-")] },
  ".png": {
    mime: "image/png",
    signatures: [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  },
  ".jpg": { mime: "image/jpeg", signatures: [Buffer.from([0xff, 0xd8, 0xff])] },
  ".jpeg": {
    mime: "image/jpeg",
    signatures: [Buffer.from([0xff, 0xd8, 0xff])],
  },
};

function createUpload(maxUploadBytes) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadBytes, files: 1 },
    fileFilter(req, file, callback) {
      const extension = path.extname(file.originalname).toLowerCase();
      const type = TYPES[extension];
      callback(
        type && type.mime === file.mimetype
          ? null
          : new Error("Only PDF, PNG, and JPEG evidence files are allowed."),
        Boolean(type && type.mime === file.mimetype),
      );
    },
  });
}

function validateSignature(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  const type = TYPES[extension];
  return Boolean(
    type &&
    type.signatures.some((signature) =>
      file.buffer.subarray(0, signature.length).equals(signature),
    ),
  );
}

module.exports = { createUpload, validateSignature };
