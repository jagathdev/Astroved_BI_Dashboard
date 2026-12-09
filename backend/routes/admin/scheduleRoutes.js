import express from 'express';
import { getSchedules, createSchedule, deleteSchedule, triggerTestReport } from '../../controllers/scheduleController.js';
import { triggerTestAlert } from '../../controllers/alertController.js';

const router = express.Router();

// Report Schedules
router.get('/schedules', getSchedules);
router.post('/schedules', createSchedule);
router.delete('/schedules/:id', deleteSchedule);
router.post('/schedules/trigger-test', triggerTestReport);

// System Alerts
router.post('/alerts/trigger-test', triggerTestAlert);

export default router;
