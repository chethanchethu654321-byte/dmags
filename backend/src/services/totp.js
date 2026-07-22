const crypto = require("crypto");
const { authenticator } = require("otplib");

const newSecret = () => authenticator.generateSecret();

const otpauthUri = ({ secret, accountLabel, issuer = "TalentOS" }) =>
  authenticator.keyuri(accountLabel, issuer, secret);

/** Verifies a 6-digit TOTP code against a secret (allows ±1 time step drift). */
const verifyToken = ({ token, secret }) => {
  if (!token || !secret) return false;
  try {
    return authenticator.check(String(token).trim(), secret);
  } catch {
    return false;
  }
};

/** Generates N single-use backup codes; returns plaintext + their SHA-256 hashes. */
const generateBackupCodes = (n = 10) => {
  const plain = [];
  const hashes = [];
  for (let i = 0; i < n; i += 1) {
    const code = crypto.randomBytes(5).toString("hex"); // 10 hex chars
    plain.push(code);
    hashes.push(hashBackupCode(code));
  }
  return { plain, hashes };
};

const hashBackupCode = (code) => crypto.createHash("sha256").update(String(code).trim().toLowerCase()).digest("hex");

module.exports = { newSecret, otpauthUri, verifyToken, generateBackupCodes, hashBackupCode };
