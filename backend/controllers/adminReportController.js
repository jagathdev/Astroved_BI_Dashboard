import ReportSchedule from '../models/ReportSchedule.js';
import SystemConfig from '../models/SystemConfig.js';
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';
import cron from 'node-cron';
import {
  getExecutiveDashboard,
  getDailySalesDashboard,
  getMonthlySalesDashboard,
  getMarketingDashboard,
  getNewsletterDashboard,
  getSEODashboard,
  getCustomerDashboard,
  getCustomerMetrics
} from './dashboardController.js';
import mongoose from 'mongoose';

const fetchDashboardDataForReport = async (dashboardName, period = 'Daily') => {
  try {
    const dateRange = getDateRangeForPeriod(period);
    const mockReq = { query: { isReport: true, startDate: dateRange.startDate, endDate: dateRange.endDate, dailyDate: dateRange.dailyDate } };
    let responseDataList = [];
    const mockRes = {
      json: (data) => { responseDataList.push(data); },
      status: (_code) => mockRes
    };

    if (dashboardName === 'Executive Dashboard') {
      await getExecutiveDashboard(mockReq, mockRes);
    } else if (dashboardName === 'Sales Dashboard') {
      if (period === 'Daily') {
        await getDailySalesDashboard(mockReq, mockRes);
      } else {
        await getMonthlySalesDashboard(mockReq, mockRes);
      }
    } else if (dashboardName === 'Daily Sales Dashboard') {
      await getDailySalesDashboard(mockReq, mockRes);
    } else if (dashboardName === 'Monthly Sales Dashboard') {
      await getMonthlySalesDashboard(mockReq, mockRes);
    } else if (dashboardName === 'Marketing Dashboard') {
      await getMarketingDashboard(mockReq, mockRes);
    } else if (dashboardName === 'Newsletter Performance') {
      await getNewsletterDashboard(mockReq, mockRes);
    } else if (dashboardName === 'SEO Dashboard') {
      await getSEODashboard(mockReq, mockRes);
    } else if (dashboardName === 'Customer Dashboard') {
      await getCustomerMetrics({ query: { period: period } }, mockRes);
    }

    if (responseDataList.length === 0) return [];

    let sections = [];
    const formatKey = (key) => key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());

    for (let i = 0; i < responseDataList.length; i++) {
      const responseData = responseDataList[i];
      const isCombined = responseDataList.length > 1;
      const prefix = isCombined ? (i === 0 ? 'Daily ' : 'Monthly ') : '';

      for (const [key, originalVal] of Object.entries(responseData)) {
        let val = originalVal;
        if (!val || key === 'success' || key === 'message' || key === 'quarterSpecials') continue;

        // Apply Data Period filtering to Executive Dashboard arrays
        if (dashboardName === 'Executive Dashboard') {
          const lowerKey = key.toLowerCase();
          const isDay = lowerKey.endsWith('day') || lowerKey.includes('dayprev');
          const isWeek = lowerKey.endsWith('week') || lowerKey.includes('weekprev');
          const isMonth = lowerKey.endsWith('month') || lowerKey.includes('monthprev');
          const isYear = lowerKey.endsWith('year') || lowerKey.includes('yearprev');

          if (isDay || isWeek || isMonth || isYear) {
            if (period === 'Daily' && !isDay) continue;
            if (period === 'Weekly' && !isWeek) continue;
            if (period === 'Monthly' && !isMonth) continue;
            if (period === 'Yearly' && !isYear) continue;
          }
        }

        if ((key === 'kpis' || key === 'kpi' || key === 'kpiData' || key === 'salesKpiData') && typeof val === 'object' && !Array.isArray(val)) {

          // Apply Data Period filtering to Executive Dashboard KPIs
          if (dashboardName === 'Executive Dashboard') {
            const newKpi = {};
            for (const [k, v] of Object.entries(val)) {
              const lk = k.toLowerCase();
              if (period === 'Daily' && (lk.includes('daily') || lk.includes('order') || lk.includes('customer') || lk.includes('aov'))) newKpi[k] = v;
              else if (period === 'Weekly' && (lk.includes('week') || lk.includes('order') || lk.includes('customer') || lk.includes('aov'))) newKpi[k] = v;
              else if (period === 'Monthly' && (lk.includes('mtd') || lk.includes('month') || lk.includes('arpu') || lk.includes('forecast'))) newKpi[k] = v;
              else if (period === 'Yearly' && (lk.includes('ytd') || lk.includes('yoy') || lk.includes('year'))) newKpi[k] = v;
            }
            if (Object.keys(newKpi).length > 0) val = newKpi;
          }

          // Extract arrays inside KPI object (like todayRevenueCards, monthRevenueCards)
          Object.keys(val).forEach(k => {
            if (Array.isArray(val[k])) {
              const isCards = k.toLowerCase().includes('cards');
              if (isCards) {
                sections.push({
                  title: prefix + formatKey(k),
                  isCards: true,
                  data: val[k]
                });
              } else {
                const dataRows = val[k].map(item => {
                  if (typeof item !== 'object') return { Metric: item, Value: '' };
                  let metricField = item.title ? 'title' : (Object.keys(item)[0]);
                  let valField = item.value ? 'value' : (Object.keys(item)[1] || Object.keys(item)[0]);
                  return { Metric: String(item[metricField] || ''), Value: item[valField] };
                });
                sections.push({
                  title: prefix + formatKey(k),
                  data: dataRows
                });
              }
              delete val[k];
            }
          });

          const dailyKeys = Object.keys(val).filter(k => k.toLowerCase().includes('daily') || k.toLowerCase().includes('today') || k.toLowerCase().includes('yesterday') || k.toLowerCase().includes('current'));
          const monthlyKeys = Object.keys(val).filter(k => k.toLowerCase().includes('mtd') || k.toLowerCase().includes('month'));
          const otherKeys = Object.keys(val).filter(k => !dailyKeys.includes(k) && !monthlyKeys.includes(k));

          const getVal = (v) => {
            if (v === null || typeof v !== 'object') return v;
            if (v.value !== undefined) return v.value;
            if (v.current !== undefined) return v.current;
            if (v.revenue !== undefined) return v.revenue;
            if (v.count !== undefined) return v.count;
            return JSON.stringify(v);
          };

          if (dailyKeys.length > 0) {
            sections.push({
              title: prefix + 'Daily Metrics',
              data: dailyKeys.map(k => ({ Metric: formatKey(k), Value: getVal(val[k]) }))
            });
          }
          if (monthlyKeys.length > 0) {
            sections.push({
              title: prefix + 'Monthly Metrics',
              data: monthlyKeys.map(k => ({ Metric: formatKey(k), Value: getVal(val[k]) }))
            });
          }
          if (otherKeys.length > 0) {
            sections.push({
              title: prefix + 'Key Performance Indicators',
              data: otherKeys.map(k => ({ Metric: formatKey(k), Value: getVal(val[k]) }))
            });
          }
        } else if (Array.isArray(val) && val.length > 0) {
          // Handle Arrays (like topProducts, categories, channels, keywords, etc.)
          const dataRows = val.map(item => {
            if (typeof item !== 'object') return { Metric: item, Value: '' };

            // Explicit override for Recent Orders
            if (key.toLowerCase().includes('recentorder')) {
              return {
                Metric: `#${item.id || item.OrderId} - ${item.customer || 'Unknown'}`,
                Value: `${Number(item.amount || item.revenue || 0).toLocaleString()} (${item.status || 'Paid'})`
              };
            }

            // Explicit override for Events Data (NLW, NLI, OML)
            if (key === 'overallEventsData' || key === 'specialEventsData') {
              const total = Number(item.nlw || 0) + Number(item.nli || 0) + Number(item.oml || 0);
              return {
                Metric: String(item.name || item.eventName || 'Unknown'),
                Value: `${total.toLocaleString()} (NLW: ${item.nlw || 0}, NLI: ${item.nli || 0}, OML: ${item.oml || 0})`
              };
            }

            // Try to guess the best metric and value fields based on standard dashboard outputs
            let metricField = Object.keys(item).find(k => ['name', 'keyword', 'page', 'month', 'date', 'range', 'type', 'label', 'word', 'monthyear'].includes(k.toLowerCase())) || Object.keys(item)[0];
            let valField = Object.keys(item).find(k => ['revenue', 'amount', 'value', 'count', 'clicks', 'users', 'raw', 'orders', 'rate'].includes(k.toLowerCase()));
            if (!valField) {
              valField = Object.keys(item).find(k => k !== metricField && k !== 'id') || Object.keys(item)[1] || Object.keys(item)[0];
            }

            return { Metric: String(item[metricField] || ''), Value: item[valField] };
          });

          sections.push({
            title: prefix + formatKey(key),
            data: dataRows
          });
        } else if (typeof val === 'object' && !Array.isArray(val)) {
          // Fallback for other objects
          const keys = Object.keys(val);
          if (keys.length > 0) {
            sections.push({
              title: prefix + formatKey(key),
              data: keys.map(k => ({ Metric: formatKey(k), Value: val[k] }))
            });
          }
        } else if (typeof val !== 'object') {
          sections.push({
            title: prefix + formatKey(key),
            data: [{ Metric: formatKey(key), Value: val }]
          });
        }
      }
    }

    if (sections.length === 0) {
      sections.push({
        title: 'Overview',
        data: [{ Metric: 'Status', Value: 'Data processed successfully but no displayable metrics returned' }]
      });
    }

    return sections;

  } catch (error) {
    console.error(`[Report Scheduler] Error formatting dashboard data for ${dashboardName}:`, error.message);
    return [];
  }
};

