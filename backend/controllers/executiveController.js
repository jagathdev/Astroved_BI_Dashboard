import Integration from '../models/Integration.js';
import { connectMSSQL } from '../config/mssql.js';
import { getExecutiveDashboardQuery, getExecutiveCancelRefundQuery, getExecutiveAdvancedQuery } from '../queries/executive.sql.js';

const dashboardCache = new Map();
const CACHE_DURATION = 20 * 60 * 1000;


async function fetchGA4Data(propertyId, apiSecret, accessToken) {
  // If no token, empty token, or mock placeholder token is supplied, return null to smoothly trigger local fallback reporting
  if (!accessToken || accessToken === 'mock_token' || accessToken.trim() === '') {
    return null;
  }

  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`;

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${accessToken}`
  };

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
      metrics: [
        { name: 'activeUsers' },
        { name: 'screenPageViews' },
        { name: 'sessions' },
        { name: 'bounceRate' }
      ],
      dimensions: [
        { name: 'sessionDefaultChannelGroup' }
      ]
    })
  });

  if (response.ok) {
    const data = await response.json();
    console.log('[GA4 Integration] Successfully fetched live GA4 report data!');
    return data;
  } else {
    const errorText = await response.text();
    let parsedMessage = '';
    try {
      const parsed = JSON.parse(errorText);
      parsedMessage = parsed.error?.message || errorText;
    } catch {
      parsedMessage = errorText;
    }
    throw new Error(`Google API status ${response.status}: ${parsedMessage}`);
  }
}

