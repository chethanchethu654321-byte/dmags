// @ts-check
/**
 * Minimal CSV serializer (RFC 4180 quoting). Values beginning with =, +, -, @
 * are prefixed with a quote to neutralize spreadsheet formula injection.
 */
const escapeCell = (value) => {
  if (value === null || value === undefined) return "";
  let str = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * rows: array of plain objects. columns: [{ key, header, get? }] — `get`
 * overrides plain key lookup for computed values.
 */
const toCsv = (rows, columns) => {
  const header = columns.map((c) => escapeCell(c.header)).join(",");
  const lines = rows.map((row) =>
    columns.map((c) => escapeCell(c.get ? c.get(row) : row[c.key])).join(",")
  );
  return [header, ...lines].join("\r\n");
};

module.exports = { toCsv };
