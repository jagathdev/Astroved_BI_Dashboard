import ReportSchedule from '../models/ReportSchedule.js';
export { triggerTestReport, sendReportEmail, startReportCronJobs } from './adminController.js';

export const getSchedules = async (req, res) => {
  try {
    const schedules = await ReportSchedule.find({});
    res.json(schedules);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createSchedule = async (req, res) => {
  try {
    const lastSchedule = await ReportSchedule.findOne().sort({ id: -1 });
    const nextId = lastSchedule ? lastSchedule.id + 1 : 1;
    const schedule = new ReportSchedule({ ...req.body, id: nextId });
    await schedule.save();
    res.status(201).json(schedule);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    const schedule = await ReportSchedule.findOneAndDelete({ id: Number(id) });
    if (!schedule) return res.status(404).json({ message: 'Schedule not found' });
    res.json({ message: 'Schedule deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

