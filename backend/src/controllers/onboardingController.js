const OnboardingTask = require("../models/OnboardingTask");
const Employee = require("../models/Employee");

const assertEmployeeInTenant = async (companyId, employeeId) =>
  Employee.findOne({ _id: employeeId, companyId }).select("_id").lean();

const createTask = async (req, res) => {
  const { employeeId, title, description, assigneeUserId, dueDate } = req.body;
  const emp = await assertEmployeeInTenant(req.user.companyId, employeeId);
  if (!emp) return res.status(404).json({ message: "Employee not found in this tenant" });

  const task = await OnboardingTask.create({
    companyId: req.user.companyId,
    employeeId,
    title,
    description,
    assigneeUserId: assigneeUserId || undefined,
    dueDate: dueDate ? new Date(dueDate) : undefined
  });
  return res.status(201).json(task);
};

const listTasks = async (req, res) => {
  const filter = { companyId: req.user.companyId };
  if (req.query.employeeId) {
    filter.employeeId = String(req.query.employeeId);
  } else if (req.user.role === "Employee") {
    const self = await Employee.findOne({ companyId: req.user.companyId, userId: req.user.userId })
      .select("_id")
      .lean();
    if (!self) return res.json({ data: [] });
    filter.employeeId = self._id;
  }
  const tasks = await OnboardingTask.find(filter).sort({ createdAt: 1 }).lean();
  return res.json({ data: tasks });
};

const updateTaskStatus = async (req, res) => {
  const { status } = req.body;
  const task = await OnboardingTask.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!task) return res.status(404).json({ message: "Task not found" });
  task.status = status;
  task.completedAt = status === "Done" ? new Date() : undefined;
  await task.save();
  return res.json(task);
};

module.exports = { createTask, listTasks, updateTaskStatus };
