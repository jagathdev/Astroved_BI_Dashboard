export const getDashboardQuery_1 = () => `
              DECLARE @targetDate DATE = CAST(@dailyDate AS DATE);
              DECLARE @prevDate DATE = DATEADD(day, -1, @targetDate);

              WITH BaseOrders AS (
                SELECT 
                  GP.OrderDate,
                  POD.Currency,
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
                AND CAST(GP.OrderDate AS DATE) IN (@targetDate, @prevDate)
              )
              SELECT 
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @targetDate THEN NetRevenue ELSE 0 END), 0) AS currentRevenue,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @prevDate THEN NetRevenue ELSE 0 END), 0) AS previousRevenue,
                COUNT(DISTINCT CASE WHEN CAST(OrderDate AS DATE) = @targetDate THEN OrderDate END) AS currentOrders,
                COUNT(DISTINCT CASE WHEN CAST(OrderDate AS DATE) = @prevDate THEN OrderDate END) AS previousOrders,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @targetDate THEN (CASE WHEN Currency='INR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS currentINR,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @targetDate THEN (CASE WHEN Currency='USD' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS currentUSD,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @targetDate THEN (CASE WHEN Currency='MYR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS currentMYR,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @prevDate THEN (CASE WHEN Currency='INR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS prevINR,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @prevDate THEN (CASE WHEN Currency='USD' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS prevUSD,
                COALESCE(SUM(CASE WHEN CAST(OrderDate AS DATE) = @prevDate THEN (CASE WHEN Currency='MYR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS prevMYR
              FROM BaseOrders
              WHERE CAST(OrderDate AS DATE) IN (@targetDate, @prevDate)
            `;

