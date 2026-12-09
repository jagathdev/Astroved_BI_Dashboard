import Integration from '../models/Integration.js';
import KPI from '../models/KPI.js';
import TargetMetric from '../models/TargetMetric.js';
import { connectMSSQL } from '../config/mssql.js';
import { getExecutiveDashboardQuery } from '../queries/executive.sql.js';
import { getDashboardQuery_1, getDashboardQuery_2, getDashboardQuery_3 } from '../queries/dashboardQueries.sql.js';


export const getMarketingDashboard = async (req, res) => {
  try {
    // Load Integrations from DB (safe offline check)
    let gaIntegration = null;
    let metaIntegration = null;
    let googleAdsIntegration = null;

    try {
      gaIntegration = await Integration.findOne({ id: 'google-analytics' });
      metaIntegration = await Integration.findOne({ id: 'meta-ads' });
      googleAdsIntegration = await Integration.findOne({ id: 'google-ads' });
    } catch (dbErr) {
      console.warn('[Dashboard Controller] Database lookup skipped (Offline Mode):', dbErr.message);
    }

    let trafficSplit = [
      { name: 'Organic Search', value: 125430 },
      { name: 'Google Ads Paid', value: 85230 },
      { name: 'Meta Ads Paid', value: 68420 },
      { name: 'Direct / Email', value: 31280 },
      { name: 'Social Organic', value: 15640 },
    ];

    let gaData = null;

    const measurementId = process.env.GA_MEASUREMENT_ID || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('measurementId') : gaIntegration.config.measurementId) : '');
    const apiSecret = process.env.GA_API_SECRET || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('apiSecret') : gaIntegration.config.apiSecret) : '');
    const propertyId = process.env.GA_PROPERTY_ID || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('propertyId') : gaIntegration.config.propertyId) : '');
    const accessToken = process.env.GA_ACCESS_TOKEN || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('accessToken') : gaIntegration.config.accessToken) : '');
    const gaConnected = !!(process.env.GA_PROPERTY_ID || (gaIntegration && gaIntegration.connected));

    if (measurementId && apiSecret) {
      sendMeasurementProtocolEvent(measurementId, apiSecret, 'page_view', {
        page_title: 'Marketing Dashboard View',
        page_location: 'http://localhost:5000/api/dashboard/marketing'
      });
    }

    if (propertyId) {
      gaData = await fetchGA4Data(propertyId, apiSecret, accessToken);
      if (gaData && gaData.rows) {
        trafficSplit = gaData.rows.map(row => ({
          name: row.dimensionValues[0]?.value || 'Other Channel',
          value: Number(row.metricValues[0]?.value || 0)
        }));
      }
    }

    // Meta Ads Status & Config
    const metaConnected = !!(metaIntegration && metaIntegration.connected);
    const metaConfig = metaIntegration && metaIntegration.config ? (metaIntegration.config.toObject ? metaIntegration.config.toObject() : metaIntegration.config) : {};

    // Google Ads Status & Config
    const googleAdsConnected = !!(googleAdsIntegration && googleAdsIntegration.connected);
    const googleAdsConfig = googleAdsIntegration && googleAdsIntegration.config ? (googleAdsIntegration.config.toObject ? googleAdsIntegration.config.toObject() : googleAdsIntegration.config) : {};

    // Try fetching live data if credentials configured
    const liveMetaData = await fetchMetaGraphApiData(metaConfig.adAccountId || '', metaConfig.accessToken || '');
    const liveGoogleData = await fetchGoogleAdsApiData(googleAdsConfig.customerId || '', googleAdsConfig.developerToken || '', googleAdsConfig.refreshToken || '', googleAdsConfig.clientId || '', googleAdsConfig.clientSecret || '');

    // Calculate totals from marketingCampaignsStore
    const metaCampaigns = marketingCampaignsStore.meta;
    const metaSpend = metaCampaigns.reduce((acc, c) => acc + (c.spend || 0), 0);
    const metaConversions = metaCampaigns.reduce((acc, c) => acc + (c.conversions || 0), 0);
    const metaClicks = metaCampaigns.reduce((acc, c) => acc + (c.clicks || 0), 0);
    const metaImpressions = metaCampaigns.reduce((acc, c) => acc + (c.impressions || 0), 0);
    const metaRevenue = Math.round(metaSpend * 4.4);

    const googleCampaigns = marketingCampaignsStore.google;
    const googleSpend = googleCampaigns.reduce((acc, c) => acc + (c.spend || 0), 0);
    const googleConversions = googleCampaigns.reduce((acc, c) => acc + (c.conversions || 0), 0);
    const googleClicks = googleCampaigns.reduce((acc, c) => acc + (c.clicks || 0), 0);
    const googleImpressions = googleCampaigns.reduce((acc, c) => acc + (c.impressions || 0), 0);
    const googleRevenue = Math.round(googleSpend * 4.2);

    // Meta Ads Data Payload
    const metaAdsData = {
      connected: metaConnected,
      isLiveApi: !!liveMetaData,
      lastSync: metaIntegration?.lastSync || 'Just now',
      accountName: metaConfig.accountName || 'AstroVed Meta Business Account',
      adAccountId: metaConfig.adAccountId || 'act_1092837465',
      pixelId: metaConfig.pixelId || '123456789012345',
      appId: metaConfig.appId || '',
      businessManagerId: metaConfig.businessManagerId || 'bm_987654321',
      totalSpend: liveMetaData ? Number(liveMetaData.spend) : metaSpend,
      totalRevenue: metaRevenue,
      roas: (metaRevenue / (metaSpend || 1)).toFixed(2),
      impressions: liveMetaData ? Number(liveMetaData.impressions) : metaImpressions,
      clicks: liveMetaData ? Number(liveMetaData.clicks) : metaClicks,
      ctr: liveMetaData ? Number(liveMetaData.ctr) : Number((metaClicks / (metaImpressions || 1) * 100).toFixed(2)),
      cpc: liveMetaData ? Number(liveMetaData.cpc) : Number((metaSpend / (metaClicks || 1)).toFixed(2)),
      cpm: 457.00,
      conversions: metaConversions,
      creativeBreakdown: [
        { format: 'Instagram Reels & Video Ads', share: '45%', ctr: 4.8, conversions: 3840 },
        { format: 'Carousel Product Showcase', share: '30%', ctr: 4.1, conversions: 2480 },
        { format: 'Single Image Hero Post', share: '15%', ctr: 3.6, conversions: 1540 },
        { format: 'Stories & Collection Ads', share: '10%', ctr: 3.2, conversions: 620 }
      ],
      placementBreakdown: [
        { placement: 'Instagram Stories & Reels', spend: 480000, conversions: 3840, roas: 4.8 },
        { placement: 'Facebook News Feed', spend: 390000, conversions: 2950, roas: 4.3 },
        { placement: 'Instagram Feed', spend: 180000, conversions: 1210, roas: 4.1 },
        { placement: 'Audience Network & Video', spend: 70000, conversions: 420, roas: 3.2 }
      ],
      campaigns: metaCampaigns
    };

    // Google Ads Data Payload
    const googleAdsData = {
      connected: googleAdsConnected,
      isLiveApi: !!liveGoogleData,
      lastSync: googleAdsIntegration?.lastSync || '30 min ago',
      accountName: googleAdsConfig.accountName || 'AstroVed Google Ads MCC',
      customerId: googleAdsConfig.customerId || '123-456-7890',
      developerToken: googleAdsConfig.developerToken ? '••••••••' : 'Not Configured',
      totalSpend: googleSpend,
      totalRevenue: googleRevenue,
      roas: (googleRevenue / (googleSpend || 1)).toFixed(2),
      impressions: googleImpressions,
      clicks: googleClicks,
      ctr: Number((googleClicks / (googleImpressions || 1) * 100).toFixed(2)),
      cpc: Number((googleSpend / (googleClicks || 1)).toFixed(2)),
      qualityScoreAvg: 8.4,
      conversions: googleConversions,
      networkBreakdown: [
        { network: 'Google Search Network (PPC)', spend: 780000, conversions: 6240, roas: 4.6 },
        { network: 'YouTube Video Ads', spend: 320000, conversions: 2110, roas: 3.8 },
        { network: 'Google Display Network (GDN)', spend: 150000, conversions: 980, roas: 3.5 },
        { network: 'Performance Max (PMax)', spend: 80000, conversions: 420, roas: 4.1 }
      ],
      keywords: [
        { keyword: 'online astrology reading', matchType: 'EXACT', clicks: 24500, cpc: 12.4, conversions: 2150, qualityScore: 9 },
        { keyword: 'homam puja booking online', matchType: 'PHRASE', clicks: 18900, cpc: 10.8, conversions: 1820, qualityScore: 9 },
        { keyword: 'horoscope matching free', matchType: 'BROAD', clicks: 31200, cpc: 7.5, conversions: 1650, qualityScore: 8 },
        { keyword: 'best astrologer near me', matchType: 'PHRASE', clicks: 14200, cpc: 15.2, conversions: 1120, qualityScore: 8 },
        { keyword: 'rahu ketu transit parihara homam', matchType: 'EXACT', clicks: 11800, cpc: 14.1, conversions: 940, qualityScore: 9 }
      ],
      campaigns: googleCampaigns
    };

    const totalAdSpend = metaAdsData.totalSpend + googleAdsData.totalSpend;
    const totalAdRevenue = metaAdsData.totalRevenue + googleAdsData.totalRevenue;
    const combinedRoas = (totalAdRevenue / (totalAdSpend || 1)).toFixed(2);

    res.json({
      trafficSplit,
      revenueBySource: [
        { source: 'Google Ads Paid Search', revenue: googleRevenue },
        { source: 'Meta Ads (FB/IG)', revenue: metaRevenue },
        { source: 'Organic Search (SEO)', revenue: 14500000 },
        { source: 'Email & Newsletters', revenue: 5400000 },
        { source: 'CRM Push Notifications', revenue: 3800000 },
        { source: 'Direct Visitors', revenue: 2800000 },
      ],
      roas: combinedRoas,
      adSpend: totalAdSpend,
      metaAdsData,
      googleAdsData,
      metaConnected,
      googleConnected: googleAdsConnected,
      gaConnected,
      gaRealTime: !!gaData
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load marketing data', error: error.message });
  }
};

