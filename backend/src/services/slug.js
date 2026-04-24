const Company = require("../models/Company");

const slugify = (name) => {
  const base = String(name || "workspace")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "workspace";
};

const ensureUniqueCompanySlug = async (base) => {
  let candidate = slugify(base);
  let suffix = 0;
  while (await Company.exists({ slug: candidate })) {
    suffix += 1;
    candidate = `${slugify(base)}-${suffix}`;
  }
  return candidate;
};

module.exports = { slugify, ensureUniqueCompanySlug };
