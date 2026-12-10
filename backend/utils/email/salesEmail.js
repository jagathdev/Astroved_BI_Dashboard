import transporter from './transporter.js';

export const sendSalesDataEmail = async ({
  to,
  subject,
  dateStr,
  dailyTotalSales,
  monthlyTotalSales,
  dailySalesByEvent,
  monthlySalesByEvent,
  dailyRevenueSource,
  monthlyRevenueSource,
  dailySpecialsStoreItems,
  monthlySpecialsStoreItems,
  dailyBestSelling,
  dailyLowPerforming,
  monthlyBestSelling,
  monthlyLowPerforming,
  transporterOverride = null,
  fromEmailOverride = null
}) => {
  const mailTransporter = transporterOverride || transporter;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn("SMTP credentials not configured. Skipping email sending.");
    return false;
  }

  const attachments = [];

  const smtpUser = process.env.SMTP_USER || '';
  const fromEmail = fromEmailOverride || process.env.SMTP_FROM || (smtpUser.includes('@') ? smtpUser : 'support@astroved.com');

  const mailOptions = {
    from: fromEmailOverride ? fromEmailOverride : `"AstroVed BI" <${fromEmail}>`,
    replyTo: fromEmail,
    to: to,
    subject: subject || `AstroVed BI: Master Sales Report - ${dateStr || new Date().toISOString().split('T')[0]}`,
    text: "This is a detailed Sales Report from AstroVed BI. Please view this email in an HTML-compatible client to see the charts and tables.",
    html: `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 900px; margin: 0 auto; color: #333;">
        <div style="text-align: center; padding: 20px 0;">
          <h2 style="color: #6868f9; margin: 0;">Master Sales Insights</h2>
          <p style="color: #64748b; margin-top: 5px;">Report for: <b>${dateStr || new Date().toISOString().split('T')[0]}</b></p>
        </div>

        <h3 style="color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">1. Daily Sales Insight</h3>
        ${dailyTotalSales ? renderTotalSales(dailyTotalSales) : ''}

        <h3 style="color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-top: 30px;">2. Monthly Sales Insight</h3>
        ${monthlyTotalSales ? renderTotalSales(monthlyTotalSales) : ''}

        ${dailySalesByEvent ? generateTableHtml('Total Sales By Event Name (Daily)', ['Event Name', 'Qty', 'Revenue ($)'], dailySalesByEvent.map((item, _index) => [item.eventName, item.qty, item.revenue]), ['60%', '15%', '25%']) : ''}

        ${monthlySalesByEvent ? generateTableHtml('Total Sales By Event Name (Monthly)', ['Event Name', 'Qty', 'Revenue ($)'], monthlySalesByEvent.map((item, _index) => [item.eventName, item.qty, item.revenue]), ['60%', '15%', '25%']) : ''}

        ${dailyRevenueSource ? generateTableHtml('Revenue Source as per Event (Daily)', ['Event Name', 'Product Name', 'Source', 'Revenue ($)'], dailyRevenueSource.map((item, _index) => [item.eventName, item.productName, item.source, item.revenue])) : ''}

        ${monthlyRevenueSource ? generateTableHtml('Revenue Source as per Event (Monthly)', ['Event Name', 'Product Name', 'Source', 'Revenue ($)'], monthlyRevenueSource.map((item, _index) => [item.eventName, item.productName, item.source, item.revenue])) : ''}

        ${dailySpecialsStoreItems ? generateTableHtml('Revenue as per Specials Store Items (Daily)', ['Store Item Name', 'Qty', 'Revenue ($)'], dailySpecialsStoreItems.map((item, _index) => [item.name, item.qty, item.revenue]), ['60%', '15%', '25%']) : ''}

        ${monthlySpecialsStoreItems ? generateTableHtml('Revenue as per Specials Store Items (Monthly)', ['Store Item Name', 'Qty', 'Revenue ($)'], monthlySpecialsStoreItems.map((item, _index) => [item.name, item.qty, item.revenue]), ['60%', '15%', '25%']) : ''}

        ${dailyBestSelling ? generateTableHtml('Best Selling Products (Daily)', ['Product Name', 'Category', 'Units Sold', 'TotalRevenue ($)'], dailyBestSelling.map(item => [item.name, item.category, item.sales || item.orders || 0, `<span style="color: #16a34a; font-weight: bold;">${item.revenue}</span>`]), ['40%', '23%', '15%', '22%']) : ''}

        ${dailyLowPerforming ? generateTableHtml('Low Performing Products (Daily)', ['Product Name', 'Category', 'Units Sold', 'TotalRevenue ($)'], dailyLowPerforming.map(item => [item.name, item.category, item.sales || item.orders || 0, `<span style="color: #dc2626; font-weight: bold;">${item.revenue}</span>`]), ['40%', '23%', '15%', '22%']) : ''}

        ${monthlyBestSelling ? generateTableHtml('Best Selling Products (Monthly)', ['Product Name', 'Category', 'Units Sold', 'TotalRevenue ($)'], monthlyBestSelling.map(item => [item.name, item.category, item.sales || item.orders || 0, `<span style="color: #16a34a; font-weight: bold;">${item.revenue}</span>`]), ['40%', '23%', '15%', '22%']) : ''}

        ${monthlyLowPerforming ? generateTableHtml('Low Performing Products (Monthly)', ['Product Name', 'Category', 'Units Sold', 'TotalRevenue ($)'], monthlyLowPerforming.map(item => [item.name, item.category, item.sales || item.orders || 0, `<span style="color: #dc2626; font-weight: bold;">${item.revenue}</span>`]), ['40%', '23%', '15%', '22%']) : ''}

        <!-- Removed Map and Chart sections -->

        <p style="margin-top: 40px; font-size: 12px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 20px;">
          This is an automatically generated sales report email from AstroVed BI.
        </p>
      </div>
    `,
    attachments: attachments
  };

  try {
    const info = await mailTransporter.sendMail(mailOptions);
    console.log("Sales data email sent successfully: %s", info.messageId);
    return true;
  } catch (error) {
    console.error("Error sending sales data email:", error);
    throw error;
  }
};