const _generateChartImage = async (dashboardName, title, data) => {
  if (!data || data.length === 0) return null;

  const topData = data;
  const labels = topData.map(d => (d.Metric || 'Unknown').toString().substring(0, 30));
  const values = topData.map(d => Number(d.Value) || 0);

  const titleLower = (title || '').toLowerCase();
  const isPie = titleLower.includes('categor') || titleLower.includes('channel') || titleLower.includes('source') || titleLower.includes('gender') || titleLower.includes('device') || titleLower.includes('traffic');
  const chartType = isPie ? 'pie' : 'bar';

  const chartConfig = {
    type: chartType,
    data: {
      labels: labels,
      datasets: [{
        label: 'USD Value',
        data: values,
        backgroundColor: [
          '#4f46e5', '#ec4899', '#f59e0b', '#10b981', '#3b82f6',
          '#8b5cf6', '#ef4444', '#14b8a6', '#f97316', '#06b6d4'
        ]
      }]
    },
    options: {
      title: { display: true, text: dashboardName + ' - ' + title },
      legend: { position: 'bottom' }
    }
  };

  const url = `https://quickchart.io/chart?width=500&height=300&c=${encodeURIComponent(JSON.stringify(chartConfig))}`;
  try {
    const response = await fetch(url);
    if (response.ok) {
      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    }
  } catch (err) {
    console.error('[Report Scheduler] Failed to generate chart:', err);
  }
  return null;
};

function getDateRangeForPeriod(period) {
  const now = new Date();

  // End date is always yesterday
  const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);

  let startDate = new Date(endDate);

  switch (period.toLowerCase()) {
    case 'daily':
      // startDate is already yesterday
      break;
    case 'weekly':
      // Start of week of yesterday (Sunday)
      startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - endDate.getDay());
      break;
    case 'monthly':
      // Start of month of yesterday
      startDate = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
      break;
    case 'yearly':
      // Start of year of yesterday
      startDate = new Date(endDate.getFullYear(), 0, 1);
      break;
    default:
      break;
  }

  // Format as YYYY-MM-DD in local time
  const formatLocal = (d) => {
    const tzDate = new Date(d.getTime() - (d.getTimezoneOffset() * 60000));
    return tzDate.toISOString().split('T')[0];
  };

  return {
    startDate: formatLocal(startDate),
    endDate: formatLocal(endDate),
    dailyDate: formatLocal(endDate)
  };
};

const fetchDashboardDataInternal = async (controllerFn, queryParams) => {
  return new Promise((resolve) => {
    const req = { query: queryParams };
    const res = {};
    res.json = (data) => resolve(data);
    res.send = (data) => resolve(data);
    res.status = (_code) => res;

    try {
      controllerFn(req, res).catch((err) => {
        console.error("Error in fetchDashboardDataInternal (async):", err);
        resolve(null);
      });
    } catch (e) {
      console.error("Error in fetchDashboardDataInternal (sync):", e);
      resolve(null);
    }
  });
};

