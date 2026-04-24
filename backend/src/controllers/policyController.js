const PolicyConfig = require("../models/PolicyConfig");

const upsertPolicy = async (req, res) => {
  const config = await PolicyConfig.findOneAndUpdate(
    { companyId: req.user.companyId },
    { ...req.body, companyId: req.user.companyId },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return res.json(config);
};

const getPolicy = async (req, res) => {
  const config = await PolicyConfig.findOne({ companyId: req.user.companyId }).lean();
  return res.json(config || {});
};

module.exports = {
  upsertPolicy,
  getPolicy
};