export const getDashboardQuery_2 = () => `
              DECLARE @rangeStart DATE = CAST(@startDate AS DATE);
              DECLARE @rangeEnd DATE = CAST(@endDate AS DATE);
              DECLARE @prevRangeStart DATE = DATEADD(day, -DATEDIFF(day, @rangeStart, @rangeEnd) - 1, @rangeStart);
              DECLARE @prevRangeEnd DATE = DATEADD(day, -1, @rangeStart);

              

              

              -- 1. KPI Data (Result Set 0)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 
                COALESCE(SUM(CASE WHEN OrderDate >= @rangeStart AND OrderDate <= @rangeEnd THEN NetRevenue ELSE 0 END), 0) AS currentRevenue,
                COALESCE(SUM(CASE WHEN OrderDate >= @prevRangeStart AND OrderDate <= @prevRangeEnd THEN NetRevenue ELSE 0 END), 0) AS previousRevenue,
                COUNT(DISTINCT CASE WHEN OrderDate >= @rangeStart AND OrderDate <= @rangeEnd THEN OrderDate END) AS currentOrders,
                COUNT(DISTINCT CASE WHEN OrderDate >= @prevRangeStart AND OrderDate <= @prevRangeEnd THEN OrderDate END) AS previousOrders,
                COALESCE(SUM(CASE WHEN OrderDate >= @rangeStart AND OrderDate <= @rangeEnd THEN (CASE WHEN Currency='INR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS currentINR,
                COALESCE(SUM(CASE WHEN OrderDate >= @rangeStart AND OrderDate <= @rangeEnd THEN (CASE WHEN Currency='USD' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS currentUSD,
                COALESCE(SUM(CASE WHEN OrderDate >= @rangeStart AND OrderDate <= @rangeEnd THEN (CASE WHEN Currency='MYR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS currentMYR,
                COALESCE(SUM(CASE WHEN OrderDate >= @prevRangeStart AND OrderDate <= @prevRangeEnd THEN (CASE WHEN Currency='INR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS prevINR,
                COALESCE(SUM(CASE WHEN OrderDate >= @prevRangeStart AND OrderDate <= @prevRangeEnd THEN (CASE WHEN Currency='USD' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS prevUSD,
                COALESCE(SUM(CASE WHEN OrderDate >= @prevRangeStart AND OrderDate <= @prevRangeEnd THEN (CASE WHEN Currency='MYR' THEN NetRevenue ELSE 0 END) ELSE 0 END), 0) AS prevMYR
              FROM BaseOrders;

              -- 2. Best Sellers (Result Set 1)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 'P' + CAST(ProductId AS VARCHAR(50)) as id, ProductName as name, 'Products' as category, COUNT(DISTINCT OrderId) as sales, SUM(NetRevenue) as revenue, 'Active' as status
              FROM BaseOrders 
              WHERE OrderDate >= @rangeStart AND OrderDate <= @rangeEnd
              GROUP BY ProductId, ProductName 
              HAVING SUM(NetRevenue) > 0 
              ORDER BY revenue DESC;

              -- 3. Low Performers (Result Set 2)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 'P' + CAST(ProductId AS VARCHAR(50)) as id, ProductName as name, 'Products' as category, COUNT(DISTINCT OrderId) as sales, SUM(NetRevenue) as revenue, CASE WHEN SUM(NetRevenue) > 1000 THEN 'Warning' ELSE 'Critical' END as status
              FROM BaseOrders 
              WHERE OrderDate >= @rangeStart AND OrderDate <= @rangeEnd
              GROUP BY ProductId, ProductName 
              HAVING SUM(NetRevenue) > 0 
              ORDER BY revenue ASC;

              -- 4. Specials Store Items (Result Set 3)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT ProductName as name, COUNT(DISTINCT OrderId) as qty, SUM(NetRevenue) as revenue
              FROM BaseOrders 
              WHERE OrderDate >= @rangeStart AND OrderDate <= @rangeEnd
                AND (ProductName LIKE '%Package%' OR ProductName LIKE '%Program%' OR ProductName LIKE '%Special%' OR ProductName LIKE '%Reading%')
              GROUP BY ProductName 
              ORDER BY revenue DESC;

              -- 5. Sales By Event Name (Result Set 4)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 
                EventName as name, COUNT(DISTINCT OrderId) as quantity, SUM(NetRevenue) as revenue 
              FROM BaseOrders 
              WHERE OrderDate >= @rangeStart AND OrderDate <= @rangeEnd
              GROUP BY EventName 
              ORDER BY revenue DESC;

              -- 6. Revenue Source (Result Set 5)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 
                B.EventName as event, B.ProductName as product, 
                ISNULL(NULLIF(CASE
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
                END, ''), 'Unknown') as source, 
                SUM(B.NetRevenue) as revenue 
              FROM BaseOrders B
              LEFT JOIN Vaaak.TrackingStatistics TS WITH (NOLOCK) ON TS.OrderId = B.OrderId
              WHERE B.OrderDate >= @rangeStart AND B.OrderDate <= @rangeEnd
              GROUP BY B.EventName, B.ProductName, TS.TrackingCode 
              ORDER BY revenue DESC;

              -- 7. Quarter Specials Total Revenue (Result Set 6)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId,
                POD.Quantity
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= DATEADD(day, -180, @rangeEnd) AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 
                EventName as name,
                EventName as event,
                EventName as eventName,
                EventName as event_name,
                EventName,
                MIN(CASE WHEN OrderDate >= DATEADD(day, -90, @rangeEnd) THEN OrderDate END) as EventDate,
                SUM(CASE WHEN OrderDate >= DATEADD(day, -90, @rangeEnd) AND OrderDate <= @rangeEnd THEN ISNULL(Quantity, 1) ELSE 0 END) as quantity,
                SUM(CASE WHEN OrderDate >= DATEADD(day, -90, @rangeEnd) AND OrderDate <= @rangeEnd THEN NetRevenue ELSE 0 END) as currentRevenue,
                SUM(CASE WHEN OrderDate >= DATEADD(day, -180, @rangeEnd) AND OrderDate < DATEADD(day, -90, @rangeEnd) THEN NetRevenue ELSE 0 END) as previousRevenue
              FROM BaseOrders 
              WHERE EventName != 'Regular Store Item'
              GROUP BY EventName 
              HAVING SUM(CASE WHEN OrderDate >= DATEADD(day, -90, @rangeEnd) AND OrderDate <= @rangeEnd THEN NetRevenue ELSE 0 END) > 0
              ORDER BY currentRevenue DESC;

              -- 8. Currency Growth (Daily) (Result Set 7)
              ;WITH BaseOrders AS (
SELECT 
                CAST(GP.OrderDate AS DATE) as OrderDate, 
                POD.Currency,
                (POD.USDPrice - ISNULL(CASE WHEN NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId = pod.SelectedItemId) THEN 0 WHEN od.SelectedItemId > 0 THEN ISNULL(ROUND(od.USDAmount, 2), 0) WHEN od.SelectedItemId = 0 THEN CAST(ROUND(pod.USDPrice * 1.0 / SUM(pod.USDPrice) OVER (PARTITION BY pod.SelectedListId) * MAX(ROUND(od.USDAmount, 2)) OVER (PARTITION BY pod.SelectedListId, od.SelectedItemId), 2) AS DECIMAL(18, 2)) END, 0)) AS NetRevenue,
                CASE WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName ELSE 'Regular Store Item' END AS EventName,
                PAT.Name AS ProductName,
                S.Name AS ShopName,
                P.ProductId,
                ORD.OrderId
              FROM Payment AS PA WITH (NOLOCK)         
              INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
              INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
              INNER JOIN SelectedItem AS SI WITH (NOLOCK) ON SI.SelectedListId = SL.SelectedListId         
              INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId AND POD.SelectedItemId = SI.SelectedItemId         
              INNER JOIN OrderDetail AS ODE WITH (NOLOCK) ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
              INNER JOIN GenericPayment AS GP WITH (NOLOCK) ON GP.PaymentId = PA.PaymentId    
              JOIN Product P WITH (NOLOCK) On P.ProductId = POD.ProductId
              JOIN ProductTranslation PT WITH (NOLOCK) ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
              JOIN Vaaak.ProductAdditionalInfo PAI WITH (NOLOCK) ON Pod.ProductId = PAI.ProductId    
              JOIN Vaaak.ProductAdditionalTranslation PAT WITH (NOLOCK) ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
              JOIN Shop S WITH (NOLOCK) ON S.ShopId = SL.ShopId
              LEFT JOIN Vaaak.OrderDiscounts od WITH (NOLOCK) ON od.OrderId = pod.SelectedListId AND od.Currency = pod.Currency AND ((od.SelectedItemId = pod.SelectedItemId) OR (od.SelectedItemId = 0 AND NOT EXISTS (SELECT 1 FROM Vaaak.OrderDiscounts od2 WHERE od2.OrderId = pod.SelectedListId AND od2.SelectedItemId > 0)))      
              LEFT JOIN (SELECT DISTINCT CustomerId FROM Vaaak.TestCustomerAccounts TCA WITH (NOLOCK) Where TCA.CustomerId IS NOT NULL UNION SELECT DISTINCT Sl2.CustomerId FROM Payment P2 WITH (NOLOCK) JOIN SelectedList Sl2 WITH (NOLOCK) ON P2.OrderId = Sl2.SelectedListId AND Sl2.CustomerId IS NOT NULL JOIN GenericPayment Gp2 WITH (NOLOCK) ON P2.PaymentId = Gp2.PaymentId AND Gp2.Code = '9999999999') TestAccounts ON Sl.CustomerId = TestAccounts.CustomerId        
              WHERE POD.USDPrice <> 0 AND PA.TypeId <> 19 AND ODE.OrderDetailStatusId <> 6 AND ORD.OrderStatusId <> 6 
                AND SL.ShopId = 1 
                AND (GP.Code <> '9999999999' OR GP.Code IS NULL) AND TestAccounts.CustomerId IS NULL
              AND GP.OrderDate >= @prevRangeStart AND GP.OrderDate < DATEADD(day, 1, @rangeEnd)
)
SELECT 
                OrderDate, Currency, SUM(NetRevenue) as Revenue
              FROM BaseOrders
              GROUP BY OrderDate, Currency
              ORDER BY OrderDate ASC;

              
            `;

