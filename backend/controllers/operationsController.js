import { connectMSSQL } from '../config/mssql.js';

export const getOperationalDashboard = async (req, res) => {
    try {
        const { startDate, endDate, _period = 'daily', orderPage = 1, refundPage = 1, pageSize = 10 } = req.query;

        const parsedOrderPage = parseInt(orderPage) || 1;
        const parsedRefundPage = parseInt(refundPage) || 1;
        const parsedPageSize = parseInt(pageSize) || 10;

        const orderOffset = (parsedOrderPage - 1) * parsedPageSize;
        const refundOffset = (parsedRefundPage - 1) * parsedPageSize;

        const pool = await connectMSSQL();
        if (!pool) return res.status(500).json({ message: 'Database connection failed' });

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

        request.input('orderOffset', orderOffset);
        request.input('refundOffset', refundOffset);
        request.input('pageSize', parsedPageSize);

        const diffTime = Math.abs(eDate - sDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        let dateSelectSql = "CONVERT(varchar, CAST(GP.OrderDate AS DATE), 107)";
        let dateGroupSql = "CAST(GP.OrderDate AS DATE)";
        let dateSortSql = "MIN(CAST(GP.OrderDate AS DATE))";

        if (diffDays <= 1) {
            dateSelectSql = "FORMAT(MIN(GP.OrderDate), 'HH:00')";
            dateGroupSql = "FORMAT(GP.OrderDate, 'HH:00')";
        } else if (diffDays <= 31) {
            dateSelectSql = "FORMAT(MIN(GP.OrderDate), 'MMM dd')";
            dateGroupSql = "CAST(GP.OrderDate AS DATE)";
        } else if (diffDays <= 90) {
            dateSelectSql = "CONCAT('Week ', DATEPART(iso_week, MIN(GP.OrderDate)))";
            dateGroupSql = "DATEPART(iso_week, GP.OrderDate)";
        } else {
            dateSelectSql = "FORMAT(MIN(GP.OrderDate), 'MMM yyyy')";
            dateGroupSql = "FORMAT(GP.OrderDate, 'yyyy-MM')";
        }

        const query = `
      -- RESULT 0: KPIs (Revenue, Orders, Completed, Pending, Cancelled, Refunds, Customers)
      ;WITH ValidOrders AS (
          SELECT PA.OrderId, PA.Amount, ORD.OrderStatusId, PA.TypeId, GP.OrderDate, SL.CustomerId
          FROM Payment PA WITH (NOLOCK)
          INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
          INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
          LEFT JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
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
          WHERE SL.ShopId = 1 
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL) 
         AND TestAccounts.CustomerId IS NULL 
            AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE)
      )
      SELECT 
          (SELECT SUM(Amount) FROM ValidOrders WHERE TypeId <> 19 AND (OrderStatusId <> 6 OR OrderStatusId IS NULL)) as TotalRevenue,
          (SELECT COUNT(DISTINCT OrderId) FROM ValidOrders WHERE TypeId <> 19 AND (OrderStatusId <> 6 OR OrderStatusId IS NULL)) as TotalOrders,
          (SELECT COUNT(DISTINCT OrderId) FROM ValidOrders WHERE TypeId <> 19 AND OrderStatusId = 3) as CompletedOrders,
          (SELECT COUNT(DISTINCT OrderId) FROM ValidOrders WHERE TypeId <> 19 AND OrderStatusId IN (1, 2)) as PendingOrders,
          (SELECT COUNT(DISTINCT OrderId) FROM ValidOrders WHERE OrderStatusId = 6) as CancelledOrders,
          (SELECT SUM(Amount) FROM ValidOrders WHERE TypeId = 19) as TotalRefunds,
          (SELECT COUNT(DISTINCT CustomerId) FROM ValidOrders WHERE TypeId <> 19 AND (OrderStatusId <> 6 OR OrderStatusId IS NULL) AND CustomerId IS NOT NULL) as TotalCustomers;

      -- RESULT 1: Revenue & Order Trend
      SELECT 
          ${dateSelectSql} AS DateStr,
          SUM(PA.Amount) as Revenue,
          COUNT(DISTINCT PA.OrderId) as Orders
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId
      INNER JOIN Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId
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
      WHERE SL.ShopId = 1  AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND POD.USDPrice <> 0
      GROUP BY ${dateGroupSql}
      ORDER BY ${dateSortSql} ASC;

      -- RESULT 2: Order Status Distribution
      SELECT 
          ISNULL(OS.StatusName, 'Unknown') as StatusName,
          COUNT(DISTINCT PA.OrderId) as Count
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId
      INNER JOIN Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId
      LEFT JOIN OrderStatus OS WITH (NOLOCK) ON ORD.OrderStatusId = OS.OrderStatusId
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
      WHERE SL.ShopId = 1  AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND POD.USDPrice <> 0
      GROUP BY OS.StatusName;

      -- RESULT 3: Refund & Cancellation Trend
      SELECT 
          ${dateSelectSql} AS DateStr,
          COUNT(DISTINCT CASE WHEN ORD.OrderStatusId = 6 THEN PA.OrderId END) as Cancellations,
          SUM(CASE WHEN PA.TypeId = 19 THEN PA.Amount ELSE 0 END) as Refunds
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId
      INNER JOIN Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId
      LEFT JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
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
      WHERE SL.ShopId = 1  AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND POD.USDPrice <> 0
      GROUP BY ${dateGroupSql}
      ORDER BY MIN(CAST(GP.OrderDate AS DATE)) ASC;

      -- RESULT 4: Recent Activity (Orders)
      ;WITH TempRevenueItems AS (
          SELECT 
              POD.SelectedListId as OrderId,
              POD.SelectedItemId,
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
          FROM Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK)
          INNER JOIN SelectedItem SI2 WITH (NOLOCK) ON POD.SelectedListId = SI2.SelectedListId AND POD.SelectedItemId = SI2.SelectedItemId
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
          WHERE POD.USDPrice <> 0
      )
      SELECT
          ORD.OrderId,
          CONVERT(varchar, CAST(GP.OrderDate AS DATE), 107) AS DateStr,
          ISNULL(TRI.NetRevenue, 0) as Revenue,
          ISNULL(OS.StatusName, 'Unknown') as Status,
          'Order' as ActivityType,
          LTRIM(RTRIM(ISNULL(C.FirstName, '') + ' ' + ISNULL(C.LastName, ''))) as UserName,
          ISNULL(PAT.Name, 'Unknown Product') as ProductName,
          SI.ProductId as ProductId
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SL.SelectedListId = SI.SelectedListId
      LEFT JOIN OrderStatus OS WITH (NOLOCK) ON ORD.OrderStatusId = OS.OrderStatusId
      LEFT JOIN Contact C WITH (NOLOCK) ON PA.ContactId = C.ContactId
      LEFT JOIN TempRevenueItems TRI WITH (NOLOCK) ON TRI.OrderId = PA.OrderId AND TRI.SelectedItemId = SI.SelectedItemId
      LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = SI.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
      LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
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
      WHERE SL.ShopId = 1 AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND ISNULL(TRI.NetRevenue, 0) > 0
      ORDER BY CAST(GP.OrderDate AS DATE) DESC, ORD.OrderId DESC, SI.SelectedItemId ASC
      OFFSET @orderOffset ROWS FETCH NEXT @pageSize ROWS ONLY;

      -- RESULT 5: Order Count
      ;WITH TempRevenueItems AS (
          SELECT 
              POD.SelectedListId as OrderId,
              POD.SelectedItemId,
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
          FROM Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK)
          INNER JOIN SelectedItem SI2 WITH (NOLOCK) ON POD.SelectedListId = SI2.SelectedListId AND POD.SelectedItemId = SI2.SelectedItemId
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
          WHERE POD.USDPrice <> 0
      )
      SELECT COUNT(SI.SelectedItemId) as TotalCount
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SL.SelectedListId = SI.SelectedListId
      LEFT JOIN TempRevenueItems TRI WITH (NOLOCK) ON TRI.OrderId = PA.OrderId AND TRI.SelectedItemId = SI.SelectedItemId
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
      WHERE SL.ShopId = 1 AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND ISNULL(TRI.NetRevenue, 0) > 0;

      -- RESULT 6: Recent Activity (Cancellations)
      ;WITH TempRevenueItems AS (
          SELECT 
              POD.SelectedListId as OrderId,
              POD.SelectedItemId,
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
          FROM Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK)
          INNER JOIN SelectedItem SI2 WITH (NOLOCK) ON POD.SelectedListId = SI2.SelectedListId AND POD.SelectedItemId = SI2.SelectedItemId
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
          WHERE POD.USDPrice <> 0
      )
      SELECT
          PA.OrderId,
          CONVERT(varchar, CAST(GP.OrderDate AS DATE), 107) AS DateStr,
          ISNULL(TRI.NetRevenue, 0) as Amount,
          'Cancelled' as Status,
          'Cancellation' as ActivityType,
          LTRIM(RTRIM(ISNULL(C.FirstName, '') + ' ' + ISNULL(C.LastName, ''))) as UserName,
          ISNULL(PAT.Name, 'Unknown Product') as ProductName,
          SI.ProductId as ProductId
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SL.SelectedListId = SI.SelectedListId
      LEFT JOIN Contact C WITH (NOLOCK) ON PA.ContactId = C.ContactId
      LEFT JOIN TempRevenueItems TRI WITH (NOLOCK) ON TRI.OrderId = PA.OrderId AND TRI.SelectedItemId = SI.SelectedItemId
      LEFT JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = SI.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
      LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
      WHERE ORD.OrderStatusId = 6 AND SL.ShopId = 1 AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND ISNULL(TRI.NetRevenue, 0) > 0
      ORDER BY CAST(GP.OrderDate AS DATE) DESC, PA.OrderId DESC, SI.SelectedItemId ASC
      OFFSET @refundOffset ROWS FETCH NEXT @pageSize ROWS ONLY;

      -- RESULT 7: Cancellation Count
      ;WITH TempRevenueItems AS (
          SELECT 
              POD.SelectedListId as OrderId,
              POD.SelectedItemId,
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
          FROM Vaaak.ProductwiseOrderDetail POD WITH (NOLOCK)
          INNER JOIN SelectedItem SI2 WITH (NOLOCK) ON POD.SelectedListId = SI2.SelectedListId AND POD.SelectedItemId = SI2.SelectedItemId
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
          WHERE POD.USDPrice <> 0
      )
      SELECT COUNT(SI.SelectedItemId) as TotalCount
      FROM Payment PA WITH (NOLOCK)
      INNER JOIN GenericPayment GP WITH (NOLOCK) ON PA.PaymentId = GP.PaymentId
      INNER JOIN [Order] ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId
      INNER JOIN SelectedList SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId
      INNER JOIN SelectedItem SI WITH (NOLOCK) ON SL.SelectedListId = SI.SelectedListId
      LEFT JOIN TempRevenueItems TRI WITH (NOLOCK) ON TRI.OrderId = PA.OrderId AND TRI.SelectedItemId = SI.SelectedItemId
      WHERE ORD.OrderStatusId = 6 AND SL.ShopId = 1 AND CAST(GP.OrderDate AS DATE) >= CAST(@startDate AS DATE) AND CAST(GP.OrderDate AS DATE) <= CAST(@endDate AS DATE) AND ISNULL(TRI.NetRevenue, 0) > 0;
    `;

        const result = await request.query(query);

        const kpis = result.recordsets[0]?.[0] || { TotalRevenue: 0, TotalOrders: 0, CompletedOrders: 0, PendingOrders: 0, CancelledOrders: 0, TotalRefunds: 0 };
        const trends = result.recordsets[1] || [];
        const orderStatus = result.recordsets[2] || [];
        const refundCancelTrends = result.recordsets[3] || [];
        const recentOrders = result.recordsets[4] || [];
        const totalOrders = result.recordsets[5]?.[0]?.TotalCount || 0;
        const recentCancellations = result.recordsets[6] || [];
        const totalCancellations = result.recordsets[7]?.[0]?.TotalCount || 0;

        res.json({
            kpis: {
                revenue: kpis.TotalRevenue || 0,
                orders: kpis.TotalOrders || 0,
                completed: kpis.CompletedOrders || 0,
                pending: kpis.PendingOrders || 0,
                cancelled: kpis.CancelledOrders || 0,
                refunds: kpis.TotalRefunds || 0
            },
            charts: {
                trends,
                orderStatus,
                refundCancelTrends
            },
            alerts: {
                highCancellations: (kpis.CancelledOrders / Math.max(kpis.TotalOrders, 1)) > 0.05,
                highRefunds: (kpis.TotalRefunds / Math.max(kpis.TotalRevenue, 1)) > 0.05,
                pendingOrdersCount: kpis.PendingOrders,
            },
            recentActivity: {
                orders: recentOrders,
                cancellations: recentCancellations,
                ordersTotal: totalOrders,
                cancellationsTotal: totalCancellations
            }
        });

    } catch (error) {
        console.error("Operational Dashboard Error:", error);
        res.status(500).json({ message: 'Failed to load operational data', error: error.message });
    }
};
