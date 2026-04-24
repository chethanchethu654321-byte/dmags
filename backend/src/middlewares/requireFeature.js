const requireFeature = (featureKey) => (req, res, next) => {
  const company = req.tenantCompany;
  if (!company) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  const features = company.planFeatures || {};
  if (!features[featureKey]) {
    return res.status(403).json({
      message: `This capability is not included in your current plan (${company.planSlug}). Upgrade to unlock it.`,
      feature: featureKey,
      planSlug: company.planSlug
    });
  }
  return next();
};

module.exports = requireFeature;