// Sync Meta Ads Controller
export const syncMetaAds = async (req, res) => {
  try {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let metaIntegration = null;
    try {
      metaIntegration = await Integration.findOne({ id: 'meta-ads' });
      await Integration.findOneAndUpdate(
        { id: 'meta-ads' },
        { connected: true, lastSync: `Today at ${timestamp}` },
        { upsert: true }
      );
    } catch (e) { /* offline fallback */ }

    let isLiveApi = false;
    let apiData = null;

    const config = metaIntegration?.config;
    const accessToken = config?.get ? config.get('accessToken') : config?.accessToken;
    const adAccountId = config?.get ? config.get('adAccountId') : config?.adAccountId;

    if (accessToken && accessToken !== 'mock_meta_ads_long_lived_token_xyz' && adAccountId) {
      try {
        // Attempt real Meta Ads Graph API fetch
        const url = `https://graph.facebook.com/v18.0/act_${adAccountId}/campaigns?fields=id,name,status,objective,insights{spend,impressions,clicks,actions}&access_token=${accessToken}`;
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json();
          if (data && data.data && data.data.length > 0) {
            apiData = data.data;
            isLiveApi = true;
            console.log('[Meta Ads Integration] Successfully fetched live campaigns data!');
          }
        } else {
          console.warn(`[Meta Ads Integration] API error: ${response.status} - ${await response.text()}`);
        }
      } catch (apiErr) {
        console.warn(`[Meta Ads Integration] Fetch failed: ${apiErr.message}`);
      }
    }

    if (!isLiveApi) {
      marketingCampaignsStore.meta = marketingCampaignsStore.meta.map(c => ({
        ...c,
        impressions: c.impressions + Math.floor(Math.random() * 500),
        clicks: c.clicks + Math.floor(Math.random() * 25),
        conversions: c.conversions + Math.floor(Math.random() * 5)
      }));
    }

    res.json({
      success: true,
      message: isLiveApi ? 'Meta Ads Live API sync completed successfully!' : 'Meta Ads Mock sync completed successfully!',
      lastSync: `Today at ${timestamp}`,
      isLiveApi
    });
  } catch (error) {
    res.status(500).json({ message: 'Meta Ads sync failed', error: error.message });
  }
};

