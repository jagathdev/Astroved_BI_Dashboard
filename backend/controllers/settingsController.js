import NotificationSetting from '../models/NotificationSetting.js';
import AISetting from '../models/AISetting.js';
import Integration from '../models/Integration.js';
import SystemConfig from '../models/SystemConfig.js';
import { startBackupScheduler } from './adminController.js';
import { AI_INSIGHTS_USER_PROMPT, getAIInsightsSystemPrompt } from '../prompts/aiInsightsPrompt.js';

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
export const getAISettings = async (req, res) => {
  try {
    let settings = await AISetting.findOne({});
    if (!settings) {
      settings = await AISetting.create({});
    }
    res.json(settings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateAISettings = async (req, res) => {
  try {
    const settings = await AISetting.findOneAndUpdate({}, req.body, { new: true, upsert: true });
    res.json(settings);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const generateAIInsights = async (req, res) => {
  try {
    const isDbConnected = mongoose.connection.readyState === 1;
    let settings = null;

    if (isDbConnected) {
      try {
        settings = await AISetting.findOne({}).maxTimeMS(2000);
      } catch (dbError) {
        console.warn("MongoDB Offline: Skipping AISetting lookup.", dbError.message);
      }
    } else {
      console.warn("MongoDB disconnected. Skipping AISetting lookup.");
    }

    let apiKey = settings ? settings.apiKey : '';
    const model = settings ? settings.model : 'gpt-4o';
    const temperature = 0.9; // Forced high variance to guarantee non-repetitive insights
    const maxTokens = settings ? settings.maxTokens : 2048;

    // If key is empty, invalid, dummy or placeholder, return an error
    if (!apiKey || apiKey === '' || apiKey.includes('••••') || apiKey.includes('***') || apiKey.toLowerCase().includes('your_openai_key')) {
      return res.status(400).json({ message: 'Valid OpenAI API Key is missing. Please configure it in AI Settings.' });
    }

    // Fetch live dashboard data programmatically
    const period = req.query.period || 'This Month';
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    let execData = null, salesData = null, newsletterData = null, opsData = null, customerData = null;
    const mockReq = { query: { period: period, startDate, endDate } };

    if (isDbConnected) {
      console.log("Starting to fetch live dashboard data concurrently...");
      const createMockRes = (name, setter) => ({
        json: (d) => { console.log(`${name} fetched successfully`); setter(d); },
        status: (code) => { console.log(`${name} status: ${code}`); return createMockRes(name, setter); }
      });

      try {
        await Promise.all([
          getExecutiveDashboard(mockReq, createMockRes('Executive', d => { execData = d; })).catch(e => console.error("Exec error", e)),
          getMonthlySalesDashboard(mockReq, createMockRes('Sales', d => { salesData = d; })).catch(e => console.error("Sales error", e)),
          getNewsletterDashboard(mockReq, createMockRes('Newsletter', d => { newsletterData = d; })).catch(e => console.error("News error", e)),
          getOperationalDashboard(mockReq, createMockRes('Operations', d => { opsData = d; })).catch(e => console.error("Ops error", e)),
          getCustomerDashboard(mockReq, createMockRes('Customer', d => { customerData = d; })).catch(e => console.error("Cust error", e))
        ]);
        console.log("All dashboard data fetched successfully");
      } catch (err) {
        console.warn("Failed to fetch live dashboard data for AI:", err.message);
      }
    } else {
      console.warn("MongoDB is offline. Skipping real-time dashboard data aggregation to prevent timeout.");
    }

    const businessMetrics = {
      period: period,
      executive: execData ? { kpi: execData.kpi, topProducts: (execData.topProductsMonth || []).slice(0, 10) } : null,
      sales: salesData ? { kpi: salesData.salesKpiData, bestSellers: (salesData.bestSellers || []).slice(0, 10), lowPerformers: (salesData.lowPerformers || []).slice(0, 10) } : null,
      newsletter: newsletterData ? { kpi: newsletterData.kpiData } : null,
      operations: opsData ? { kpi: opsData.kpis, trends: (opsData.trends || []).slice(0, 10) } : null,
      customer: customerData ? { kpi: customerData.kpiData, segments: (customerData.segments || []).slice(0, 5) } : null
    };

    const userPrompt = AI_INSIGHTS_USER_PROMPT;
    const systemPrompt = getAIInsightsSystemPrompt();

    try {
      const cleanModel = (model && model.includes('gpt-5.5')) ? 'gpt-4o' : (model || 'gpt-4o');
      const cleanTemp = Number(temperature) || 0.7;
      const cleanTokens = Number(maxTokens) || 4096;

      const requestBody = {
        model: cleanModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Analyze these metrics according to this directive: "${userPrompt}"\n\nMetrics:\n${JSON.stringify(businessMetrics, null, 2)}` }
        ],
        temperature: cleanTemp,
        max_tokens: cleanTokens
      };

      console.log("Sending request to OpenAI API...");
      console.log("Payload size:", JSON.stringify(businessMetrics).length, "characters");

      // Implement an explicit timeout to prevent hanging that leads to 504 Gateway Timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30-second limit

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errBody = await response.text();
        console.error("OpenAI Error Response:", errBody);
        throw new Error(`OpenAI API rejected the request with status ${response.status}: ${errBody}`);
      }

      const data = await response.json();
      let content = data.choices[0].message.content.trim();

      if (content.startsWith('```')) {
        content = content.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      }

      const insights = JSON.parse(content);
      return res.json({ insights, rawData: businessMetrics });
    } catch (apiError) {
      console.error('OpenAI request failed:', apiError.message);
      if (apiError.name === 'AbortError') {
        return res.status(504).json({ message: 'OpenAI API took too long to respond (over 30 seconds) and was aborted.' });
      }
      return res.status(500).json({ message: `AI Engine Error: ${apiError.message}` });
    }

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Integrations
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
