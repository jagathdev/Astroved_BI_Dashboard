export const getExecutiveDashboardQuery = (startDate, endDate) => `
          DECLARE @today DATE = ${endDate ? 'CAST(@p_endDate AS DATE)' : 'CAST(GETDATE() AS DATE)'};
          DECLARE @startDate DATE = ${startDate ? 'CAST(@p_startDate AS DATE)' : 'NULL'};
          DECLARE @yesterday DATE = DATEADD(day, -1, @today);
          
          DECLARE @thisMonth INT = MONTH(@today);
          DECLARE @thisYear INT = YEAR(@today);
          DECLARE @lastMonth INT = CASE WHEN @thisMonth = 1 THEN 12 ELSE @thisMonth - 1 END;
          DECLARE @lastMonthYear INT = CASE WHEN @thisMonth = 1 THEN @thisYear - 1 ELSE @thisYear END;
          DECLARE @lastYear INT = @thisYear - 1;

          -- We need enough data in TempBaseOrders to support YTD and Last YTD calculations.
          -- So the base data must start at least on Jan 1st of @lastYear, or earlier if @startDate is earlier.
          DECLARE @minRequiredDate DATE = DATEFROMPARTS(@lastYear, 1, 1);
          DECLARE @baseDataStart DATE = CASE 
              WHEN @startDate IS NOT NULL AND @startDate < @minRequiredDate THEN @startDate
              ELSE @minRequiredDate
          END;

          -- 0. KPI Query
          ;WITH ValidOrders AS (
              SELECT 
                  PA.OrderId, SL.CustomerId, CAST(GP.OrderDate AS DATE) as OrderDateVal, PA.Amount
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON PA.OrderId = SL.SelectedListId         
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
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
              WHERE PA.TypeId <> 19
              AND (ORD.OrderStatusId <> 6 OR ORD.OrderStatusId IS NULL)
              AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
              AND TestAccounts.CustomerId IS NULL                
              AND SL.ShopId = 1
              AND GP.OrderDate >= @baseDataStart
              AND CAST(GP.OrderDate AS DATE) <= @today
          ),
          TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
              (SELECT COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @today THEN NetRevenue ELSE 0 END), 0) FROM TempBaseOrders) AS dailyRevenue,
              (SELECT COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @yesterday THEN NetRevenue ELSE 0 END), 0) FROM TempBaseOrders) AS yesterdayRevenue,
              (SELECT COALESCE(SUM(CASE WHEN MONTH(OrderDate) = @thisMonth AND YEAR(OrderDate) = @thisYear THEN NetRevenue ELSE 0 END), 0) FROM TempBaseOrders) AS mtdRevenue,
              (SELECT COALESCE(SUM(CASE WHEN MONTH(OrderDate) = @lastMonth AND YEAR(OrderDate) = @lastMonthYear AND DAY(OrderDate) <= DAY(@today) THEN NetRevenue ELSE 0 END), 0) FROM TempBaseOrders) AS lastMtdRevenue,
              (SELECT COALESCE(SUM(CASE WHEN YEAR(OrderDate) = @thisYear THEN NetRevenue ELSE 0 END), 0) FROM TempBaseOrders) AS ytdRevenue,
              (SELECT COALESCE(SUM(CASE WHEN YEAR(OrderDate) = @lastYear AND MONTH(OrderDate) <= @thisMonth AND DAY(OrderDate) <= DAY(@today) THEN NetRevenue ELSE 0 END), 0) FROM TempBaseOrders) AS lastYtdRevenue,
              (SELECT COUNT(DISTINCT CASE WHEN OrderDateVal = @today THEN OrderId END) FROM ValidOrders) AS dailyOrders,
              (SELECT COUNT(DISTINCT CASE WHEN OrderDateVal = @yesterday THEN OrderId END) FROM ValidOrders) AS yesterdayOrders,
              (SELECT COUNT(DISTINCT CASE WHEN OrderDateVal = @today THEN CustomerId END) FROM ValidOrders WHERE CustomerId IS NOT NULL) AS dailyCustomers,
              (SELECT COUNT(DISTINCT CASE WHEN OrderDateVal = @yesterday THEN CustomerId END) FROM ValidOrders WHERE CustomerId IS NOT NULL) AS yesterdayCustomers,
              (SELECT COUNT(DISTINCT CASE WHEN MONTH(OrderDateVal) = @thisMonth AND YEAR(OrderDateVal) = @thisYear THEN CustomerId END) FROM ValidOrders WHERE CustomerId IS NOT NULL) AS mtdCustomers,
              (SELECT COUNT(DISTINCT CASE WHEN MONTH(OrderDateVal) = @lastMonth AND YEAR(OrderDateVal) = @lastMonthYear AND DAY(OrderDateVal) <= DAY(@today) THEN CustomerId END) FROM ValidOrders WHERE CustomerId IS NOT NULL) AS lastMtdCustomers;

          -- 1. This Week Trend
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
              CONVERT(varchar, CAST(OrderDate AS DATE), 107) AS date,
              SUM(NetRevenue) AS revenue,
              COUNT(DISTINCT OrderId) AS orders
          FROM TempBaseOrders
          WHERE CAST(OrderDate AS DATE) >= DATEADD(day, -6, @today)
          GROUP BY CAST(OrderDate AS DATE)
          ORDER BY CAST(OrderDate AS DATE);

          -- 2. This Month Trend
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
              CONVERT(varchar, CAST(OrderDate AS DATE), 107) AS date,
              SUM(NetRevenue) AS revenue,
              COUNT(DISTINCT OrderId) AS orders
          FROM TempBaseOrders
          WHERE MONTH(OrderDate) = @thisMonth AND YEAR(OrderDate) = @thisYear
          GROUP BY CAST(OrderDate AS DATE)
          ORDER BY CAST(OrderDate AS DATE);

          -- 3. This Year Trend
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT 
              DATENAME(month, OrderDate) + ' ' + CAST(YEAR(OrderDate) AS VARCHAR) AS date,
              SUM(NetRevenue) AS revenue,
              COUNT(DISTINCT OrderId) AS orders
          FROM TempBaseOrders
          WHERE YEAR(OrderDate) = @thisYear
          GROUP BY DATENAME(month, OrderDate), MONTH(OrderDate), YEAR(OrderDate)
          ORDER BY YEAR(OrderDate), MONTH(OrderDate);

          -- 3a. Last Week Trend
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT CONVERT(varchar, CAST(OrderDate AS DATE), 107) AS date, SUM(NetRevenue) AS revenue, COUNT(DISTINCT OrderId) AS orders
          FROM TempBaseOrders
          WHERE CAST(OrderDate AS DATE) >= DATEADD(day, -13, @today) AND CAST(OrderDate AS DATE) < DATEADD(day, -6, @today)
          GROUP BY CAST(OrderDate AS DATE) ORDER BY CAST(OrderDate AS DATE);

          -- 3b. Last Month Trend
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT CONVERT(varchar, CAST(OrderDate AS DATE), 107) AS date, SUM(NetRevenue) AS revenue, COUNT(DISTINCT OrderId) AS orders
          FROM TempBaseOrders
          WHERE MONTH(OrderDate) = @lastMonth AND YEAR(OrderDate) = @lastMonthYear
          GROUP BY CAST(OrderDate AS DATE) ORDER BY CAST(OrderDate AS DATE);

          -- 3c. Last Year Trend
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT DATENAME(month, OrderDate) + ' ' + CAST(YEAR(OrderDate) AS VARCHAR) AS date, SUM(NetRevenue) AS revenue, COUNT(DISTINCT OrderId) AS orders
          FROM TempBaseOrders
          WHERE YEAR(OrderDate) = @lastYear
          GROUP BY DATENAME(month, OrderDate), MONTH(OrderDate), YEAR(OrderDate) ORDER BY YEAR(OrderDate), MONTH(OrderDate);

          -- We omit Refunds & Cancellations directly here because querying them via 10-table join takes > 2 minutes and causes API timeouts.
          -- The Frontend will display empty states or mock data until the DB indexes are optimized.

          -- 6. Recent Orders (Week)
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT TOP 10 B.OrderId as id, C.CustomerId as customerId, MAX(ISNULL(C.FirstName, '') + ' ' + ISNULL(C.LastName, '')) as customer, SUM(B.NetRevenue) as amount, MAX(OS.StatusName) as status, MAX(B.OrderDate) as time,
          (
              SELECT TOP 1 PAT.Name 
              FROM TempBaseOrders TB
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = TB.ProductId
              LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              WHERE TB.OrderId = B.OrderId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          ) as productName
          FROM TempBaseOrders B
          LEFT JOIN Contact C WITH (NOLOCK) ON B.ContactId = C.ContactId
          LEFT JOIN [Order] ORD WITH (NOLOCK) ON B.OrderId = ORD.OrderId
          LEFT JOIN OrderStatus OS WITH (NOLOCK) ON ORD.OrderStatusId = OS.OrderStatusId
          WHERE B.OrderDate >= DATEADD(day, -7, @today) AND B.NetRevenue > 0
          GROUP BY B.OrderId, C.CustomerId
          ORDER BY time DESC, B.OrderId DESC;

          -- 7. Recent Orders (Month)
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT TOP 10 B.OrderId as id, C.CustomerId as customerId, MAX(ISNULL(C.FirstName, '') + ' ' + ISNULL(C.LastName, '')) as customer, SUM(B.NetRevenue) as amount, MAX(OS.StatusName) as status, MAX(B.OrderDate) as time,
          (
              SELECT TOP 1 PAT.Name 
              FROM TempBaseOrders TB
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = TB.ProductId
              LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              WHERE TB.OrderId = B.OrderId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          ) as productName
          FROM TempBaseOrders B
          LEFT JOIN Contact C WITH (NOLOCK) ON B.ContactId = C.ContactId
          LEFT JOIN [Order] ORD WITH (NOLOCK) ON B.OrderId = ORD.OrderId
          LEFT JOIN OrderStatus OS WITH (NOLOCK) ON ORD.OrderStatusId = OS.OrderStatusId
          WHERE MONTH(B.OrderDate) = @thisMonth AND YEAR(B.OrderDate) = @thisYear AND B.NetRevenue > 0
          GROUP BY B.OrderId, C.CustomerId
          ORDER BY time DESC, B.OrderId DESC;

          -- 8. Recent Orders (Year)
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT TOP 10 B.OrderId as id, C.CustomerId as customerId, MAX(ISNULL(C.FirstName, '') + ' ' + ISNULL(C.LastName, '')) as customer, SUM(B.NetRevenue) as amount, MAX(OS.StatusName) as status, MAX(B.OrderDate) as time,
          (
              SELECT TOP 1 PAT.Name 
              FROM TempBaseOrders TB
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = TB.ProductId
              LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              WHERE TB.OrderId = B.OrderId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          ) as productName
          FROM TempBaseOrders B
          LEFT JOIN Contact C WITH (NOLOCK) ON B.ContactId = C.ContactId
          LEFT JOIN [Order] ORD WITH (NOLOCK) ON B.OrderId = ORD.OrderId
          LEFT JOIN OrderStatus OS WITH (NOLOCK) ON ORD.OrderStatusId = OS.OrderStatusId
          WHERE YEAR(B.OrderDate) = @thisYear AND B.NetRevenue > 0
          GROUP BY B.OrderId, C.CustomerId
          ORDER BY time DESC, B.OrderId DESC;

          -- 9. Recent Orders (Day)
          ;WITH TempBaseOrders AS (
SELECT 
              GP.OrderDate,
              PA.OrderId,
              PA.ContactId,
              PA.TypeId,
              ORD.OrderStatusId,
              ODE.OrderDetailStatusId,
              SI.ProductId,
              SI.SelectedItemId,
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
          WHERE POD.USDPrice <> 0
          AND PA.TypeId <> 19
          AND ODE.OrderDetailStatusId <> 6        
          AND ORD.OrderStatusId <> 6        
          AND (GP.Code <> '9999999999' OR GP.Code IS NULL)        
          AND TestAccounts.CustomerId IS NULL                
          AND SL.ShopId = 1
          AND GP.OrderDate >= @baseDataStart
          AND CAST(GP.OrderDate AS DATE) <= @today
)
SELECT TOP 10 B.OrderId as id, C.CustomerId as customerId, MAX(ISNULL(C.FirstName, '') + ' ' + ISNULL(C.LastName, '')) as customer, SUM(B.NetRevenue) as amount, MAX(OS.StatusName) as status, MAX(B.OrderDate) as time,
          (
              SELECT TOP 1 PAT.Name 
              FROM TempBaseOrders TB
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = TB.ProductId
              LEFT JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              WHERE TB.OrderId = B.OrderId AND PT.ShopId = 1 AND PT.LocaleId = 1    
          ) as productName
          FROM TempBaseOrders B
          LEFT JOIN Contact C WITH (NOLOCK) ON B.ContactId = C.ContactId
          LEFT JOIN [Order] ORD WITH (NOLOCK) ON B.OrderId = ORD.OrderId
          LEFT JOIN OrderStatus OS WITH (NOLOCK) ON ORD.OrderStatusId = OS.OrderStatusId
          WHERE CAST(B.OrderDate AS DATE) = @today AND B.NetRevenue > 0
          GROUP BY B.OrderId, C.CustomerId
          ORDER BY time DESC, B.OrderId DESC;          
        `;
