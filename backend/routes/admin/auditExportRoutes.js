import express from 'express';
import {
  getAuditLogs,
  createAuditLog,
  triggerDatabaseBackup,
  exportCollection,
  importCollection
} from '../../controllers/auditExportController.js';

const router = express.Router();

// Audit Logs
router.get('/audit', getAuditLogs);
router.post('/audit', createAuditLog);

// Database Backup & Data Transfer
router.get('/system/backup', triggerDatabaseBackup);
router.get('/export/:collection', exportCollection);
router.post('/import/:collection', importCollection);

export default router;
