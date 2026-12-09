import express from 'express';
import { getKPIs, createKPI, deleteKPI, getTargets, createTarget, updateTarget, deleteTarget } from '../../controllers/kpiTargetController.js';

const router = express.Router();

// KPIs
router.get('/kpis', getKPIs);
router.post('/kpis', createKPI);
router.delete('/kpis/:id', deleteKPI);

// Targets
router.get('/targets', getTargets);
router.post('/targets', createTarget);
router.patch('/targets/:id', updateTarget);
router.delete('/targets/:id', deleteTarget);

export default router;
