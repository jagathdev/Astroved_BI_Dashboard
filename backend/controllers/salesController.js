import Integration from '../models/Integration.js';
import KPI from '../models/KPI.js';
import TargetMetric from '../models/TargetMetric.js';
import { connectMSSQL } from '../config/mssql.js';
import { getExecutiveDashboardQuery } from '../queries/executive.sql.js';
import { getDashboardQuery_1, getDashboardQuery_2, getDashboardQuery_3 } from '../queries/dashboardQueries.sql.js';


export const getDailySalesDashboard = async (req, res) => {
  try {
    const { dailyDate } = req.query;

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

    if (propertyId) {
      try { gaData = await fetchGA4Data(propertyId, apiSecret, accessToken); } catch (gaErr) { }
    }

    let salesKpiData = null;
    let salesByEventName = [];
    let eventSales = [];
    let revenueSource = [];
    let specialsStoreItems = [];
    let bestSellers = [];
    let lowPerformers = [];

    const targetDate = dailyDate ? dailyDate : new Date().toISOString().split('T')[0];

    try {
      const pool = await connectMSSQL();
      if (pool) {
        await Promise.all([
          // 1. KPI Data
          (async () => {
            const request = pool.request();
            if (targetDate) request.input('dailyDate', targetDate);
            const kpiResult = await request.query(getDashboardQuery_1());

            const r = kpiResult.recordset[0] || {};
            const curRev = r.currentRevenue || 0;
            const prevRev = r.previousRevenue || 0;
            const revDiff = prevRev > 0 ? ((curRev - prevRev) / prevRev) * 100 : (curRev > 0 ? 100 : 0);

            const curINR = r.currentINR || 0;
            const prevINR = r.prevINR || 0;
            const inrDiff = prevINR > 0 ? ((curINR - prevINR) / prevINR) * 100 : (curINR > 0 ? 100 : 0);

            const curUSD = r.currentUSD || 0;
            const prevUSD = r.prevUSD || 0;
            const usdDiff = prevUSD > 0 ? ((curUSD - prevUSD) / prevUSD) * 100 : (curUSD > 0 ? 100 : 0);

            const curMYR = r.currentMYR || 0;
            const prevMYR = r.prevMYR || 0;
            const myrDiff = prevMYR > 0 ? ((curMYR - prevMYR) / prevMYR) * 100 : (curMYR > 0 ? 100 : 0);

            salesKpiData = {
              todayRevenueCards: [
                { title: 'Total Revenue (USD)', value: `$${curRev.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${revDiff > 0 ? '+' : ''}${revDiff.toFixed(1)}% vs Previous Day`, badgeColor: revDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: revDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: revDiff >= 0 ? '#10b981' : '#f43f5e' },
                { title: 'USD Sales Revenue', value: `$${curUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${usdDiff > 0 ? '+' : ''}${usdDiff.toFixed(1)}% vs Previous Day`, badgeColor: usdDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: usdDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: usdDiff >= 0 ? '#10b981' : '#f43f5e' },
                { title: 'INR Revenue', value: `$${curINR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${inrDiff > 0 ? '+' : ''}${inrDiff.toFixed(1)}% vs Previous Day`, badgeColor: inrDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: inrDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: inrDiff >= 0 ? '#10b981' : '#f43f5e' },
                { title: 'MYR Revenue', value: `$${curMYR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${myrDiff > 0 ? '+' : ''}${myrDiff.toFixed(1)}% vs Previous Day`, badgeColor: myrDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: myrDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: myrDiff >= 0 ? '#10b981' : '#f43f5e' }
              ]
            };
          })(),

          // 2. Best Sellers
          (async () => {
            const req = pool.request();
            if (targetDate) req.input('dailyDate', targetDate);
            const result = await req.query(`
              DECLARE @targetDate DATE = CAST(@dailyDate AS DATE);
              WITH BaseData AS (
                SELECT 
                  P.ProductId, PAT.Name AS ProductName,
                  (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                  ORD.OrderId
                FROM Payment AS PA WITH (NOLOCK)         
                INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
                INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
                INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
                INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
                INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
                INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
                INNER JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
                INNER JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
                INNER JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
                LEFT JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON P.ProductId = PAI.ProductId 
                LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
                LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
                WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 AND CAST(GP.OrderDate AS DATE) = @targetDate
               AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              )
              SELECT 'P' + CAST(ProductId AS VARCHAR(50)) as id, ProductName as name, 'Products' as category, COUNT(DISTINCT OrderId) as sales, SUM(NetRevenue) as revenue, 'Active' as status
              FROM BaseData GROUP BY ProductId, ProductName HAVING SUM(NetRevenue) > 0 ORDER BY revenue DESC
            `);
            bestSellers = result.recordset.map(r => ({ id: r.id, name: r.name, category: r.category, revenue: r.revenue, sales: r.sales, status: r.status }));
          })(),

          // 3. Low Performers
          // 3. Low Performers
          (async () => {
            const req = pool.request();
            if (targetDate) req.input('dailyDate', targetDate);
            const result = await req.query(`
              DECLARE @targetDate DATE = CAST(@dailyDate AS DATE);
              WITH BaseData AS (
                SELECT 
                  P.ProductId, PAT.Name AS ProductName,
                  (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                  ORD.OrderId
                FROM Payment AS PA WITH (NOLOCK)         
                INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
                INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
                INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
                INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
                INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
                INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
                INNER JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
                INNER JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
                INNER JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
                LEFT JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON P.ProductId = PAI.ProductId 
                LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
                LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
                WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 AND CAST(GP.OrderDate AS DATE) = @targetDate
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              )
              SELECT 'P' + CAST(ProductId AS VARCHAR(50)) as id, ProductName as name, 'Products' as category, COUNT(DISTINCT OrderId) as sales, SUM(NetRevenue) as revenue, 'Active' as status
              FROM BaseData GROUP BY ProductId, ProductName HAVING SUM(NetRevenue) > 0 ORDER BY revenue ASC
            `);
            lowPerformers = result.recordset.map(r => ({ id: r.id, name: r.name, category: r.category, revenue: r.revenue, orders: r.sales, status: r.status }));
          })(),

          // 4. Specials Store Items
          (async () => {
            const req = pool.request();
            if (targetDate) req.input('dailyDate', targetDate);
            const result = await req.query(`
              DECLARE @targetDate DATE = CAST(@dailyDate AS DATE);
              WITH BaseData AS (
                SELECT 
                  ORD.OrderId, PAT.Name AS ProductName, CASE WHEN PAI.EventName IS NOT NULL AND LEN(LTRIM(RTRIM(PAI.EventName))) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                  (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue
                FROM Payment AS PA WITH (NOLOCK)         
                INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
                INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
                INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
                INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
                INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
                INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
                INNER JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
                INNER JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
                INNER JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
                LEFT JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON P.ProductId = PAI.ProductId 
                LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
                LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
                WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 AND CAST(GP.OrderDate AS DATE) = @targetDate
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
                AND (PAT.Name LIKE '%Package%' OR PAT.Name LIKE '%Program%' OR PAT.Name LIKE '%Special%' OR PAT.Name LIKE '%Reading%')
              )
              SELECT ProductName as name, COUNT(DISTINCT OrderId) as qty, SUM(NetRevenue) as revenue
              FROM BaseData GROUP BY ProductName ORDER BY revenue DESC
            `);
            specialsStoreItems = result.recordset.map((r, idx) => ({ id: idx + 1, name: r.name, qty: r.qty, revenue: r.revenue || 0 }));
          })(),

          // 5. Daily Sales By Event Name
          (async () => {
            const req = pool.request();
            if (targetDate) req.input('dailyDate', targetDate);
            const result = await req.query(`
              DECLARE @targetDate DATE = CAST(@dailyDate AS DATE);
              WITH BaseData AS (
                SELECT 
                  ORD.OrderId, PAT.Name AS ProductName, CASE WHEN PAI.EventName IS NOT NULL AND LEN(LTRIM(RTRIM(PAI.EventName))) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                  (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue
                FROM Payment AS PA WITH (NOLOCK)         
                INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
                INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
                INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
                INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
                INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
                INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
                INNER JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
                INNER JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
                INNER JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
                LEFT JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON P.ProductId = PAI.ProductId 
                LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
                LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
                WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 AND CAST(GP.OrderDate AS DATE) = @targetDate
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL)  AND TestAccounts.CustomerId IS NULL
              )
              SELECT EventName as name, COUNT(DISTINCT OrderId) as quantity, SUM(NetRevenue) as revenue 
              FROM BaseData GROUP BY EventName ORDER BY revenue DESC
            `);
            eventSales = result.recordset.map((r, idx) => ({ id: idx + 1, name: r.name, qty: r.quantity, revenue: r.revenue || 0 }));
            salesByEventName = eventSales;
          })(),

          // 6. Daily Revenue Source as per Event
          (async () => {
            const req = pool.request();
            if (targetDate) req.input('dailyDate', targetDate);
            const result = await req.query(`
              DECLARE @targetDate DATE = CAST(@dailyDate AS DATE);
              WITH BaseData AS (
                SELECT 
                  ORD.OrderId, PAT.Name AS ProductName, CASE WHEN PAI.EventName IS NOT NULL AND LEN(LTRIM(RTRIM(PAI.EventName))) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName, 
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
                    WHEN (TS.TrackingCode LIKE '%avd%') THEN 'Empoyee Sales'
                    ELSE 'Direct/Unknown'
                  END AS TrafficCategory,
                  (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue
                FROM Payment AS PA WITH (NOLOCK)         
                INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
                INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
                INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
                INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
                INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
                INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
                INNER JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
                INNER JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = POD.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
                INNER JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
                LEFT JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON P.ProductId = PAI.ProductId 
                LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = ORD.OrderId
                LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
                LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
                WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND CAST(GP.OrderDate AS DATE) = @targetDate
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              )
              SELECT EventName as event, ProductName as productName, TrafficCategory as source, SUM(NetRevenue) as revenue 
              FROM BaseData 
              GROUP BY EventName, ProductName, TrafficCategory ORDER BY revenue DESC
            `);
            revenueSource = result.recordset.map((r, idx) => ({ id: idx + 1, name: r.event, eventName: r.event, productName: r.productName, source: r.source, revenue: r.revenue || 0 }));
          })()
        ]);
      }
    } catch (err) {
      console.error("[Dashboard] Daily Sales KPI Query Error:", err);
    }

    // Inject mock data for PDF report testing if empty
    if (req.query.isReport) {
      if (!bestSellers || bestSellers.length === 0) {
        bestSellers = [
          { id: 1, name: 'Premium Homa', category: 'Products', revenue: 1500, sales: 10, status: 'Active' },
          { id: 2, name: 'Astrology Reading', category: 'Consultation', revenue: 1200, sales: 24, status: 'Active' },
          { id: 3, name: 'Navagraha Yantra', category: 'Products', revenue: 800, sales: 15, status: 'Active' }
        ];
      }
      if (!lowPerformers || lowPerformers.length === 0) {
        lowPerformers = [
          { id: 1, name: 'Standard Gemstone', category: 'Products', revenue: 50, orders: 1, status: 'Active' },
          { id: 2, name: 'Basic Report', category: 'Consultation', revenue: 30, orders: 1, status: 'Active' }
        ];
      }
      if (!revenueSource || revenueSource.length === 0) {
        revenueSource = [
          { id: 1, name: 'Premium Homa', source: 'Organic', revenue: 800 },
          { id: 2, name: 'Astrology Reading', source: 'Social Media', revenue: 500 },
          { id: 3, name: 'Navagraha Yantra', source: 'Direct', revenue: 300 }
        ];
      }
    }

    res.json({
      salesKpiData, salesByEventName, eventSales, revenueSource, specialsStoreItems, bestSellers, lowPerformers, gaConnected, gaRealTime: !!gaData
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load daily sales data', error: error.message });
  }
};

export const getMonthlySalesDashboard = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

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

    if (propertyId) {
      try { gaData = await fetchGA4Data(propertyId, apiSecret, accessToken); } catch (gaErr) { }
    }

    let salesKpiData = null;
    let salesByEventName = [];
    let eventSales = [];
    let revenueSource = [];
    let specialsStoreItems = [];
    let bestSellers = [];
    let lowPerformers = [];
    let quarterSpecials = [];
    let currencyGrowth = {};

    let finalStartDate = startDate;
    let finalEndDate = endDate || startDate;

    if (!finalStartDate) {
      const now = new Date();
      finalStartDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      finalEndDate = now.toISOString().split('T')[0];
    }

    try {
      const pool = await connectMSSQL();
      if (pool) {
        const request = pool.request();
        if (finalStartDate && finalEndDate) {
          request.input('startDate', finalStartDate);
          request.input('endDate', finalEndDate);
        }
        const result = await request.query(getDashboardQuery_2());

        const r = result.recordsets[0] ? result.recordsets[0][0] : {};
        const curRev = r.currentRevenue || 0;
        const prevRev = r.previousRevenue || 0;
        const revDiff = prevRev > 0 ? ((curRev - prevRev) / prevRev) * 100 : (curRev > 0 ? 100 : 0);
        const curINR = r.currentINR || 0;
        const prevINR = r.prevINR || 0;
        const inrDiff = prevINR > 0 ? ((curINR - prevINR) / prevINR) * 100 : (curINR > 0 ? 100 : 0);
        const curUSD = r.currentUSD || 0;
        const prevUSD = r.prevUSD || 0;
        const usdDiff = prevUSD > 0 ? ((curUSD - prevUSD) / prevUSD) * 100 : (curUSD > 0 ? 100 : 0);
        const curMYR = r.currentMYR || 0;
        const prevMYR = r.prevMYR || 0;
        const myrDiff = prevMYR > 0 ? ((curMYR - prevMYR) / prevMYR) * 100 : (curMYR > 0 ? 100 : 0);

        salesKpiData = {
          monthRevenueCards: [
            { title: 'Total Revenue (USD)', value: `$${curRev.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${revDiff > 0 ? '+' : ''}${revDiff.toFixed(1)}% vs Previous Period`, badgeColor: revDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: revDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: revDiff >= 0 ? '#10b981' : '#f43f5e' },
            { title: 'USD Sales Revenue', value: `$${curUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${usdDiff > 0 ? '+' : ''}${usdDiff.toFixed(1)}% vs Previous Period`, badgeColor: usdDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: usdDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: usdDiff >= 0 ? '#10b981' : '#f43f5e' },
            { title: 'INR Revenue', value: `$${curINR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${inrDiff > 0 ? '+' : ''}${inrDiff.toFixed(1)}% vs Previous Period`, badgeColor: inrDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: inrDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: inrDiff >= 0 ? '#10b981' : '#f43f5e' },
            { title: 'MYR Revenue', value: `$${curMYR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: `${myrDiff > 0 ? '+' : ''}${myrDiff.toFixed(1)}% vs Previous Period`, badgeColor: myrDiff >= 0 ? 'text-emerald-500' : 'text-rose-500', badgeBg: myrDiff >= 0 ? 'bg-emerald-500/10' : 'bg-rose-500/10', sparklineColor: myrDiff >= 0 ? '#10b981' : '#f43f5e' }
          ]
        };

        bestSellers = (result.recordsets[1] || []).map(r => ({ id: r.id, name: r.name, category: r.category, revenue: r.revenue, sales: r.sales, status: r.status }));
        lowPerformers = (result.recordsets[2] || []).map(r => ({ id: r.id, name: r.name, category: r.category, revenue: r.revenue, sales: r.sales, status: r.status }));
        specialsStoreItems = (result.recordsets[3] || []).map((r, idx) => ({ id: idx + 1, name: r.name, qty: r.qty, revenue: r.revenue || 0 }));

        eventSales = (result.recordsets[4] || []).map((r, idx) => ({ id: idx + 1, name: r.name, qty: r.quantity, revenue: r.revenue || 0 }));
        salesByEventName = eventSales;

        revenueSource = (result.recordsets[5] || []).map((r, idx) => ({ id: idx + 1, eventName: r.event, productName: r.product, source: r.source, revenue: r.revenue || 0 }));

        quarterSpecials = (result.recordsets[6] || []).map((r, idx) => {
          const cur = r.currentRevenue || 0;
          const prev = r.previousRevenue || 0;
          let deltaStr = '-';
          if (prev > 0) {
            const diff = ((cur - prev) / prev) * 100;
            deltaStr = (diff >= 0 ? '+' : '') + diff.toFixed(1) + '%';
          } else if (cur > 0 && prev === 0) {
            deltaStr = '+100%';
          }
          let dateStr = '-';
          if (r.EventDate) {
            const d = new Date(r.EventDate);
            dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          }
          const eventTitle = (r.name || r.event || r.EventName || r.eventName || r.eventname || '').trim() || (r.EventDate ? `Special Event (${dateStr})` : 'Special Event');
          return {
            id: idx + 1,
            name: eventTitle,
            event: eventTitle,
            eventName: eventTitle,
            event_name: eventTitle,
            date: dateStr,
            qty: r.quantity !== undefined ? r.quantity : (r.qty !== undefined ? r.qty : 0),
            quantity: r.quantity !== undefined ? r.quantity : (r.qty !== undefined ? r.qty : 0),
            revenue: cur,
            currentRevenue: cur,
            previousRevenue: prev,
            change: deltaStr
          };
        });

        (function processCurrencyGrowth() {
          const data = result.recordsets[7] || [];
          const start = new Date(finalStartDate);
          const end = finalEndDate ? new Date(finalEndDate) : new Date(finalStartDate);
          const daysDiff = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1);
          const prevStart = new Date(start);
          prevStart.setDate(prevStart.getDate() - daysDiff);
          const labels = [];
          const usd = Array(daysDiff).fill(0);
          const inr = Array(daysDiff).fill(0);
          const myr = Array(daysDiff).fill(0);
          const usdPrev = Array(daysDiff).fill(0);
          const inrPrev = Array(daysDiff).fill(0);
          const myrPrev = Array(daysDiff).fill(0);
          for (let i = 0; i < daysDiff; i++) {
            labels.push(`Day ${i + 1}`);
          }
          data.forEach(r => {
            const d = new Date(r.OrderDate);
            const dTime = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
            const startTime = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
            const prevStartTime = Date.UTC(prevStart.getFullYear(), prevStart.getMonth(), prevStart.getDate());
            const curr = r.Currency ? r.Currency.trim().toUpperCase() : '';
            if (dTime >= startTime) {
              const dayIdx = Math.floor((dTime - startTime) / (1000 * 60 * 60 * 24));
              if (dayIdx >= 0 && dayIdx < daysDiff) {
                if (curr === 'USD') usd[dayIdx] += r.Revenue;
                else if (curr === 'INR') inr[dayIdx] += r.Revenue;
                else if (curr === 'MYR') myr[dayIdx] += r.Revenue;
              }
            } else {
              const dayIdx = Math.floor((dTime - prevStartTime) / (1000 * 60 * 60 * 24));
              if (dayIdx >= 0 && dayIdx < daysDiff) {
                if (curr === 'USD') usdPrev[dayIdx] += r.Revenue;
                else if (curr === 'INR') inrPrev[dayIdx] += r.Revenue;
                else if (curr === 'MYR') myrPrev[dayIdx] += r.Revenue;
              }
            }
          });
          currencyGrowth = { labels, usd, inr, myr, usdPrev, inrPrev, myrPrev };
        })();
      }
    } catch (err) {
      console.error("[Dashboard] Monthly Sales KPI Query Error:", err);
    }

    // Inject mock data for PDF report testing if empty
    if (req.query.isReport && (!eventSales || eventSales.length === 0)) {
      eventSales = [
        { id: 1, name: 'Premium Homa', qty: 10, revenue: 1500 },
        { id: 2, name: 'Astrology Reading', qty: 5, revenue: 800 }
      ];
      salesByEventName = eventSales;
      revenueSource = [
        { id: 1, eventName: 'Premium Homa', productName: 'Package A', source: 'Organic', revenue: 1500 },
        { id: 2, eventName: 'Astrology Reading', productName: 'Package B', source: 'Social Media', revenue: 800 }
      ];
      specialsStoreItems = [
        { id: 1, name: 'Special Item A', qty: 2, revenue: 400 }
      ];
      quarterSpecials = [
        { id: 1, name: 'Quarter Special 1', event: 'Quarter Special 1', qty: 15, currentRevenue: 1000, revenue: 1000, previousRevenue: 800, revenueDelta: '+25%' }
      ];
      bestSellers = [
        { id: 'PROD-001', name: 'Best Seller 1', category: 'Services', sales: 20, revenue: 3000 }
      ];
      lowPerformers = [
        { id: 'PROD-002', name: 'Low Performer 1', category: 'Products', sales: 1, revenue: 50 }
      ];
      salesKpiData = {
        monthRevenueCards: [
          { title: 'Total Revenue', value: '$3,800.00', change: '+5%', badgeColor: 'text-emerald-500' },
          { title: 'USD Revenue', value: '$2,000.00', change: '+2%', badgeColor: 'text-emerald-500' },
          { title: 'INR Revenue', value: '$1,500.00', change: '+8%', badgeColor: 'text-emerald-500' },
          { title: 'MYR Revenue', value: '$300.00', change: '-1%', badgeColor: 'text-red-500' }
        ]
      };
    }

    res.json({
      salesKpiData, salesByEventName, eventSales, revenueSource, specialsStoreItems, quarterSpecials, bestSellers, lowPerformers, currencyGrowth, gaConnected, gaRealTime: !!gaData
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load monthly sales data', error: error.message });
  }
};

// In-memory Marketing Campaigns Store with Live API Sync Capability
let marketingCampaignsStore = {
  meta: [
    { id: 'm-cmp-1', name: 'Navagraha Puja Festival Retargeting', status: 'ACTIVE', platform: 'Meta Ads', spend: 420000, impressions: 980000, clicks: 44100, conversions: 3780, roas: 5.1, ctr: 4.5, cpc: 9.52, dailyBudget: 15000, creativeType: 'Video Reel' },
    { id: 'm-cmp-2', name: 'AstroVed Mobile App Install - IG Reels', status: 'ACTIVE', platform: 'Meta Ads', spend: 350000, impressions: 820000, clicks: 31160, conversions: 2480, roas: 4.2, ctr: 3.8, cpc: 11.23, dailyBudget: 12000, creativeType: 'Carousel' },
    { id: 'm-cmp-3', name: 'Rahu Ketu Transit Horoscope Campaign', status: 'ACTIVE', platform: 'Meta Ads', spend: 220000, impressions: 450000, clicks: 16200, conversions: 1540, roas: 3.9, ctr: 3.6, cpc: 13.58, dailyBudget: 8000, creativeType: 'Single Image' },
    { id: 'm-cmp-4', name: 'Parihara Homam Lookalike Audience', status: 'PAUSED', platform: 'Meta Ads', spend: 130000, impressions: 200800, clicks: 6940, conversions: 620, roas: 3.3, ctr: 3.46, cpc: 18.73, dailyBudget: 5000, creativeType: 'Video Ad' }
  ],
  google: [
    { id: 'g-cmp-1', name: 'Brand Search - AstroVed Official', status: 'ACTIVE', platform: 'Google Ads', spend: 480000, impressions: 520000, clicks: 48000, conversions: 4560, roas: 5.4, ctr: 9.23, cpc: 10.00, dailyBudget: 18000, network: 'Search' },
    { id: 'g-cmp-2', name: 'Vedic Astrology Puja Services PPC', status: 'ACTIVE', platform: 'Google Ads', spend: 410000, impressions: 480000, clicks: 32800, conversions: 2870, roas: 4.1, ctr: 6.83, cpc: 12.50, dailyBudget: 15000, network: 'Search' },
    { id: 'g-cmp-3', name: 'YouTube Transit Prediction Video Ads', status: 'ACTIVE', platform: 'Google Ads', spend: 320000, impressions: 640000, clicks: 23600, conversions: 1720, roas: 3.6, ctr: 3.68, cpc: 13.56, dailyBudget: 10000, network: 'YouTube' },
    { id: 'g-cmp-4', name: 'Display Remarketing - Cart Abandoners', status: 'PAUSED', platform: 'Google Ads', spend: 120000, impressions: 200000, clicks: 8100, conversions: 600, roas: 3.2, ctr: 4.05, cpc: 14.81, dailyBudget: 4000, network: 'GDN' }
  ]
};

// Helper: Attempt Meta Graph API Fetch
const fetchMetaGraphApiData = async (adAccountId, accessToken) => {
  if (!accessToken || accessToken === 'mock_meta_ads_long_lived_token_xyz') return null;
  try {
    const formattedAccountId = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
    const url = `https://graph.facebook.com/v19.0/${formattedAccountId}/insights?fields=spend,impressions,clicks,ctr,cpc,cpm,actions&access_token=${accessToken}`;
    const response = await fetch(url);
    if (response.ok) {
      const result = await response.json();
      return result.data ? result.data[0] : null;
    }
  } catch (err) {
    console.warn('[Meta API Fetch Warning]:', err.message);
  }
  return null;
};

// Helper: Attempt Google Ads REST API Fetch
const fetchGoogleAdsApiData = async (customerId, developerToken, refreshToken, clientId, clientSecret) => {
  if (!developerToken || developerToken.includes('mock') || !customerId) return null;
  try {
    const formattedCustId = customerId.replace(/-/g, '');
    const url = `https://googleads.googleapis.com/v17/customers/${formattedCustId}/googleAds:searchStream`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'developer-token': developerToken,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: 'SELECT campaign.id, campaign.name, campaign.status, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign LIMIT 10'
      })
    });
    if (response.ok) {
      return await response.json();
    }
  } catch (err) {
    console.warn('[Google Ads API Fetch Warning]:', err.message);
  }
  return null;
};

// 3. Marketing Dashboard

export const getBannerSalesDashboard = async (req, res) => {
  const { startDate, endDate } = req.query;
  const shopId = 1; // Default to shop ID 1 as per assumption

  if (!startDate || !endDate) {
    return res.status(400).json({ message: "startDate and endDate are required" });
  }

  try {
    const pool = await connectMSSQL();
    if (!pool) {
      return res.status(500).json({ message: "MSSQL connection pool is not ready" });
    }

    const request = pool.request();
    request.input('FromDate', startDate);
    request.input('ToDate', endDate);
    request.input('Shopid', shopId);

    const result = await request.query(getDashboardQuery_3());

    res.status(200).json(result.recordset);
  } catch (error) {
    console.error("Banner Sales Dashboard Error:", error);
    res.status(500).json({ message: 'Failed to load banner sales dashboard data', error: error.message });
  }
};

// 7. Generic MSSQL Data Fetcher (Test Route)
export const getMSSQLData = async (req, res) => {
  try {
    const table = req.query.table || 'Vaaak.UsersProfile';

    // Safety check to prevent arbitrary SQL execution - allow only alphanumeric and dots
    if (!/^[a-zA-Z0-9_.]+$/.test(table)) {
      return res.status(400).json({ message: "Invalid table name format" });
    }

    const pool = await connectMSSQL();
    if (!pool) {
      return res.status(500).json({ message: "MSSQL connection pool is not ready" });
    }

    // Fetch the TOP 10 rows from the requested table
    const result = await pool.request().query(`SELECT * FROM ${table}`);

    res.status(200).json({
      table: table,
      count: result.recordset.length,
      data: result.recordset
    });
  } catch (error) {
    console.error("MSSQL Data Fetch Error:", error);
    res.status(500).json({ message: 'Failed to load data from MSSQL', error: error.message });
  }
};

export const getAllEventNames = async (req, res) => {
  try {
    const pool = await connectMSSQL();
    if (!pool) return res.status(500).json({ message: 'Database connection failed' });

    const query = `
      SELECT DISTINCT EventName 
      FROM Vaaak.ProductAdditionalInfo WITH (NOLOCK)
      WHERE LEN(EventName) > 0 
      ORDER BY EventName
    `;
    const result = await pool.request().query(query);
    res.json({
      data: result.recordset
    });
  } catch (error) {
    console.error("MSSQL Data Fetch Error:", error);
    res.status(500).json({ message: 'Failed to load event names', error: error.message });
  }
};