export const generateAndSavePDF = async (scheduleName, dashboards, period) => {
  const _safeName = scheduleName.replace(/\s+/g, '_');
  let browser = null;
  try {
    const puppeteer = (await import('puppeteer')).default;
    const path = await import('path');
    const fs = await import('fs');
    browser = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-web-security',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-accelerated-2d-canvas',
        '--disable-software-rasterizer'
      ],
      protocolTimeout: 240000
    });

    const tempDir = path.join(process.cwd(), 'temp_reports');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    const frontendUrl = process.env.FRONTEND_URL;

    // Convert 'All Dashboards' into an explicit list if selected
    let dashboardList = Array.isArray(dashboards) ? dashboards : [dashboards];
    if (dashboardList.length === 1 && dashboardList[0] === 'All Dashboards') {
      dashboardList = ['Executive Dashboard', 'Sales Dashboard', 'Marketing Dashboard', 'Newsletter Performance', 'SEO Dashboard', 'Customer Dashboard', 'Funnel Analysis', 'Operations Dashboard'];
    }

    const base64Images = [];
    let totalHeight = 0;
    let maxWidth = 0;

    for (let dashboard of dashboardList) {
      if (!dashboard || dashboard === 'All Dashboards') continue;

      const pdfPage = await browser.newPage();
      await pdfPage.setViewport({ width: 1920, height: 2160, deviceScaleFactor: 1 });
      pdfPage.setDefaultNavigationTimeout(120000);
      pdfPage.setDefaultTimeout(120000);

      // Convert friendly name to module route id
      const moduleMap = {
        'Executive Dashboard': 'executive',
        'Sales Dashboard': 'sales-monthly', // Always use the monthly tab layout for all email reports
        'Newsletter Performance': 'newsletter',
        'Customer Dashboard': 'customer',
        'Operations Dashboard': 'operations',
        'Home Page Banner Clicks': 'home-banner',
        'All Dashboards': 'executive'
      };
      const moduleId = moduleMap[dashboard];

      const targetUrl = `${frontendUrl}/?print=true&module=${encodeURIComponent(moduleId)}&token=astroved_pdf_secret_123&period=${encodeURIComponent(period)}&theme=light`;
      console.log(`[Report Scheduler] Navigating Puppeteer to: ${targetUrl}`);

      await pdfPage.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 120000 });

      // Wait until any loading spinners and skeletons on the dashboard disappear
      await pdfPage.waitForFunction(() => {
        return document.querySelectorAll('.animate-spin, .animate-pulse').length === 0;
      }, { timeout: 120000 });

      // Give extra time for ALL dashboards to ensure APIs finish fetching and charts fully render
      await new Promise(r => setTimeout(r, 20000));

      // Extract Base64 Image using native Puppeteer screenshot
      await pdfPage.evaluate(async () => {
        // Force all scrolling containers to expand to their full content height
        const containers = document.querySelectorAll('.h-\\[100dvh\\], .overflow-hidden, .overflow-y-auto');
        containers.forEach(c => {
          c.style.height = 'auto';
          c.style.overflow = 'visible';
          c.style.maxHeight = 'none';
        });

        const dashboardElement = document.querySelector('main') || document.body;
        if (dashboardElement) {
          dashboardElement.style.height = 'auto';
          dashboardElement.style.overflow = 'visible';
          dashboardElement.style.maxHeight = 'none';
        }

        document.body.style.height = 'auto';
        document.body.style.overflow = 'visible';
        document.documentElement.style.height = 'auto';
        document.documentElement.style.overflow = 'visible';

        // Wait a tiny bit for the browser to reflow the DOM
        await new Promise(r => setTimeout(r, 500));
      });

      const dimensions = await pdfPage.evaluate(() => {
        return {
          width: document.documentElement.scrollWidth || 1920,
          height: document.documentElement.scrollHeight || 2160
        };
      });

      const base64Str = await pdfPage.screenshot({
        fullPage: true,
        encoding: 'base64',
        type: 'jpeg',
        quality: 80
      });

      const imgData = {
        dataUrl: 'data:image/jpeg;base64,' + base64Str,
        width: dimensions.width,
        height: dimensions.height
      };

      base64Images.push({ ...imgData, name: dashboard });
      totalHeight += imgData.height + 120; // 120px for the title header and spacing
      if (imgData.width > maxWidth) maxWidth = imgData.width;

      await pdfPage.close();
    }

    // Stitch images together into a master HTML document
    const masterPage = await browser.newPage();
    masterPage.setDefaultNavigationTimeout(120000);
    masterPage.setDefaultTimeout(120000);

    const masterHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@700&display=swap" rel="stylesheet">
        <style>
          body { margin: 0; padding: 0; background: #ffffff; font-family: 'Inter', sans-serif; }
        </style>
      </head>
      <body>
        ${base64Images.map(img => `
          <div style="padding: 30px 50px; background: #f8fafc; border-bottom: 2px solid #e2e8f0;">
            <h1 style="margin: 0; font-size: 36px; color: #1e293b;">${img.name}</h1>
          </div>
          <img src="${img.dataUrl}" style="display: block; width: 100%; margin-bottom: 20px;" />
        `).join('')}
      </body>
      </html>
    `;

    await masterPage.setContent(masterHtml, { waitUntil: 'load', timeout: 120000 });

    const tempPdfPath = path.join(tempDir, `temp_report_${Date.now()}.pdf`);

    // Capture the final stitched PDF
    await masterPage.pdf({
      path: tempPdfPath,
      width: maxWidth > 0 ? maxWidth + 'px' : '1920px',
      height: totalHeight > 0 ? (totalHeight + (base64Images.length * 20)) + 'px' : '2160px',
      printBackground: true,
      margin: { top: '0', bottom: '0', left: '0', right: '0' }
    });

    await browser.close();

    return tempPdfPath;
  } catch (err) {
    console.error('[PDF Engine] Failed to generate live screenshot PDF:', err);
    throw err;
  } finally {
    if (browser) {
      try { await browser.close(); } catch { }
    }
  }
};

export const sendReportEmail = async (name, recipients, format, isAutomated = false, senderEmail = null, dashboards = [], period = 'Daily', preGeneratedPdfPath = null) => {
  console.log(`[Report Scheduler] Initiating ${isAutomated ? 'automated' : 'test'} report dispatch for "${name}" (Period: ${period})`);

  const config = await SystemConfig.findOne({});

  // Force robust fallback by trimming white spaces so empty UI fields correctly trigger .env fallbacks
  const host = (config?.smtpHost || '').trim() || process.env.SMTP_HOST;
  const port = (config?.smtpPort || '').toString().trim() || process.env.SMTP_PORT;
  const user = (config?.smtpUser || '').trim() || process.env.SMTP_USER;
  const pass = (config?.smtpPass || '').trim() || process.env.SMTP_PASS;
  const fromEmailEnv = process.env.SMTP_FROM;

  // Use the SMTP user as the Display Name, and the system email as the actual sender.
  const smtpUser = 'AstroVed';
  const systemEmail = fromEmailEnv || (user.includes('@') ? user : 'support@astroved.com');
  const from = `"${smtpUser}" <${systemEmail}>`;

  const isMock = !host || (host === 'smtp.gmail.com' && user === 'your-email@gmail.com');

  if (isMock) {
    console.log(`[Report Scheduler] Running in MOCK mode (SMTP not fully configured). Simulated send to ${recipients}.`);
    return { success: true, message: `Report sent successfully to: ${recipients}` };
  }

  const formatStr = Array.isArray(format) ? format.join(',') : String(format);
  const dateRange = getDateRangeForPeriod(period);
  const targetDateStr = dateRange.endDate; // Yesterday's date YYYY-MM-DD
  let formattedFullDate = targetDateStr;
  try {
    const [y, m, d] = targetDateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    formattedFullDate = dateObj.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); // e.g. "October 11, 2026"
  } catch {
    formattedFullDate = targetDateStr;
  }
  const dynamicSubject = name.includes(formattedFullDate) || name.includes(targetDateStr) ? name : `${name} - ${formattedFullDate}`;

  const transporter = nodemailer.createTransport({
    host,
    port: Number(port) || 587,
    secure: Number(port) === 465,
    auth: { user, pass },
    tls: { rejectUnauthorized: false }
  });

  // ============================================================================
  // EXPLICIT ROUTING: HTML TEMPLATE SENDER
  // If format is HTML, we completely bypass the Report Scheduler logic
  // and use the dedicated HTML template utility.
  // ============================================================================
  if (formatStr.toUpperCase() === 'HTML') {
    let htmlHandled = false;

    if (dashboards.includes('Sales Dashboard') || dashboards.includes('All Dashboards')) {
      htmlHandled = true;
      const { sendSalesDataEmail } = await import('../utils/email/salesEmail.js');

      // We need both the Daily range and the Monthly range so the DB queries correctly
      const dailyDateRange = getDateRangeForPeriod('Daily');
      const monthlyDateRange = getDateRangeForPeriod('Monthly');

      // Fetch both Daily and Monthly data simultaneously using their respective correct date ranges
      const [dailyData, monthlyData] = await Promise.all([
        fetchDashboardDataInternal(getDailySalesDashboard, dailyDateRange),
        fetchDashboardDataInternal(getMonthlySalesDashboard, monthlyDateRange)
      ]);
      // 1 & 2. Total Sales Insights (Cards)
      const extractTotalSales = (data) => {
        if (!data || !data.salesKpiData) return null;

        // Daily returns { todayRevenueCards: [...] }, Monthly returns { monthRevenueCards: [...] }
        const kpiArray = data.salesKpiData.todayRevenueCards || data.salesKpiData.monthRevenueCards || (Array.isArray(data.salesKpiData) ? data.salesKpiData : null);

        if (!kpiArray || !kpiArray.length) return null;

        return {
          totalUsd: kpiArray[0]?.value?.replace(/[^0-9.-]+/g, "") || '0.00',
          usdSales: kpiArray[1]?.value?.replace(/[^0-9.-]+/g, "") || '0.00',
          inr: kpiArray[2]?.value?.replace(/[^0-9.-]+/g, "") || '0.00',
          myr: kpiArray[3]?.value?.replace(/[^0-9.-]+/g, "") || '0.00'
        };
      };

      const dailyTotalSales = extractTotalSales(dailyData);
      const monthlyTotalSales = extractTotalSales(monthlyData);

      // Helper to format event arrays
      const extractEvents = (data, limit) => data?.salesByEventName ? data.salesByEventName.slice(0, limit).map(b => ({
        eventName: b.name || 'N/A',
        qty: b.qty || 0,
        revenue: b.revenue || '0.00'
      })) : null;

      const extractRevenueSource = (data, limit) => data?.revenueSource ? data.revenueSource.slice(0, limit).map(b => ({
        eventName: b.eventName || b.name || 'N/A',
        productName: b.productName || 'N/A',
        source: b.source || 'Organic Search',
        revenue: b.revenue || '0.00'
      })) : null;

      // 3 & 4. Total Sales By Event Name (Limit 15)
      const dailySalesByEvent = extractEvents(dailyData, 15);
      const monthlySalesByEvent = extractEvents(monthlyData, 15);

      // 5 & 6. Revenue Source as per Event (Limit 10)
      const dailyRevenueSource = extractRevenueSource(dailyData, 10);
      const monthlyRevenueSource = extractRevenueSource(monthlyData, 10);

      // Specials Store Items (Limit 10)
      const extractSpecialsStoreItems = (data, limit) => data?.specialsStoreItems ? data.specialsStoreItems.slice(0, limit).map(b => ({
        name: b.name || 'N/A',
        qty: b.qty || 0,
        revenue: b.revenue || '0.00'
      })) : null;

      const dailySpecialsStoreItems = extractSpecialsStoreItems(dailyData, 10);
      const monthlySpecialsStoreItems = extractSpecialsStoreItems(monthlyData, 10);

      // 7, 8, 9, 10. Best/Low Performing Products (Limit 5)
      const dailyBestSelling = dailyData?.bestSellers ? dailyData.bestSellers.slice(0, 5) : null;
      const dailyLowPerforming = dailyData?.lowPerformers ? dailyData.lowPerformers.slice(0, 5) : null;
      const monthlyBestSelling = monthlyData?.bestSellers ? monthlyData.bestSellers.slice(0, 5) : null;
      const monthlyLowPerforming = monthlyData?.lowPerformers ? monthlyData.lowPerformers.slice(0, 5) : null;

      // Removed image generation to avoid large attachments

      await sendSalesDataEmail({
        to: recipients,
        subject: dynamicSubject,
        dateStr: dateRange.endDate,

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

        transporterOverride: transporter
      });

      console.log(`[Report Scheduler] SUCCESS: Sent Master Sales HTML Template to ${recipients}`);
    } else if (dashboards.includes('Daily Sales Dashboard')) {
      htmlHandled = true;
      const { sendDailySalesTemplateEmail } = await import('../utils/email/salesEmail.js');
      const dailyDateRange = getDateRangeForPeriod('Daily');
      const monthlyDateRange = getDateRangeForPeriod('Monthly');

      const [dailyData, monthlyData] = await Promise.all([
        fetchDashboardDataInternal(getDailySalesDashboard, dailyDateRange),
        fetchDashboardDataInternal(getMonthlySalesDashboard, monthlyDateRange)
      ]);

      await sendDailySalesTemplateEmail({
        to: recipients,
        subject: dynamicSubject,
        dateStr: dateRange.endDate,
        dailyData,
        monthlyData,
        transporterOverride: transporter
      });
      console.log(`[Report Scheduler] SUCCESS: Sent Daily Sales Template HTML to ${recipients}`);
    }

    if (dashboards.includes('Newsletter Performance') || dashboards.includes('All Dashboards')) {
      htmlHandled = true;
      const { sendNewsletterDataEmail } = await import('../utils/email/newsletterEmail.js');

      const dailyDateRange = getDateRangeForPeriod('Daily');
      const monthlyDateRange = getDateRangeForPeriod('Monthly');

      // Newsletter Controller is getNewsletterDashboard
      const { getNewsletterDashboard } = await import('./dashboardController.js');

      const [dailyData, monthlyData] = await Promise.all([
        fetchDashboardDataInternal(getNewsletterDashboard, dailyDateRange),
        fetchDashboardDataInternal(getNewsletterDashboard, monthlyDateRange)
      ]);








      const processCategorySales = (data) => {
        if (!data?.specialEventsData) return null;
        return data.specialEventsData.map(item => ({
          name: item.name,
          revenue: parseFloat((Number(item.nlw || 0) + Number(item.nli || 0) + Number(item.oml || 0)).toFixed(2))
        })).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
      };

      const processDateWisePerf = (data) => {
        if (!data?.dateWisePerformance) return null;
        return data.dateWisePerformance.slice(0, 10);
      };

      const processBreakupSummary = (data) => data?.breakupSummaryData ? data.breakupSummaryData.slice(0, 10) : null;
      const processTypesCompared = (data) => data?.typesComparedData ? data.typesComparedData.slice(0, 10) : null;
      const processOverallEvents = (data) => data?.overallEventsData ? data.overallEventsData.slice(0, 10) : null;
      const processSpecialEvents = (data) => data?.specialEventsData ? data.specialEventsData.slice(0, 10) : null;

      const dailyCategorySales = processCategorySales(dailyData);
      const monthlyCategorySales = processCategorySales(monthlyData);

      const dailyDateWisePerf = processDateWisePerf(dailyData);
      const monthlyDateWisePerf = processDateWisePerf(monthlyData);

      const dailyBreakupSummary = processBreakupSummary(dailyData);
      const monthlyBreakupSummary = processBreakupSummary(monthlyData);

      const dailyTypesCompared = processTypesCompared(dailyData);
      const monthlyTypesCompared = processTypesCompared(monthlyData);

      const dailyOverallEvents = processOverallEvents(dailyData);
      const monthlyOverallEvents = processOverallEvents(monthlyData);

      const dailySpecialEvents = processSpecialEvents(dailyData);
      const monthlySpecialEvents = processSpecialEvents(monthlyData);

      await sendNewsletterDataEmail({
        to: recipients,
        subject: dynamicSubject,
        scheduleName: name,
        dailyKpi: dailyData?.kpiData || null,
        monthlyKpi: monthlyData?.kpiData || null,
        dailyCategorySales,
        monthlyCategorySales,
        dailyDateWisePerf,
        monthlyDateWisePerf,
        dailyBreakupSummary,
        monthlyBreakupSummary,
        dailyTypesCompared,
        monthlyTypesCompared,
        dailyOverallEvents,
        monthlyOverallEvents,
        dailySpecialEvents,
        monthlySpecialEvents,
        transporterOverride: transporter
      });

      console.log(`[Report Scheduler] SUCCESS: Sent Newsletter HTML Template to ${recipients}`);
    }

    const processedSections = [];

    if (dashboards.includes('DailySalesEmailTemplate.html')) {
      htmlHandled = true;
      try {
        const Handlebars = (await import('handlebars')).default;
        const templatePath = path.join(process.cwd(), '../frontend/public/DailySalesEmailTemplate.html');
        const templateSource = fs.readFileSync(templatePath, 'utf8');
        const template = Handlebars.compile(templateSource);

        const dailyDateRange = getDateRangeForPeriod('Daily');
        const monthlyDateRange = getDateRangeForPeriod('Monthly');
        const { getDailySalesDashboard, getMonthlySalesDashboard } = await import('./dashboardController.js');
        const [dailySales, monthlySales] = await Promise.all([
          fetchDashboardDataInternal(getDailySalesDashboard, dailyDateRange),
          fetchDashboardDataInternal(getMonthlySalesDashboard, monthlyDateRange)
        ]);

        const extractValues = (kpiData, isMonthly) => {
          const cards = isMonthly ? kpiData?.monthRevenueCards : kpiData?.todayRevenueCards;
          if (!cards || !cards.length) return { total: '0.00', totalChange: '+0%', usd: '0.00', usdChange: '+0%', inr: '0.00', inrChange: '+0%', myr: '0.00', myrChange: '+0%' };
          return {
            total: cards[0]?.value || '0.00',
            totalChange: cards[0]?.change || '+0%',
            usd: cards[1]?.value || '0.00',
            usdChange: cards[1]?.change || '+0%',
            inr: cards[2]?.value || '0.00',
            inrChange: cards[2]?.change || '+0%',
            myr: cards[3]?.value || '0.00',
            myrChange: cards[3]?.change || '+0%'
          };
        };

        const dailyKpi = extractValues(dailySales?.salesKpiData, false);
        const monthlyKpi = extractValues(monthlySales?.salesKpiData, true);

        const rawQuarter = (monthlySales?.quarterSpecials && monthlySales.quarterSpecials.length > 0)
          ? monthlySales.quarterSpecials
          : (monthlySales?.salesByEventName || []);
        const mappedQuarter = rawQuarter.slice(0, 25).map(i => {
          const ev = (i.name || i.event || i.eventName || i.event_name || '').trim();
          const title = ev && ev !== 'N/A' ? ev : (i.date ? `Special Event (${i.date})` : 'Special Event');
          return {
            name: title,
            event_name: title,
            date: i.date || dailyDateRange.endDate,
            qty: parseInt(i.qty !== undefined ? i.qty : (i.quantity !== undefined ? i.quantity : (i.Quantity || 0)), 10),
            revenue: parseFloat(i.revenue || i.Revenue || i.total || 0).toFixed(2)
          };
        });

        const context = {
          report_date: dailyDateRange.endDate,

          usd_revenue_daily: dailyKpi.usd,
          usd_change_daily: dailyKpi.usdChange,
          inr_revenue_daily: dailyKpi.inr,
          inr_change_daily: dailyKpi.inrChange,
          myr_revenue_daily: dailyKpi.myr,
          myr_change_daily: dailyKpi.myrChange,
          total_revenue_daily: dailyKpi.total,
          total_change_daily: dailyKpi.totalChange,

          usd_revenue_monthly: monthlyKpi.usd,
          usd_change_monthly: monthlyKpi.usdChange,
          inr_revenue_monthly: monthlyKpi.inr,
          inr_change_monthly: monthlyKpi.inrChange,
          myr_revenue_monthly: monthlyKpi.myr,
          myr_change_monthly: monthlyKpi.myrChange,
          total_revenue_monthly: monthlyKpi.total,
          total_change_monthly: monthlyKpi.totalChange,

          daily_event_sales: dailySales?.salesByEventName ? dailySales.salesByEventName.slice(0, 25).map(i => ({ name: i.name, qty: i.qty || i.quantity, revenue: parseFloat(i.revenue || 0).toFixed(2) })) : [],
          daily_event_total_qty: dailySales?.salesByEventName ? dailySales.salesByEventName.reduce((a, c) => a + (parseInt(c.qty || c.quantity) || 0), 0) : 0,
          daily_event_total_revenue: dailySales?.salesByEventName ? dailySales.salesByEventName.reduce((a, c) => a + (parseFloat(c.revenue) || 0), 0).toFixed(2) : '0.00',

          monthly_event_sales: monthlySales?.salesByEventName ? monthlySales.salesByEventName.slice(0, 25).map(i => ({ name: i.name, qty: i.qty || i.quantity, revenue: parseFloat(i.revenue || 0).toFixed(2) })) : [],
          monthly_event_total_qty: monthlySales?.salesByEventName ? monthlySales.salesByEventName.reduce((a, c) => a + (parseInt(c.qty || c.quantity) || 0), 0) : 0,
          monthly_event_total_revenue: monthlySales?.salesByEventName ? monthlySales.salesByEventName.reduce((a, c) => a + (parseFloat(c.revenue) || 0), 0).toFixed(2) : '0.00',

          revenue_sources: dailySales?.revenueSource ? dailySales.revenueSource.slice(0, 15).map(i => ({ event_name: i.source || 'Organic', product_name: i.eventName || i.event || i.name || 'N/A', qty: i.qty || i.quantity || 1, revenue: parseFloat(i.revenue || 0).toFixed(2) })) : [],
          total_source_qty: dailySales?.revenueSource ? dailySales.revenueSource.reduce((a, c) => a + (parseInt(c.qty || c.quantity || 1)), 0) : 0,
          total_source_revenue: dailySales?.revenueSource ? dailySales.revenueSource.reduce((a, c) => a + (parseFloat(c.revenue) || 0), 0).toFixed(2) : '0.00',

          quarter_specials: mappedQuarter,
          total_quarter_specials_qty: mappedQuarter.reduce((a, c) => a + (parseInt(c.qty, 10) || 0), 0),
          total_quarter_specials_revenue: mappedQuarter.reduce((a, c) => a + (parseFloat(c.revenue) || 0), 0).toFixed(2),

          specials_store_items: dailySales?.specialsStoreItems ? dailySales.specialsStoreItems.slice(0, 15).map(i => ({ name: i.itemName || i.name || i.productName || 'N/A', qty: i.qty || i.quantity || 1, revenue: parseFloat(i.revenue || 0).toFixed(2) })) : [],
          total_store_items_qty: dailySales?.specialsStoreItems ? dailySales.specialsStoreItems.reduce((a, c) => a + (parseInt(c.qty || c.quantity || 1)), 0) : 0,
          total_store_items_revenue: dailySales?.specialsStoreItems ? dailySales.specialsStoreItems.reduce((a, c) => a + (parseFloat(c.revenue) || 0), 0).toFixed(2) : '0.00'
        };

        processedSections.push({
          name: 'DailySales',
          html: template(context)
        });
        console.log(`[Report Scheduler] SUCCESS: Processed DailySalesEmailTemplate.html for combined email`);
      } catch (err) {
        console.error('Error processing DailySales template:', err);
      }
    }

    if (dashboards.includes('NewsletterEmailTemplate.html')) {
      htmlHandled = true;
      try {
        const Handlebars = (await import('handlebars')).default;
        const templatePath = path.join(process.cwd(), '../frontend/public/NewsletterEmailTemplate.html');
        const templateSource = fs.readFileSync(templatePath, 'utf8');
        const template = Handlebars.compile(templateSource);

        const dailyDateRange = getDateRangeForPeriod('Daily');
        const monthlyDateRange = getDateRangeForPeriod('Monthly');
        const { getNewsletterDashboard } = await import('./dashboardController.js');
        const [dailyData, monthlyData] = await Promise.all([
          fetchDashboardDataInternal(getNewsletterDashboard, dailyDateRange),
          fetchDashboardDataInternal(getNewsletterDashboard, monthlyDateRange)
        ]);

        const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        const currentYearData = Array(12).fill(0);
        if (dailyData?.currentYearSummaryData) {
          dailyData.currentYearSummaryData.forEach(item => {
            if (item.monthNum >= 1 && item.monthNum <= 12) {
              currentYearData[item.monthNum - 1] = item.revenue;
            }
          });
        }

        const previousYearData = Array(12).fill(0);
        if (dailyData?.previousYearSummaryData) {
          dailyData.previousYearSummaryData.forEach(item => {
            if (item.monthNum >= 1 && item.monthNum <= 12) {
              previousYearData[item.monthNum - 1] = item.revenue;
            }
          });
        }

        const chartConfig = {
          type: 'bar',
          data: {
            labels: labels,
            datasets: [
              { label: 'Current Year', data: currentYearData, backgroundColor: '#f97316' },
              { label: 'Previous Year', data: previousYearData, backgroundColor: '#6366f1' }
            ]
          },
          options: {
            title: { display: true, text: 'Over All NewsLetter Statistics Summary (Current vs Previous Year)' },
            legend: { position: 'top' },
            plugins: {
              datalabels: { display: false }
            }
          }
        };

        const mapAndChartImageUrl = `https://quickchart.io/chart?width=700&height=350&c=${encodeURIComponent(JSON.stringify(chartConfig))}`;

        const categoryChartConfig = {
          type: 'doughnut',
          data: {
            labels: ['Western NL', 'India NL', 'Targetted NL'],
            datasets: [{
              data: [
                parseFloat(dailyData?.kpiData?.western || 0),
                parseFloat(dailyData?.kpiData?.india || 0),
                parseFloat(dailyData?.kpiData?.targeted || 0)
              ],
              backgroundColor: ['#00bcd4', '#f97316', '#8b5cf6']
            }]
          },
          options: {
            title: { display: true, text: 'Category Wise Revenue Summary' },
            legend: { position: 'bottom' }
          }
        };
        const categoryChartImageUrl = `https://quickchart.io/chart?width=500&height=350&c=${encodeURIComponent(JSON.stringify(categoryChartConfig))}`;

        const formatDec = (val) => {
          if (val === null || val === undefined) return '0.00';
          const n = parseFloat(val);
          return isNaN(n) ? '0.00' : n.toFixed(2);
        };

        const context = {
          dateRange: `${dailyDateRange.startDate} to ${dailyDateRange.endDate}`,
          newslettersTop: (dailyData?.kpiData?.overall !== undefined && dailyData?.kpiData?.overall !== null)
            ? [{ nlDate: dailyDateRange.endDate, newsletterName: 'Daily Newsletter', revenue: formatDec(dailyData.kpiData.overall) }]
            : [],
          newslettersTopGrandTotal: formatDec(dailyData?.kpiData?.overall),
          yesterdayRevenue: { val: formatDec(dailyData?.kpiData?.overall), change: '+0%', colorClass: 'green' },
          totalRevenue: { val: formatDec(monthlyData?.kpiData?.overall), change: '+0%', colorClass: 'green' },
          westernNlRevenue: { val: formatDec(dailyData?.kpiData?.western), change: '+0%', colorClass: 'green' },
          indiaNlRevenue: { val: formatDec(dailyData?.kpiData?.india), change: '+0%', colorClass: 'green' },
          targettedNlRevenue: { val: formatDec(dailyData?.kpiData?.targeted), change: '+0%', colorClass: 'green' },
          revenueByEvent: dailyData?.eventsComparedData ? dailyData.eventsComparedData.map(item => ({
            eventName: item.type,
            quantity: item.count,
            revenue: formatDec(item.revenue)
          })) : [],
          revenueByEventTotalQty: dailyData?.eventsComparedData ? dailyData.eventsComparedData.reduce((acc, curr) => acc + (parseInt(curr.count) || 0), 0) : 0,
          revenueByEventTotalRevenue: formatDec(dailyData?.eventsComparedData ? dailyData.eventsComparedData.reduce((acc, curr) => acc + (parseFloat(curr.revenue) || 0), 0) : 0),
          newsletterTypesCompare: dailyData?.typesComparedData ? dailyData.typesComparedData.map(item => ({
            newsletterType: item.type,
            count: item.count,
            countDelta: (item.countPct !== null ? (item.countPct > 0 ? '+' : '') + item.countPct.toFixed(1) + '%' : 'N/A'),
            revenue: formatDec(item.revenue),
            revenueDelta: (item.revPct !== null ? (item.revPct > 0 ? '+' : '') + item.revPct.toFixed(1) + '%' : 'N/A')
          })) : [],
          newsletterStatistics: [],
          dateWisePerformance: dailyData?.dateWisePerformance ? dailyData.dateWisePerformance.slice(0, 10).map(item => ({ date: item.date, name: item.name, revenue: formatDec(item.revenue) })) : [],
          dateWisePerformanceTotalRevenue: formatDec(dailyData?.dateWisePerformance ? dailyData.dateWisePerformance.reduce((acc, curr) => acc + (parseFloat(curr.revenue) || 0), 0) : 0),
          overallNewslettersPerformance: dailyData?.overallEventsData ? dailyData.overallEventsData.map(item => ({
            eventName: item.name,
            nlw: formatDec(item.nlw),
            nli: formatDec(item.nli),
            oml: formatDec(item.oml)
          })) : [],
          mapAndChartImageUrl: mapAndChartImageUrl,
          categoryChartImageUrl: categoryChartImageUrl
        };

        processedSections.push({
          name: 'Newsletter',
          html: template(context)
        });
        console.log(`[Report Scheduler] SUCCESS: Processed NewsletterEmailTemplate.html for combined email`);
      } catch (err) {
        console.error('Error processing custom template:', err);
      }
    }

    let combinedHtml = '';

    if (processedSections.length === 1) {
      combinedHtml = processedSections[0].html;
    } else if (processedSections.length > 1) {
      const extractEmailContent = (fullHtml) => {
        const styleMatches = [...fullHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)];
        const css = styleMatches.map(m => m[1]).join('\n');

        const bodyMatch = fullHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
        let innerBody = bodyMatch ? bodyMatch[1] : fullHtml;

        innerBody = innerBody.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

        return { css, innerBody: innerBody.trim() };
      };

      const extracted = processedSections.map(s => extractEmailContent(s.html));
      const mergedCss = extracted.map(e => e.css).filter(Boolean).join('\n');
      const mergedBodies = extracted.map(e => e.innerBody).join(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 25px 0;">
          <tr><td height="25" style="height:25px; font-size:1px; line-height:25px;">&nbsp;</td></tr>
        </table>
      `);

      combinedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=840, user-scalable=yes">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
<title>${dynamicSubject}</title>
<style>
${mergedCss}
</style>
</head>
<body style="margin:0; padding:0; width:100%; background-color:#ffffff; font-family:Arial,sans-serif; color:#333333; -webkit-text-size-adjust:100%;">
${mergedBodies}
</body>
</html>`;
    }

    if (combinedHtml !== '') {
      try {
        await transporter.sendMail({
          from,
          to: recipients,
          subject: dynamicSubject,
          html: combinedHtml,
          attachments: [{
            filename: 'AstroVed-Logo-High-res.png',
            path: path.join(process.cwd(), '../frontend/public/AstroVed-Logo-High-res.png'),
            cid: 'astrovedlogo'
          }]
        });
        console.log(`[Report Scheduler] SUCCESS: Sent Combined HTML Email to ${recipients}`);
      } catch (err) {
        console.error('Error sending combined HTML email:', err);
      }
    }

    if (htmlHandled) {
      return { success: true, message: `HTML Templates successfully sent to: ${recipients}` };
    }
  }

  // oxlint-disable-next-line no-unused-vars
  let extractedDataHtml = '';

  if (dashboards.includes('Executive Dashboard') || dashboards.includes('All Dashboards')) {
    const data = await fetchDashboardDataInternal(getExecutiveDashboard, dateRange);
    if (data) {
      const prefix = period.toLowerCase() === 'daily' ? 'today' : period.toLowerCase() === 'weekly' ? 'week' : period.toLowerCase() === 'monthly' ? 'month' : 'year';
      extractedDataHtml += `
        <div style="margin-bottom: 25px; padding: 25px; background: #ffffff; border-left: 4px solid #4f46e5; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);">
          <h4 style="margin: 0 0 15px 0; color: #1e293b; font-size: 18px; font-weight: 700; letter-spacing: -0.5px; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px;">Executive Dashboard</h4>
          <p style="margin: 0 0 20px 0; font-size: 13px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Data Period: <span style="color: #3b82f6;">${dateRange.startDate} to ${dateRange.endDate}</span></p>
          <table width="100%" cellpadding="0" cellspacing="0" style="table-layout: fixed;">
            <tr>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Revenue</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">$${data[`${prefix}Revenue`] || '0'}</p>
              </td>
              <td width="15"></td>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Orders</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">${data[`${prefix}Orders`] || '0'}</p>
              </td>
              <td width="15"></td>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Customers</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">${data[`${prefix}Customers`] || '0'}</p>
              </td>
            </tr>
          </table>
        </div>
      `;
    }
  }

  if (dashboards.includes('Customer Dashboard') || dashboards.includes('All Dashboards')) {
    const res = await fetchDashboardDataInternal(getCustomerDashboard, dateRange);
    if (res && res.data) {
      const pfx = period.toLowerCase() === 'daily' ? 'today' : period.toLowerCase() === 'weekly' ? 'week' : period.toLowerCase() === 'monthly' ? 'month' : 'year';
      extractedDataHtml += `
        <div style="margin-bottom: 25px; padding: 25px; background: #ffffff; border-left: 4px solid #10b981; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);">
          <h4 style="margin: 0 0 15px 0; color: #1e293b; font-size: 18px; font-weight: 700; letter-spacing: -0.5px; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px;">Customer Dashboard</h4>
          <p style="margin: 0 0 20px 0; font-size: 13px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Data Period: <span style="color: #10b981;">${dateRange.startDate} to ${dateRange.endDate}</span></p>
          <table width="100%" cellpadding="0" cellspacing="0" style="table-layout: fixed;">
            <tr>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Total Customers</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">${res.data[`${pfx}Customers`] || '0'}</p>
              </td>
              <td width="15"></td>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">New Customers</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">${res.data[`${pfx}NewCustomers`] || '0'}</p>
              </td>
            </tr>
          </table>
        </div>
      `;
    }
  }

  if (dashboards.includes('Newsletter Performance') || dashboards.includes('All Dashboards')) {
    extractedDataHtml += `
        <div style="margin-bottom: 25px; padding: 25px; background: #ffffff; border-left: 4px solid #f59e0b; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);">
          <h4 style="margin: 0 0 15px 0; color: #1e293b; font-size: 18px; font-weight: 700; letter-spacing: -0.5px; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px;">Newsletter Performance</h4>
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Data Period: <span style="color: #f59e0b;">${dateRange.startDate} to ${dateRange.endDate}</span></p>
          <div style="background: #fef3c7; border: 1px solid #fde68a; border-radius: 8px; padding: 12px; text-align: center;">
            <p style="margin: 0; font-size: 13px; color: #d97706; font-weight: 600;">Please see the attached PDF for detailed Newsletter metrics.</p>
          </div>
        </div>
      `;
  }

  if (dashboards.includes('Sales Dashboard') || dashboards.includes('All Dashboards')) {
    const dashboardName = period.charAt(0).toUpperCase() + period.slice(1).toLowerCase() + ' Sales Dashboard';
    const data = await fetchDashboardDataInternal(period.toLowerCase() === 'daily' ? getDailySalesDashboard : getMonthlySalesDashboard, dateRange);
    if (data && data.salesKpiData) {
      extractedDataHtml += `
        <div style="margin-bottom: 25px; padding: 25px; background: #ffffff; border-left: 4px solid #ec4899; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);">
          <h4 style="margin: 0 0 15px 0; color: #1e293b; font-size: 18px; font-weight: 700; letter-spacing: -0.5px; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px;">${dashboardName}</h4>
          <p style="margin: 0 0 20px 0; font-size: 13px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Data Period: <span style="color: #ec4899;">${dateRange.startDate} to ${dateRange.endDate}</span></p>
          <table width="100%" cellpadding="0" cellspacing="0" style="table-layout: fixed;">
            <tr>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Net Sales</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">${data.salesKpiData[0]?.value || '0'}</p>
              </td>
              <td width="15"></td>
              <td style="padding: 15px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; text-align: center;">
                <p style="margin: 0 0 5px 0; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Orders</p>
                <p style="margin: 0; font-size: 22px; color: #0f172a; font-weight: 800;">${data.salesKpiData[1]?.value || '0'}</p>
              </td>
            </tr>
          </table>
        </div>
      `;
    }
  }

  if (dashboards.includes('Operations Dashboard') || dashboards.includes('All Dashboards')) {
    extractedDataHtml += `
        <div style="margin-bottom: 25px; padding: 25px; background: #ffffff; border-left: 4px solid #8b5cf6; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);">
          <h4 style="margin: 0 0 15px 0; color: #1e293b; font-size: 18px; font-weight: 700; letter-spacing: -0.5px; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px;">Operations Dashboard</h4>
          <p style="margin: 0 0 10px 0; font-size: 13px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Data Period: <span style="color: #8b5cf6;">${dateRange.startDate} to ${dateRange.endDate}</span></p>
          <div style="background: #ede9fe; border: 1px solid #ddd6fe; border-radius: 8px; padding: 12px; text-align: center;">
            <p style="margin: 0; font-size: 13px; color: #7c3aed; font-weight: 600;">Please see the attached PDF for detailed operational metrics.</p>
          </div>
        </div>
      `;
  }

  // Transporter initialization moved up for HTML template access

  // ============================================================================
  // THIS TEMPLATE IS ONLY FOR AUTOMATIC REPORT SCHEDULER
  // THIS IS NOT FOR HTML TEMPLATE
  // ============================================================================
  const emailHtml = `
    <div style="font-family: 'Inter', sans-serif; padding: 30px; color: #1e293b; background-color: #f1f5f9;">
      <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);">
        <!-- Canvas/Banner Header -->
        <div style="background: linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%); padding: 35px 20px; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -0.5px;">AstroVed Enterprise BI</h1>
          <p style="color: #e0e7ff; margin: 10px 0 0 0; font-size: 15px;">Automated Insights & Analytics</p>
        </div>
        
        <div style="padding: 30px;">
          <p style="font-size: 16px;">Hello Team,</p>
          <p style="font-size: 15px; color: #475569; line-height: 1.6;">
            This is a${isAutomated ? 'n automated' : ' manually triggered test'} dispatch for your scheduled report: <strong style="color: #0f172a;">${name}</strong>.
          </p>
          
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 20px; border-radius: 12px; margin: 25px 0;">
            <h3 style="margin-top: 0; color: #334155; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Dispatch Details</h3>
            <p style="margin: 8px 0; font-size: 14px;"><strong style="color: #0f172a;">Report Name:</strong> ${name}</p>
            <p style="margin: 8px 0; font-size: 14px;"><strong style="color: #0f172a;">Data Period:</strong> ${period}</p>
          </div>
        </div>
      </div>
    </div>
  `;

  const attachments = [];
  const safeName = name.replace(/\s+/g, '_');

  const includePDF = formatStr.toUpperCase().includes('PDF') || formatStr === 'All Formats';
  const includeExcel = formatStr.toUpperCase().includes('EXCEL') || formatStr === 'All Formats';
  const includeCSV = formatStr.toUpperCase().includes('CSV') || formatStr === 'All Formats';
  let _pdfErrorMessage = null;


  if (includePDF) {
    if (preGeneratedPdfPath && require('fs').existsSync(preGeneratedPdfPath)) {
      attachments.push({ filename: `${safeName}_Report.pdf`, path: preGeneratedPdfPath });
      console.log(`[Report Scheduler] Attached pre-generated PDF for ${name}`);
    } else {
      try {
        const tempPdfPath = await generateAndSavePDF(name, dashboards, period);
        attachments.push({ filename: `${safeName}_Report.pdf`, path: tempPdfPath, _tempPath: tempPdfPath });
        console.log('[Report Scheduler] PDF generated successfully using native HTML template.');
      } catch (err) {
        console.error("Failed to generate/attach PDF natively", err);
        pdfErrorMessage = err.message;
      }
    }
  }

  // --- 2. GENERATE EXCEL ---

  if (includeExcel) {
    try {
      const wb = XLSX.utils.book_new();
      if (dashboards && dashboards.length > 0) {
        for (const dashboard of dashboards) {
          const sections = await fetchDashboardDataForReport(dashboard, period);
          let flatData = [];
          sections.forEach(sec => {
            flatData.push({ Metric: `--- ${sec.title} ---`, Value: '' });
            if (sec.isCards) {
              sec.data.forEach(card => flatData.push({ Metric: card.title, Value: card.value }));
            } else if (sec.data) {
              sec.data.forEach(row => {
                let valObj = row.Value;
                if (valObj !== null && typeof valObj === 'object') {
                  valObj = valObj.value !== undefined ? valObj.value : (valObj.current !== undefined ? valObj.current : valObj.count);
                }
                flatData.push({ Metric: row.Metric, Value: valObj });
              });
            }
          });
          const wsData = flatData.length > 0 ? flatData : [{ Metric: 'No Data', Value: 0 }];
          const ws = XLSX.utils.json_to_sheet(wsData);
          XLSX.utils.book_append_sheet(wb, ws, dashboard.substring(0, 31));
        }
      } else {
        const ws = XLSX.utils.json_to_sheet([{ Notice: 'No dashboards selected' }]);
        XLSX.utils.book_append_sheet(wb, ws, 'Report Data');
      }
      const excelBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      attachments.push({ filename: `${safeName}_Report.xlsx`, content: excelBuffer });
    } catch (err) {
      console.error("Failed to attach Excel", err);
    }
  }

  // --- 3. GENERATE CSV ---
  if (includeCSV) {
    try {
      if (dashboards && dashboards.length > 0) {
        for (const dashboard of dashboards) {
          let csvString = '';
          const sections = await fetchDashboardDataForReport(dashboard, period);
          let flatData = [];
          sections.forEach(sec => {
            flatData.push({ Metric: `--- ${sec.title} ---`, Value: '' });
            if (sec.isCards) {
              sec.data.forEach(card => flatData.push({ Metric: card.title, Value: card.value }));
            } else if (sec.data) {
              sec.data.forEach(row => {
                let valObj = row.Value;
                if (valObj !== null && typeof valObj === 'object') {
                  valObj = valObj.value !== undefined ? valObj.value : (valObj.current !== undefined ? valObj.current : valObj.count);
                }
                flatData.push({ Metric: row.Metric, Value: valObj });
              });
            }
          });
          if (flatData.length > 0) {
            csvString += Object.keys(flatData[0]).join(',') + '\n';
            flatData.forEach(row => {
              csvString += Object.values(row).map(v => {
                if (typeof v === 'object' && v !== null) return v.value ?? v.current ?? v.count ?? 0;
                let valStr = String(v).replace(/"/g, '""');
                if (valStr.includes(',') || valStr.includes('\n') || valStr.includes('"')) {
                  return `"${valStr}"`;
                }
                return valStr;
              }).join(',') + '\n';
            });
            attachments.push({ filename: `${safeName}_${dashboard.replace(/\s+/g, '_')}.csv`, content: csvString });
          }
        }
      } else {
        attachments.push({ filename: `${safeName}_Report.csv`, content: 'Notice\nNo dashboards selected\n' });
      }
    } catch (err) {
      console.error("Failed to attach CSV", err);
    }
  }

  await transporter.sendMail({
    from: from,
    replyTo: senderEmail || systemEmail,
    to: recipients,
    subject: name,
    html: emailHtml,
    attachments
  });

  // Clean up temporary HTML and PDF files after email is sent
  try {
    attachments.forEach(att => {
      if (att._tempPath && fs.existsSync(att._tempPath)) fs.unlinkSync(att._tempPath);
      if (att._tempHtmlPath && fs.existsSync(att._tempHtmlPath)) fs.unlinkSync(att._tempHtmlPath);
    });
  } catch (cleanupErr) {
    console.error('[Report Scheduler] Failed to cleanup temp files:', cleanupErr);
  }

  console.log(`[Report Scheduler] SUCCESS: Real email sent with ${format} attachment to ${recipients}`);

  // Send a Slack Notification if it's an automated trigger
  if (isAutomated) {
    try {
      const NotificationSetting = getModel('notificationSetting') || (await import('../models/NotificationSetting.js')).default;
      const settings = await NotificationSetting.findOne({});
      const webhookUrl = (settings?.slackWebhook || '').trim() || process.env.SLACK_WEBHOOK_URL;

      if (webhookUrl) {
        const automatedAlertBlocks = [
          {
            type: 'header',
            text: { type: 'plain_text', text: '✅ Automated Report Dispatched', emoji: true }
          },
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: `*Report Name:* ${name}` },
              { type: 'mrkdwn', text: `*Format:* ${format}` }
            ]
          },
          {
            type: 'section',
            text: { type: 'mrkdwn', text: `Successfully delivered to ${Array.isArray(recipients) ? recipients.join(', ') : recipients}.` }
          }
        ];

        await dispatchSlackAlert(webhookUrl, automatedAlertBlocks);
      }
    } catch (alertErr) {
      console.error('[Report Scheduler] Failed to dispatch automated report notification:', alertErr.message);
    }
  }

  // Log the dispatch to Audit Logs for the system admin to track
  try {
    const AuditLogModel = getModel('audit');
    await AuditLogModel.create({
      user: isAutomated ? 'Automated Cron' : (senderEmail || 'System'),
      action: `Dispatched ${isAutomated ? 'automated' : 'test'} report: "${name}" to ${recipients}`,
      module: 'Reports Scheduler',
      ip: '127.0.0.1',
      browser: isAutomated ? 'Node.js Backend' : 'Manual Trigger'
    });
  } catch (logErr) {
    console.error('[Report Scheduler] Failed to save audit log:', logErr.message);
  }

  return { success: true, message: `Report successfully sent to: ${recipients}` };
};

