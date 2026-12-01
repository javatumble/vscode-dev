const { z } = require("zod");

const date = z
  .union([
    z.literal(""),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  ])
  .optional();
const optionalText = (max) => z.string().trim().max(max).optional().default("");

const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  _csrf: z.string().optional(),
});

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
  _csrf: z.string().optional(),
});

const homeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  address: optionalText(300),
  _csrf: z.string().optional(),
});

const assetSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.enum([
    "HVAC",
    "Roof",
    "Filter",
    "Appliance",
    "Smoke detector",
    "Plumbing",
    "Electrical",
    "Other",
  ]),
  manufacturer: optionalText(120),
  model: optionalText(120),
  serialNumber: optionalText(120),
  installedOn: date,
  warrantyExpiresOn: date,
  serviceProvider: optionalText(200),
  notes: optionalText(2000),
  _csrf: z.string().optional(),
});

const taskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  notes: optionalText(2000),
  recurrenceValue: z.coerce.number().int().min(1).max(1000),
  recurrenceUnit: z.enum(["days", "months", "years"]),
  lastCompletedOn: date,
  firstDueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  estimatedCost: z
    .union([z.literal(""), z.coerce.number().min(0).max(10000000)])
    .optional(),
  serviceProvider: optionalText(200),
  _csrf: z.string().optional(),
});

const completionSchema = z.object({
  completedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  notes: optionalText(2000),
  cost: z
    .union([z.literal(""), z.coerce.number().min(0).max(10000000)])
    .optional(),
  _csrf: z.string().optional(),
});

const documentSchema = z.object({
  name: z.string().trim().min(1).max(160),
  documentType: z.string().trim().min(1).max(80),
  referenceUrl: z.union([z.literal(""), z.string().url().max(1000)]).optional(),
  issuedOn: date,
  expiresOn: date,
  notes: optionalText(1000),
  _csrf: z.string().optional(),
});

module.exports = {
  registerSchema,
  loginSchema,
  homeSchema,
  assetSchema,
  taskSchema,
  completionSchema,
  documentSchema,
};
