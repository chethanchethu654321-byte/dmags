const { ZodError } = require("zod");

/**
 * Validation middleware factory. Parses and REPLACES req.body / req.query /
 * req.params with the schema's output, so controllers only ever see
 * allowlisted, coerced fields. This is the primary defense against mass
 * assignment (TOS-001): any key not in the schema is stripped.
 *
 * Usage: router.post("/", validate({ body: createJobSchema }), handler)
 */
const validate = (schemas = {}) => (req, res, next) => {
  try {
    if (schemas.body) {
      req.body = schemas.body.parse(req.body ?? {});
    }
    if (schemas.query) {
      // req.query has only a getter on some Express versions; assign defined props.
      req.validatedQuery = schemas.query.parse(req.query ?? {});
    }
    if (schemas.params) {
      req.params = schemas.params.parse(req.params ?? {});
    }
    return next();
  } catch (err) {
    if (err instanceof ZodError) {
      return res.status(400).json({
        message: "Validation failed",
        errors: err.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
      });
    }
    return next(err);
  }
};

module.exports = validate;
