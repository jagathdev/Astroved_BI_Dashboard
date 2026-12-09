import express from 'express';
import {
  clearDashboardCache,
  getExecutiveDashboard,
  getDailySalesDashboard,
  getMonthlySalesDashboard,
  getBannerSalesDashboard,
  getMarketingDashboard,
  syncMetaAds,
  syncGoogleAds,
  updateMarketingCampaign,
  createMarketingCampaign,
  getSEODashboard,
  getCustomerDashboard,
  getCustomerMetrics,
  getMSSQLData,
  getNewsletterDashboard,
  getAllEventNames,
} from '../controllers/dashboardController.js';
import { getOperationalDashboard } from '../controllers/operationsController.js';

const router = express.Router();

router.post('/clear-cache', clearDashboardCache);
router.get('/executive', getExecutiveDashboard);
router.get('/sales/daily', getDailySalesDashboard);
router.get('/sales/monthly', getMonthlySalesDashboard);
router.get('/sales/banner', getBannerSalesDashboard);
router.get('/marketing', getMarketingDashboard);
router.post('/marketing/meta/sync', syncMetaAds);
router.post('/marketing/google/sync', syncGoogleAds);
router.patch('/marketing/campaigns/:id', updateMarketingCampaign);
router.post('/marketing/campaigns', createMarketingCampaign);
router.get('/seo', getSEODashboard);
router.get('/customer', getCustomerDashboard);
router.get('/customer-metrics', getCustomerMetrics);
router.get('/mssql', getMSSQLData);
router.get('/newsletter', getNewsletterDashboard);
router.get('/newsletter/events', getAllEventNames);
router.get('/operations', getOperationalDashboard);

export default router;