export const getDashboardQuery_3 = () => `
      SELECT
          T.ShopId,
          T.TrafficCode,
          T.EventName,
          T.ProductName,

          T.USDQTY,
          T.USDAMOUNT,
          T.USDDiscountAmount,

          T.INRQTY,
          T.INRAMOUNT,
          T.INRUSDTOT,
          T.INRUSDDiscountAmount,

          T.MYRQTY,
          T.MYRAMOUNT,
          T.MYRUSDTOT,
          T.MYRUSDDiscountAmount,

          T.DiscountAmount,

          T.USDTOTAL,
          T.USDNETTOTAL,

          ISNULL(BC.TotalClicks, 0) AS TotalClicks,

          T.OrderDate

      FROM
      (
          SELECT
              ShopId,
              TrafficCode,
              EventName,
              ProductName,

              SUM(ISNULL([USD], 0)) AS USDQTY,
              SUM(ISNULL([1], 0)) AS USDAMOUNT,
              SUM(ISNULL([USDDiscountCalc], 0)) AS USDDiscountAmount,

              SUM(ISNULL([INR], 0)) AS INRQTY,
              SUM(ISNULL([2], 0)) AS INRAMOUNT,
              SUM(ISNULL([INRUSDTOT], 0)) AS INRUSDTOT,
              SUM(ISNULL([INRDiscountCalc], 0)) AS INRUSDDiscountAmount,

              SUM(ISNULL([MYR], 0)) AS MYRQTY,
              SUM(ISNULL([3], 0)) AS MYRAMOUNT,
              SUM(ISNULL([MYRUSDTOT], 0)) AS MYRUSDTOT,
              SUM(ISNULL([MYRDiscountCalc], 0)) AS MYRUSDDiscountAmount,

              SUM(ISNULL([DiscountAmount], 0)) AS DiscountAmount,

              SUM([USDTOTAL]) AS USDTOTAL,

              SUM([USDTOTAL])
                  - SUM(ISNULL([DiscountAmount], 0)) AS USDNETTOTAL,

              OrderDate

          FROM
          (
                  SELECT
              SL.ShopId AS ShopId,
              PAT.Name AS ProductName,

              CASE
                  WHEN
                      LEFT(LTRIM(ISNULL(TS.Comments, '')), 7) LIKE 'SL_HOME%'
                      AND RIGHT(RTRIM(ISNULL(TS.Comments, '')), 2) LIKE '-[1-7]%'
                  THEN TS.Comments
                  ELSE TS.TrackingCode
              END AS TrafficCode,

              CASE
                  WHEN LEN(PAI.EventName) > 1
                  THEN PAI.EventName
                  ELSE 'Regular Store Items'
              END AS EventName,

              C.FirstName,
              C.LastName,
              CUR.Code,
              ORD.CurrencyId,

              SUM(POD.Quantity) AS Quantity,

              CASE
                  WHEN CUR.Code IN ('INR', 'USD', 'MYR')
                  THEN SUM(POD.ActualPrice)
              END AS Price,

              SUM(POD.USDPrice) AS USDTOTAL,

              SUM(POD.USDPrice) - ISNULL(SUM(VOD.UsdAmount), 0) AS USDNETTOTAL,

              SUM(
                  CASE
                      WHEN CUR.Code = 'INR'
                      THEN POD.USDPrice
                      ELSE 0
                  END
              ) AS INRUSDTOT,

              SUM(
                  CASE
                      WHEN CUR.Code = 'MYR'
                      THEN POD.USDPrice
                      ELSE 0
                  END
              ) AS MYRUSDTOT,

              SUM(
                  CASE
                      WHEN CUR.Code = 'GBP'
                      THEN POD.USDPrice
                      ELSE 0
                  END
              ) AS GBPUSDTOT,

              CONVERT(DATE, GP.OrderDate) AS OrderDate,

              ORD.OrderId AS OrderId,

              CASE
                  WHEN VOD.SelectedItemId = 0
                  THEN
                      VOD.UsdAmount /
                      (
                          SELECT COUNT(*)
                          FROM OrderDetail od1
                          WHERE od1.OrderId = OD.OrderId
                      )
                  ELSE VOD.UsdAmount
              END AS DiscountAmount,

              CASE WHEN CUR.Code = 'USD' THEN 
                  (CASE WHEN VOD.SelectedItemId = 0 THEN VOD.UsdAmount / (SELECT COUNT(*) FROM OrderDetail od1 WHERE od1.OrderId = OD.OrderId) ELSE VOD.UsdAmount END)
              ELSE 0 END AS USDDiscountCalc,

              CASE WHEN CUR.Code = 'INR' THEN 
                  (CASE WHEN VOD.SelectedItemId = 0 THEN VOD.UsdAmount / (SELECT COUNT(*) FROM OrderDetail od1 WHERE od1.OrderId = OD.OrderId) ELSE VOD.UsdAmount END)
              ELSE 0 END AS INRDiscountCalc,

              CASE WHEN CUR.Code = 'MYR' THEN 
                  (CASE WHEN VOD.SelectedItemId = 0 THEN VOD.UsdAmount / (SELECT COUNT(*) FROM OrderDetail od1 WHERE od1.OrderId = OD.OrderId) ELSE VOD.UsdAmount END)
              ELSE 0 END AS MYRDiscountCalc,

              SI.ProductId AS ProductID

          FROM dbo.Payment PA WITH (NOLOCK)

          JOIN dbo.[Order] ORD WITH (NOLOCK)
              ON PA.OrderId = ORD.OrderId

          JOIN SelectedList SL WITH (NOLOCK)
              ON ORD.OrderId = SL.SelectedListId

          JOIN SelectedItem SI
              ON SI.SelectedListId = SL.SelectedListId

          JOIN ProductTranslation PT
              ON PT.ProductId = SI.ProductId
              AND PT.ShopId = SL.ShopId
              AND PT.LocaleId = 1

          JOIN Vaaak.ProductAdditionalInfo PAI
              ON SI.ProductId = PAI.ProductId

          JOIN Vaaak.ProductAdditionalTranslation PAT
              ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId

          JOIN Currency CUR WITH (NOLOCK)
              ON ORD.CurrencyId = CUR.CurrencyId

          JOIN Vaaak.ProductWiseOrderDetail POD WITH (NOLOCK)
              ON POD.SelectedListId = SL.SelectedListId
              AND POD.SelectedItemId = SI.SelectedItemId

          JOIN OrderDetail OD
              ON OD.OrderDetailId = POD.SelectedItemId
              AND OD.OrderId = POD.SelectedListId

          JOIN GenericPayment GP
              ON GP.PaymentId = PA.PaymentId

          JOIN Contact C
              ON C.ContactId = PA.ContactId

          JOIN Email E
              ON E.EmailId = C.EmailId

          LEFT JOIN vaaak.ManualOrderPayment MOP
              ON MOP.SelectedListId = ORD.OrderId

          LEFT JOIN Vaaak.OrderDiscounts VOD
              ON POD.SelectedListId = VOD.OrderId
              AND POD.Currency = VOD.Currency
              AND POD.SelectedItemId =
                  CASE
                      WHEN VOD.SelectedItemId = 0
                      THEN POD.SelectedItemId
                      ELSE VOD.SelectedItemId
                  END

          LEFT JOIN Vaaak.TrackingStatistics TS
              ON ORD.OrderId = TS.OrderId

          LEFT JOIN Vaaak.LinkTracking LT
              ON TS.TrackingCode = LT.TrackingCode
              AND LT.ShopId = SL.ShopId

          WHERE OD.OrderDetailStatusId <> 6
            AND GP.Code NOT IN ('9999999999')

         
            AND SL.ShopId = @Shopid

       
            AND
            (
                (
                    LEFT(
                        LTRIM(ISNULL(TS.Comments, TS.TrackingCode)),
                        7
                    ) LIKE 'SL_HOME%'
                    AND RIGHT(
                        RTRIM(ISNULL(TS.Comments, TS.TrackingCode)),
                        2
                    ) LIKE '-[1-7]%'
                )
                OR
                (
                    LEFT(
                        LTRIM(TS.TrackingCode),
                        7
                    ) LIKE 'SL_HOME%'
                    AND RIGHT(
                        RTRIM(TS.TrackingCode),
                        2
                    ) LIKE '-[1-7]%'
                )
            )

          GROUP BY
              SL.ShopId,
              C.FirstName,
              C.LastName,
              PAT.Name,
              CUR.Code,
              ORD.CurrencyId,
              GP.OrderDate,
              ORD.OrderId,
              SI.ProductId,
              ORD.PromotionCode,
              TS.Comments,
              TS.TrackingCode,
              PAI.EventName,
              VOD.SelectedItemId,
              VOD.DiscountAmount,
              VOD.UsdAmount,
              OD.OrderId
          ) T

          PIVOT
          (
              MAX(Quantity)
              FOR Code IN
              (
                  [USD],
                  [INR],
                  [MYR],
                  [GBP]
              )
          ) AS P1

          PIVOT
          (
              MAX(Price)
              FOR CurrencyId IN
              (
                  [1],
                  [2],
                  [3],
                  [5]
              )
          ) AS P2

          GROUP BY
              ShopId,
              TrafficCode,
              EventName,
              ProductName,
              OrderDate
      ) T

      LEFT JOIN
      (
          SELECT
              PromoCode,
              SUM(ClickCount) AS TotalClicks
          FROM [Vaaak].[BannersClick] WITH (NOLOCK)
          WHERE DeviceType IN ('Mobile', 'Desktop')
            AND CONVERT(DATE, TrackedUTCDate)
                BETWEEN @FromDate AND CONVERT(DATE, @ToDate)
          GROUP BY
              PromoCode
      ) BC
          ON T.TrafficCode = BC.PromoCode

      WHERE T.ShopId = @Shopid
        AND CONVERT(DATE, T.OrderDate)
            BETWEEN @FromDate AND CONVERT(DATE, @ToDate)

      ORDER BY
          T.USDNETTOTAL DESC;
    `;
