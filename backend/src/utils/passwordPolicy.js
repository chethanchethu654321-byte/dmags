// @ts-check
const crypto = require("crypto");

/**
 * Returns an error message string when the password fails policy, or null when acceptable.
 * Policy: at least 12 characters, at least one letter and one number.
 */
const validatePassword = (password) => {
  if (typeof password !== "string" || password.length < 12) {
    return "password must be a string of at least 12 characters";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "password must include at least one letter and one number";
  }
  return null;
};

/**
 * Generates a random password that satisfies the policy (used for admin resets
 * and system-created accounts). Mixed alphanumerics avoid ambiguous characters.
 */
const generatePassword = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(16);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  // Guarantee at least one letter and one digit.
  return `${out.slice(0, 14)}a1`;
};

module.exports = { validatePassword, generatePassword };