export const triggerTestReport = async (req, res) => {
  try {
    const { name, recipients, format, senderEmail, dashboards, period } = req.body;
    if (!name || !recipients || !format) return res.status(400).json({ message: 'Missing fields' });

    const result = await sendReportEmail(name, recipients, format, false, senderEmail, dashboards, period || 'Daily');
    res.json(result);

  } catch (error) {
    console.error('[Report Scheduler] Real dispatch failed:', error);
    res.status(500).json({ message: `Email delivery failed: ${error.message}` });
  }
};


let reportCronJob = null;
let pdfPregenCronJob = null;

export const startPDFPregenerationCron = () => {
  if (mongoose.connection.readyState !== 1) return;
  if (pdfPregenCronJob) pdfPregenCronJob.stop();

  pdfPregenCronJob = cron.schedule('*/5 * * * *', async () => {
    try {
      const ReportScheduleModel = getModel('reportSchedule') || (await import('../models/ReportSchedule.js')).default;
      const schedules = await ReportScheduleModel.find({});
      if (!schedules || schedules.length === 0) return;

      const now = new Date();

      for (const schedule of schedules) {
        if (!schedule.format.includes('PDF') && schedule.format !== 'All Formats') continue;

        const [schedH, schedM] = (schedule.time || '00:00').split(':').map(Number);
        const schedTimeToday = new Date(now);
        schedTimeToday.setHours(schedH, schedM, 0, 0);

        let diffMins = (schedTimeToday - now) / 60000;

        if (diffMins < 0 && diffMins < -1000) {
          schedTimeToday.setDate(schedTimeToday.getDate() + 1);
          diffMins = (schedTimeToday - now) / 60000;
        }

        if (diffMins >= 0 && diffMins <= 10) {
          const isStale = !schedule.pdfGeneratedAt || (now - new Date(schedule.pdfGeneratedAt)) > 60 * 60000;

          if (!schedule.preGeneratedPdfPath || isStale || !require('fs').existsSync(schedule.preGeneratedPdfPath)) {
            console.log(`[PDF Pregen] Starting pre-generation for ${schedule.name}`);
            try {
              const pdfPath = await generateAndSavePDF(schedule.name, schedule.dashboards, schedule.period || 'Daily');
              schedule.preGeneratedPdfPath = pdfPath;
              schedule.pdfGeneratedAt = new Date();
              await schedule.save();
              console.log(`[PDF Pregen] Saved pre-generated PDF for ${schedule.name}`);
            } catch (err) {
              console.error(`[PDF Pregen] Error generating for ${schedule.name}:`, err);
            }
          }
        }
      }
    } catch (error) {
      console.error('[PDF Pregen] Error:', error);
    }
  });

  console.log('[PDF Pregen] Initialized PDF pre-generation cron job.');
};

