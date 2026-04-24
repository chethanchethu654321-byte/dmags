const Holiday = require("../models/Holiday");
const { parseListPagination } = require("../utils/listPagination");

const createHoliday = async (req, res) => {
  const holiday = await Holiday.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(holiday);
};

const listHolidays = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  const [data, total] = await Promise.all([
    Holiday.find(filter).sort({ date: 1 }).skip(skip).limit(limit).lean(),
    Holiday.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

const deleteHoliday = async (req, res) => {
  const holiday = await Holiday.findOneAndDelete({ _id: req.params.id, companyId: req.user.companyId });
  if (!holiday) return res.status(404).json({ message: "Holiday not found" });
  return res.json({ message: "Holiday deleted" });
};

module.exports = {
  createHoliday,
  listHolidays,
  deleteHoliday
};
