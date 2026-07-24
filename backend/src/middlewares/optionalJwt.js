const jwt = require("jsonwebtoken");

const optionalJwt = (req, res, next) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;
  if (!token || !process.env.JWT_SECRET) return next();
  try {
    req.authPayload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    req.authPayload = null;
  }
  return next();
};

module.exports = optionalJwt;
