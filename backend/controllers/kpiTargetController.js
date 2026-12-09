import KPI from '../models/KPI.js';
import TargetMetric from '../models/TargetMetric.js';

export const getKPIs = async (req, res) => {
  try {
    const kpis = await KPI.find({}).sort({ order: 1 });
    res.json(kpis);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createKPI = async (req, res) => {
  try {
    // Generate simple incremental ID
    const lastKPI = await KPI.findOne().sort({ id: -1 });
    const nextId = lastKPI ? lastKPI.id + 1 : 1;
    const kpi = new KPI({ ...req.body, id: nextId });
    await kpi.save();
    res.status(201).json(kpi);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteKPI = async (req, res) => {
  try {
    const { id } = req.params;
    const kpi = await KPI.findOneAndDelete({ id: Number(id) });
    if (!kpi) return res.status(404).json({ message: 'KPI not found' });
    res.json({ message: 'KPI deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Targets CRUD
export const getTargets = async (req, res) => {
  try {
    const targets = await TargetMetric.find({});
    res.json(targets);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createTarget = async (req, res) => {
  try {
    const lastTarget = await TargetMetric.findOne().sort({ id: -1 });
    const nextId = lastTarget ? lastTarget.id + 1 : 1;
    const target = new TargetMetric({ ...req.body, id: nextId });
    await target.save();
    res.status(201).json(target);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateTarget = async (req, res) => {
  try {
    const { id } = req.params;
    const target = await TargetMetric.findOneAndUpdate({ id: Number(id) }, req.body, { new: true });
    if (!target) return res.status(404).json({ message: 'Target not found' });
    res.json(target);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteTarget = async (req, res) => {
  try {
    const { id } = req.params;
    const target = await TargetMetric.findOneAndDelete({ id: Number(id) });
    if (!target) return res.status(404).json({ message: 'Target not found' });
    res.json({ message: 'Target deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

