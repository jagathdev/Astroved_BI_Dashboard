import express from 'express';
import {
  getNotifications,
  updateNotifications,
  getAISettings,
  updateAISettings,
  generateAIInsights,
  getIntegrations,
  toggleIntegration,
  updateIntegrationConfig,
  getSystemConfig,
  updateSystemConfig
} from '../../controllers/settingsController.js';

const router = express.Router();

// Notifications
router.get('/notifications', getNotifications);
router.post('/notifications', updateNotifications);

// AI Settings & Insights
router.get('/ai', getAISettings);
router.post('/ai', updateAISettings);
router.post('/ai/insights', generateAIInsights);

// Integrations
router.get('/integrations', getIntegrations);
router.patch('/integrations/:id', toggleIntegration);
router.put('/integrations/:id', updateIntegrationConfig);

// System Config
router.get('/system', getSystemConfig);
router.post('/system', updateSystemConfig);

export default router;
