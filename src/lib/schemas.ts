import { z } from "zod";

const MAX_MONEY = 99_999_999.99;
const MAX_ENTRIES_PER_PAGE = 200;

function normalizePhPhoneOrUndefined(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/[\s\-\(\)\.]/g, "");
  if (/^09\d{9}$/.test(cleaned)) return cleaned;
  if (/^639\d{9}$/.test(cleaned)) return `0${cleaned.slice(2)}`;
  if (/^\+639\d{9}$/.test(cleaned)) return `0${cleaned.slice(3)}`;
  return undefined;
}

const optionalOcrPhoneSchema = z
  .unknown()
  .optional()
  .transform((val) => normalizePhPhoneOrUndefined(val));

const optionalOcrEmailSchema = z
  .unknown()
  .optional()
  .transform((val) => {
    if (typeof rawString(val) !== "string") return undefined;
    const trimmed = String(val).trim().toLowerCase();
    const res = z.string().email().max(254).safeParse(trimmed);
    return res.success ? res.data : undefined;
  });

function rawString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

const optionalEditablePhoneSchema = z
  .string()
  .trim()
  .max(32)
  .optional()
  .nullable()
  .transform((val) => (!val ? null : normalizePhPhoneOrUndefined(val) ?? "__INVALID__"))
  .refine((val) => val !== "__INVALID__", "Invalid Philippine mobile number (09XXXXXXXXX)");

const optionalEditableEmailSchema = z
  .string()
  .trim()
  .max(254)
  .optional()
  .nullable()
  .transform((val) => (!val ? null : val.toLowerCase()))
  .refine(
    (val) => val === null || z.string().email().safeParse(val).success,
    "Invalid email address"
  );

const optionalUuidSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (!val ? null : val))
  .refine(
    (val) =>
      val === null ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val),
    "Must be a valid UUID"
  );

export const ExtractedRowRawSchema = z.object({
  customer: z
    .string()
    .trim()
    .min(1, "Customer name is required")
    .max(100, "Customer name too long")
    .default("Unknown"),
  customer_phone: optionalOcrPhoneSchema,
  customer_email: optionalOcrEmailSchema,
  item: z
    .string()
    .trim()
    .min(1, "Item description is required")
    .max(160, "Item description too long"),
  quantity: z
    .number()
    .finite()
    .positive("Quantity must be positive")
    .max(MAX_MONEY)
    .optional()
    .nullable()
    .transform((val) => (val === null ? undefined : val)),
  unit_price: z
    .number()
    .finite()
    .nonnegative("Unit price cannot be negative")
    .max(MAX_MONEY)
    .optional()
    .nullable()
    .transform((val) => (val === null ? undefined : val)),
  amount: z
    .number()
    .finite()
    .nonnegative("Amount cannot be negative")
    .max(MAX_MONEY),
  entry_type: z.enum(["credit", "payment", "cash_sale"]).default("credit"),
  confidence: z.number().finite().min(0).max(1).default(0.85),
});

export const PageExtractionSchema = z.object({
  page_date: z.string().trim().max(32).optional(),
  written_total: z
    .number()
    .finite()
    .nonnegative()
    .max(MAX_MONEY)
    .optional()
    .nullable()
    .transform((val) => (val === null ? undefined : val)),
  rows: z.array(ExtractedRowRawSchema).max(MAX_ENTRIES_PER_PAGE).default([]),
  notes: z.array(z.string().trim().max(200)).max(20).default([]),
});

export const RetakeRequestSchema = z.object({
  is_unreadable: z.literal(true),
  region: z.string().trim().max(120).optional(),
  reason: z.string().trim().min(1, "Reason for retake is required").max(300),
});

export const ConfirmEntryInputSchema = z.object({
  id: optionalUuidSchema,
  customer_id: optionalUuidSchema,
  new_customer_name: z
    .string()
    .trim()
    .max(100, "Customer name too long")
    .optional()
    .nullable(),
  customer_phone: optionalEditablePhoneSchema,
  customer_email: optionalEditableEmailSchema,
  item: z.string().trim().min(1, "Item is required").max(160, "Item too long"),
  quantity: z
    .number()
    .finite()
    .positive("Quantity must be positive")
    .max(MAX_MONEY)
    .optional()
    .nullable()
    .transform((val) => (val === null ? undefined : val)),
  unit_price: z
    .number()
    .finite()
    .nonnegative("Unit price cannot be negative")
    .max(MAX_MONEY)
    .optional()
    .nullable()
    .transform((val) => (val === null ? undefined : val)),
  amount: z
    .number()
    .finite()
    .nonnegative("Amount cannot be negative")
    .max(MAX_MONEY),
  entry_type: z.enum(["credit", "payment", "cash_sale"]),
  accept_written: z.boolean().optional(),
  unapplied_amount: z.number().finite().nonnegative().max(MAX_MONEY).optional(),
});

export const ConfirmPageSchema = z.object({
  written_total: z
    .number()
    .finite()
    .nonnegative()
    .max(MAX_MONEY)
    .optional()
    .nullable()
    .transform((val) => (val === null ? undefined : val)),
  entries: z
    .array(ConfirmEntryInputSchema)
    .min(1, "At least one entry is required")
    .max(MAX_ENTRIES_PER_PAGE, "Maximum 200 entries per page"),
});

const POSTGRES_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DraftReminderRequestSchema = z.object({
  customer_id: z
    .string()
    .trim()
    .regex(POSTGRES_UUID_REGEX, "Valid customer UUID is required"),
  tone: z.enum(["friendly", "firm"]).default("friendly"),
});

export const ReminderDraftSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty").max(500),
  tone: z.enum(["friendly", "firm"]).default("friendly"),
});

export type ExtractedRowRaw = z.infer<typeof ExtractedRowRawSchema>;
export type PageExtractionParsed = z.infer<typeof PageExtractionSchema>;
export type RetakeRequestParsed = z.infer<typeof RetakeRequestSchema>;
export type ConfirmEntryInputParsed = z.infer<typeof ConfirmEntryInputSchema>;
export type ConfirmPageParsed = z.infer<typeof ConfirmPageSchema>;
export type DraftReminderRequestParsed = z.infer<typeof DraftReminderRequestSchema>;
export type ReminderDraftParsed = z.infer<typeof ReminderDraftSchema>;