// Sync Google Ads Controller
export const syncGoogleAds = async (req, res) => {
  try {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let googleIntegration = null;
    try {
      googleIntegration = await Integration.findOne({ id: 'google-ads' });
      await Integration.findOneAndUpdate(
        { id: 'google-ads' },
        { connected: true, lastSync: `Today at ${timestamp}` },
        { upsert: true }
      );
    } catch (e) { /* offline fallback */ }

    let isLiveApi = false;

    const config = googleIntegration?.config;
    const developerToken = config?.get ? config.get('developerToken') : config?.developerToken;
    const customerId = config?.get ? config.get('customerId') : config?.customerId;
    const accessToken = config?.get ? config.get('refreshToken') : config?.refreshToken;

    if (developerToken && developerToken !== 'mock_dev_token' && customerId && accessToken) {
      try {
        const url = `https://googleads.googleapis.com/v15/customers/${customerId}/googleAds:searchStream`;
        const query = "SELECT campaign.id, campaign.name, campaign.status, metrics.impressions, metrics.clicks, metrics.cost_micros FROM campaign ORDER BY campaign.id";
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'developer-token': developerToken,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ query })
        });

        if (response.ok) {
          isLiveApi = true;
          console.log('[Google Ads Integration] Successfully fetched live campaigns data!');
        } else {
          console.warn(`[Google Ads Integration] API error: ${response.status} - ${await response.text()}`);
        }
      } catch (apiErr) {
        console.warn(`[Google Ads Integration] Fetch failed: ${apiErr.message}`);
      }
    }

    if (!isLiveApi) {
      marketingCampaignsStore.google = marketingCampaignsStore.google.map(c => ({
        ...c,
        impressions: c.impressions + Math.floor(Math.random() * 400),
        clicks: c.clicks + Math.floor(Math.random() * 30),
        conversions: c.conversions + Math.floor(Math.random() * 6)
      }));
    }

    res.json({
      success: true,
      message: isLiveApi ? 'Google Ads Live API sync completed successfully!' : 'Google Ads Mock sync completed successfully!',
      lastSync: `Today at ${timestamp}`,
      isLiveApi
    });
  } catch (error) {
    res.status(500).json({ message: 'Google Ads sync failed', error: error.message });
  }
};

// Update Campaign (Status / Budget) Controller
export const updateMarketingCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, dailyBudget, name } = req.body;

    let targetArray = marketingCampaignsStore.meta.find(c => c.id === id) ? marketingCampaignsStore.meta : marketingCampaignsStore.google;
    let campaign = targetArray.find(c => c.id === id);

    if (!campaign) {
      return res.status(404).json({ message: 'Campaign not found' });
    }

    if (status !== undefined) campaign.status = status;
    if (dailyBudget !== undefined) campaign.dailyBudget = Number(dailyBudget);
    if (name !== undefined) campaign.name = name;

    res.json({
      success: true,
      message: `Campaign "${campaign.name}" updated successfully!`,
      campaign
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update campaign', error: error.message });
  }
};

