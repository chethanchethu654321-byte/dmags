const { z } = require("zod");

// 24-hex Mongo ObjectId.
const objectId = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{24}$/i, "must be a valid id");

const optionalObjectId = objectId.optional();

const email = z.string().trim().toLowerCase().email("must be a valid email");

// Loose phone: digits, spaces, +, -, parentheses; 7–20 chars. Optional by default.
const phone = z
  .string()
  .trim()
  .regex(/^[+\d][\d\s()-]{6,19}$/, "must be a valid phone number");

const isoDateString = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(new Date(v).getTime()), "must be a valid date");

const yearMonth = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "must be YYYY-MM");

const nonNegativeNumber = z.coerce.number().finite().min(0);

const shortText = (max = 200) => z.string().trim().min(1).max(max);
const longText = (max = 20000) => z.string().trim().min(1).max(max);

// Pagination query used by list endpoints.
const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
});

const idParam = z.object({ id: objectId });

module.exports = {
  objectId,
  optionalObjectId,
  email,
  phone,
  isoDateString,
  yearMonth,
  nonNegativeNumber,
  shortText,
  longText,
  paginationQuery,
  idParam
};
