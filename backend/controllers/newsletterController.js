import Integration from '../models/Integration.js';
import KPI from '../models/KPI.js';
import TargetMetric from '../models/TargetMetric.js';
import { connectMSSQL } from '../config/mssql.js';
import { getExecutiveDashboardQuery } from '../queries/executive.sql.js';
import { getDashboardQuery_1, getDashboardQuery_2, getDashboardQuery_3 } from '../queries/dashboardQueries.sql.js';


export const getNewsletterDashboard = async (req, res) => {
  try {
    const { startDate, endDate, categories, eventName } = req.query;
    const pool = await connectMSSQL();
    if (!pool) return res.status(500).json({ message: 'Database connection failed' });

    let categoryArray = ['NLW', 'NLI', 'OML'];
    if (categories) {
      categoryArray = categories.split(',').map(c => c.trim()).filter(c => c);
    }
    if (categoryArray.length === 0) {
      categoryArray = ['NLW', 'NLI', 'OML'];
    }
    const trackingConditions = categoryArray.map(c => `TrackingCode LIKE '%${c}%'`).join(' OR ');

    const request = pool.request();
    let sDate = new Date('2023-01-01');
    let eDate = new Date();

    if (startDate && endDate) {
      sDate = new Date(startDate);
      eDate = new Date(endDate);
      request.input('startDate', startDate);
      request.input('endDate', endDate);
    } else {
      request.input('startDate', '2023-01-01');
      request.input('endDate', eDate.toISOString().split('T')[0]);
    }

    const diffTime = Math.abs(eDate - sDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    // Dynamic Previous Period
    const prevStartDate = new Date(sDate.getTime() - (diffDays * 24 * 60 * 60 * 1000));
    const prevEndDate = new Date(sDate.getTime() - (1 * 24 * 60 * 60 * 1000)); // 1 day before start

    request.input('prevStartDate', prevStartDate.toISOString().split('T')[0]);
    request.input('prevEndDate', prevEndDate.toISOString().split('T')[0]);

    if (eventName && eventName !== 'All') {
      request.input('eventName', eventName);
    }

    const query = `
      SELECT 
          CASE     
              WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName    
              ELSE 'Regular Store Item'     
          END AS EventName,
          TS.TrackingCode,
          GP.OrderDate,
          POD.USDPrice,
          CASE      
              WHEN NOT EXISTS (      
                  SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId      
              ) THEN 0      
              WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0)      
              WHEN od.SelectedItemId = 0  THEN      
                  CAST(ROUND(      
                      pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) *      
                      MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId),      
                  2) AS DECIMAL(18, 2))      
          END AS USDPriceDiscount
      INTO #CoreData
      FROM Payment AS PA WITH (NOLOCK)         
      INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
      INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
      INNER JOIN SelectedItem AS SI ON SI.SelectedListId = SL.SelectedListId         
      INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
      INNER JOIN OrderDetail AS ODE ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
      INNER JOIN GenericPayment AS GP ON GP.PaymentId = PA.PaymentId    
      JOIN Product P On P.ProductId=POD.ProductId
      JOIN ProductTranslation PT ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
      JOIN Vaaak.ProductAdditionalInfo PAI ON Pod.ProductId = PAI.ProductId    
      JOIN Vaaak.ProductAdditionalTranslation PAT ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
      LEFT JOIN vaaak.ManualOrderPayment MOP ON MOP.SelectedListId = ORD.OrderId  
      LEFT JOIN Vaaak.TrackingStatistics TS On Ts.OrderId=Ord.OrderId
      LEFT JOIN Vaaak.OrderDiscounts od ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
      LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 JOIN SelectedList Sl2 ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
      WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 AND Gp.Code <> '9999999999' AND TestAccounts.CustomerId IS NULL AND SL.ShopId = 1;

      SELECT EventName, (USDPrice - ISNULL(USDPriceDiscount, 0)) as Revenue, TrackingCode, OrderDate
      INTO #BaseData
      FROM #CoreData
      WHERE CAST(OrderDate AS DATE) >= @startDate AND CAST(OrderDate AS DATE) <= @endDate AND (${trackingConditions})
        ${eventName && eventName !== 'All' ? "AND EventName = @eventName" : ""};

      SELECT EventName, (USDPrice - ISNULL(USDPriceDiscount, 0)) as Revenue, TrackingCode, OrderDate, CONVERT(varchar, CAST(OrderDate AS DATE), 107) AS OrderDateStr, CAST(OrderDate AS DATE) as RawDate
      INTO #PrevBaseData
      FROM #CoreData
      WHERE CAST(OrderDate AS DATE) >= @prevStartDate AND CAST(OrderDate AS DATE) <= @prevEndDate AND (${trackingConditions})
        ${eventName && eventName !== 'All' ? "AND EventName = @eventName" : ""};

      SELECT EventName, (USDPrice - ISNULL(USDPriceDiscount, 0)) as Revenue, TrackingCode, OrderDate
      INTO #CurrYearBase
      FROM #CoreData
      WHERE YEAR(OrderDate) = YEAR(@startDate) AND (${trackingConditions})
        ${eventName && eventName !== 'All' ? "AND EventName = @eventName" : ""};

      SELECT EventName, (USDPrice - ISNULL(USDPriceDiscount, 0)) as Revenue, TrackingCode, OrderDate
      INTO #PrevYearBase
      FROM #CoreData
      WHERE YEAR(OrderDate) = YEAR(@startDate) - 1 AND (${trackingConditions})
        ${eventName && eventName !== 'All' ? "AND EventName = @eventName" : ""};

      SELECT CONVERT(varchar, CAST(OrderDate AS DATE), 107) AS OrderDateStr, CAST(OrderDate AS DATE) as RawDate, EventName, Revenue, TrackingCode
      INTO #DateWiseBase
      FROM #BaseData;

      -- 1. KPI Data
      SELECT 
          'KPI' as ResultType,
          SUM(CASE WHEN TrackingCode LIKE '%NLW%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS NLW,
          SUM(CASE WHEN TrackingCode LIKE 'NLI%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS NLI,
          SUM(CASE WHEN TrackingCode LIKE '%OML%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS OML
      FROM #BaseData;

      -- 1b. Overall Events Data
      SELECT 
          'OverallEvents' as ResultType,
          EventName,
          SUM(CASE WHEN TrackingCode LIKE '%NLW%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS NLW,
          SUM(CASE WHEN TrackingCode LIKE 'NLI%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS NLI,
          SUM(CASE WHEN TrackingCode LIKE '%OML%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS OML
      FROM #BaseData
      GROUP BY EventName
      HAVING SUM(CASE WHEN TrackingCode LIKE '%NLW%' THEN ISNULL(Revenue, 0) ELSE 0 END) > 0
          OR SUM(CASE WHEN TrackingCode LIKE 'NLI%' THEN ISNULL(Revenue, 0) ELSE 0 END) > 0
          OR SUM(CASE WHEN TrackingCode LIKE '%OML%' THEN ISNULL(Revenue, 0) ELSE 0 END) > 0
      ORDER BY NLW DESC;

      -- 2. Special Events Data
      SELECT 
          'SpecialEvents' as ResultType,
          EventName,
          SUM(CASE WHEN TrackingCode LIKE '%NLW%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS NLW,
          SUM(CASE WHEN TrackingCode LIKE 'NLI%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS NLI,
          SUM(CASE WHEN TrackingCode LIKE '%OML%' THEN ISNULL(Revenue, 0) ELSE 0 END) AS OML
      FROM #BaseData
      WHERE EventName != 'Regular Store Item'
      GROUP BY EventName
      HAVING SUM(CASE WHEN TrackingCode LIKE '%NLW%' THEN ISNULL(Revenue, 0) ELSE 0 END) > 0
          OR SUM(CASE WHEN TrackingCode LIKE 'NLI%' THEN ISNULL(Revenue, 0) ELSE 0 END) > 0
          OR SUM(CASE WHEN TrackingCode LIKE '%OML%' THEN ISNULL(Revenue, 0) ELSE 0 END) > 0
      ORDER BY NLW DESC;

      -- 3. Date Wise Performance
      SELECT 
          'DateWise' as ResultType,
          OrderDateStr AS date,
          RawDate,
          CASE 
              WHEN LEN(ISNULL(TrackingCode, '')) > 0 THEN TrackingCode 
              ELSE EventName 
          END AS name,
          SUM(ISNULL(Revenue, 0)) AS revenue
      FROM #DateWiseBase
      GROUP BY OrderDateStr, RawDate, CASE WHEN LEN(ISNULL(TrackingCode, '')) > 0 THEN TrackingCode ELSE EventName END
      ORDER BY RawDate DESC, revenue DESC;

      -- 4. Special Events Newsletter Performance
      SELECT 
          'SpecialEventsPerformance' as ResultType,
          MAX(OrderDateStr) as date,
          EventName as name,
          'Campaign for ' + EventName as subject,
          'Promo' as type,
          0 as sent,
          0 as unsub,
          0 as [open],
          0 as openRate,
          0 as clicks,
          0 as clickOpen
      FROM #DateWiseBase
      WHERE EventName != 'Regular Store Item'
      GROUP BY EventName
      ORDER BY sent DESC;

      -- 4b. Overall Newsletter Performance
      SELECT 
          'OverallPerformance' as ResultType,
          MAX(OrderDateStr) as date,
          EventName as name,
          'Campaign for ' + EventName as subject,
          'Promo' as type,
          0 as sent,
          0 as unsub,
          0 as [open],
          0 as openRate,
          0 as clicks,
          0 as clickOpen
      FROM #DateWiseBase
      GROUP BY EventName
      ORDER BY sent DESC;

      -- 5. Breakup Summary
      SELECT 
          'BreakupSummary' as ResultType,
          CASE 
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%EDU%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%ACADEMY%' THEN 'Educational'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BONUS%' THEN 'Bonus Last Call'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%LAST%CALL%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%LASTCALL%' THEN 'Event Last Call'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%1%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP1%' THEN 'Follow-up 1'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%2%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP2%' THEN 'Follow-up 2'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%3%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP3%' THEN 'Follow-up 3'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP%' THEN 'Follow-up 1'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BANNER%' THEN 'Bottom Banner'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%TARGET%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%OML%' THEN 'Target Newsletter'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%NLW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%WESTERN%' THEN 'Western NL'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE 'NLI%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%INDIA%' THEN 'India NL'
              ELSE 'Others'
          END as type,
          COUNT(*) as count,
          SUM(ISNULL(Revenue, 0)) as revenue
      FROM #BaseData
      GROUP BY 
          CASE 
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%EDU%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%ACADEMY%' THEN 'Educational'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BONUS%' THEN 'Bonus Last Call'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%LAST%CALL%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%LASTCALL%' THEN 'Event Last Call'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%1%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP1%' THEN 'Follow-up 1'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%2%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP2%' THEN 'Follow-up 2'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%3%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP3%' THEN 'Follow-up 3'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP%' THEN 'Follow-up 1'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BANNER%' THEN 'Bottom Banner'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%TARGET%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%OML%' THEN 'Target Newsletter'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%NLW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%WESTERN%' THEN 'Western NL'
              WHEN UPPER(ISNULL(TrackingCode, '')) LIKE 'NLI%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%INDIA%' THEN 'India NL'
              ELSE 'Others'
          END
      ORDER BY revenue DESC;

      -- 6. Types Compared with Previous Period
      ;WITH CurrentStats AS (
          SELECT 
              CASE 
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%EDU%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%ACADEMY%' THEN 'Educational'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BONUS%' THEN 'Bonus Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%LAST%CALL%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%LASTCALL%' THEN 'Event Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%1%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP1%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%2%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP2%' THEN 'Follow-up 2'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%3%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP3%' THEN 'Follow-up 3'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BANNER%' THEN 'Bottom Banner'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%TARGET%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%OML%' THEN 'Target Newsletter'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%NLW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%WESTERN%' THEN 'Western NL'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE 'NLI%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%INDIA%' THEN 'India NL'
                  ELSE 'Others'
              END as type, 
              COUNT(*) as qty, SUM(ISNULL(Revenue, 0)) as revenue
          FROM #BaseData
          GROUP BY 
              CASE 
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%EDU%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%ACADEMY%' THEN 'Educational'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BONUS%' THEN 'Bonus Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%LAST%CALL%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%LASTCALL%' THEN 'Event Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%1%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP1%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%2%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP2%' THEN 'Follow-up 2'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%3%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP3%' THEN 'Follow-up 3'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BANNER%' THEN 'Bottom Banner'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%TARGET%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%OML%' THEN 'Target Newsletter'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%NLW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%WESTERN%' THEN 'Western NL'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE 'NLI%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%INDIA%' THEN 'India NL'
                  ELSE 'Others'
              END
      ),
      PrevStats AS (
          SELECT 
              CASE 
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%EDU%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%ACADEMY%' THEN 'Educational'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BONUS%' THEN 'Bonus Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%LAST%CALL%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%LASTCALL%' THEN 'Event Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%1%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP1%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%2%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP2%' THEN 'Follow-up 2'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%3%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP3%' THEN 'Follow-up 3'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BANNER%' THEN 'Bottom Banner'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%TARGET%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%OML%' THEN 'Target Newsletter'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%NLW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%WESTERN%' THEN 'Western NL'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE 'NLI%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%INDIA%' THEN 'India NL'
                  ELSE 'Others'
              END as type, 
              COUNT(*) as qty, SUM(ISNULL(Revenue, 0)) as revenue
          FROM #PrevBaseData
          GROUP BY 
              CASE 
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%EDU%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%ACADEMY%' THEN 'Educational'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BONUS%' THEN 'Bonus Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%LAST%CALL%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%LASTCALL%' THEN 'Event Last Call'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%1%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP1%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%2%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP2%' THEN 'Follow-up 2'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%3%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP3%' THEN 'Follow-up 3'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%FOLLOW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%FUP%' THEN 'Follow-up 1'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%BANNER%' THEN 'Bottom Banner'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%TARGET%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%OML%' THEN 'Target Newsletter'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE '%NLW%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%WESTERN%' THEN 'Western NL'
                  WHEN UPPER(ISNULL(TrackingCode, '')) LIKE 'NLI%' OR UPPER(ISNULL(TrackingCode, '')) LIKE '%INDIA%' THEN 'India NL'
                  ELSE 'Others'
              END
      )
      SELECT 
          'TypesCompared' as ResultType,
          ISNULL(c.type, p.type) as type,
          ISNULL(c.qty, 0) as count,
          ISNULL(p.qty, 0) as prevCount,
          ISNULL(c.revenue, 0) as revenue,
          ISNULL(p.revenue, 0) as prevRevenue,
          CASE WHEN ISNULL(p.qty, 0) = 0 THEN 100.0 ELSE ((ISNULL(c.qty, 0) * 1.0 - ISNULL(p.qty, 0)) / ISNULL(p.qty, 0)) * 100 END as countPct,
          CASE WHEN ISNULL(p.revenue, 0) = 0 THEN 100.0 ELSE ((ISNULL(c.revenue, 0) - ISNULL(p.revenue, 0)) / NULLIF(ISNULL(p.revenue, 0), 0)) * 100 END as revPct
      FROM CurrentStats c
      FULL OUTER JOIN PrevStats p ON c.type = p.type
      ORDER BY ISNULL(c.revenue, 0) DESC;

      -- 6b. Events Compared with Previous Period
      ;WITH CurrentEventStats AS (
          SELECT EventName, COUNT(*) as qty, SUM(ISNULL(Revenue, 0)) as revenue
          FROM #BaseData
          WHERE EventName != 'Regular Store Item'
          GROUP BY EventName
      ),
      PrevEventStats AS (
          SELECT EventName, COUNT(*) as qty, SUM(ISNULL(Revenue, 0)) as revenue
          FROM #PrevBaseData
          WHERE EventName != 'Regular Store Item'
          GROUP BY EventName
      )
      SELECT 
          'EventsCompared' as ResultType,
          ISNULL(c.EventName, p.EventName) as type,
          ISNULL(c.qty, 0) as count,
          ISNULL(p.qty, 0) as prevCount,
          ISNULL(c.revenue, 0) as revenue,
          ISNULL(p.revenue, 0) as prevRevenue,
          CASE WHEN ISNULL(p.qty, 0) = 0 THEN 100.0 ELSE ((ISNULL(c.qty, 0) * 1.0 - ISNULL(p.qty, 0)) / ISNULL(p.qty, 0)) * 100 END as countPct,
          CASE WHEN ISNULL(p.revenue, 0) = 0 THEN 100.0 ELSE ((ISNULL(c.revenue, 0) - ISNULL(p.revenue, 0)) / NULLIF(ISNULL(p.revenue, 0), 0)) * 100 END as revPct
      FROM CurrentEventStats c
      FULL OUTER JOIN PrevEventStats p ON c.EventName = p.EventName
      ORDER BY ISNULL(c.revenue, 0) DESC;

      -- 7. Current Year Monthly Summary
      SELECT 
          'CurrentYearSummary' as ResultType,
          FORMAT(OrderDate, 'MMM yyyy') as monthYear,
          MONTH(OrderDate) as monthNum,
          SUM(ISNULL(Revenue, 0)) as revenue
      FROM #CurrYearBase
      GROUP BY 
          FORMAT(OrderDate, 'MMM yyyy'),
          MONTH(OrderDate)
      ORDER BY monthNum;

      -- 8. Previous Year Monthly Summary
      SELECT 
          'PreviousYearSummary' as ResultType,
          FORMAT(OrderDate, 'MMM yyyy') as monthYear,
          MONTH(OrderDate) as monthNum,
          SUM(ISNULL(Revenue, 0)) as revenue
      FROM #PrevYearBase
      GROUP BY 
          FORMAT(OrderDate, 'MMM yyyy'),
          MONTH(OrderDate)
      ORDER BY monthNum;
    `;


    const result = await request.query(query);

    const kpiResult = result.recordsets[0] && result.recordsets[0][0] ? result.recordsets[0][0] : { NLW: 0, NLI: 0, OML: 0 };
    const overallEventsResult = result.recordsets[1] || [];
    const specialEventsResult = result.recordsets[2] || [];
    const dateWiseResult = result.recordsets[3] || [];
    const specialEventsPerformanceResult = result.recordsets[4] || [];
    const overallPerformanceResult = result.recordsets[5] || [];
    const breakupSummaryResult = result.recordsets[6] || [];
    const typesComparedResult = result.recordsets[7] || [];
    const eventsComparedResult = result.recordsets[8] || [];
    const currentYearSummaryResult = result.recordsets[9] || [];
    const previousYearSummaryResult = result.recordsets[10] || [];

    res.json({
      kpiData: {
        western: parseFloat(Number(kpiResult.NLW || 0).toFixed(2)),
        targeted: parseFloat(Number(kpiResult.OML || 0).toFixed(2)),
        india: parseFloat(Number(kpiResult.NLI || 0).toFixed(2)),
        overall: parseFloat((Number(kpiResult.NLW || 0) + Number(kpiResult.OML || 0) + Number(kpiResult.NLI || 0)).toFixed(2))
      },
      overallEventsData: overallEventsResult.map((item, idx) => ({
        id: idx + 1,
        name: item.EventName,
        nlw: parseFloat(Number(item.NLW || 0).toFixed(2)),
        nli: parseFloat(Number(item.NLI || 0).toFixed(2)),
        oml: parseFloat(Number(item.OML || 0).toFixed(2))
      })),
      specialEventsData: specialEventsResult.map((item, idx) => ({
        id: idx + 1,
        name: item.EventName,
        nlw: parseFloat(Number(item.NLW || 0).toFixed(2)),
        nli: parseFloat(Number(item.NLI || 0).toFixed(2)),
        oml: parseFloat(Number(item.OML || 0).toFixed(2))
      })),
      dateWisePerformance: dateWiseResult.map((item, idx) => ({
        id: idx + 1,
        date: item.date,
        name: item.name,
        revenue: parseFloat(Number(item.revenue || 0).toFixed(2))
      })),
      specialEventsPerformanceData: specialEventsPerformanceResult.map((item, idx) => ({
        id: idx + 1,
        date: item.date,
        name: item.name,
        subject: item.subject,
        type: item.type,
        sent: item.sent,
        unsub: item.unsub,
        open: item.open,
        openRate: Number(item.openRate || 0),
        clicks: item.clicks,
        clickOpen: Number(item.clickOpen || 0)
      })),
      overallPerformanceData: overallPerformanceResult.map((item, idx) => ({
        id: idx + 1,
        date: item.date,
        name: item.name,
        subject: item.subject,
        type: item.type,
        sent: item.sent,
        unsub: item.unsub,
        open: item.open,
        openRate: Number(item.openRate || 0),
        clicks: item.clicks,
        clickOpen: Number(item.clickOpen || 0)
      })),
      breakupSummaryData: breakupSummaryResult.map((item, idx) => ({
        id: idx + 1,
        type: item.type,
        count: item.count,
        revenue: Number(item.revenue || 0)
      })),
      typesComparedData: typesComparedResult.map((item, idx) => ({
        id: idx + 1,
        type: item.type,
        count: item.count,
        prevCount: item.prevCount,
        countPct: item.countPct !== null ? Number(item.countPct) : null,
        revenue: Number(item.revenue || 0),
        prevRevenue: Number(item.prevRevenue || 0),
        revPct: item.revPct !== null ? Number(item.revPct) : null
      })),
      eventsComparedData: eventsComparedResult.map((item, idx) => ({
        id: idx + 1,
        type: item.type,
        count: item.count,
        prevCount: item.prevCount,
        countPct: item.countPct !== null ? Number(item.countPct) : null,
        revenue: Number(item.revenue || 0),
        prevRevenue: Number(item.prevRevenue || 0),
        revPct: item.revPct !== null ? Number(item.revPct) : null
      })),
      currentYearSummaryData: currentYearSummaryResult.map((item) => ({
        monthYear: item.monthYear,
        monthNum: item.monthNum,
        revenue: Number(item.revenue || 0)
      })),
      previousYearSummaryData: previousYearSummaryResult.map((item) => ({
        monthYear: item.monthYear,
        monthNum: item.monthNum,
        revenue: Number(item.revenue || 0)
      }))
    });

  } catch (error) {
    console.error('Error fetching newsletter dashboard data:', error);
    res.status(500).json({ message: 'Failed to load newsletter data', error: error.message });
  }
};

// 4. SEO Dashboard


// 4. SEO Dashboard