export const startReportCronJobs = () => {
  if (mongoose.connection.readyState !== 1) {
    console.log('[Report Cron] Skipping report cron: Database is in offline mock mode.');
    return;
  }

  if (reportCronJob) {
    reportCronJob.stop();
  }


  // Run every minute to check for scheduled reports
  reportCronJob = cron.schedule('* * * * *', async () => {
    try {
      const schedules = await ReportSchedule.find({});
      if (!schedules || schedules.length === 0) return;

      const now = new Date();
      // Convert current time strictly to IST (Asia/Kolkata) for accurate schedule matching
      const istDateStr = now.toLocaleString('en-US', { timeZone: 'America/New_York' });
      const istNow = new Date(istDateStr);

      const currentHours = String(istNow.getHours()).padStart(2, '0');
      const currentMinutes = String(istNow.getMinutes()).padStart(2, '0');
      const currentTimeStr = `${currentHours}:${currentMinutes}`;
      const dayOfWeek = istNow.getDay(); // 0 (Sun) to 6 (Sat)
      const dateOfMonth = istNow.getDate(); // 1-31
      const currentMonth = istNow.getMonth(); // 0-11

      for (const schedule of schedules) {
        const scheduleTimeClean = (schedule.time || '').trim();
        if (scheduleTimeClean === currentTimeStr) {
          // Check frequency
          let shouldSend = false;
          const freq = schedule.frequency ? schedule.frequency.toLowerCase().trim() : '';

          if (freq === 'daily') {
            shouldSend = true;
          } else if (freq === 'weekly' && dayOfWeek === 1) {
            // Send weekly on Monday
            shouldSend = true;
          } else if (freq === 'monthly' && dateOfMonth === 1) {
            // Send monthly on the 1st
            shouldSend = true;
          } else if (freq === 'yearly' && dateOfMonth === 1 && currentMonth === 0) {
            // Send yearly on Jan 1st
            shouldSend = true;
          }

          if (shouldSend) {
            console.log(`[Report Cron] Triggering automated report: "${schedule.name}"`);
            try {
              await sendReportEmail(schedule.name, schedule.recipients, schedule.format, true, schedule.senderEmail, schedule.dashboards, schedule.period || 'Daily', schedule.preGeneratedPdfPath);
              schedule.lastRunStatus = 'Success';
              schedule.lastRunAt = new Date();
            } catch (err) {
              console.error(`[Report Cron] Failed to send report "${schedule.name}":`, err);
              schedule.lastRunStatus = 'Failed';
              schedule.lastRunAt = new Date();
            }
            await schedule.save();
          }
        }
      }
    } catch (error) {
      console.error('[Report Cron] Error running report cron job:', error);
    }
  });

  console.log('[Report Cron] Initialized report cron job to run every minute.');
};