async function sendMeasurementProtocolEvent(measurementId, apiSecret, eventName, params = {}) {
  try {
    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${measurementId}&api_secret=${apiSecret}`;
    const payload = {
      client_id: 'astroved_bi_server_client_' + Math.floor(Math.random() * 1000000),
      events: [
        {
          name: eventName,
          params: {
            engagement_time_msec: '100',
            session_id: '123456789',
            ...params
          }
        }
      ]
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (response.ok) {
      console.log(`[GA4 Measurement Protocol] Successfully logged live event "${eventName}" to Google Analytics!`);
    } else {
      console.warn(`[GA4 Measurement Protocol] Failed to log event. Status: ${response.status}`);
    }
  } catch (err) {
    console.warn(`[GA4 Measurement Protocol] Error during dispatch: ${err.message}`);
  }
}

export const getExecutiveDashboard = async (req, res) => {
  console.log('[Dashboard] Fetching Executive Dashboard Data...');
  const { startDate, endDate, refresh } = req.query;

  if (refresh === 'true') {
    console.log('[Dashboard] Refresh requested. Clearing in-memory cache...');
    dashboardCache.clear();
  }

  const cacheKey = `executive_${startDate || 'default'}_${endDate || 'default'}`;
  const cachedData = dashboardCache.get(cacheKey);
  if (cachedData && (Date.now() - cachedData.timestamp < CACHE_DURATION)) {
    console.log('[Dashboard] Returning cached Executive Dashboard data');
    return res.status(200).json(cachedData.data);
  }

  try {
    // Load Google Analytics configuration from DB (safe offline check)
    let gaIntegration = null;
    try {
      gaIntegration = await Integration.findOne({ id: 'google-analytics' });
    } catch (dbErr) {
      console.warn('[Dashboard Controller] Database lookup skipped (Offline Mode):', dbErr.message);
    }
    let gaData = null;

    const measurementId = process.env.GA_MEASUREMENT_ID || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('measurementId') : gaIntegration.config.measurementId) : '');
    const apiSecret = process.env.GA_API_SECRET || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('apiSecret') : gaIntegration.config.apiSecret) : '');
    const propertyId = process.env.GA_PROPERTY_ID || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('propertyId') : gaIntegration.config.propertyId) : '');
    const accessToken = process.env.GA_ACCESS_TOKEN || (gaIntegration && gaIntegration.config ? (gaIntegration.config.get ? gaIntegration.config.get('accessToken') : gaIntegration.config.accessToken) : '');
    const gaConnected = !!(process.env.GA_PROPERTY_ID || (gaIntegration && gaIntegration.connected));

    // 1. Send live event tracking to user's real GA4 property via Measurement Protocol
    if (measurementId && apiSecret) {
      sendMeasurementProtocolEvent(measurementId, apiSecret, 'page_view', {
        page_title: 'Executive Dashboard View',
        page_location: 'http://localhost:5000/api/dashboard/executive'
      });
    }

    // 2. Fetch live data stream reports
    if (propertyId) {
      gaData = await fetchGA4Data(propertyId, apiSecret, accessToken);
    }

    // SQL Server Real-Time KPI Data Fetching
    let mssqlKpiData = null;
    let mssqlTrendDay = [];
    let mssqlTrendWeek = [];
    let mssqlTrendMonth = [];
    let mssqlTrendYear = [];
    let mssqlTrendWeekPrev = [];
    let mssqlTrendMonthPrev = [];
    let mssqlTrendYearPrev = [];
    let mssqlRefundsDay = [];
    let mssqlRefundsWeek = [];
    let mssqlRefundsMonth = [];
    let mssqlRefundsYear = [];
    let mssqlCancellationsDay = [];
    let mssqlCancellationsWeek = [];
    let mssqlCancellationsMonth = [];
    let mssqlCancellationsYear = [];

    let mssqlTopProductsDay = [];
    let mssqlTopProductsWeek = [];
    let mssqlTopProductsMonth = [];
    let mssqlTopProductsYear = [];
    let mssqlRecentOrdersDay = [];
    let mssqlRecentOrdersWeek = [];
    let mssqlRecentOrdersMonth = [];
    let mssqlRecentOrdersYear = [];
    let mssqlCategoriesDay = [];
    let mssqlCategoriesWeek = [];
    let mssqlCategoriesMonth = [];
    let mssqlCategoriesYear = [];
    let mssqlChannelsDay = [];
    let mssqlChannelsWeek = [];
    let mssqlChannelsMonth = [];
    let mssqlChannelsYear = [];
    try {
      const pool = await connectMSSQL();
      const request = pool ? pool.request() : null;
      if (startDate && request) request.input('p_startDate', startDate);
      if (endDate && request) request.input('p_endDate', endDate);
      if (pool && request) {
        const result = await request.query(getExecutiveDashboardQuery(startDate, endDate));
        mssqlKpiData = result.recordsets[0] ? result.recordsets[0][0] : null;
        mssqlTrendWeek = result.recordsets[1] || [];
        mssqlTrendMonth = result.recordsets[2] || [];
        mssqlTrendYear = result.recordsets[3] || [];
        mssqlTrendWeekPrev = result.recordsets[4] || [];
        mssqlTrendMonthPrev = result.recordsets[5] || [];
        mssqlTrendYearPrev = result.recordsets[6] || [];

        if (mssqlKpiData) {
          mssqlTrendDay = [{ date: 'Today', revenue: mssqlKpiData.dailyRevenue || 0, orders: mssqlKpiData.dailyOrders || 0 }];
        }

        // 1.5 Fetch Cancellations & Refunds
        const cancelReq = pool.request();
        if (startDate) cancelReq.input('p_startDate', startDate);
        if (endDate) cancelReq.input('p_endDate', endDate);
        const cancelResult = await cancelReq.query(getExecutiveCancelRefundQuery(startDate, endDate));

        mssqlCancellationsDay = cancelResult.recordsets[0] || [];
        mssqlCancellationsWeek = cancelResult.recordsets[1] || [];
        mssqlCancellationsMonth = cancelResult.recordsets[2] || [];
        mssqlCancellationsYear = cancelResult.recordsets[3] || [];

        mssqlRefundsDay = cancelResult.recordsets[4] || [];
        mssqlRefundsWeek = cancelResult.recordsets[5] || [];
        mssqlRefundsMonth = cancelResult.recordsets[6] || [];
        mssqlRefundsYear = cancelResult.recordsets[7] || [];


        // 2. Fetch Top Selling Products & Recent Orders
        const advancedReq = pool.request();
        if (startDate) advancedReq.input('p_startDate', startDate);
        if (endDate) advancedReq.input('p_endDate', endDate);
        const advancedResult = await advancedReq.query(getExecutiveAdvancedQuery(startDate, endDate));

        mssqlTopProductsWeek = advancedResult.recordsets[0].map((row, index) => ({ id: index + 1, name: row.name, revenue: row.revenue, orders: row.orders }));
        mssqlTopProductsMonth = advancedResult.recordsets[1].map((row, index) => ({ id: index + 1, name: row.name, revenue: row.revenue, orders: row.orders }));
        mssqlTopProductsYear = advancedResult.recordsets[2].map((row, index) => ({ id: index + 1, name: row.name, revenue: row.revenue, orders: row.orders }));
        mssqlTopProductsDay = (advancedResult.recordsets[9] || []).map((row, index) => ({ id: index + 1, name: row.name, revenue: row.revenue, orders: row.orders }));

        // Format recent orders
        const formatRecentOrders = (rows) => {
          return rows.map(row => {
            // Calculate "time ago" string
            const orderDate = new Date(row.time);
            const now = new Date();
            const diffMs = now - orderDate;
            const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
            const diffDays = Math.floor(diffHrs / 24);
            let timeStr = `${diffHrs} hr ago`;
            if (diffHrs < 1) timeStr = 'Just now';
            else if (diffDays >= 1) timeStr = `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

            return {
              id: '#' + row.id,
              customerId: row.customerId || 'Unknown',
              customer: row.customer || 'Guest',
              amount: row.amount,
              status: row.status || 'New',
              time: timeStr
            };
          });
        };

        mssqlRecentOrdersWeek = formatRecentOrders(result.recordsets[7] || []);
        mssqlRecentOrdersMonth = formatRecentOrders(result.recordsets[8] || []);
        mssqlRecentOrdersYear = formatRecentOrders(result.recordsets[9] || []);
        mssqlRecentOrdersDay = formatRecentOrders(result.recordsets[10] || []);

        const formatDonutData = (rows) => {
          if (!rows || rows.length === 0) return [];
          const total = rows.reduce((sum, r) => sum + (r.raw || 0), 0);
          return rows.map(r => ({
            name: r.name,
            raw: r.raw || 0,
            value: total > 0 ? Number(((r.raw / total) * 100).toFixed(1)) : 0
          }));
        };

        mssqlCategoriesWeek = formatDonutData(advancedResult.recordsets[3]);
        mssqlCategoriesMonth = formatDonutData(advancedResult.recordsets[4]);
        mssqlCategoriesYear = formatDonutData(advancedResult.recordsets[5]);
        mssqlCategoriesDay = formatDonutData(advancedResult.recordsets[10]);

        mssqlChannelsWeek = formatDonutData(advancedResult.recordsets[6]);
        mssqlChannelsMonth = formatDonutData(advancedResult.recordsets[7]);
        mssqlChannelsYear = formatDonutData(advancedResult.recordsets[8]);
        mssqlChannelsDay = formatDonutData(advancedResult.recordsets[11]);
      }
    } catch (sqlErr) {
      console.error("[Dashboard] MSSQL KPI Query Failed:", sqlErr.message);
      return res.status(502).json({ error: "SQL_ERROR: " + sqlErr.message });
    }

    // 3. Fallback / Format OutputDefault executive metrics (matching front-end requirements)
    // Merge real SQL data if available, otherwise fallback to 0s to show it's live

    // Helper to calculate percentage change
    const calcChange = (current, previous) => {
      if (previous === 0) return current > 0 ? 100 : 0;
      return Number((((current - previous) / previous) * 100).toFixed(1));
    };

    const _targetRevenue = 425000000;

    const kpi = {
      dailyRevenue: {
        current: mssqlKpiData?.dailyRevenue || 0,
        compChange: calcChange(mssqlKpiData?.dailyRevenue || 0, mssqlKpiData?.yesterdayRevenue || 0)
      },
      mtdRevenue: {
        current: mssqlKpiData?.mtdRevenue || 0,
        compChange: calcChange(mssqlKpiData?.mtdRevenue || 0, mssqlKpiData?.lastMtdRevenue || 0)
      },
      ytdRevenue: {
        current: mssqlKpiData?.ytdRevenue || 0,
        compChange: calcChange(mssqlKpiData?.ytdRevenue || 0, mssqlKpiData?.lastYtdRevenue || 0)
      },
      orders: {
        current: mssqlKpiData?.dailyOrders || 0,
        compChange: calcChange(mssqlKpiData?.dailyOrders || 0, mssqlKpiData?.yesterdayOrders || 0)
      },
      customers: {
        current: mssqlKpiData?.dailyCustomers || 0,
        compChange: calcChange(mssqlKpiData?.dailyCustomers || 0, mssqlKpiData?.yesterdayCustomers || 0)
      },
      aov: {
        current: (mssqlKpiData?.dailyOrders || 0) > 0 ? (mssqlKpiData?.dailyRevenue || 0) / mssqlKpiData?.dailyOrders : 0,
        compChange: calcChange(
          (mssqlKpiData?.dailyOrders || 0) > 0 ? (mssqlKpiData?.dailyRevenue || 0) / mssqlKpiData?.dailyOrders : 0,
          (mssqlKpiData?.yesterdayOrders || 0) > 0 ? (mssqlKpiData?.yesterdayRevenue || 0) / mssqlKpiData?.yesterdayOrders : 0
        )
      },
      arpu: {
        current: (mssqlKpiData?.mtdCustomers || 0) > 0 ? (mssqlKpiData?.mtdRevenue || 0) / mssqlKpiData?.mtdCustomers : 0,
        compChange: calcChange(
          (mssqlKpiData?.mtdCustomers || 0) > 0 ? (mssqlKpiData?.mtdRevenue || 0) / mssqlKpiData?.mtdCustomers : 0,
          (mssqlKpiData?.lastMtdCustomers || 0) > 0 ? (mssqlKpiData?.lastMtdRevenue || 0) / mssqlKpiData?.lastMtdCustomers : 0
        )
      },
      yoyGrowth: {
        current: (mssqlKpiData?.lastYtdRevenue || 0) > 0 ? (((mssqlKpiData?.ytdRevenue || 0) - (mssqlKpiData?.lastYtdRevenue || 0)) / (mssqlKpiData?.lastYtdRevenue || 0)) * 100 : 0,
        compChange: 0
      },
      forecast: { current: (mssqlKpiData?.mtdRevenue || 0) * 1.5, compChange: 5.0 } // Basic forecast formula
    };

    let traffic = {
      metrics: {
        organic: { count: 0, change: 0 },
        paid: { count: 0, change: 0 },
        total: { count: 0, change: 0 },
        bounce: { count: 0, change: 0 }
      },
      trend: []
    };

    // If we successfully fetched real GA4 reporting data, overwrite traffic statistics dynamically
    if (gaData && gaData.rows) {
      let totalUsers = 0;
      let _totalViews = 0;
      let _totalSessions = 0;
      let totalBounce = 0;
      let rowCount = 0;

      gaData.rows.forEach(row => {
        // gaData structure: row.metricValues[0] = activeUsers, [1] = screenPageViews, etc.
        const users = Number(row.metricValues[0]?.value || 0);
        const views = Number(row.metricValues[1]?.value || 0);
        const sessions = Number(row.metricValues[2]?.value || 0);
        const bounce = Number(row.metricValues[3]?.value || 0);

        totalUsers += users;
        totalViews += views;
        totalSessions += sessions;
        totalBounce += bounce;
        rowCount++;
      });

      const avgBounce = rowCount > 0 ? (totalBounce / rowCount) * 100 : 32.6;

      traffic.metrics.total.count = totalUsers || 0;
      traffic.metrics.bounce.count = Number(avgBounce.toFixed(1)) || 0;
    }

    const categories = mssqlCategoriesDay;
    const channels = mssqlChannelsDay;
    const _topProducts = mssqlTopProductsDay;
    const _recentOrders = [];
    const targetComparison = [];
    const buildTrafficObj = (_trendArray, _baseChange) => {
      // With fake data removed, we no longer multiply orders by 42.
      // Traffic should come strictly from Google Analytics
      return { trend: [], metrics: { organic: { count: 0, change: 0 }, paid: { count: 0, change: 0 }, total: { count: 0, change: 0 }, bounce: { count: 0, change: 0 } } };
    };

    const trafficDay = buildTrafficObj(mssqlTrendDay, 5);
    const trafficWeek = buildTrafficObj(mssqlTrendWeek, 12);
    const trafficMonth = buildTrafficObj(mssqlTrendMonth, 8);
    const trafficYear = buildTrafficObj(mssqlTrendYear, 15);

    const responseData = {
      kpi,
      revenueTrendDay: mssqlTrendDay,
      revenueTrendWeek: mssqlTrendWeek,
      revenueTrendMonth: mssqlTrendMonth,
      revenueTrendYear: mssqlTrendYear,
      revenueTrend: [],
      categories,
      channels,
      trendWeekPrev: mssqlTrendWeekPrev,
      trendMonthPrev: mssqlTrendMonthPrev,
      trendYearPrev: mssqlTrendYearPrev,
      refundsDay: mssqlRefundsDay,
      refundsWeek: mssqlRefundsWeek,
      refundsMonth: mssqlRefundsMonth,
      refundsYear: mssqlRefundsYear,
      cancellationsDay: mssqlCancellationsDay,
      cancellationsWeek: mssqlCancellationsWeek,
      cancellationsMonth: mssqlCancellationsMonth,
      cancellationsYear: mssqlCancellationsYear,
      topProductsDay: mssqlTopProductsDay,
      topProductsWeek: mssqlTopProductsWeek,
      topProductsMonth: mssqlTopProductsMonth,
      topProductsYear: mssqlTopProductsYear,
      recentOrdersDay: mssqlRecentOrdersDay,
      recentOrdersWeek: mssqlRecentOrdersWeek,
      recentOrdersMonth: mssqlRecentOrdersMonth,
      recentOrdersYear: mssqlRecentOrdersYear,
      categoriesDay: mssqlCategoriesDay,
      categoriesWeek: mssqlCategoriesWeek,
      categoriesMonth: mssqlCategoriesMonth,
      categoriesYear: mssqlCategoriesYear,
      channelsDay: mssqlChannelsDay,
      channelsWeek: mssqlChannelsWeek,
      channelsMonth: mssqlChannelsMonth,
      channelsYear: mssqlChannelsYear,
      topProducts: [],
      recentOrders: [],
      targetComparison,
      traffic,
      trafficDay,
      trafficWeek,
      trafficMonth,
      trafficYear,
      gaConnected,
      gaRealTime: !!gaData
    };

    dashboardCache.set(cacheKey, { timestamp: Date.now(), data: responseData });
    res.status(200).json(responseData);
  } catch (error) {
    res.status(500).json({ message: 'Failed to load executive data', error: error.message });
  }
};