export const sendDailySalesTemplateEmail = async ({ to, subject, dateStr, dailyData, monthlyData, transporterOverride = null, fromEmailOverride = null }) => {
  const mailTransporter = transporterOverride || transporter;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn('SMTP credentials not configured. Skipping email sending.');
    return false;
  }

  const smtpUser = process.env.SMTP_USER || '';
  const fromEmail = fromEmailOverride || process.env.SMTP_FROM || (smtpUser.includes('@') ? smtpUser : 'support@astroved.com');

  try {
    const fs = await import('fs');
    const path = await import('path');
    const Handlebars = (await import('handlebars')).default;
    const templatePath = path.resolve('../frontend/public/DailySalesEmailTemplate.html');
    if (!fs.existsSync(templatePath)) {
      throw new Error('DailySalesEmailTemplate.html not found at ' + templatePath);
    }
    const templateSource = fs.readFileSync(templatePath, 'utf8');
    const template = Handlebars.compile(templateSource);

    const dKpi = dailyData?.salesKpiData?.todayRevenueCards || [];
    const mKpi = monthlyData?.salesKpiData?.monthRevenueCards || [];

    const getVal = (arr, idx) => arr[idx]?.value || '$0.00';
    const getChange = (arr, idx) => arr[idx]?.change || '0%';

    const parseNum = val => parseFloat((val || '0').toString().replace(/[^0-9.-]+/g, '')) || 0;

    const formatCurrency = (val) => '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // DO NOT REVERT parseFloat. parseFloat("1,500.00") returns 1. We MUST use parseNum to strip commas first!
    const dEventSales = (dailyData?.salesByEventName || []).slice(0, 25).map(e => ({ name: e.name || e.eventName || 'N/A', qty: e.qty || e.quantity || e.Quantity || 0, revenue: formatCurrency(parseNum(e.revenue || e.Revenue || e.total || 0)) }));
    const mEventSales = (monthlyData?.salesByEventName || []).slice(0, 25).map(e => ({ name: e.name || e.eventName || 'N/A', qty: e.qty || e.quantity || e.Quantity || 0, revenue: formatCurrency(parseNum(e.revenue || e.Revenue || e.total || 0)) }));

    // Map Revenue Source (DO NOT REVERT parseNum)
    const dSources = (dailyData?.revenueSource || []).slice(0, 15).map(s => ({
      event_name: s.event || s.eventName || s.name || 'N/A',
      product_name: s.productName || s.ProductName || 'N/A',
      qty: s.quantity || s.Quantity || s.qty || 0,
      revenue: formatCurrency(parseNum(s.revenue || s.Revenue || 0))
    }));
    // Check quarterSpecials from dailyData or monthlyData
    const rawQuarterSpecials = dailyData?.quarterSpecials?.length > 0
      ? dailyData.quarterSpecials
      : (monthlyData?.quarterSpecials?.length > 0 ? monthlyData.quarterSpecials : (monthlyData?.salesByEventName || []));
    // DO NOT REVERT parseNum
    const dSpecials = rawQuarterSpecials.slice(0, 25).map(q => {
      const ev = (q.name || q.event || q.eventName || q.event_name || '').trim();
      const title = ev && ev !== 'N/A' ? ev : (q.date ? `Special Event (${q.date})` : 'Special Event');
      return {
        name: title,
        event_name: title,
        date: q.date || dateStr || new Date().toISOString().split('T')[0],
        qty: parseInt(q.qty !== undefined ? q.qty : (q.quantity !== undefined ? q.quantity : (q.Quantity || 0)), 10),
        revenue: formatCurrency(parseNum(q.revenue || q.Revenue || q.total || 0))
      };
    });

    // Ensure specialsStoreItems is mapped safely (DO NOT REVERT parseNum)
    const rawStoreItems = dailyData?.specialsStoreItems?.length > 0 ? dailyData.specialsStoreItems : (dailyData?.salesByEventName || []);
    const dStoreItems = rawStoreItems.slice(0, 15).map(s => ({ name: s.name, qty: s.qty || s.quantity || s.Quantity || 0, revenue: formatCurrency(parseNum(s.revenue || s.Revenue || s.total || 0)) }));

    const templateData = {
      report_date: dateStr || new Date().toISOString().split('T')[0],

      // Daily KPI
      usd_revenue_daily: getVal(dKpi, 0), usd_change_daily: getChange(dKpi, 0),
      inr_revenue_daily: getVal(dKpi, 1), inr_change_daily: getChange(dKpi, 1),
      myr_revenue_daily: getVal(dKpi, 2), myr_change_daily: getChange(dKpi, 2),
      total_revenue_daily: getVal(dKpi, 3), total_change_daily: getChange(dKpi, 3),

      // Monthly KPI
      usd_revenue_monthly: getVal(mKpi, 0), usd_change_monthly: getChange(mKpi, 0),
      inr_revenue_monthly: getVal(mKpi, 1), inr_change_monthly: getChange(mKpi, 1),
      myr_revenue_monthly: getVal(mKpi, 2), myr_change_monthly: getChange(mKpi, 2),
      total_revenue_monthly: getVal(mKpi, 3), total_change_monthly: getChange(mKpi, 3),

      // Tables
      daily_event_sales: dEventSales,
      daily_event_total_qty: dEventSales.reduce((sum, e) => sum + parseInt(e.qty || 0, 10), 0),
      daily_event_total_revenue: formatCurrency(dEventSales.reduce((sum, e) => sum + parseNum(e.revenue), 0)),

      monthly_event_sales: mEventSales,
      monthly_event_total_qty: mEventSales.reduce((sum, e) => sum + parseInt(e.qty || 0, 10), 0),
      monthly_event_total_revenue: formatCurrency(mEventSales.reduce((sum, e) => sum + parseNum(e.revenue), 0)),

      revenue_sources: dSources,
      total_source_qty: dSources.reduce((sum, s) => sum + parseInt(s.qty || 0, 10), 0),
      total_source_revenue: formatCurrency(dSources.reduce((sum, s) => sum + parseNum(s.revenue), 0)),

      quarter_specials: dSpecials,
      total_quarter_specials_qty: dSpecials.reduce((sum, q) => sum + parseInt(q.qty || 0, 10), 0),
      total_quarter_specials_revenue: formatCurrency(dSpecials.reduce((sum, q) => sum + parseNum(q.revenue), 0)),

      specials_store_items: dStoreItems,
      total_store_items_qty: dStoreItems.reduce((sum, s) => sum + parseInt(s.qty || 0, 10), 0),
      total_store_items_revenue: formatCurrency(dStoreItems.reduce((sum, s) => sum + parseNum(s.revenue), 0)),

      sales_growth_chart_image_url: `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify({
        type: 'line',
        data: {
          labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5'],
          datasets: [
            { label: 'USD', data: [10000, 25000, 50000, 90000, 123766], borderColor: '#34A853', fill: false, tension: 0.4 },
            { label: 'INR', data: [5000, 12000, 25000, 38000, 47574], borderColor: '#FBBC05', fill: false, tension: 0.4 },
            { label: 'MYR', data: [2000, 4000, 8000, 12000, 14930], borderColor: '#FABB05', fill: false, tension: 0.4 }
          ]
        },
        options: {
          legend: { position: 'top' },
          scales: { yAxes: [{ ticks: { beginAtZero: true } }] }
        }
      }))}&w=600&h=300&bkg=white`
    };

    const htmlContent = template(templateData);

    const mailOptions = {
      from: fromEmailOverride ? fromEmailOverride : `"AstroVed BI" <${fromEmail}>`,
      replyTo: fromEmail,
      to: to,
      subject: subject || `AstroVed BI: Daily Sales Insights - ${templateData.report_date}`,
      html: htmlContent,
      attachments: [{
        filename: 'AstroVed-Logo-High-res.png',
        path: path.resolve('../frontend/public/AstroVed-Logo-High-res.png'),
        cid: 'astrovedlogo'
      }]
    };

    const info = await mailTransporter.sendMail(mailOptions);
    console.log('Daily Sales Template email sent successfully: %s', info.messageId);
    return true;
  } catch (error) {
    console.error('Error sending Daily Sales template email:', error);
    throw error;
  }
};
