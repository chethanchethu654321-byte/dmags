const Employee = require("../models/Employee");

/**
 * Returns the Employee document for the authenticated user in the tenant, or null.
 */
async function findEmployeeForUser(companyId, userId) {
  return Employee.findOne({ companyId, userId }).select("_id").lean();
}

module.exports = { findEmployeeForUser };
