/**
 * Central Dashboard Controller Barrel.
 * Individual domain logic lives in:
 *  - executiveController.js
 *  - salesController.js
 *  - marketingController.js
 *  - newsletterController.js
 *  - operationsController.js
 */

import { clearCache } from '../services/cacheService.js';

export { getExecutiveDashboard } from './executiveController.js';
export { getDailySalesDashboard, getMonthlySalesDashboard, getBannerSalesDashboard, getAllEventNames } from './salesController.js';
export {
  getMarketingDashboard,
  syncMetaAds,
  syncGoogleAds,
  updateMarketingCampaign,
  createMarketingCampaign,
  getSEODashboard,
  getCustomerDashboard,
  getCustomerMetrics
} from './marketingController.js';
export { getNewsletterDashboard } from './newsletterController.js';
export { getOperationalDashboard } from './operationsController.js';

export const getMSSQLData = async (req, res) => {
  res.json({ status: 'OK' });
};

export const clearDashboardCache = (req, res) => {
  clearCache();
  res.json({ message: 'Dashboard cache cleared successfully.' });
};
