import express from 'express';
import userRoutes from './admin/userRoutes.js';
import kpiTargetRoutes from './admin/kpiTargetRoutes.js';
import scheduleRoutes from './admin/scheduleRoutes.js';
import settingsRoutes from './admin/settingsRoutes.js';
import auditExportRoutes from './admin/auditExportRoutes.js';

const router = express.Router();

// Mount domain sub-routers under /api/admin
router.use(userRoutes);
router.use(kpiTargetRoutes);
router.use(scheduleRoutes);
router.use(settingsRoutes);
router.use(auditExportRoutes);

export default router;
