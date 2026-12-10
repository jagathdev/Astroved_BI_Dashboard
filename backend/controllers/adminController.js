import User from '../models/User.js';
import RolePermission from '../models/RolePermission.js';
import KPI from '../models/KPI.js';
import TargetMetric from '../models/TargetMetric.js';
import ReportSchedule from '../models/ReportSchedule.js';
import NotificationSetting from '../models/NotificationSetting.js';
import Integration from '../models/Integration.js';
import AuditLog from '../models/AuditLog.js';
import SystemConfig from '../models/SystemConfig.js';

export const getUsers = async (req, res) => {
  try {
    const users = await User.find({});
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createUser = async (req, res) => {
  try {
    const user = new User(req.body);
    await user.save();
    res.status(201).json(user);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateUser = async (req, res) => {
  try {
    const { empId } = req.params;
    const user = await User.findOneAndUpdate({ empId }, req.body, { new: true });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(user);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const { empId } = req.params;
    const user = await User.findOneAndDelete({ empId });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Roles CRUD
export const getRoles = async (req, res) => {
  try {
    const roles = await RolePermission.find({});
    res.json(roles);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateRole = async (req, res) => {
  try {
    const { role } = req.params;
    const rolePermission = await RolePermission.findOneAndUpdate(
      { role },
      { permissions: req.body.permissions },
      { new: true, upsert: true }
    );
    res.json(rolePermission);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// KPIs CRUD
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

// Schedules CRUD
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

// Notifications Settings
export const getNotifications = async (req, res) => {
  try {
    let settings = await NotificationSetting.findOne({});
    if (!settings) {
      settings = await NotificationSetting.create({});
    }
    res.json(settings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateNotifications = async (req, res) => {
  try {
    const settings = await NotificationSetting.findOneAndUpdate({}, req.body, { new: true, upsert: true });
    res.json(settings);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// AI Settings

export const getIntegrations = async (req, res) => {
  try {
    let integrations = await Integration.find({});
    if (integrations.length === 0) {
      const defaultIntegrations = [
        {
          id: 'google-analytics',
          name: 'Google Analytics (GA4)',
          connected: false,
          lastSync: 'Never',
          config: {
            measurementId: process.env.GA_MEASUREMENT_ID || 'G-KTDRH6FFBS',
            apiSecret: process.env.GA_API_SECRET || '81K-3pa0TkearOxg4yRsbA',
            propertyId: process.env.GA_PROPERTY_ID || '388055358',
            oauthConnected: 'false'
          }
        },
        {
          id: 'google-search-console',
          name: 'Google Search Console',
          connected: true,
          lastSync: '1 hour ago',
          config: {
            siteUrl: process.env.GSC_SITE_URL || 'https://www.astroved.com',
            clientEmail: process.env.GSC_CLIENT_EMAIL || 'gsc-sync@astroved.iam.gserviceaccount.com',
            privateKey: process.env.GSC_PRIVATE_KEY || '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC6...\n-----END PRIVATE KEY-----'
          }
        },
        {
          id: 'meta-ads',
          name: 'Meta Ads Manager',
          connected: false,
          lastSync: 'Never',
          config: {
            appId: process.env.META_ADS_APP_ID || '',
            appSecret: process.env.META_ADS_APP_SECRET || '',
            accessToken: process.env.META_ADS_ACCESS_TOKEN || 'mock_meta_ads_long_lived_token_xyz',
            adAccountId: process.env.META_ADS_AD_ACCOUNT_ID || '',
            businessManagerId: process.env.META_ADS_BUSINESS_MANAGER_ID || '',
            pixelId: process.env.META_ADS_PIXEL_ID || '123456789012345'
          }
        },
        {
          id: 'google-ads',
          name: 'Google Ads',
          connected: true,
          lastSync: '30 min ago',
          config: {
            developerToken: process.env.GOOGLE_ADS_DEVELOPER_TOKEN || 'mock_dev_token_9876',
            clientId: process.env.GOOGLE_ADS_CLIENT_ID || 'mock_google_ads_client_id.apps.googleusercontent.com',
            clientSecret: process.env.GOOGLE_ADS_CLIENT_SECRET || 'mock_google_ads_client_secret_654321',
            refreshToken: process.env.GOOGLE_ADS_REFRESH_TOKEN || '',
            customerId: process.env.GOOGLE_ADS_CUSTOMER_ID || '123-456-7890'
          }
        },
        {
          id: 'payment-gateway',
          name: 'Razorpay / Stripe',
          connected: true,
          lastSync: 'Real-time',
          config: {
            stripeAccount: process.env.STRIPE_ACCOUNT || '',
            stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
            stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
            stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
            razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
            razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
            webhook: process.env.WEBHOOK_URL || ''
          }
        },
        {
          id: 'sql-database',
          name: 'BigQuery / PostgreSQL',
          connected: true,
          lastSync: '15 min ago',
          config: {
            host: process.env.PG_HOST || 'localhost',
            port: process.env.PG_PORT || '5432',
            database: process.env.PG_DATABASE || 'astroved_bi',
            username: process.env.PG_USERNAME || 'astroved_readonly',
            password: process.env.PG_PASSWORD || 'mock_db_password_456'
          }
        },
        {
          id: 'zoho-crm',
          name: 'Zoho CRM',
          connected: false,
          lastSync: 'Never',
          config: {
            clientId: process.env.ZOHO_CRM_CLIENT_ID || '',
            clientSecret: process.env.ZOHO_CRM_CLIENT_SECRET || '',
            refreshToken: process.env.ZOHO_CRM_REFRESH_TOKEN || '',
            organizationId: process.env.ZOHO_CRM_ORGANIZATION_ID || '',
            dataCenterUrl: process.env.ZOHO_CRM_DATA_CENTER_URL || ''
          }
        }
      ];
      await Integration.insertMany(defaultIntegrations);
      integrations = await Integration.find({});
    } else {
      // Migrate / ensure meta-ads and google-ads have all requested config fields
      let updatedAny = false;
      const metaAds = integrations.find(i => i.id === 'meta-ads');
      if (metaAds) {
        const metaFields = {
          appId: process.env.META_ADS_APP_ID || '',
          appSecret: process.env.META_ADS_APP_SECRET || '',
          accessToken: process.env.META_ADS_ACCESS_TOKEN || 'mock_meta_ads_long_lived_token_xyz',
          adAccountId: process.env.META_ADS_AD_ACCOUNT_ID || '',
          businessManagerId: process.env.META_ADS_BUSINESS_MANAGER_ID || '',
          pixelId: process.env.META_ADS_PIXEL_ID || '123456789012345'
        };
        for (const [k, v] of Object.entries(metaFields)) {
          if (!metaAds.config.has(k)) {
            metaAds.config.set(k, v);
            updatedAny = true;
          }
        }
        if (updatedAny) await metaAds.save();
      }

      const googleAds = integrations.find(i => i.id === 'google-ads');
      if (googleAds) {
        let gUpdated = false;
        const googleFields = {
          developerToken: process.env.GOOGLE_ADS_DEVELOPER_TOKEN || 'mock_dev_token_9876',
          clientId: process.env.GOOGLE_ADS_CLIENT_ID || 'mock_google_ads_client_id.apps.googleusercontent.com',
          clientSecret: process.env.GOOGLE_ADS_CLIENT_SECRET || 'mock_google_ads_client_secret_654321',
          refreshToken: process.env.GOOGLE_ADS_REFRESH_TOKEN || '',
          customerId: process.env.GOOGLE_ADS_CUSTOMER_ID || '123-456-7890'
        };
        for (const [k, v] of Object.entries(googleFields)) {
          if (!googleAds.config.has(k)) {
            googleAds.config.set(k, v);
            gUpdated = true;
          }
        }
        if (gUpdated) await googleAds.save();
      }
    }
    res.json(integrations);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const toggleIntegration = async (req, res) => {
  try {
    const { id } = req.params;
    const integration = await Integration.findOne({ id });
    if (!integration) return res.status(404).json({ message: 'Integration not found' });

    integration.connected = !integration.connected;
    integration.lastSync = integration.connected ? 'Just now' : 'Never';
    await integration.save();

    res.json(integration);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateIntegrationConfig = async (req, res) => {
  try {
    const { id } = req.params;
    const { config } = req.body;
    const integration = await Integration.findOne({ id });
    if (!integration) return res.status(404).json({ message: 'Integration not found' });

    integration.config = config;
    integration.connected = true;
    integration.lastSync = 'Just now';
    await integration.save();

    res.json(integration);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Audit Logs
export const getAuditLogs = async (req, res) => {
  try {
    const logs = await AuditLog.find({}).sort({ timestamp: -1 });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createAuditLog = async (req, res) => {
  try {
    const log = new AuditLog({
      ...req.body,
      date: req.body.date || new Date().toISOString().split('T')[0],
      time: req.body.time || new Date().toTimeString().split(' ')[0]
    });
    await log.save();
    res.status(201).json(log);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getSystemConfig = async (req, res) => {
  try {
    let config = await SystemConfig.findOne({});
    if (!config) {
      config = await SystemConfig.create({});
    }

    // Clean up only if they exactly match the original placeholders
    let updated = false;
    if (config.smtpHost === 'smtp.mailtrap.io' || config.smtpHost === 'your-smtp-host.com') { config.smtpHost = ''; updated = true; }
    if (config.smtpUser === 'your-email@gmail.com') { config.smtpUser = ''; updated = true; }
    if (config.smtpPass === 'your-app-password') { config.smtpPass = ''; updated = true; }
    if (config.smtpFrom === 'your-email@gmail.com') { config.smtpFrom = ''; updated = true; }

    if (updated) {
      await config.save();
    }

    res.json(config);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateSystemConfig = async (req, res) => {
  try {
    const config = await SystemConfig.findOneAndUpdate({}, req.body, { new: true, upsert: true });

    // Reload backup scheduler dynamically
    await startBackupScheduler();

    res.json(config);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};


// Re-export split controllers so existing imports remain intact
export {
  exportCollection,
  importCollection,
  triggerDatabaseBackup,
  restoreDatabaseBackup,
  startBackupScheduler
} from './adminBackupController.js';

export {
  generateAndSavePDF,
  sendReportEmail,
  triggerTestReport,
  startPDFPregenerationCron,
  startReportCronJobs
} from './adminReportController.js';

export {
  getAISettings,
  updateAISettings,
  generateAIInsights
} from './adminAIController.js';

export { dispatchSlackAlert, evaluateAndDispatchAlerts, triggerTestAlert, startAlertCronJobs } from './alertController.js';