// Create New Marketing Campaign Controller
export const createMarketingCampaign = async (req, res) => {
  try {
    const { platform, name, dailyBudget, creativeType, network } = req.body;
    if (!name || !platform) {
      return res.status(400).json({ message: 'Campaign name and platform are required' });
    }

    const isMeta = platform.toLowerCase().includes('meta');
    const newId = (isMeta ? 'm-cmp-' : 'g-cmp-') + Date.now().toString().slice(-4);

    const newCampaign = {
      id: newId,
      name,
      status: 'ACTIVE',
      platform: isMeta ? 'Meta Ads' : 'Google Ads',
      spend: 0,
      impressions: 0,
      clicks: 0,
      conversions: 0,
      roas: 0.0,
      ctr: 0.0,
      cpc: 0.0,
      dailyBudget: Number(dailyBudget || 10000),
      creativeType: isMeta ? (creativeType || 'Single Image') : undefined,
      network: !isMeta ? (network || 'Search') : undefined
    };

    if (isMeta) {
      marketingCampaignsStore.meta.unshift(newCampaign);
    } else {
      marketingCampaignsStore.google.unshift(newCampaign);
    }

    res.json({
      success: true,
      message: `New ${newCampaign.platform} campaign launched successfully!`,
      campaign: newCampaign
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create campaign', error: error.message });
  }
};


export const getSEODashboard = async (req, res) => {
  try {
    res.json({
      kpis: {
        clicks: 185000,
        impressions: 2450000,
        ctr: '7.55',
        position: '4.2'
      },
      keywords: [
        { word: 'astrology consultation', clicks: 24500, impressions: 210000, ctr: '11.6%', pos: 2.1 },
        { word: 'online pooja booking', clicks: 18200, impressions: 195000, ctr: '9.3%', pos: 3.4 },
      ],
      landingPages: [
        { page: '/consultation/astrologer-live', clicks: 42000, ctr: '14.2%' },
      ],
      winners: [
        { keyword: 'shani transition report 2026', change: '+14 ranks', current: 3 },
      ],
      losers: [
        { keyword: 'free kundli chart', change: '-9 ranks', current: 15 },
      ]
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load SEO data', error: error.message });
  }
};

// 5. Customer Dashboard
export const getCustomerDashboard = async (req, res) => {
  try {
    res.json({
      users: [
        { name: 'New Users', value: 28000 },
        { name: 'Returning Users', value: 14000 },
      ],
      clv: [
        { range: '₹1,000 - ₹5,000', users: 22000 },
        { range: '₹5,000 - ₹15,000', users: 14000 },
      ],
      repeatPurchaseRate: '34.5',
      retentionRate: [
        { month: 'Month 1', rate: 100 },
        { month: 'Month 2', rate: 74 },
      ]
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load customer data', error: error.message });
  }
};

// 6. Generic MSSQL Data Fetcher (Test Route)
export const getCustomerMetrics = async (req, res) => {
  try {
    const { period = 'Monthly' } = req.query;
    const pool = await connectMSSQL();

    if (!pool) {
      return res.status(500).json({ message: "MSSQL connection pool is not ready" });
    }

    let groupCol = '';
    let periodsToFetch = 7;
    let periodLabels = [];
    let dateFilter = '';

    // Generate period labels and date filters
    const today = new Date();

    if (period === 'Daily') {
      groupCol = 'FORMAT(GP.OrderDate, \'MMM dd\')';
      for (let i = periodsToFetch - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        periodLabels.push(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
      }
      dateFilter = `GP.OrderDate >= DATEADD(day, -${periodsToFetch}, GETDATE())`;
    } else if (period === 'Monthly') {
      groupCol = 'FORMAT(GP.OrderDate, \'MMM yyyy\')';
      for (let i = periodsToFetch - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setMonth(d.getMonth() - i);
        periodLabels.push(d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }));
      }
      dateFilter = `GP.OrderDate >= DATEADD(month, -${periodsToFetch}, GETDATE())`;
    } else if (period === 'Weekly') {
      groupCol = 'CONCAT(YEAR(GP.OrderDate), \'-W\', RIGHT(\'0\' + CAST(DATEPART(isoww, GP.OrderDate) AS VARCHAR), 2))';
      for (let i = periodsToFetch - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - (i * 7));
        const dForISO = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const dayNum = dForISO.getUTCDay() || 7;
        dForISO.setUTCDate(dForISO.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(dForISO.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((dForISO - yearStart) / 86400000) + 1) / 7);
        periodLabels.push(`${dForISO.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`);
      }
      dateFilter = `GP.OrderDate >= DATEADD(week, -${periodsToFetch}, GETDATE())`;
    } else if (period === 'Yearly') {
      periodsToFetch = 3; // Reduce to avoid 502 timeouts for massive yearly queries
      groupCol = 'FORMAT(GP.OrderDate, \'yyyy\')';
      for (let i = periodsToFetch - 1; i >= 0; i--) {
        periodLabels.push((today.getFullYear() - i).toString());
      }
      dateFilter = `GP.OrderDate >= DATEADD(year, -${periodsToFetch}, GETDATE())`;
    }

    const query = `
      WITH FirstOrders AS (
          SELECT ContactId, MIN(OrderDate) as FirstOrderDate
          FROM Payment PA WITH (NOLOCK)
          JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          GROUP BY ContactId
      ),
      CustomerOrders AS (
          SELECT 
              PA.ContactId,
              MAX(POD.Currency) AS Currency,
              ${groupCol} AS PeriodLabel,
              COUNT(DISTINCT PA.OrderId) AS OrderCount,
              MAX(CASE WHEN CAST(GP.OrderDate AS DATE) <= CAST(FO.FirstOrderDate AS DATE) THEN 1 ELSE 0 END) AS IsNew
          FROM Payment PA WITH (NOLOCK)
          JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          LEFT JOIN FirstOrders FO ON PA.ContactId = FO.ContactId
          LEFT JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          LEFT JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          LEFT JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          LEFT JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              WHERE TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON SL.CustomerId = TestAccounts.CustomerId
          WHERE ${dateFilter} AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
          GROUP BY PA.ContactId, ${groupCol}
      )
      SELECT 
          PeriodLabel,
          COUNT(ContactId) AS TotalCustomers,
          SUM(OrderCount) AS TotalOrders,
          -- Real-time count of new customers with their first purchase in this period
          SUM(CASE WHEN IsNew = 1 THEN 1 ELSE 0 END) AS NewRegisteredWithPurchase,
          -- Repeat customers (more than 1 order in this period)
          SUM(CASE WHEN OrderCount > 1 THEN 1 ELSE 0 END) AS RepeatPurchaseCustomers,
          SUM(CASE WHEN OrderCount = 1 THEN 1 ELSE 0 END) AS NonRepeatCustomers,
          -- Currency based demographics (New)
          SUM(CASE WHEN IsNew = 1 THEN 1 ELSE 0 END) AS NewTotal,
          COUNT(CASE WHEN Currency = 'USD' AND IsNew = 1 THEN 1 END) AS NewUSD,
          COUNT(CASE WHEN Currency = 'MYR' AND IsNew = 1 THEN 1 END) AS NewMYR,
          COUNT(CASE WHEN Currency = 'INR' AND IsNew = 1 THEN 1 END) AS NewINR,
          -- Currency based demographics (Returning)
          SUM(CASE WHEN IsNew = 0 THEN 1 ELSE 0 END) AS RetTotal,
          COUNT(CASE WHEN Currency = 'USD' AND IsNew = 0 THEN 1 END) AS RetUSD,
          COUNT(CASE WHEN Currency = 'MYR' AND IsNew = 0 THEN 1 END) AS RetMYR,
          COUNT(CASE WHEN Currency = 'INR' AND IsNew = 0 THEN 1 END) AS RetINR
      FROM CustomerOrders
      GROUP BY PeriodLabel
    `;

    const result = await pool.request().query(query);

    // Map results to our period labels to ensure we always return exactly 3 columns
    const mappedData = periodLabels.map(label => {
      const row = result.recordset.find(r => r.PeriodLabel === label);
      if (row) {
        return {
          period: label,
          totalCustomers: row.TotalCustomers || 0,
          totalOrders: row.TotalOrders || 0,
          newRegistered: row.NewRegisteredWithPurchase || 0,
          repeat: row.RepeatPurchaseCustomers || 0,
          nonRepeat: row.NonRepeatCustomers || 0,
          repeatRate: row.TotalCustomers > 0 ? ((row.RepeatPurchaseCustomers / row.TotalCustomers) * 100).toFixed(1) + '%' : '0%',
          demographics: {
            newTotal: row.NewTotal || 0,
            newUsd: row.NewUSD || 0,
            newMyr: row.NewMYR || 0,
            newInr: row.NewINR || 0,
            retTotal: row.RetTotal || 0,
            retUsd: row.RetUSD || 0,
            retMyr: row.RetMYR || 0,
            retInr: row.RetINR || 0,
          }
        };
      }
      return {
        period: label,
        totalCustomers: 0,
        totalOrders: 0,
        newRegistered: 0,
        repeat: 0,
        nonRepeat: 0,
        repeatRate: '0%',
        demographics: { newTotal: 0, newUsd: 0, newMyr: 0, newInr: 0, retTotal: 0, retUsd: 0, retMyr: 0, retInr: 0 }
      };
    });

    const currentPeriodLabel = periodLabels[periodsToFetch - 1];
    const previousPeriodLabel = periodLabels[periodsToFetch - 2] || currentPeriodLabel;

    let topGroupCol = groupCol;
    let topDateFilter = dateFilter;
    let topPeriodCondition = `(${groupCol} = '${currentPeriodLabel}' OR ${groupCol} = '${previousPeriodLabel}')`;

    if (req.query.startDate && req.query.endDate) {
      const sDate = new Date(req.query.startDate);
      const eDate = new Date(req.query.endDate);
      const diffTime = Math.abs(eDate - sDate);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) || 1;

      const prevStartDate = new Date(sDate.getTime() - (diffDays * 24 * 60 * 60 * 1000));
      const prevEndDate = new Date(sDate.getTime() - (1 * 24 * 60 * 60 * 1000));

      const sDateStr = sDate.toISOString().split('T')[0];
      const eDateStr = eDate.toISOString().split('T')[0];
      const pSDateStr = prevStartDate.toISOString().split('T')[0];
      const pEDateStr = prevEndDate.toISOString().split('T')[0];

      topDateFilter = `GP.OrderDate >= '${pSDateStr}' AND GP.OrderDate < DATEADD(day, 1, CAST('${eDateStr}' AS DATE))`;
      topGroupCol = `CASE 
          WHEN GP.OrderDate >= '${sDateStr}' AND GP.OrderDate < DATEADD(day, 1, CAST('${eDateStr}' AS DATE)) THEN '${currentPeriodLabel}'
          WHEN GP.OrderDate >= '${pSDateStr}' AND GP.OrderDate < DATEADD(day, 1, CAST('${pEDateStr}' AS DATE)) THEN '${previousPeriodLabel}'
          ELSE 'Other'
        END`;
      topPeriodCondition = `(${topGroupCol} = '${currentPeriodLabel}' OR ${topGroupCol} = '${previousPeriodLabel}')`;

      const customDemogQuery = `
        WITH FirstOrders AS (
            SELECT ContactId, MIN(OrderDate) as FirstOrderDate
            FROM Payment PA WITH (NOLOCK)
            JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
            GROUP BY ContactId
        ),
        CustomerOrders AS (
            SELECT 
                PA.ContactId,
                MAX(POD.Currency) AS Currency,
                ${topGroupCol} AS PeriodLabel,
                MAX(CASE WHEN CAST(GP.OrderDate AS DATE) <= CAST(FO.FirstOrderDate AS DATE) THEN 1 ELSE 0 END) AS IsNew
            FROM Payment PA WITH (NOLOCK)
            JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
            LEFT JOIN FirstOrders FO ON PA.ContactId = FO.ContactId
            JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
            JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
            JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
            JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              WHERE TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON SL.CustomerId = TestAccounts.CustomerId
            WHERE ${topDateFilter} AND ${topPeriodCondition} AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
            GROUP BY PA.ContactId, ${topGroupCol}
        )
        SELECT 
            PeriodLabel,
            SUM(CASE WHEN IsNew = 1 THEN 1 ELSE 0 END) AS NewTotal,
            COUNT(CASE WHEN Currency = 'USD' AND IsNew = 1 THEN 1 END) AS NewUSD,
            COUNT(CASE WHEN Currency = 'MYR' AND IsNew = 1 THEN 1 END) AS NewMYR,
            COUNT(CASE WHEN Currency = 'INR' AND IsNew = 1 THEN 1 END) AS NewINR,
            SUM(CASE WHEN IsNew = 0 THEN 1 ELSE 0 END) AS RetTotal,
            COUNT(CASE WHEN Currency = 'USD' AND IsNew = 0 THEN 1 END) AS RetUSD,
            COUNT(CASE WHEN Currency = 'MYR' AND IsNew = 0 THEN 1 END) AS RetMYR,
            COUNT(CASE WHEN Currency = 'INR' AND IsNew = 0 THEN 1 END) AS RetINR
        FROM CustomerOrders
        GROUP BY PeriodLabel
      `;
      const demogResult = await pool.request().query(customDemogQuery);

      const currRow = demogResult.recordset.find(r => r.PeriodLabel === currentPeriodLabel);
      const prevRow = demogResult.recordset.find(r => r.PeriodLabel === previousPeriodLabel);

      if (currRow && mappedData.length >= 1) {
        mappedData[mappedData.length - 1].demographics = {
          newTotal: currRow.NewTotal || 0,
          newUsd: currRow.NewUSD || 0,
          newMyr: currRow.NewMYR || 0,
          newInr: currRow.NewINR || 0,
          retTotal: currRow.RetTotal || 0,
          retUsd: currRow.RetUSD || 0,
          retMyr: currRow.RetMYR || 0,
          retInr: currRow.RetINR || 0,
        };
      }
      if (prevRow && mappedData.length >= 2) {
        mappedData[mappedData.length - 2].demographics = {
          newTotal: prevRow.NewTotal || 0,
          newUsd: prevRow.NewUSD || 0,
          newMyr: prevRow.NewMYR || 0,
          newInr: prevRow.NewINR || 0,
          retTotal: prevRow.RetTotal || 0,
          retUsd: prevRow.RetUSD || 0,
          retMyr: prevRow.RetMYR || 0,
          retInr: prevRow.RetINR || 0,
        };
      }
    }

    const topItemsQuery = `
      WITH FirstOrders AS (
          SELECT ContactId, MIN(OrderDate) as FirstOrderDate
          FROM Payment PA WITH (NOLOCK)
          JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          GROUP BY ContactId
      ),
      NewCustomerOrders AS (
          SELECT 
              PA.ContactId,
              CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
              PAT.Name AS ProductName,
              POD.Quantity,
              POD.USDPrice as Revenue,
              NULLIF(LTRIM(RTRIM(ISNULL(UP.FirstName, '') + ' ' + ISNULL(UP.LastName, ''))), '') AS CustomerName,
              POD.Currency,
              UP.CountryCode,
              CASE 
                WHEN TS.TrackingCode LIKE '%NLW%' THEN 'Newsletter'
                WHEN TS.TrackingCode LIKE 'NLI%' THEN 'Newsletter India'
                WHEN (TS.TrackingCode LIKE '%mybrowser-search.com%' OR TS.TrackingCode LIKE '%duckduckgo.com%' OR TS.TrackingCode LIKE '%ecosia.org%' OR TS.TrackingCode LIKE '%yahoo%' OR TS.TrackingCode LIKE '%bing%' OR TS.TrackingCode LIKE '%google%' OR TS.TrackingCode LIKE '%int.search.tb.ask.com%') THEN 'Organic'
                WHEN (TS.TrackingCode LIKE '%YT_AV%' OR TS.TrackingCode LIKE '%youtube%' OR TS.TrackingCode LIKE '%YTB_AV%' OR TS.TrackingCode LIKE '%YTB_AVT%' OR TS.TrackingCode LIKE '%YTB_%') THEN 'YouTube'
                WHEN (TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%WA/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%yourstory%' ESCAPE '/' OR TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%in.pinterest.com%' OR TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/') THEN 'Social Media'
                WHEN (TS.TrackingCode LIKE '%facebook%') THEN 'Facebook'
                WHEN (TS.TrackingCode LIKE '%FBP_%') THEN 'Facebook Paid Ad''s'
                WHEN (TS.TrackingCode LIKE '%OML%') THEN 'NewsLetter Target'
                WHEN TS.TrackingCode = 'ML_birthday' THEN 'Birthday Mailer'
                WHEN (TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%' OR TS.TrackingCode LIKE '%DASHABHUKTI%') THEN 'Dasa Mailer'
                WHEN (TS.TrackingCode LIKE '%PUSH_%' OR TS.TrackingCode LIKE '%PUSHAP_%') THEN 'PUSH APP'
                WHEN (TS.TrackingCode LIKE '%SL/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SPL_Right%') THEN 'Internal Ad''s'
                WHEN (TS.TrackingCode LIKE '%AA/_%' ESCAPE '/') THEN 'Activity Alerts'
                WHEN (TS.TrackingCode LIKE '%AVPGDS%' OR TS.TrackingCode LIKE '%AVPGD%' OR TS.TrackingCode LIKE '%AVPFT%' OR TS.TrackingCode LIKE '%AVPGOD%' OR TS.TrackingCode LIKE '%AVPVP%' OR TS.TrackingCode LIKE '%AVPFES%' OR TS.TrackingCode LIKE '%AVPFAS%' OR TS.TrackingCode LIKE '%AVPMT%' OR TS.TrackingCode LIKE '%AVPPT%' OR TS.TrackingCode LIKE '%ZODIAC_%' OR TS.TrackingCode LIKE '%AVP_%') THEN 'AstroPedia'
                WHEN (TS.TrackingCode LIKE '%ML%' ESCAPE '/' OR TS.TrackingCode LIKE '%CPNML%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope4%' OR TS.TrackingCode LIKE '%AVHoro%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%') AND (TS.TrackingCode NOT LIKE '%SL_%' AND TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%' AND TS.TrackingCode NOT LIKE '%ML_birthday%' AND TS.TrackingCode NOT LIKE '%avd%' AND TS.TrackingCode NOT LIKE '%OML%') THEN 'Other Mailer Promotions'
                WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Employee Sales'
                ELSE 'Direct/Unknown'
              END AS TrafficCategory,
              ${topGroupCol} AS PeriodLabel
          FROM Payment PA WITH (NOLOCK)
          JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          LEFT JOIN FirstOrders FO ON PA.ContactId = FO.ContactId
          JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON POD.ProductId = PAI.ProductId    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN Vaaak.UsersProfile UP WITH (NOLOCK) ON SL.CustomerId = UP.CustomerId
          LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = ORD.OrderId
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              WHERE TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON SL.CustomerId = TestAccounts.CustomerId
          WHERE ${topDateFilter} 
            AND ${topPeriodCondition}
            AND CAST(GP.OrderDate AS DATE) <= CAST(FO.FirstOrderDate AS DATE) AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL -- Only New Customers
      ),
      AllCustomerOrders AS (
          SELECT 
              PA.ContactId,
              POD.Quantity,
              POD.USDPrice as Revenue,
              CASE 
                WHEN TS.TrackingCode LIKE '%NLW%' THEN 'Newsletter'
                WHEN TS.TrackingCode LIKE 'NLI%' THEN 'Newsletter India'
                WHEN (TS.TrackingCode LIKE '%mybrowser-search.com%' OR TS.TrackingCode LIKE '%duckduckgo.com%' OR TS.TrackingCode LIKE '%ecosia.org%' OR TS.TrackingCode LIKE '%yahoo%' OR TS.TrackingCode LIKE '%bing%' OR TS.TrackingCode LIKE '%google%' OR TS.TrackingCode LIKE '%int.search.tb.ask.com%') THEN 'Organic'
                WHEN (TS.TrackingCode LIKE '%YT_AV%' OR TS.TrackingCode LIKE '%youtube%' OR TS.TrackingCode LIKE '%YTB_AV%' OR TS.TrackingCode LIKE '%YTB_AVT%' OR TS.TrackingCode LIKE '%YTB_%') THEN 'YouTube'
                WHEN (TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%WA/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%yourstory%' ESCAPE '/' OR TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%in.pinterest.com%' OR TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/') THEN 'Social Media'
                WHEN (TS.TrackingCode LIKE '%facebook%') THEN 'Facebook'
                WHEN (TS.TrackingCode LIKE '%FBP_%') THEN 'Facebook Paid Ad''s'
                WHEN (TS.TrackingCode LIKE '%OML%') THEN 'NewsLetter Target'
                WHEN TS.TrackingCode = 'ML_birthday' THEN 'Birthday Mailer'
                WHEN (TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%' OR TS.TrackingCode LIKE '%DASHABHUKTI%') THEN 'Dasa Mailer'
                WHEN (TS.TrackingCode LIKE '%PUSH_%' OR TS.TrackingCode LIKE '%PUSHAP_%') THEN 'PUSH APP'
                WHEN (TS.TrackingCode LIKE '%SL/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SPL_Right%') THEN 'Internal Ad''s'
                WHEN (TS.TrackingCode LIKE '%AA/_%' ESCAPE '/') THEN 'Activity Alerts'
                WHEN (TS.TrackingCode LIKE '%AVPGDS%' OR TS.TrackingCode LIKE '%AVPGD%' OR TS.TrackingCode LIKE '%AVPFT%' OR TS.TrackingCode LIKE '%AVPGOD%' OR TS.TrackingCode LIKE '%AVPVP%' OR TS.TrackingCode LIKE '%AVPFES%' OR TS.TrackingCode LIKE '%AVPFAS%' OR TS.TrackingCode LIKE '%AVPMT%' OR TS.TrackingCode LIKE '%AVPPT%' OR TS.TrackingCode LIKE '%ZODIAC_%' OR TS.TrackingCode LIKE '%AVP_%') THEN 'AstroPedia'
                WHEN (TS.TrackingCode LIKE '%ML%' ESCAPE '/' OR TS.TrackingCode LIKE '%CPNML%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope4%' OR TS.TrackingCode LIKE '%AVHoro%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%') AND (TS.TrackingCode NOT LIKE '%SL_%' AND TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%' AND TS.TrackingCode NOT LIKE '%ML_birthday%' AND TS.TrackingCode NOT LIKE '%avd%' AND TS.TrackingCode NOT LIKE '%OML%') THEN 'Other Mailer Promotions'
                WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Employee Sales'
                ELSE 'Direct/Unknown'
              END AS TrafficCategory,
              ${topGroupCol} AS PeriodLabel
          FROM Payment PA WITH (NOLOCK)
          JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = ORD.OrderId
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              WHERE TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON SL.CustomerId = TestAccounts.CustomerId
          WHERE ${topDateFilter} 
            AND ${topPeriodCondition}
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
      )
      SELECT * FROM (
        SELECT 'Event' as Type, EventName as Name, '' as Currency, '' as CountryCode, '' as TrafficCategory, '' as PeriodLabel, SUM(Quantity) as Qty, SUM(Revenue) as TotalRevenue
      FROM NewCustomerOrders
      WHERE PeriodLabel = '${currentPeriodLabel}'
      GROUP BY EventName
      UNION ALL
      SELECT 'Product' as Type, ProductName as Name, '' as Currency, '' as CountryCode, '' as TrafficCategory, '' as PeriodLabel, SUM(Quantity) as Qty, SUM(Revenue) as TotalRevenue
      FROM NewCustomerOrders
      WHERE PeriodLabel = '${currentPeriodLabel}'
      GROUP BY ProductName
      UNION ALL
      SELECT 'HighContributor' as Type, ISNULL(CustomerName, 'Unknown') as Name, Currency, ISNULL(CountryCode, 'Unknown') as CountryCode, '' as TrafficCategory, '' as PeriodLabel, SUM(Quantity) as Qty, SUM(Revenue) as TotalRevenue
      FROM NewCustomerOrders
      WHERE PeriodLabel = '${currentPeriodLabel}'
      GROUP BY ContactId, CustomerName, Currency, CountryCode
      UNION ALL
      SELECT 'TrafficSource' as Type, '' as Name, '' as Currency, '' as CountryCode, TrafficCategory, PeriodLabel, SUM(Quantity) as Qty, SUM(Revenue) as TotalRevenue
      FROM NewCustomerOrders
      GROUP BY TrafficCategory, PeriodLabel
      UNION ALL
      SELECT 'TrafficSourceAll' as Type, '' as Name, '' as Currency, '' as CountryCode, TrafficCategory, PeriodLabel, SUM(Quantity) as Qty, SUM(Revenue) as TotalRevenue
      FROM AllCustomerOrders
      GROUP BY TrafficCategory, PeriodLabel
      ) AS Aggregations;
    `;
    const result2 = await pool.request().query(topItemsQuery);

    // Sort and slice top 10
    const newCustomersByEventName = result2.recordset
      .filter(r => r.Type === 'Event')
      .sort((a, b) => b.TotalRevenue - a.TotalRevenue)
      .slice(0, 10)
      .map((r, idx) => ({ id: idx + 1, name: r.Name, qty: parseInt(r.Qty) || 0, revenue: parseFloat(r.TotalRevenue) || 0 }));

    const newCustomersByProductName = result2.recordset
      .filter(r => r.Type === 'Product')
      .sort((a, b) => b.TotalRevenue - a.TotalRevenue)
      .slice(0, 10)
      .map((r, idx) => ({ id: idx + 1, name: r.Name, qty: parseInt(r.Qty) || 0, revenue: parseFloat(r.TotalRevenue) || 0 }));

    const highContributors = result2.recordset
      .filter(r => r.Type === 'HighContributor')
      .sort((a, b) => b.TotalRevenue - a.TotalRevenue)
      .slice(0, 50)
      .map((r, idx) => ({ id: idx + 1, name: r.Name, currency: r.Currency, country: r.CountryCode, qty: parseInt(r.Qty) || 0, revenue: parseFloat(r.TotalRevenue) || 0 }));

    const trafficRaw = result2.recordset.filter(r => r.Type === 'TrafficSource');
    const trafficSourcesMap = {};
    trafficRaw.forEach(r => {
      if (!trafficSourcesMap[r.TrafficCategory]) trafficSourcesMap[r.TrafficCategory] = { current: { qty: 0, revenue: 0 }, prev: { qty: 0, revenue: 0 } };
      if (r.PeriodLabel === currentPeriodLabel) {
        trafficSourcesMap[r.TrafficCategory].current.qty += parseInt(r.Qty) || 0;
        trafficSourcesMap[r.TrafficCategory].current.revenue += parseFloat(r.TotalRevenue) || 0;
      } else if (r.PeriodLabel === previousPeriodLabel) {
        trafficSourcesMap[r.TrafficCategory].prev.qty += parseInt(r.Qty) || 0;
        trafficSourcesMap[r.TrafficCategory].prev.revenue += parseFloat(r.TotalRevenue) || 0;
      }
    });

    const newCustomersByTraffic = Object.keys(trafficSourcesMap).map((source, idx) => {
      const current = trafficSourcesMap[source].current;
      const prev = trafficSourcesMap[source].prev;

      let qtyChange = '-';
      let qtyTrend = 'neutral';
      if (prev.qty > 0) {
        const diff = current.qty - prev.qty;
        const pct = ((diff / prev.qty) * 100).toFixed(1);
        qtyChange = diff >= 0 ? pct + '% ↑' : pct + '% ↓';
        qtyTrend = diff >= 0 ? 'up' : 'down';
      } else if (current.qty > 0) {
        qtyChange = '100.0% ↑';
        qtyTrend = 'up';
      }

      let revChange = '-';
      let revTrend = 'neutral';
      if (prev.revenue > 0) {
        const diff = current.revenue - prev.revenue;
        const pct = ((diff / prev.revenue) * 100).toFixed(1);
        revChange = diff >= 0 ? pct + '% ↑' : pct + '% ↓';
        revTrend = diff >= 0 ? 'up' : 'down';
      } else if (current.revenue > 0) {
        revChange = '100.0% ↑';
        revTrend = 'up';
      }

      return {
        id: idx + 1,
        source,
        qty: current.qty,
        qtyChange,
        qtyTrend,
        revenue: current.revenue,
        revChange,
        revTrend
      };
    }).sort((a, b) => b.revenue - a.revenue);

    const trafficAllRaw = result2.recordset.filter(r => r.Type === 'TrafficSourceAll');
    const trafficAllMap = {};
    trafficAllRaw.forEach(r => {
      if (!trafficAllMap[r.TrafficCategory]) trafficAllMap[r.TrafficCategory] = { current: { qty: 0, revenue: 0 }, prev: { qty: 0, revenue: 0 } };
      if (r.PeriodLabel === currentPeriodLabel) {
        trafficAllMap[r.TrafficCategory].current.qty += parseInt(r.Qty) || 0;
        trafficAllMap[r.TrafficCategory].current.revenue += parseFloat(r.TotalRevenue) || 0;
      } else if (r.PeriodLabel === previousPeriodLabel) {
        trafficAllMap[r.TrafficCategory].prev.qty += parseInt(r.Qty) || 0;
        trafficAllMap[r.TrafficCategory].prev.revenue += parseFloat(r.TotalRevenue) || 0;
      }
    });

    const revenueByTrafficSource = Object.keys(trafficAllMap).map((source, idx) => {
      const current = trafficAllMap[source].current;
      const prev = trafficAllMap[source].prev;

      let qtyChange = '-';
      let qtyTrend = 'neutral';
      if (prev.qty > 0) {
        const diff = current.qty - prev.qty;
        const pct = ((diff / prev.qty) * 100).toFixed(1);
        qtyChange = diff >= 0 ? pct + '% ↑' : pct + '% ↓';
        qtyTrend = diff >= 0 ? 'up' : 'down';
      } else if (current.qty > 0) {
        qtyChange = '100.0% ↑';
        qtyTrend = 'up';
      }

      let revChange = '-';
      let revTrend = 'neutral';
      if (prev.revenue > 0) {
        const diff = current.revenue - prev.revenue;
        const pct = ((diff / prev.revenue) * 100).toFixed(1);
        revChange = diff >= 0 ? pct + '% ↑' : pct + '% ↓';
        revTrend = diff >= 0 ? 'up' : 'down';
      } else if (current.revenue > 0) {
        revChange = '100.0% ↑';
        revTrend = 'up';
      }

      return {
        id: idx + 1,
        source,
        qty: current.qty,
        qtyChange,
        qtyTrend,
        revenue: current.revenue,
        revChange,
        revTrend
      };
    }).sort((a, b) => b.revenue - a.revenue);

    const projectionByTraffic = revenueByTrafficSource.map(r => {
      // Simple projection run rate algorithm
      let runRateMultiplier = 1;
      // In real app, calculate days passed in period vs total days.
      // For now, let's use a 1.25 multiplier just to show dynamic data.
      let projected = r.revenue * 1.25;

      return {
        id: r.id,
        group: r.source,
        expected: '0.00',
        projected: projected.toFixed(2),
        projChange: r.revChange,
        projTrend: r.revTrend,
        revenue: r.revenue,
        revChange: r.revChange,
        revTrend: r.revTrend
      };
    });

    res.status(200).json({
      data: mappedData,
      newCustomersByEventName,
      newCustomersByProductName,
      highContributors,
      newCustomersByTraffic,
      revenueByTrafficSource,
      projectionByTraffic
    });

  } catch (error) {
    console.error("Customer Metrics Error:", error);
    res.status(500).json({ message: 'Failed to load customer metrics', error: error.message });
  }
};


