import Integration from '../models/Integration.js';
import KPI from '../models/KPI.js';
import TargetMetric from '../models/TargetMetric.js';
import { connectMSSQL } from '../config/mssql.js';
import { getExecutiveDashboardQuery } from '../queries/executive.sql.js';
import { getDashboardQuery_1, getDashboardQuery_2, getDashboardQuery_3 } from '../queries/dashboardQueries.sql.js';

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
    } catch (e) {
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
        const cancelResult = await cancelReq.query(`
          DECLARE @today DATE = ${endDate ? 'CAST(@p_endDate AS DATE)' : 'CAST(GETDATE() AS DATE)'};
          DECLARE @startDate DATE = ${startDate ? 'CAST(@p_startDate AS DATE)' : 'NULL'};
          DECLARE @thisMonth INT = MONTH(@today);
          DECLARE @thisYear INT = YEAR(@today);

          -- Cancellations Temp
          SELECT 
              CAST(GP.OrderDate AS DATE) as OrderDate,
              PA.Amount as NetRevenue
          INTO #TempCancellations
          FROM Payment PA WITH (NOLOCK)
          INNER JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
          INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
          WHERE ORD.OrderStatusId = 6 AND SL.ShopId = 1
            AND GP.OrderDate >= ISNULL(@startDate, DATEADD(year, -1, DATEFROMPARTS(@thisYear, 1, 1)))
            AND CAST(GP.OrderDate AS DATE) <= @today;

          -- Refunds Temp
          SELECT 
              CAST(GP.OrderDate AS DATE) as OrderDate,
              PA.Amount as NetRevenue
          INTO #TempRefunds
          FROM Payment PA WITH (NOLOCK)
          INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
          WHERE PA.TypeId = 19 AND SL.ShopId = 1
            AND GP.OrderDate >= ISNULL(@startDate, DATEADD(year, -1, DATEFROMPARTS(@thisYear, 1, 1)))
            AND CAST(GP.OrderDate AS DATE) <= @today;

          -- 0. Cancellations Day
          SELECT CONVERT(varchar, OrderDate, 107) AS date, SUM(NetRevenue) AS revenue FROM #TempCancellations WHERE OrderDate = @today GROUP BY OrderDate;
          -- 1. Cancellations Week
          SELECT CONVERT(varchar, OrderDate, 107) AS date, SUM(NetRevenue) AS revenue FROM #TempCancellations WHERE OrderDate >= DATEADD(day, -6, @today) GROUP BY OrderDate ORDER BY OrderDate;
          -- 2. Cancellations Month
          SELECT CONVERT(varchar, OrderDate, 107) AS date, SUM(NetRevenue) AS revenue FROM #TempCancellations WHERE MONTH(OrderDate) = @thisMonth AND YEAR(OrderDate) = @thisYear GROUP BY OrderDate ORDER BY OrderDate;
          -- 3. Cancellations Year
          SELECT DATENAME(month, OrderDate) + ' ' + CAST(YEAR(OrderDate) AS VARCHAR) AS date, SUM(NetRevenue) AS revenue FROM #TempCancellations WHERE YEAR(OrderDate) = @thisYear GROUP BY DATENAME(month, OrderDate), MONTH(OrderDate), YEAR(OrderDate) ORDER BY YEAR(OrderDate), MONTH(OrderDate);

          -- 4. Refunds Day
          SELECT CONVERT(varchar, OrderDate, 107) AS date, SUM(NetRevenue) AS revenue FROM #TempRefunds WHERE OrderDate = @today GROUP BY OrderDate;
          -- 5. Refunds Week
          SELECT CONVERT(varchar, OrderDate, 107) AS date, SUM(NetRevenue) AS revenue FROM #TempRefunds WHERE OrderDate >= DATEADD(day, -6, @today) GROUP BY OrderDate ORDER BY OrderDate;
          -- 6. Refunds Month
          SELECT CONVERT(varchar, OrderDate, 107) AS date, SUM(NetRevenue) AS revenue FROM #TempRefunds WHERE MONTH(OrderDate) = @thisMonth AND YEAR(OrderDate) = @thisYear GROUP BY OrderDate ORDER BY OrderDate;
          -- 7. Refunds Year
          SELECT DATENAME(month, OrderDate) + ' ' + CAST(YEAR(OrderDate) AS VARCHAR) AS date, SUM(NetRevenue) AS revenue FROM #TempRefunds WHERE YEAR(OrderDate) = @thisYear GROUP BY DATENAME(month, OrderDate), MONTH(OrderDate), YEAR(OrderDate) ORDER BY YEAR(OrderDate), MONTH(OrderDate);
        `);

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
        const advancedResult = await advancedReq.query(`
          DECLARE @today DATE = ${endDate ? 'CAST(@p_endDate AS DATE)' : 'CAST(GETDATE() AS DATE)'};
          DECLARE @startDate DATE = ${startDate ? 'CAST(@p_startDate AS DATE)' : 'NULL'};
          DECLARE @thisMonth INT = MONTH(@today);
          DECLARE @thisYear INT = YEAR(@today);



          

          -- 0. Top Products (Week)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ProductName as name, SUM(NetRevenue) as revenue, COUNT(DISTINCT OrderId) as orders
          FROM TempAccurateProducts
          WHERE ProductName IS NOT NULL AND ProductName != ''
            AND CAST(OrderDate AS DATE) >= DATEADD(day, -6, @today)
          GROUP BY ProductName ORDER BY revenue DESC;

          -- 1. Top Products (Month)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ProductName as name, SUM(NetRevenue) as revenue, COUNT(DISTINCT OrderId) as orders
          FROM TempAccurateProducts
          WHERE ProductName IS NOT NULL AND ProductName != ''
            AND MONTH(OrderDate) = @thisMonth AND YEAR(OrderDate) = @thisYear
          GROUP BY ProductName ORDER BY revenue DESC;

          -- 2. Top Products (Year)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ProductName as name, SUM(NetRevenue) as revenue, COUNT(DISTINCT OrderId) as orders
          FROM TempAccurateProducts
          WHERE ProductName IS NOT NULL AND ProductName != ''
            AND YEAR(OrderDate) = @thisYear
          GROUP BY ProductName ORDER BY revenue DESC;



          -- 6. Categories (Week)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END as name, 
            SUM(NetRevenue) as raw
          FROM TempAccurateProducts PAT
          WHERE CAST(OrderDate AS DATE) >= DATEADD(day, -6, @today)
          GROUP BY 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END
          ORDER BY raw DESC;

          -- 7. Categories (Month)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END as name, 
            SUM(NetRevenue) as raw
          FROM TempAccurateProducts PAT
          WHERE MONTH(OrderDate) = @thisMonth AND YEAR(OrderDate) = @thisYear
          GROUP BY 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END
          ORDER BY raw DESC;

          -- 8. Categories (Year)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END as name, 
            SUM(NetRevenue) as raw
          FROM TempAccurateProducts PAT
          WHERE YEAR(OrderDate) = @thisYear
          GROUP BY 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END
          ORDER BY raw DESC;

          -- 9. Channels (Week)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ISNULL(NULLIF(CASE
                WHEN TS.TrackingCode LIKE 'NLI%' THEN 'Newsletter India'
                WHEN (TS.TrackingCode LIKE '%mybrowser-search.com%' OR TS.TrackingCode LIKE '%duckduckgo.com%' OR TS.TrackingCode LIKE '%ecosia.org%' OR TS.TrackingCode LIKE '%yahoo%' OR TS.TrackingCode LIKE '%bing%' OR TS.TrackingCode LIKE '%google%' OR TS.TrackingCode LIKE '%int.search.tb.ask.com%') THEN 'Organic'
                WHEN (TS.TrackingCode LIKE '%YT_AV%' OR TS.TrackingCode LIKE '%youtube%' OR TS.TrackingCode LIKE '%YTB_AV%' OR TS.TrackingCode LIKE '%YTB_AVT%' OR TS.TrackingCode LIKE '%YTB_%') THEN 'YouTube'
                WHEN (TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%WA/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%yourstory%' ESCAPE '/' OR TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%in.pinterest.com%' OR TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/') THEN 'Social Media'
                WHEN (TS.TrackingCode LIKE '%facebook%') THEN 'Facebook'
                WHEN (TS.TrackingCode LIKE '%FBP_%') THEN 'Facebook Paid Ads'
                WHEN (TS.TrackingCode LIKE '%OML%') THEN 'NewsLetter Target'
                WHEN TS.TrackingCode = 'ML_birthday' THEN 'Birthday Mailer'
                WHEN (TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%' OR TS.TrackingCode LIKE '%DASHABHUKTI%') THEN 'Dasa Mailer'
                WHEN (TS.TrackingCode LIKE '%PUSH_%' OR TS.TrackingCode LIKE '%PUSHAP_%') THEN 'PUSH APP'
                WHEN (TS.TrackingCode LIKE '%SL/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SPL_Right%') THEN 'Internal Ads'
                WHEN (TS.TrackingCode LIKE '%AA/_%' ESCAPE '/') THEN 'Activity Alerts'
                WHEN (TS.TrackingCode LIKE '%AVPGDS%' OR TS.TrackingCode LIKE '%AVPGD%' OR TS.TrackingCode LIKE '%AVPFT%' OR TS.TrackingCode LIKE '%AVPGOD%' OR TS.TrackingCode LIKE '%AVPVP%' OR TS.TrackingCode LIKE '%AVPFES%' OR TS.TrackingCode LIKE '%AVPFAS%' OR TS.TrackingCode LIKE '%AVPMT%' OR TS.TrackingCode LIKE '%AVPPT%' OR TS.TrackingCode LIKE '%ZODIAC_%' OR TS.TrackingCode LIKE '%AVP_%') THEN 'AstroPedia'
                WHEN (TS.TrackingCode LIKE '%ML%' ESCAPE '/' OR TS.TrackingCode LIKE '%CPNML%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope4%' OR TS.TrackingCode LIKE '%AVHoro%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%') AND (TS.TrackingCode NOT LIKE '%SL_%' AND TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%' AND TS.TrackingCode NOT LIKE '%ML_birthday%' AND TS.TrackingCode NOT LIKE '%avd%' AND TS.TrackingCode NOT LIKE '%OML%') THEN 'Other Mailer Promotions'
                WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Empoyee Sales'
                ELSE 'Direct/Unknown'
              END, ''), 'Unknown') as name, SUM(NetRevenue) as raw
          FROM TempAccurateProducts T
          LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = T.OrderId
          WHERE CAST(T.OrderDate AS DATE) >= DATEADD(day, -6, @today)
          GROUP BY TS.TrackingCode ORDER BY raw DESC;

          -- 10. Channels (Month)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ISNULL(NULLIF(CASE
                WHEN TS.TrackingCode LIKE 'NLI%' THEN 'Newsletter India'
                WHEN (TS.TrackingCode LIKE '%mybrowser-search.com%' OR TS.TrackingCode LIKE '%duckduckgo.com%' OR TS.TrackingCode LIKE '%ecosia.org%' OR TS.TrackingCode LIKE '%yahoo%' OR TS.TrackingCode LIKE '%bing%' OR TS.TrackingCode LIKE '%google%' OR TS.TrackingCode LIKE '%int.search.tb.ask.com%') THEN 'Organic'
                WHEN (TS.TrackingCode LIKE '%YT_AV%' OR TS.TrackingCode LIKE '%youtube%' OR TS.TrackingCode LIKE '%YTB_AV%' OR TS.TrackingCode LIKE '%YTB_AVT%' OR TS.TrackingCode LIKE '%YTB_%') THEN 'YouTube'
                WHEN (TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%WA/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%yourstory%' ESCAPE '/' OR TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%in.pinterest.com%' OR TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/') THEN 'Social Media'
                WHEN (TS.TrackingCode LIKE '%facebook%') THEN 'Facebook'
                WHEN (TS.TrackingCode LIKE '%FBP_%') THEN 'Facebook Paid Ads'
                WHEN (TS.TrackingCode LIKE '%OML%') THEN 'NewsLetter Target'
                WHEN TS.TrackingCode = 'ML_birthday' THEN 'Birthday Mailer'
                WHEN (TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%' OR TS.TrackingCode LIKE '%DASHABHUKTI%') THEN 'Dasa Mailer'
                WHEN (TS.TrackingCode LIKE '%PUSH_%' OR TS.TrackingCode LIKE '%PUSHAP_%') THEN 'PUSH APP'
                WHEN (TS.TrackingCode LIKE '%SL/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SPL_Right%') THEN 'Internal Ads'
                WHEN (TS.TrackingCode LIKE '%AA/_%' ESCAPE '/') THEN 'Activity Alerts'
                WHEN (TS.TrackingCode LIKE '%AVPGDS%' OR TS.TrackingCode LIKE '%AVPGD%' OR TS.TrackingCode LIKE '%AVPFT%' OR TS.TrackingCode LIKE '%AVPGOD%' OR TS.TrackingCode LIKE '%AVPVP%' OR TS.TrackingCode LIKE '%AVPFES%' OR TS.TrackingCode LIKE '%AVPFAS%' OR TS.TrackingCode LIKE '%AVPMT%' OR TS.TrackingCode LIKE '%AVPPT%' OR TS.TrackingCode LIKE '%ZODIAC_%' OR TS.TrackingCode LIKE '%AVP_%') THEN 'AstroPedia'
                WHEN (TS.TrackingCode LIKE '%ML%' ESCAPE '/' OR TS.TrackingCode LIKE '%CPNML%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope4%' OR TS.TrackingCode LIKE '%AVHoro%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%') AND (TS.TrackingCode NOT LIKE '%SL_%' AND TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%' AND TS.TrackingCode NOT LIKE '%ML_birthday%' AND TS.TrackingCode NOT LIKE '%avd%' AND TS.TrackingCode NOT LIKE '%OML%') THEN 'Other Mailer Promotions'
                WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Empoyee Sales'
                ELSE 'Direct/Unknown'
              END, ''), 'Unknown') as name, SUM(NetRevenue) as raw
          FROM TempAccurateProducts T
          LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = T.OrderId
          WHERE MONTH(T.OrderDate) = @thisMonth AND YEAR(T.OrderDate) = @thisYear
          GROUP BY TS.TrackingCode ORDER BY raw DESC;

          -- 11. Channels (Year)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ISNULL(NULLIF(CASE
                WHEN TS.TrackingCode LIKE 'NLI%' THEN 'Newsletter India'
                WHEN (TS.TrackingCode LIKE '%mybrowser-search.com%' OR TS.TrackingCode LIKE '%duckduckgo.com%' OR TS.TrackingCode LIKE '%ecosia.org%' OR TS.TrackingCode LIKE '%yahoo%' OR TS.TrackingCode LIKE '%bing%' OR TS.TrackingCode LIKE '%google%' OR TS.TrackingCode LIKE '%int.search.tb.ask.com%') THEN 'Organic'
                WHEN (TS.TrackingCode LIKE '%YT_AV%' OR TS.TrackingCode LIKE '%youtube%' OR TS.TrackingCode LIKE '%YTB_AV%' OR TS.TrackingCode LIKE '%YTB_AVT%' OR TS.TrackingCode LIKE '%YTB_%') THEN 'YouTube'
                WHEN (TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%WA/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%yourstory%' ESCAPE '/' OR TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%in.pinterest.com%' OR TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/') THEN 'Social Media'
                WHEN (TS.TrackingCode LIKE '%facebook%') THEN 'Facebook'
                WHEN (TS.TrackingCode LIKE '%FBP_%') THEN 'Facebook Paid Ads'
                WHEN (TS.TrackingCode LIKE '%OML%') THEN 'NewsLetter Target'
                WHEN TS.TrackingCode = 'ML_birthday' THEN 'Birthday Mailer'
                WHEN (TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%' OR TS.TrackingCode LIKE '%DASHABHUKTI%') THEN 'Dasa Mailer'
                WHEN (TS.TrackingCode LIKE '%PUSH_%' OR TS.TrackingCode LIKE '%PUSHAP_%') THEN 'PUSH APP'
                WHEN (TS.TrackingCode LIKE '%SL/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SPL_Right%') THEN 'Internal Ads'
                WHEN (TS.TrackingCode LIKE '%AA/_%' ESCAPE '/') THEN 'Activity Alerts'
                WHEN (TS.TrackingCode LIKE '%AVPGDS%' OR TS.TrackingCode LIKE '%AVPGD%' OR TS.TrackingCode LIKE '%AVPFT%' OR TS.TrackingCode LIKE '%AVPGOD%' OR TS.TrackingCode LIKE '%AVPVP%' OR TS.TrackingCode LIKE '%AVPFES%' OR TS.TrackingCode LIKE '%AVPFAS%' OR TS.TrackingCode LIKE '%AVPMT%' OR TS.TrackingCode LIKE '%AVPPT%' OR TS.TrackingCode LIKE '%ZODIAC_%' OR TS.TrackingCode LIKE '%AVP_%') THEN 'AstroPedia'
                WHEN (TS.TrackingCode LIKE '%ML%' ESCAPE '/' OR TS.TrackingCode LIKE '%CPNML%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope4%' OR TS.TrackingCode LIKE '%AVHoro%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%') AND (TS.TrackingCode NOT LIKE '%SL_%' AND TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%' AND TS.TrackingCode NOT LIKE '%ML_birthday%' AND TS.TrackingCode NOT LIKE '%avd%' AND TS.TrackingCode NOT LIKE '%OML%') THEN 'Other Mailer Promotions'
                WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Empoyee Sales'
                ELSE 'Direct/Unknown'
              END, ''), 'Unknown') as name, SUM(NetRevenue) as raw
          FROM TempAccurateProducts T
          LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = T.OrderId
          WHERE YEAR(T.OrderDate) = @thisYear
          GROUP BY TS.TrackingCode ORDER BY raw DESC;

          -- 12. Top Products (Day)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ProductName as name, SUM(NetRevenue) as revenue, COUNT(DISTINCT OrderId) as orders
          FROM TempAccurateProducts
          WHERE ProductName IS NOT NULL AND ProductName != ''
            AND CAST(OrderDate AS DATE) = @today
          GROUP BY ProductName ORDER BY revenue DESC;

          -- 13. Categories (Day)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END as name, 
            SUM(NetRevenue) as raw
          FROM TempAccurateProducts PAT
          WHERE CAST(OrderDate AS DATE) = @today
          GROUP BY 
            CASE 
              WHEN PAT.ProductName LIKE '%Puja%' OR PAT.ProductName LIKE '%Pooja%' OR PAT.ProductName LIKE '%Homa%' OR PAT.ProductName LIKE '%Abishekam%' THEN 'Puja Services'
              WHEN PAT.ProductName LIKE '%Gem%' OR PAT.ProductName LIKE '%Ring%' OR PAT.ProductName LIKE '%Pendant%' OR PAT.ProductName LIKE '%Yantra%' THEN 'Products & Gemstones'
              WHEN PAT.ProductName LIKE '%Consult%' OR PAT.ProductName LIKE '%Report%' OR PAT.ProductName LIKE '%Read%' OR PAT.ProductName LIKE '%Horoscope%' THEN 'Consultation'
              ELSE 'Other Services'
            END
          ORDER BY raw DESC;

          -- 14. Channels (Day)
          ;WITH TempAccurateProducts AS (
SELECT 
              GP.OrderDate,
              ORD.OrderId,
              PAT.Name AS ProductName,
              (POD.USDPrice - ISNULL(CASE      
                  WHEN NOT EXISTS (      
                      SELECT 1      
                      FROM Vaaak.OrderDiscounts od2      
                      WHERE od2.OrderId = pod.SelectedListId      
                      AND od2.SelectedItemId = pod.SelectedItemId      
                  ) THEN 0      
                  WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
                  WHEN od.SelectedItemId = 0  THEN      
                      CAST(ROUND(      
                          pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                          MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                      2) AS DECIMAL(18, 2))      
              END, 0)) AS NetRevenue
          
          FROM Payment AS PA WITH (NOLOCK)         
          INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
          INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
          INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
          INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
          INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
          INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
          LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) 
              ON od.OrderId = pod.SelectedListId      
              AND od.Currency = pod.Currency      
              AND (      
                  (od.SelectedItemId = pod.SelectedItemId)              
                  OR (      
                      od.SelectedItemId = 0       
                      AND NOT EXISTS (      
                          SELECT 1      
                          FROM Vaaak.OrderDiscounts od2      
                          WHERE od2.OrderId = pod.SelectedListId      
                          AND od2.SelectedItemId > 0      
                      )      
                  )      
              )      
          LEFT JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
          LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
          LEFT JOIN (        
              SELECT DISTINCT CustomerId         
              FROM Vaaak.TestCustomerAccounts TCA        
              Where TCA.CustomerId IS NOT NULL        
              UNION         
              SELECT DISTINCT Sl2.CustomerId         
              FROM Payment P2        
              JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL        
              JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999'        
          ) TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId
          WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND SL.ShopId = 1
            AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
            AND TestAccounts.CustomerId IS NULL                
            AND GP.OrderDate >= ISNULL(@startDate, DATEFROMPARTS(@thisYear, 1, 1))
            AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT ISNULL(NULLIF(CASE
                WHEN TS.TrackingCode LIKE 'NLI%' THEN 'Newsletter India'
                WHEN (TS.TrackingCode LIKE '%mybrowser-search.com%' OR TS.TrackingCode LIKE '%duckduckgo.com%' OR TS.TrackingCode LIKE '%ecosia.org%' OR TS.TrackingCode LIKE '%yahoo%' OR TS.TrackingCode LIKE '%bing%' OR TS.TrackingCode LIKE '%google%' OR TS.TrackingCode LIKE '%int.search.tb.ask.com%') THEN 'Organic'
                WHEN (TS.TrackingCode LIKE '%YT_AV%' OR TS.TrackingCode LIKE '%youtube%' OR TS.TrackingCode LIKE '%YTB_AV%' OR TS.TrackingCode LIKE '%YTB_AVT%' OR TS.TrackingCode LIKE '%YTB_%') THEN 'YouTube'
                WHEN (TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%WA/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%yourstory%' ESCAPE '/' OR TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%in.pinterest.com%' OR TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/') THEN 'Social Media'
                WHEN (TS.TrackingCode LIKE '%facebook%') THEN 'Facebook'
                WHEN (TS.TrackingCode LIKE '%FBP_%') THEN 'Facebook Paid Ads'
                WHEN (TS.TrackingCode LIKE '%OML%') THEN 'NewsLetter Target'
                WHEN TS.TrackingCode = 'ML_birthday' THEN 'Birthday Mailer'
                WHEN (TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%' OR TS.TrackingCode LIKE '%DASHABHUKTI%') THEN 'Dasa Mailer'
                WHEN (TS.TrackingCode LIKE '%PUSH_%' OR TS.TrackingCode LIKE '%PUSHAP_%') THEN 'PUSH APP'
                WHEN (TS.TrackingCode LIKE '%SL/_%' ESCAPE '/' OR TS.TrackingCode LIKE '%SPL_Right%') THEN 'Internal Ads'
                WHEN (TS.TrackingCode LIKE '%AA/_%' ESCAPE '/') THEN 'Activity Alerts'
                WHEN (TS.TrackingCode LIKE '%AVPGDS%' OR TS.TrackingCode LIKE '%AVPGD%' OR TS.TrackingCode LIKE '%AVPFT%' OR TS.TrackingCode LIKE '%AVPGOD%' OR TS.TrackingCode LIKE '%AVPVP%' OR TS.TrackingCode LIKE '%AVPFES%' OR TS.TrackingCode LIKE '%AVPFAS%' OR TS.TrackingCode LIKE '%AVPMT%' OR TS.TrackingCode LIKE '%AVPPT%' OR TS.TrackingCode LIKE '%ZODIAC_%' OR TS.TrackingCode LIKE '%AVP_%') THEN 'AstroPedia'
                WHEN (TS.TrackingCode LIKE '%ML%' ESCAPE '/' OR TS.TrackingCode LIKE '%CPNML%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Daily_Horoscope4%' OR TS.TrackingCode LIKE '%AVHoro%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%' OR TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%') AND (TS.TrackingCode NOT LIKE '%SL_%' AND TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%' AND TS.TrackingCode NOT LIKE '%ML_birthday%' AND TS.TrackingCode NOT LIKE '%avd%' AND TS.TrackingCode NOT LIKE '%OML%') THEN 'Other Mailer Promotions'
                WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Empoyee Sales'
                ELSE 'Direct/Unknown'
              END, ''), 'Unknown') as name, SUM(NetRevenue) as raw
          FROM TempAccurateProducts T
          LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = T.OrderId
          WHERE CAST(T.OrderDate AS DATE) = @today
          GROUP BY TS.TrackingCode ORDER BY raw DESC;

          
        `);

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

    const targetRevenue = 425000000;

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
      let totalViews = 0;
      let totalSessions = 0;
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
    const topProducts = mssqlTopProductsDay;
    const recentOrders = [];
    const targetComparison = [];
    const buildTrafficObj = (trendArray, baseChange) => {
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

// 2. Sales Dashboard



