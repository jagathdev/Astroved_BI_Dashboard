import React, { useState, useEffect, useRef } from 'react';
import EChartWrapper from '../../charts/EChartWrapper';
import { useDateFilter } from '../../contexts/DateFilterContext';
import {
  Target, Download, FileSpreadsheet, FileText, FilePlus, Sparkles, Loader2, Calendar, Database, X, Search
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { api } from '../../services/api';
import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import Pagination from '../../components/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { formatDollar } from '../../services/mockData';

const Executive = () => {
  const { startDate, endDate, compareEnabled, getCompareDates, selectPreset, datePreset } = useDateFilter();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showQueryModal, setShowQueryModal] = useState(false);

  const [operationalData, setOperationalData] = useState(null);
  const [orderPage, setOrderPage] = useState(1);
  const [refundPage, setRefundPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);  // States for card-level dropdown filters
  const [revenueOverviewFilter, setRevenueOverviewFilter] = useState('This Week');
  const [categoryFilter, setCategoryFilter] = useState('This Month');
  const [channelFilter, setChannelFilter] = useState('This Month');
  const [topProductsFilter, setTopProductsFilter] = useState('This Month');
  const [recentOrdersFilter, setRecentOrdersFilter] = useState('This Month');
  const [targetComparisonFilter, setTargetComparisonFilter] = useState('This Month');
  const [refundsFilter, setRefundsFilter] = useState('This Week');
  const [cancellationsFilter, setCancellationsFilter] = useState('This Week');
  const [trafficFilter, setTrafficFilter] = useState('This Month');
  const [exportPeriod, setExportPeriod] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedPeriod = localStorage.getItem('astroved_report_period');
      return savedPeriod || 'Daily';
    }
    return 'Daily';
  });
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [topProductsSearch, setTopProductsSearch] = useState('');
  const [recentOrdersSearch, setRecentOrdersSearch] = useState('');
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  const [activeView, setActiveView] = useState('executive');
  const [salesInsightsData, setSalesInsightsData] = useState(null);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [monthlyLoading, setMonthlyLoading] = useState(false);

  useEffect(() => {
    if (activeView !== 'salesInsights') return;
    let active = true;
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yesterdayStr = yest.toISOString().split('T')[0];
    const monthStartStr = `${yesterdayStr.slice(0, 8)}01`;

    setDailyLoading(true);
    setMonthlyLoading(true);
    setSalesInsightsData((prev) => ({ ...prev, reportDate: yesterdayStr }));

    api.getDailySalesDashboard(yesterdayStr, yesterdayStr)
      .then((dailyRes) => {
        if (active) {
          setSalesInsightsData((prev) => ({ ...prev, ...dailyRes, dailyRes, reportDate: yesterdayStr }));
        }
      })
      .catch((err) => console.error('Failed to load daily sales insights:', err))
      .finally(() => { if (active) setDailyLoading(false); });

    api.getMonthlySalesDashboard(monthStartStr, yesterdayStr)
      .then((monthlyRes) => {
        if (active) {
          setSalesInsightsData((prev) => ({ ...monthlyRes, ...prev, monthlyRes, reportDate: yesterdayStr }));
        }
      })
      .catch((err) => console.error('Failed to load monthly sales insights:', err))
      .finally(() => { if (active) setMonthlyLoading(false); });

    return () => { active = false; };
  }, [activeView, startDate, endDate]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Sync export period to individual dropdowns
  useEffect(() => {
    let filterVal = 'This Week';
    if (exportPeriod === 'Daily') {
      filterVal = 'Today';
    } else if (exportPeriod === 'Weekly') {
      filterVal = 'This Week';
    } else if (exportPeriod === 'Monthly') {
      filterVal = 'This Month';
    } else if (exportPeriod === 'Yearly') {
      filterVal = 'This Year';
    }

    setRevenueOverviewFilter(filterVal);
    setCategoryFilter(filterVal);
    setChannelFilter(filterVal);
    setTopProductsFilter(filterVal);
    setRecentOrdersFilter(filterVal);
    setTargetComparisonFilter(filterVal);
    setRefundsFilter(filterVal);
    setCancellationsFilter(filterVal);
    setTrafficFilter(filterVal);
  }, [exportPeriod]);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      setLoading(true);
      try {
        const result = await api.getExecutiveDashboard(startDate, endDate);
        if (active) {
          setData(result);
        }
      } catch (err) {
        console.error('Failed to load executive dashboard data:', err);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    fetchData();
    return () => {
      active = false;
    };
  }, [startDate, endDate]);

  useEffect(() => {
    let active = true;
    const fetchOperationalData = async () => {
      try {
        const period = exportPeriod === 'Daily' ? 'daily' :
          exportPeriod === 'Weekly' ? 'weekly' :
            exportPeriod === 'Monthly' ? 'monthly' : 'yearly';
        const res = await api.getOperationalDashboard(startDate, endDate, period, orderPage, refundPage, pageSize);
        if (active) {
          setOperationalData(res);
        }
      } catch (err) {
        console.error('Failed to load operational data for executive dashboard:', err);
      }
    };
    fetchOperationalData();
    return () => {
      active = false;
    };
  }, [startDate, endDate, exportPeriod, orderPage, refundPage, pageSize]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'Completed':
      case 'Complete':
      case 'Paid':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-500';
      case 'Pending':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-500/10 dark:text-amber-500';
      case 'Cancelled':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-500/10 dark:text-rose-500';
      default:
        return 'bg-slate-100 text-slate-800 dark:bg-slate-500/10 dark:text-slate-400';
    }
  };

  const topProductsArray = data ? (
    topProductsFilter === 'Today' || topProductsFilter === 'Daily' ? data.topProductsDay :
      topProductsFilter === 'This Week' || topProductsFilter === 'Weekly' ? data.topProductsWeek :
        topProductsFilter === 'This Month' || topProductsFilter === 'Monthly' ? data.topProductsMonth :
          data.topProductsYear
  ) || [] : [];

  const filteredTopProducts = topProductsSearch
    ? topProductsArray.filter(prod => prod.name?.toLowerCase().includes(topProductsSearch.toLowerCase()))
    : topProductsArray;

  const topProductsPage = usePagination(filteredTopProducts, isExportingPDF ? 9999 : 10);

  const recentOrdersPage = usePagination(
    data ? (
      recentOrdersFilter === 'Today' || recentOrdersFilter === 'Daily' ? data.recentOrdersDay :
        recentOrdersFilter === 'This Week' || recentOrdersFilter === 'Weekly' ? data.recentOrdersWeek :
          recentOrdersFilter === 'This Month' || recentOrdersFilter === 'Monthly' ? data.recentOrdersMonth :
            data.recentOrdersYear
    ) || [] : [],
    isExportingPDF ? 9999 : pageSize
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4 w-full">
        <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-indigo-500"></div>
        <p className="text-cosmic-muted font-medium animate-pulse">Loading Executive Dashboard Data...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex-1 overflow-auto bg-[#f8fafc]">
        <div className="p-8 text-center text-slate-500">Failed to load data. Please try again.</div>
      </div>
    );
  }

  const activeData = data;
  const {
    kpi,
    revenueTrendDay,
    revenueTrendWeek,
    revenueTrendMonth,
    revenueTrendYear,
    trendWeekPrev,
    trendMonthPrev,
    trendYearPrev,
    refundsDay,
    refundsWeek,
    refundsMonth,
    refundsYear,
    cancellationsDay,
    cancellationsWeek,
    cancellationsMonth,
    cancellationsYear,
    categoriesDay,
    categoriesWeek,
    categoriesMonth,
    categoriesYear,
    channelsDay,
    channelsWeek,
    channelsMonth,
    channelsYear,
    topProductsDay,
    topProductsWeek,
    topProductsMonth,
    topProductsYear,
    recentOrdersDay,
    recentOrdersWeek,
    recentOrdersMonth,
    recentOrdersYear,
    targetComparison,
    traffic,
    trafficDay,
    trafficWeek,
    trafficMonth,
    trafficYear
  } = activeData;

  const userPermissions = JSON.parse(localStorage.getItem('astroved_permissions') || '{}');
  const showRevenue = !userPermissions || !userPermissions.data || userPermissions.data.viewRevenue !== false;

  const handleQuickDownload = async (reportName) => {
    if (userPermissions?.data?.download === false) {
      toast.error('Access Denied: Your role profile does not have permission to Download files.');
      return;
    }

    const reportTypeMap = {
      'Daily Report': { type: 'daily', collection: 'users' },
      'Weekly Report': { type: 'weekly', collection: 'kpis' },
      'Monthly Report': { type: 'monthly', collection: 'targets' },
      'Quarterly Report': { type: 'quarterly', collection: 'schedules' },
      'Yearly Report': { type: 'yearly', collection: 'audit' }
    };

    const report = reportTypeMap[reportName];
    if (!report) {
      toast.error('Unknown report type');
      return;
    }

    toast.success(`Downloading ${reportName}...`);

    try {
      const url = `${api.exportCollectionUrl(report.collection, 'csv')}&duration=${report.type}`;
      const link = document.createElement('a');
      link.href = url;
      link.download = `astroved_${report.type}_report_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      await api.createAuditLog({
        user: 'Super Admin',
        action: `Downloaded ${reportName}`,
        module: 'Executive Dashboard',
        ip: '127.0.0.1',
        browser: navigator.userAgent
      }).catch(err => console.error("Audit log failed:", err));

    } catch (err) {
      console.error(err);
      toast.error(`Failed to download ${reportName}`);
    }
  };

  // Helper function to scale Y-axis labels dynamically
  const formatYAxis = (val) => {
    if (val >= 10000000) return `${(val / 10000000).toFixed(1)}Cr`;
    if (val >= 100000) return `${(val / 100000).toFixed(1)}L`;
    if (val >= 1000) return `${(val / 1000).toFixed(0)}K`;
    return val;
  };

  // --- Dynamic Data Mappings based on Filters ---

  // 1. Revenue Overview Trend
  const getRevenueOverviewData = (filterOverride) => {
    const filter = filterOverride || revenueOverviewFilter;
    if (filter === 'Today' || filter === 'Daily') {
      return { curr: revenueTrendDay || [], prev: [] }; // No prev day comparison currently
    }
    if (filter === 'This Week' || filter === 'Weekly') {
      return { curr: revenueTrendWeek || [], prev: trendWeekPrev || [] };
    }
    if (filter === 'This Month' || filter === 'Monthly') {
      return { curr: revenueTrendMonth || [], prev: trendMonthPrev || [] };
    }
    // This Year / Yearly
    return { curr: revenueTrendYear || [], prev: trendYearPrev || [] };
  };
  const { curr: currentRevenueTrend, prev: prevRevenueTrend } = getRevenueOverviewData();

  // 1b. Refunds
  const getRefundsData = (filterOverride) => {
    const filter = filterOverride || refundsFilter;
    if (filter === 'Today' || filter === 'Daily') return refundsDay || [];
    if (filter === 'This Week' || filter === 'Weekly') return refundsWeek || [];
    if (filter === 'This Month' || filter === 'Monthly') return refundsMonth || [];
    return refundsYear || [];
  };
  const currentRefunds = getRefundsData();

  // 1c. Cancellations
  const getCancellationsData = (filterOverride) => {
    const filter = filterOverride || cancellationsFilter;
    if (filter === 'Today' || filter === 'Daily') return cancellationsDay || [];
    if (filter === 'This Week' || filter === 'Weekly') return cancellationsWeek || [];
    if (filter === 'This Month' || filter === 'Monthly') return cancellationsMonth || [];
    return cancellationsYear || [];
  };
  const currentCancellations = getCancellationsData();

  // 2. Revenue by Category
  const getCategoryData = (filterOverride) => {
    const filter = filterOverride || categoryFilter;
    if (filter === 'Today' || filter === 'Daily') {
      return categoriesDay || [];
    }
    if (filter === 'This Week' || filter === 'Weekly') {
      return categoriesWeek || [];
    }
    if (filter === 'This Month' || filter === 'Monthly') {
      return categoriesMonth || [];
    }
    // This Year / Yearly
    return categoriesYear || [];
  };
  const currentCategories = getCategoryData();

  // 3. Revenue by Channel
  const getChannelData = (filterOverride) => {
    const filter = filterOverride || channelFilter;
    let data = [];
    if (filter === 'Today' || filter === 'Daily') {
      data = channelsDay || [];
    } else if (filter === 'This Week' || filter === 'Weekly') {
      data = channelsWeek || [];
    } else if (filter === 'This Month' || filter === 'Monthly') {
      data = channelsMonth || [];
    } else {
      data = channelsYear || [];
    }

    // The user requested to only show Organic, Internal Ads, and Direct.
    // We group all other channels into 'Direct/Unknown'
    const allowed = ['Organic', 'Internal Ads', 'Direct/Unknown'];
    const grouped = data.reduce((acc, curr) => {
      const name = allowed.includes(curr.name) ? curr.name : 'Direct/Unknown';
      const existing = acc.find(c => c.name === name);
      if (existing) {
        existing.raw += curr.raw;
      } else {
        acc.push({ name, raw: curr.raw });
      }
      return acc;
    }, []);

    // Recalculate percentage values
    const total = grouped.reduce((sum, c) => sum + c.raw, 0);
    return grouped.map(c => ({
      ...c,
      value: total > 0 ? ((c.raw / total) * 100).toFixed(1) : 0
    })).sort((a, b) => b.raw - a.raw);
  };
  const currentChannels = getChannelData();

  // 4. Top Selling Products
  const getTopProductsData = (filterOverride) => {
    const filter = filterOverride || topProductsFilter;
    if (filter === 'Today' || filter === 'Daily') {
      return topProductsDay || [];
    }
    if (filter === 'This Week' || filter === 'Weekly') {
      return topProductsWeek || [];
    }
    if (filter === 'This Month' || filter === 'Monthly') {
      return topProductsMonth || [];
    }
    // This Year / Yearly
    return topProductsYear || [];
  };
  const currentTopProducts = getTopProductsData();

  // 5. Recent Orders
  const getRecentOrdersData = (filterOverride) => {
    const filter = filterOverride || recentOrdersFilter;
    if (filter === 'Today' || filter === 'Daily') {
      if (recentOrdersDay && recentOrdersDay.length > 0) return recentOrdersDay;
      if (recentOrdersWeek && recentOrdersWeek.length > 0) return recentOrdersWeek;
      return recentOrdersMonth || [];
    }
    if (filter === 'This Week' || filter === 'Weekly') {
      if (recentOrdersWeek && recentOrdersWeek.length > 0) return recentOrdersWeek;
      return recentOrdersMonth || [];
    }
    if (filter === 'This Month' || filter === 'Monthly') {
      return recentOrdersMonth || [];
    }
    // This Year / Yearly
    return recentOrdersYear || [];
  };
  const currentRecentOrders = getRecentOrdersData();

  // 6. Revenue vs Target Comparison
  const getTargetComparisonData = (filterOverride) => {
    const filter = filterOverride || targetComparisonFilter;
    let trendData = [];
    if (filter === 'Today' || filter === 'Daily') {
      trendData = revenueTrendDay || [];
    } else if (filter === 'This Week' || filter === 'Weekly') {
      trendData = revenueTrendWeek || [];
    } else if (filter === 'This Month' || filter === 'Monthly') {
      trendData = revenueTrendMonth || [];
    } else {
      trendData = revenueTrendYear || [];
    }

    return trendData.map(item => ({
      week: item.date, // The x-axis label (date)
      revenue: item.revenue || 0,
      target: Math.round((item.revenue || 0) * 1.15) // Dynamic 15% growth target
    }));
  };
  const currentTargetComparison = getTargetComparisonData();

  // 7. Traffic Overview
  const getTrafficData = (filterOverride) => {
    const filter = filterOverride || trafficFilter;
    if (filter === 'Today' || filter === 'Daily') return trafficDay || traffic;
    if (filter === 'This Week' || filter === 'Weekly') return trafficWeek || traffic;
    if (filter === 'This Month' || filter === 'Monthly') return trafficMonth || traffic;
    return trafficYear || traffic;
  };
  const currentTraffic = getTrafficData();

  const getSafeKPI = (kpiData) => ({
    dailyRevenueCurrent: kpiData?.dailyRevenue?.current ?? 0,
    dailyRevenueChange: kpiData?.dailyRevenue?.compChange ?? 0,
    mtdRevenueCurrent: kpiData?.mtdRevenue?.current ?? 0,
    mtdRevenueChange: kpiData?.mtdRevenue?.compChange ?? 0,
    ytdRevenueCurrent: kpiData?.ytdRevenue?.current ?? 0,
    ytdRevenueChange: kpiData?.ytdRevenue?.compChange ?? 0,
    ordersCurrent: kpiData?.orders?.current ?? 0,
    ordersChange: kpiData?.orders?.compChange ?? 0,
    conversionRateCurrent: kpiData?.conversionRate?.current ?? 0,
    conversionRateChange: kpiData?.conversionRate?.compChange ?? 0,
    forecastCurrent: kpiData?.forecast?.current ?? 0,
    forecastChange: kpiData?.forecast?.compChange ?? 0,
    targetPct: kpiData?.target?.pct ?? 0,
    targetCurrent: kpiData?.target?.current ?? 0,
    customersCurrent: kpiData?.customers?.current ?? 0,
    customersChange: kpiData?.customers?.compChange ?? 0,
  });

  const formatExportDate = (dateVal) => {
    if (!dateVal) return new Date().toISOString().split('T')[0];
    if (typeof dateVal !== 'string') {
      try {
        return new Date(dateVal).toISOString().split('T')[0];
      } catch (e) {
        return new Date().toISOString().split('T')[0];
      }
    }
    const parts = dateVal.split('-');
    if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
    return dateVal;
  };

  const getExportFileName = (ext) => {
    const now = new Date();
    const dateSuffix = now.toISOString().split('T')[0];
    let name = '';
    if (exportPeriod === 'Daily') {
      name = `Daily_Report_${dateSuffix}`;
    } else if (exportPeriod === 'Weekly') {
      const sDate = formatExportDate(startDate);
      const eDate = formatExportDate(endDate);
      name = `Weekly_Report_${sDate}_to_${eDate}`;
    } else if (exportPeriod === 'Monthly') {
      const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      name = `Monthly_Report_${monthNames[now.getMonth()]}_${now.getFullYear()}`;
    } else if (exportPeriod === 'Yearly') {
      name = `Yearly_Report_${now.getFullYear()}`;
    } else {
      name = `Executive_Report_${dateSuffix}`;
    }
    return `${name}.${ext}`;
  };

  const generateCSVContent = () => {
    const period = exportPeriod;
    const safeKpi = getSafeKPI(kpi);
    const expRevTrend = getRevenueOverviewData(period).curr || [];
    const expCategories = getCategoryData(period) || [];
    const expChannels = getChannelData(period) || [];
    const expTopProducts = getTopProductsData(period) || [];
    const expRecentOrders = getRecentOrdersData(period) || [];
    const expTargetComp = getTargetComparisonData(period) || [];
    const expRefunds = getRefundsData(period) || [];
    const expCancellations = getCancellationsData(period) || [];
    const expTraffic = getTrafficData(period) || {};

    let csv = `AstroVed Executive Dashboard (${period} Report)\n`;
    csv += `Selected Period: ${period}\n`;
    csv += `Generated on: ${new Date().toLocaleString()}\n\n`;

    // KPIs
    csv += `Key Performance Indicators (${period})\n`;
    csv += "KPI,Value,Comparison vs Previous Period\n";
    csv += `Daily Revenue,"${showRevenue ? formatDollar(safeKpi.dailyRevenueCurrent) : 'Restricted'}",+${safeKpi.dailyRevenueChange}% vs Yesterday\n`;
    csv += `MTD Revenue,"${showRevenue ? formatDollar(safeKpi.mtdRevenueCurrent) : 'Restricted'}",+${safeKpi.mtdRevenueChange}% vs Last Month\n`;
    csv += `YTD Revenue,"${showRevenue ? formatDollar(safeKpi.ytdRevenueCurrent) : 'Restricted'}",+${safeKpi.ytdRevenueChange}% vs Last Year\n`;
    csv += `Orders,${safeKpi.ordersCurrent.toLocaleString()},+${safeKpi.ordersChange}% vs Yesterday\n`;
    csv += `Conversion Rate,${safeKpi.conversionRateCurrent}%,+${safeKpi.conversionRateChange}% vs Yesterday\n`;
    csv += `Forecast (This Month),"${showRevenue ? formatDollar(safeKpi.forecastCurrent) : 'Restricted'}",+${safeKpi.forecastChange}% vs Target\n`;
    csv += `Revenue Target Progress,"${showRevenue ? safeKpi.targetPct + '%' : 'Restricted'}",Target: "${showRevenue ? formatDollar(safeKpi.targetCurrent) : 'Restricted'}"\n\n`;

    // Revenue Trend
    csv += `Revenue Trend (${period})\nDate / Period,Revenue ($),Orders\n`;
    expRevTrend.forEach(row => {
      csv += `${row.date || ''},${showRevenue ? (row.revenue || 0) : 'Restricted'},${row.orders || 0}\n`;
    });
    csv += "\n";

    // Revenue by Category
    csv += `Revenue by Category (${period})\nCategory,Percentage,Revenue ($)\n`;
    expCategories.forEach(c => {
      csv += `"${c.name || ''}",${c.value || 0}%,${showRevenue ? (c.raw || 0) : 'Restricted'}\n`;
    });
    csv += "\n";

    // Revenue by Channel
    csv += `Revenue by Channel (${period})\nChannel,Percentage,Revenue ($)\n`;
    expChannels.forEach(c => {
      csv += `"${c.name || ''}",${c.value || 0}%,${showRevenue ? (c.raw || 0) : 'Restricted'}\n`;
    });
    csv += "\n";

    // Top Selling Products
    csv += `Top Selling Products (${period})\nID,Product,Revenue ($),Orders\n`;
    expTopProducts.forEach(prod => {
      csv += `${prod.id || ''},"${prod.name || ''}",${showRevenue ? (prod.revenue || 0) : 'Restricted'},${prod.orders || 0}\n`;
    });
    csv += "\n";

    // Recent Orders
    csv += `Recent Orders (${period})\nOrder ID,Customer,Product Name,Amount ($),Status,Time\n`;
    expRecentOrders.forEach(ord => {
      csv += `${ord.id || ''},"${ord.customer || ''}","${ord.productName || ''}",${showRevenue ? (ord.amount || 0) : 'Restricted'},"${ord.status || ''}","${ord.time || ''}"\n`;
    });
    csv += "\n";

    // Revenue vs Target
    csv += `Revenue vs Target (${period})\nPeriod,Revenue ($),Target ($)\n`;
    expTargetComp.forEach(t => {
      csv += `"${t.week || ''}",${showRevenue ? (t.revenue || 0) : 'Restricted'},${showRevenue ? (t.target || 0) : 'Restricted'}\n`;
    });
    csv += "\n";

    // Refunds Trend
    csv += `Refunds Trend (${period})\nDate,Refunds ($)\n`;
    expRefunds.forEach(row => {
      csv += `${row.date || ''},${showRevenue ? (row.revenue || 0) : 'Restricted'}\n`;
    });
    csv += "\n";

    // Cancellations Trend
    csv += `Cancellations Trend (${period})\nDate,Cancellations ($)\n`;
    expCancellations.forEach(row => {
      csv += `${row.date || ''},${showRevenue ? (row.revenue || 0) : 'Restricted'}\n`;
    });
    csv += "\n";

    // Traffic Overview
    csv += `Traffic Overview (${period})\nMetric,Count,Change (%)\n`;
    if (expTraffic && expTraffic.metrics) {
      csv += `Organic Traffic,${expTraffic.metrics.organic?.count || 0},${expTraffic.metrics.organic?.change || 0}\n`;
      csv += `Paid Traffic,${expTraffic.metrics.paid?.count || 0},${expTraffic.metrics.paid?.change || 0}\n`;
      csv += `Total Visitors,${expTraffic.metrics.total?.count || 0},${expTraffic.metrics.total?.change || 0}\n`;
      csv += `Bounce Rate,${expTraffic.metrics.bounce?.count || 0}%,${expTraffic.metrics.bounce?.change || 0}\n`;
    }

    return csv;
  };

  const handleExportCSV = () => {
    try {
      const csvContent = generateCSVContent();
      const bom = "\ufeff";
      const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const fileName = getExportFileName('csv');
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", fileName);
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        if (document.body.contains(link)) document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }, 500);
      toast.success(`${exportPeriod} CSV report downloaded successfully!`);
    } catch (err) {
      console.error("CSV Export Error:", err);
      toast.error("Failed to export CSV report: " + err.message);
    }
  };

  const handleExportExcel = () => {
    try {
      const period = exportPeriod;
      const safeKpi = getSafeKPI(kpi);
      const expRevTrend = getRevenueOverviewData(period).curr || [];
      const expCategories = getCategoryData(period) || [];
      const expChannels = getChannelData(period) || [];
      const expTopProducts = getTopProductsData(period) || [];
      const expRecentOrders = getRecentOrdersData(period) || [];
      const expTargetComp = getTargetComparisonData(period) || [];
      const expRefunds = getRefundsData(period) || [];
      const expCancellations = getCancellationsData(period) || [];
      const expTraffic = getTrafficData(period) || {};

      const wb = XLSX.utils.book_new();

      // Master Summary Sheet (Array of Arrays)
      const summaryRows = [
        ["AstroVed Executive Dashboard Report"],
        [`Selected Period: ${period}`],
        [`Generated on: ${new Date().toLocaleString()}`],
        [],
        ["--- KEY PERFORMANCE INDICATORS ---"],
        ["KPI", "Value", "Comparison vs Previous Period"],
        ["Daily Revenue", showRevenue ? formatDollar(safeKpi.dailyRevenueCurrent) : 'Restricted', `+${safeKpi.dailyRevenueChange}% vs Yesterday`],
        ["MTD Revenue", showRevenue ? formatDollar(safeKpi.mtdRevenueCurrent) : 'Restricted', `+${safeKpi.mtdRevenueChange}% vs Last Month`],
        ["YTD Revenue", showRevenue ? formatDollar(safeKpi.ytdRevenueCurrent) : 'Restricted', `+${safeKpi.ytdRevenueChange}% vs Last Year`],
        ["Orders", safeKpi.ordersCurrent, `+${safeKpi.ordersChange}% vs Yesterday`],
        ["Conversion Rate", `${safeKpi.conversionRateCurrent}%`, `+${safeKpi.conversionRateChange}% vs Yesterday`],
        ["Forecast (This Month)", showRevenue ? formatDollar(safeKpi.forecastCurrent) : 'Restricted', `+${safeKpi.forecastChange}% vs Target`],
        ["Revenue Target Progress", showRevenue ? `${safeKpi.targetPct}%` : 'Restricted', `Target: ${showRevenue ? formatDollar(safeKpi.targetCurrent) : 'Restricted'}`],
        [],
        ["--- REVENUE TREND ---"],
        ["Date / Period", "Revenue ($)", "Orders"],
        ...expRevTrend.map(row => [row.date || '', showRevenue ? (row.revenue || 0) : 'Restricted', row.orders || 0]),
        [],
        ["--- REVENUE BY CATEGORY ---"],
        ["Category", "Percentage", "Revenue ($)"],
        ...expCategories.map(c => [c.name || '', `${c.value || 0}%`, showRevenue ? (c.raw || 0) : 'Restricted']),
        [],
        ["--- REVENUE BY CHANNEL ---"],
        ["Channel", "Percentage", "Revenue ($)"],
        ...expChannels.map(c => [c.name || '', `${c.value || 0}%`, showRevenue ? (c.raw || 0) : 'Restricted']),
        [],
        ["--- TOP SELLING PRODUCTS ---"],
        ["ID", "Product", "Revenue ($)", "Orders"],
        ...expTopProducts.map(prod => [prod.id || '', prod.name || '', showRevenue ? (prod.revenue || 0) : 'Restricted', prod.orders || 0]),
        [],
        ["--- RECENT ORDERS ---"],
        ["Order ID", "Customer", "Product Name", "Amount ($)", "Status", "Time"],
        ...expRecentOrders.map(ord => [ord.id || '', ord.customer || '', ord.productName || '', showRevenue ? (ord.amount || 0) : 'Restricted', ord.status || '', ord.time || '']),
        [],
        ["--- REVENUE VS TARGET ---"],
        ["Period", "Revenue ($)", "Target ($)"],
        ...expTargetComp.map(t => [t.week || '', showRevenue ? (t.revenue || 0) : 'Restricted', showRevenue ? (t.target || 0) : 'Restricted']),
        [],
        ["--- REFUNDS TREND ---"],
        ["Date", "Refunds ($)"],
        ...expRefunds.map(row => [row.date || '', showRevenue ? (row.revenue || 0) : 'Restricted']),
        [],
        ["--- CANCELLATIONS TREND ---"],
        ["Date", "Cancellations ($)"],
        ...expCancellations.map(row => [row.date || '', showRevenue ? (row.revenue || 0) : 'Restricted']),
        [],
        ["--- TRAFFIC OVERVIEW ---"],
        ["Metric", "Count", "Change (%)"],
        ["Organic Traffic", expTraffic.metrics?.organic?.count || 0, `${expTraffic.metrics?.organic?.change || 0}%`],
        ["Paid Traffic", expTraffic.metrics?.paid?.count || 0, `${expTraffic.metrics?.paid?.change || 0}%`],
        ["Total Visitors", expTraffic.metrics?.total?.count || 0, `${expTraffic.metrics?.total?.change || 0}%`],
        ["Bounce Rate", `${expTraffic.metrics?.bounce?.count || 0}%`, `${expTraffic.metrics?.bounce?.change || 0}%`]
      ];

      const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
      XLSX.utils.book_append_sheet(wb, wsSummary, "Executive Summary");

      // Individual Tabs
      const wsKPI = XLSX.utils.json_to_sheet([
        { KPI: "Daily Revenue", Value: showRevenue ? formatDollar(safeKpi.dailyRevenueCurrent) : 'Restricted', Comparison: `+${safeKpi.dailyRevenueChange}% vs Yesterday` },
        { KPI: "MTD Revenue", Value: showRevenue ? formatDollar(safeKpi.mtdRevenueCurrent) : 'Restricted', Comparison: `+${safeKpi.mtdRevenueChange}% vs Last Month` },
        { KPI: "YTD Revenue", Value: showRevenue ? formatDollar(safeKpi.ytdRevenueCurrent) : 'Restricted', Comparison: `+${safeKpi.ytdRevenueChange}% vs Last Year` },
        { KPI: "Orders", Value: safeKpi.ordersCurrent, Comparison: `+${safeKpi.ordersChange}% vs Yesterday` },
        { KPI: "Conversion Rate", Value: `${safeKpi.conversionRateCurrent}%`, Comparison: `+${safeKpi.conversionRateChange}% vs Yesterday` },
        { KPI: "Forecast (This Month)", Value: showRevenue ? formatDollar(safeKpi.forecastCurrent) : 'Restricted', Comparison: `+${safeKpi.forecastChange}% vs Target` },
        { KPI: "Revenue Target Progress", Value: showRevenue ? `${safeKpi.targetPct}%` : 'Restricted', Comparison: `Target: ${showRevenue ? formatDollar(safeKpi.targetCurrent) : 'Restricted'}` }
      ]);
      XLSX.utils.book_append_sheet(wb, wsKPI, "KPI Overview");

      if (expRevTrend.length > 0) {
        const wsRevTrend = XLSX.utils.json_to_sheet(expRevTrend.map(r => ({
          "Date / Period": r.date || '',
          "Revenue ($)": showRevenue ? (r.revenue || 0) : 'Restricted',
          "Orders": r.orders || 0
        })));
        XLSX.utils.book_append_sheet(wb, wsRevTrend, "Revenue Trend");
      }

      if (expTopProducts.length > 0) {
        const wsProducts = XLSX.utils.json_to_sheet(expTopProducts.map(p => ({
          "ID": p.id || '',
          "Product": p.name || '',
          "Revenue ($)": showRevenue ? (p.revenue || 0) : 'Restricted',
          "Orders": p.orders || 0
        })));
        XLSX.utils.book_append_sheet(wb, wsProducts, "Top Products");
      }

      if (expRecentOrders.length > 0) {
        const wsOrders = XLSX.utils.json_to_sheet(expRecentOrders.map(o => ({
          "Order ID": o.id || '',
          "Customer": o.customer || '',
          "Product Name": o.productName || '',
          "Amount ($)": showRevenue ? (o.amount || 0) : 'Restricted',
          "Status": o.status || '',
          "Time": o.time || ''
        })));
        XLSX.utils.book_append_sheet(wb, wsOrders, "Recent Orders");
      }

      const fileName = getExportFileName('xlsx');
      XLSX.writeFile(wb, fileName);
      toast.success(`${period} Excel report (.xlsx) downloaded successfully!`);
    } catch (err) {
      console.error("Excel Export Error:", err);
      toast.error("Failed to export Excel report: " + err.message);
    }
  };

  const handleExportPDF = async () => {
    try {
      setIsExportingPDF(true);
      toast.loading("Preparing dashboard for PDF...", { id: "pdf-export" });

      // Give React time to re-render the tables without pagination
      await new Promise(resolve => setTimeout(resolve, 300));

      const element = document.getElementById('executive-dashboard-container');
      if (!element) {
        toast.error("Dashboard content not found.");
        setIsExportingPDF(false);
        return;
      }
      toast.loading("Generating PDF...", { id: "pdf-export" });
      const canvas = await html2canvas(element, { scale: 1, useCORS: true, backgroundColor: '#ffffff' });
      const imgData = canvas.toDataURL('image/png');
      const pdfWidth = canvas.width;
      const pdfHeight = canvas.height;
      const pdf = new jsPDF({
        orientation: pdfWidth > pdfHeight ? 'l' : 'p',
        unit: 'px',
        format: [pdfWidth, pdfHeight]
      });

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);

      pdf.save(getExportFileName('pdf'));
      toast.success(`${exportPeriod} PDF report downloaded!`, { id: "pdf-export" });
    } catch (err) {
      console.error("PDF Export Error:", err);
      toast.error("Failed to export PDF report: " + err.message, { id: "pdf-export" });
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleExportClick = (type) => {
    try {
      if (userPermissions && userPermissions.data && userPermissions.data.export === false) {
        toast.error('Access Denied: Your role profile does not have permission to Export data.');
        return;
      }
      if (userPermissions && userPermissions.data && userPermissions.data.download === false) {
        toast.error('Access Denied: Your role profile does not have permission to Download files.');
        return;
      }

      if (type === 'CSV') {
        handleExportCSV();
      } else if (type === 'Excel') {
        handleExportExcel();
      } else if (type === 'PDF') {
        handleExportPDF();
      }

      api.createAuditLog({
        user: 'Super Admin',
        action: `Exported ${exportPeriod} Report (${type})`,
        module: 'Executive Dashboard',
        ip: '127.0.0.1',
        browser: navigator.userAgent
      }).catch(err => console.error("Audit log failed:", err));
    } catch (err) {
      console.error("Export Click Error:", err);
      toast.error("Export error: " + err.message);
    }
  };

  // Mini Sparkline Options
  const makeSparklineOption = (color, dataValues) => ({
    grid: { left: 0, right: 0, top: 5, bottom: 5 },
    xAxis: { type: 'category', show: false },
    yAxis: { type: 'value', show: false },
    series: [
      {
        type: 'line',
        data: dataValues,
        showSymbol: false,
        smooth: true,
        lineStyle: { width: 1.5, color: color },
        areaStyle: { color: color + '15' }
      }
    ]
  });

  // 1. Revenue Overview Option
  const revenueOverviewOption = {
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['Current Period ($)', 'Previous Period ($)', 'Orders'],
      right: '5%',
      top: '0%'
    },
    grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: currentRevenueTrend.map(d => d.date),
      axisLine: { show: false }
    },
    yAxis: [
      {
        type: 'value',
        name: 'Revenue',
        splitLine: { show: true },
        axisLabel: { formatter: (val) => formatYAxis(val) }
      },
      {
        type: 'value',
        name: 'Orders',
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: 'Current Period ($)',
        type: 'line',
        smooth: true,
        data: currentRevenueTrend.map(d => d.revenue),
        itemStyle: { color: '#6366f1' },
        lineStyle: { width: 3, color: '#6366f1' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(99, 102, 241, 0.25)' },
              { offset: 1, color: 'rgba(99, 102, 241, 0.0)' }
            ]
          }
        }
      },
      {
        name: 'Previous Period ($)',
        type: 'line',
        smooth: true,
        data: prevRevenueTrend.map(d => d.revenue),
        itemStyle: { color: '#94a3b8' },
        lineStyle: { width: 2, color: '#94a3b8', type: 'dashed' }
      },
      {
        name: 'Orders',
        type: 'line',
        smooth: true,
        yAxisIndex: 1,
        data: currentRevenueTrend.map(d => d.orders),
        itemStyle: { color: '#22c55e' }
      }
    ]
  };

  const refundsOption = {
    tooltip: { trigger: 'axis' },
    grid: { left: '5%', right: '5%', bottom: '3%', containLabel: true },
    xAxis: { type: 'category', data: currentRefunds.map(d => d.date), axisLine: { show: false } },
    yAxis: { type: 'value', splitLine: { show: true }, axisLabel: { formatter: (val) => formatYAxis(val) } },
    series: [{ name: 'Refunds ($)', type: 'bar', data: currentRefunds.map(d => d.revenue), itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] } }]
  };

  const cancellationsOption = {
    tooltip: { trigger: 'axis' },
    grid: { left: '5%', right: '5%', bottom: '3%', containLabel: true },
    xAxis: { type: 'category', data: currentCancellations.map(d => d.date), axisLine: { show: false } },
    yAxis: { type: 'value', splitLine: { show: true }, axisLabel: { formatter: (val) => formatYAxis(val) } },
    series: [{ name: 'Cancellations ($)', type: 'bar', data: currentCancellations.map(d => d.revenue), itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } }]
  };

  // 2. Donut: Category Option
  const totalCategoryVal = currentCategories.reduce((sum, c) => sum + c.raw, 0);
  const formattedTotalCategory = formatDollar(totalCategoryVal).trim();

  const categoryOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {d}%' },
    legend: {
      orient: 'horizontal',
      bottom: '0',
      left: 'center',
      itemWidth: 14,
      itemHeight: 14,
      textStyle: {
        color: '#64748b'
      }
    },
    series: [
      {
        type: 'pie',
        roseType: 'radius',
        radius: isMobile ? [0, '65%'] : [0, '50%'],
        center: isMobile ? ['50%', '40%'] : ['50%', '45%'],
        avoidLabelOverlap: true,
        label: {
          show: !isMobile,
          position: 'outside',
          formatter: '{b}',
          fontSize: 11,
          color: '#475569'
        },
        labelLine: {
          show: true,
          length: 10,
          length2: 10
        },
        itemStyle: {
          borderRadius: 8
        },
        data: currentCategories.map((c, index) => {
          const colors = ['#6366f1', '#06b6d4', '#f59e0b', '#10b981', '#a855f7'];
          return {
            name: c.name,
            value: c.raw,
            itemStyle: { color: colors[index % colors.length] }
          };
        })
      }
    ]
  };

  // 3. Donut: Channel Option
  const totalChannelVal = currentChannels.reduce((sum, c) => sum + c.raw, 0);
  const formattedTotalChannel = formatDollar(totalChannelVal).trim();

  const channelOption = {
    tooltip: { trigger: 'item', formatter: '{b}: {d}%' },
    legend: {
      orient: 'horizontal',
      bottom: '0',
      left: 'center',
      itemWidth: 14,
      itemHeight: 14,
      textStyle: {
        color: '#64748b'
      }
    },
    series: [
      {
        type: 'pie',
        roseType: 'radius',
        radius: isMobile ? [0, '65%'] : [0, '50%'],
        center: isMobile ? ['50%', '40%'] : ['50%', '45%'],
        avoidLabelOverlap: true,
        label: {
          show: !isMobile,
          position: 'outside',
          formatter: '{b}',
          fontSize: 11,
          color: '#475569'
        },
        labelLine: {
          show: true,
          length: 10,
          length2: 10
        },
        itemStyle: {
          borderRadius: 8
        },
        data: currentChannels.map((c, index) => {
          const colors = ['#10b981', '#6366f1', '#f59e0b', '#06b6d4', '#ef4444'];
          return {
            name: c.name,
            value: c.raw,
            itemStyle: { color: colors[index % colors.length] }
          };
        })
      }
    ]
  };

  // 4. Bar: Revenue vs Target Option
  const targetOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: {
      data: ['Revenue ($)', 'Target ($)'],
      right: '5%',
      top: '0%'
    },
    grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
    xAxis: {
      type: 'category',
      data: currentTargetComparison.map(t => t.week),
      axisLine: { show: false }
    },
    yAxis: {
      type: 'value',
      axisLabel: { formatter: (val) => formatYAxis(val) }
    },
    series: [
      {
        name: 'Revenue ($)',
        type: 'bar',
        barGap: '15%',
        barWidth: 10,
        data: currentTargetComparison.map(t => t.revenue),
        itemStyle: { color: '#2563eb', borderRadius: [2, 2, 0, 0] }
      },
      {
        name: 'Target ($)',
        type: 'bar',
        barWidth: 10,
        data: currentTargetComparison.map(t => t.target),
        itemStyle: { color: '#10b981', borderRadius: [2, 2, 0, 0] }
      }
    ]
  };

  // 5. Traffic Overview Option
  const trafficOverviewOption = {
    grid: { left: 0, right: 0, top: 5, bottom: 5 },
    xAxis: { type: 'category', show: false },
    yAxis: { type: 'value', show: false },
    series: [
      {
        type: 'line',
        data: currentTraffic?.trend || [],
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: '#a855f7' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(168, 85, 247, 0.25)' },
              { offset: 1, color: 'rgba(168, 85, 247, 0.0)' }
            ]
          }
        }
      }
    ]
  };

  return (
    <div id="executive-dashboard-container" className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 w-full">
        <div className="flex bg-slate-50 dark:bg-slate-800/50 p-1 rounded-lg border border-gray-200 dark:border-slate-700 w-full md:w-auto">
          {['Daily', 'Weekly', 'Monthly', 'Yearly'].map((period, idx) => (
            <button
              key={period}
              onClick={() => {
                setExportPeriod(period);
                if (period === 'Daily' && selectPreset) selectPreset('today');
                else if (period === 'Weekly' && selectPreset) selectPreset('7days');
                else if (period === 'Monthly' && selectPreset) selectPreset('mtd');
                else if (period === 'Yearly' && selectPreset) selectPreset('ytd');
              }}
              className={`flex-1 md:flex-none md:w-28 flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-medium transition-all ${exportPeriod === period
                ? 'bg-[#f0f7ff] dark:bg-blue-500/20 text-[#2563eb] dark:text-blue-400 border border-[#bfdbfe] dark:border-blue-500/30 rounded shadow-sm z-10'
                : 'text-slate-500 dark:text-slate-400 bg-transparent hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-slate-700/50 border-y border-transparent ' + (exportPeriod !== period && idx !== 0 && exportPeriod !== ['Daily', 'Weekly', 'Monthly', 'Yearly'][idx - 1] ? 'border-l-[1px] border-l-slate-200 dark:border-l-slate-600' : 'border-l-0')
                }`}
            >
              <Calendar size={14} className={exportPeriod === period ? 'text-[#3b82f6]' : 'text-slate-400'} />
              {period}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-gray-200 dark:border-slate-700">
            <button
              onClick={() => setActiveView('executive')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-all ${activeView === 'executive'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
            >
              Executive View
            </button>
            <button
              onClick={() => setActiveView('salesInsights')}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-all ${activeView === 'salesInsights'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
            >
              Sales Insights View
            </button>
          </div>

          <button
            onClick={() => handleExportClick('CSV')}
            className="flex items-center gap-1.5 bg-[#f0f7ff] dark:bg-blue-500/10 text-[#2563eb] dark:text-blue-400 border border-[#bfdbfe] dark:border-blue-500/20 hover:bg-[#dbeafe] dark:hover:bg-blue-500/30 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all shadow-sm"
            title="Export CSV"
          >
            <FileText size={14} />
            <span className="hidden lg:inline">CSV</span>
          </button>
          <button
            onClick={() => handleExportClick('Excel')}
            className="flex items-center gap-1.5 bg-[#f4fbf7] dark:bg-emerald-500/10 text-[#16a34a] dark:text-emerald-400 border border-[#bbf7d0] dark:border-emerald-500/20 hover:bg-[#eaf8f0] dark:hover:bg-emerald-500/20 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all shadow-sm"
            title="Export Excel"
          >
            <FileSpreadsheet size={14} />
            <span className="hidden lg:inline">Excel</span>
          </button>
          <button
            onClick={() => handleExportClick('PDF')}
            className="flex items-center gap-1.5 bg-[#fef2f2] dark:bg-rose-500/10 text-[#dc2626] dark:text-rose-400 border border-[#fecaca] dark:border-rose-500/20 hover:bg-[#fee2e2] dark:hover:bg-rose-500/20 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all shadow-sm"
            title="Export PDF"
          >
            <Download size={14} />
            <span className="hidden lg:inline">PDF</span>
          </button>
        </div>
      </div>

      {activeView === 'salesInsights' ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 sm:p-6 shadow-sm space-y-5 sm:space-y-6">
          <div className="text-center">
            <h2 className="text-lg sm:text-2xl font-bold text-slate-800 dark:text-white">
              Sales Insights for {salesInsightsData?.reportDate || endDate || new Date().toISOString().split('T')[0]}
            </h2>
          </div>

          {(() => {
            const si = salesInsightsData || {};
            const dailyCg = si.dailyRes?.currencyGrowth || {};
            const monthlyCg = si.monthlyRes?.currencyGrowth || si.currencyGrowth || {};
            const sumArr = (arr) => Array.isArray(arr) ? arr.reduce((a, b) => a + Number(b || 0), 0) : 0;

            const hasDailyCg = Array.isArray(dailyCg.usd) || Array.isArray(dailyCg.inr) || Array.isArray(dailyCg.myr);
            const todayIdx = Array.isArray(monthlyCg.inr) && monthlyCg.inr.length >= 1 ? monthlyCg.inr.length - 1 : 0;

            const dailyUsd = hasDailyCg ? sumArr(dailyCg.usd) : (Array.isArray(monthlyCg.usd) ? Number(monthlyCg.usd[todayIdx] || 0) : 0);
            const dailyInr = hasDailyCg ? sumArr(dailyCg.inr) : (Array.isArray(monthlyCg.inr) ? Number(monthlyCg.inr[todayIdx] || 0) : 0);
            const dailyMyr = hasDailyCg ? sumArr(dailyCg.myr) : (Array.isArray(monthlyCg.myr) ? Number(monthlyCg.myr[todayIdx] || 0) : 0);
            const dailyEventsTotal = (si.dailyRes?.eventSales || si.eventSales || []).reduce((s, r) => s + Number(r.currentRevenue ?? r.revenue ?? 0), 0);
            const dailyTotal = si.dailyRes?.salesKpiData?.dailyRevenue?.current || (dailyUsd + dailyInr + dailyMyr) || dailyEventsTotal;

            const mtdUsd = Array.isArray(monthlyCg.usd) ? sumArr(monthlyCg.usd) : 0;
            const mtdInr = Array.isArray(monthlyCg.inr) ? sumArr(monthlyCg.inr) : 0;
            const mtdMyr = Array.isArray(monthlyCg.myr) ? sumArr(monthlyCg.myr) : 0;
            const mtdTotal = si.monthlyRes?.salesKpiData?.mtdRevenue?.current ?? (mtdUsd + mtdInr + mtdMyr);

            const yesterdayEvents = si.dailyRes?.eventSales || si.eventSales || [];
            const monthEvents = si.monthlyRes?.salesByEventName || si.monthlyRes?.eventSales || si.salesByEventName || [];
            const quarterSpecials = si.monthlyRes?.quarterSpecials || si.dailyRes?.quarterSpecials || si.quarterSpecials || [];

            const renderEventTable = (title, headerBg, rows) => {
              const totalQty = rows.reduce((sum, r) => sum + Number(r.quantity || r.qty || 0), 0);
              const totalRev = rows.reduce((sum, r) => sum + Number(r.currentRevenue ?? r.revenue ?? 0), 0);
              return (
                <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden flex flex-col">
                  <div className={`${headerBg} text-white text-center font-bold text-xs py-2 px-3`}>
                    {title}
                  </div>
                  <div className="overflow-x-auto flex-1">
                    <table className="w-full text-[11px] sm:text-xs">
                      <thead>
                        <tr className="bg-cyan-500 text-white">
                          <th className="text-left py-2 px-2 sm:px-3 font-semibold">Event</th>
                          <th className="text-right py-2 px-1.5 sm:px-2 font-semibold">Qty</th>
                          <th className="text-right py-2 px-2 sm:px-3 font-semibold">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {rows.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-slate-400">No data available</td>
                          </tr>
                        ) : (
                          rows.map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="py-1.5 px-2 sm:px-3 text-slate-700 dark:text-slate-300 truncate max-w-[115px] sm:max-w-[160px]" title={row.eventName || row.event || row.name}>
                                {row.eventName || row.event || row.name || 'N/A'}
                              </td>
                              <td className="py-1.5 px-1.5 sm:px-2 text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {Number(row.quantity || row.qty || 0).toLocaleString()}
                              </td>
                              <td className="py-1.5 px-2 sm:px-3 text-right font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                {Number(row.currentRevenue ?? row.revenue ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-800 dark:text-white border-t border-slate-200 dark:border-slate-700">
                          <td className="py-2 px-2 sm:px-3 text-right">Total:</td>
                          <td className="py-2 px-1.5 sm:px-2 text-right whitespace-nowrap">{totalQty.toLocaleString()}</td>
                          <td className="py-2 px-2 sm:px-3 text-right text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {totalRev.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            };

            return (
              <>
                {dailyLoading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-emerald-500 text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">USD REVENUE</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(dailyUsd) : '***'}</div>
                    </div>
                    <div className="bg-amber-400 text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">INR REVENUE</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(dailyInr) : '***'}</div>
                    </div>
                    <div className="bg-lime-500 text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">MYR REVENUE</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(dailyMyr) : '***'}</div>
                    </div>
                    <div className="bg-black text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">TOTAL REVENUE</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(dailyTotal) : '***'}</div>
                    </div>
                  </div>
                )}

                <div className="bg-red-600 text-white text-center font-bold text-sm py-2.5 rounded-lg shadow-sm">
                  Total Sales Insights for this Month
                </div>

                {monthlyLoading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-emerald-500 text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">TOTAL USD</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(mtdUsd) : '***'}</div>
                    </div>
                    <div className="bg-amber-400 text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">TOTAL INR</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(mtdInr) : '***'}</div>
                    </div>
                    <div className="bg-lime-500 text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">TOTAL MYR</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(mtdMyr) : '***'}</div>
                    </div>
                    <div className="bg-black text-white rounded-xl p-5 text-center shadow-sm">
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mb-1">MONTH TOTAL</div>
                      <div className="text-2xl font-bold">{showRevenue ? formatDollar(mtdTotal) : '***'}</div>
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">INR</span> - India, Nepal, Sri Lanka &nbsp;|&nbsp;
                  <span className="font-semibold text-slate-700 dark:text-slate-300">USD</span> - USA &amp; Others &nbsp;|&nbsp;
                  <span className="font-semibold text-slate-700 dark:text-slate-300">MYR</span> - Malaysia, Philippines, China, Singapore
                </p>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {dailyLoading ? (
                    <div className="h-64 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                  ) : (
                    renderEventTable('Yesterday Sales By Event', 'bg-slate-600', yesterdayEvents)
                  )}
                  {monthlyLoading ? (
                    <>
                      <div className="h-64 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                      <div className="h-64 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    </>
                  ) : (
                    <>
                      {renderEventTable('Month Sales By Event', 'bg-black', monthEvents)}
                      {renderEventTable('Quarter Specials Revenue', 'bg-red-600', quarterSpecials)}
                    </>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      ) : (
        <>
          {/* ----------------- KPI CARDS: 5 on Top, 4 on Bottom (Centered) ----------------- */}
          <div className="space-y-4">
            {/* Top Row: 5 Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {[
                { title: 'Daily Revenue', value: showRevenue ? formatDollar(kpi.dailyRevenue.current) : '***', change: `${kpi.dailyRevenue.compChange >= 0 ? '+' : ''}${kpi.dailyRevenue.compChange}% vs Yesterday`, badgeColor: kpi.dailyRevenue.compChange >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: 'MTD Revenue', value: showRevenue ? formatDollar(kpi.mtdRevenue.current) : '***', change: `${kpi.mtdRevenue.compChange >= 0 ? '+' : ''}${kpi.mtdRevenue.compChange}% vs Last Month`, badgeColor: kpi.mtdRevenue.compChange >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: 'YTD Revenue', value: showRevenue ? formatDollar(kpi.ytdRevenue.current) : '***', change: `${kpi.ytdRevenue.compChange >= 0 ? '+' : ''}${kpi.ytdRevenue.compChange}% vs Last Year`, badgeColor: kpi.ytdRevenue.compChange >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: `Orders (today)`, value: kpi.orders.current.toLocaleString(), change: `${kpi.orders.compChange >= 0 ? '+' : ''}${kpi.orders.compChange}% vs Yesterday`, badgeColor: kpi.orders.compChange >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: `Customers (today)`, value: kpi.customers?.current?.toLocaleString() || '0', change: `${(kpi.customers?.compChange || 0) >= 0 ? '+' : ''}${kpi.customers?.compChange || 0}% vs Yesterday`, badgeColor: (kpi.customers?.compChange || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500' }
              ].map((card, index) => (
                <div key={index} className="bg-cosmic-card border border-cosmic-border rounded-xl shadow-sm p-4 md:p-5 flex flex-col items-center justify-center text-center relative group">
                  <span className="text-[12px] md:text-[13px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 md:mb-2">{card.title}</span>
                  <span className="text-xl sm:text-2xl lg:text-2xl font-normal tracking-tight text-slate-900 dark:text-white mb-1.5 md:mb-2 px-1">
                    {card.value}
                  </span>
                  <span className={`text-[10px] font-medium flex items-center ${card.badgeColor}`}>
                    {card.change}
                  </span>
                  {card.showQuery && (
                    <button
                      onClick={() => setShowQueryModal(true)}
                      className="absolute top-2 right-2 p-1.5 text-slate-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors opacity-0 group-hover:opacity-100"
                      title="View Daily Revenue Query"
                    >
                      <Database size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Bottom Row: 4 Cards (Centered) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:w-4/5 lg:mx-auto">
              {[
                { title: 'Avg Order Value (Today)', value: showRevenue ? formatDollar(kpi.aov?.current || 0) : '🔒', change: `${(kpi.aov?.compChange || 0) > 0 ? '+' : ''}${(kpi.aov?.compChange || 0)}% vs Yesterday`, badgeColor: (kpi.aov?.compChange || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: 'Avg Revenue per User (This Month)', value: showRevenue ? formatDollar(kpi.arpu?.current || 0) : '🔒', change: `${(kpi.arpu?.compChange || 0) > 0 ? '+' : ''}${(kpi.arpu?.compChange || 0)}% vs Last Month`, badgeColor: (kpi.arpu?.compChange || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: 'Year over Year Growth', value: showRevenue ? `${kpi.yoyGrowth?.current > 0 ? '+' : ''}${(kpi.yoyGrowth?.current || 0).toFixed(1)}%` : '🔒', change: `vs YTD Last Year`, badgeColor: (kpi.yoyGrowth?.current || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500' },
                { title: 'Forecast (This Month)', value: showRevenue ? formatDollar(kpi.forecast.current) : '🔒', change: `${(kpi.forecast.compChange || 0) > 0 ? '+' : ''}${(kpi.forecast.compChange || 0)}% Trending`, badgeColor: (kpi.forecast.compChange || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500' }
              ].map((card, index) => (
                <div key={index} className="bg-cosmic-card border border-cosmic-border rounded-xl shadow-sm p-4 md:p-5 flex flex-col items-center justify-center text-center">
                  <span className="text-[12px] md:text-[13px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 md:mb-2">{card.title}</span>
                  <span className="text-xl sm:text-2xl lg:text-2xl font-normal tracking-tight text-slate-900 dark:text-white mb-1.5 md:mb-2 px-1">
                    {card.value}
                  </span>
                  <span className={`text-[10px] font-medium flex items-center ${card.badgeColor}`}>
                    {card.change}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* ----------------- ROW 2: CHARTS ROW (Revenue line, Category donut, Channel donut) ----------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Revenue Overview */}
            <div className="bg-cosmic-card border border-cosmic-border rounded-xl shadow-sm p-5">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Revenue Overview</h4>
                <select
                  value={revenueOverviewFilter}
                  onChange={(e) => setRevenueOverviewFilter(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 px-2 py-1 rounded focus:outline-none cursor-pointer"
                >
                  <option value="Today">Today</option>
                  <option value="This Week">This Week</option>
                  <option value="This Month">This Month</option>
                  <option value="This Year">This Year</option>
                </select>
              </div>
              {showRevenue ? (
                <EChartWrapper option={revenueOverviewOption} height="220px" />
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-xs text-cosmic-muted font-bold bg-cosmic-card border border-cosmic-border rounded-xl">
                  <span className="mb-1 text-base text-cosmic-accent">🔒 Access Restricted</span>
                  <span>Your role profile does not have permission to view revenue summary.</span>
                </div>
              )}
            </div>

            {/* Revenue by Category */}
            <div className="bg-cosmic-card border border-cosmic-border rounded-xl shadow-sm p-5">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Revenue by Category</h4>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 px-2 py-1 rounded focus:outline-none cursor-pointer"
                >
                  <option value="Today">Today</option>
                  <option value="This Week">This Week</option>
                  <option value="This Month">This Month</option>
                  <option value="This Year">This Year</option>
                </select>
              </div>
              {showRevenue ? (
                <EChartWrapper option={{ ...categoryOption, legend: { ...categoryOption.legend, type: 'scroll' } }} height="300px" />
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-xs text-cosmic-muted font-bold bg-cosmic-card border border-cosmic-border rounded-xl">
                  <span className="mb-1 text-base text-cosmic-accent">🔒 Access Restricted</span>
                  <span>Your role profile does not have permission to view category breakdown.</span>
                </div>
              )}
            </div>

            {/* Revenue by Channel */}
            <div className="bg-cosmic-card border border-cosmic-border rounded-xl shadow-sm p-5">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Revenue by Channel</h4>
                <select
                  value={channelFilter}
                  onChange={(e) => setChannelFilter(e.target.value)}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 px-2 py-1 rounded focus:outline-none cursor-pointer"
                >
                  <option value="Today">Today</option>
                  <option value="This Week">This Week</option>
                  <option value="This Month">This Month</option>
                  <option value="This Year">This Year</option>
                </select>
              </div>
              {showRevenue ? (
                <EChartWrapper option={{ ...channelOption, legend: { ...channelOption.legend, type: 'scroll' } }} height="300px" />
              ) : (
                <div className="h-[300px] flex flex-col items-center justify-center text-xs text-cosmic-muted font-bold bg-cosmic-card border border-cosmic-border rounded-xl">
                  <span className="mb-1 text-base text-cosmic-accent">🔒 Access Restricted</span>
                  <span>Your role profile does not have permission to view channel breakdown.</span>
                </div>
              )}
            </div>

          </div>



          {/* ----------------- ROW 3: LISTS & COMPARISONS (Top Selling, Recent Orders, Rev vs Target) ----------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Top Selling Products */}
            <div className="bg-cosmic-card border border-cosmic-border rounded-xl flex flex-col justify-between overflow-hidden">
              <div>
                <div className="bg-[#f97316] p-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-white">
                  <h4 className="font-semibold text-sm">Top Selling Products</h4>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-auto">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/70" />
                      <input
                        type="text"
                        placeholder="Search products..."
                        value={topProductsSearch}
                        onChange={(e) => setTopProductsSearch(e.target.value)}
                        className="bg-white/20 border border-white/30 text-[11px] text-white pl-8 pr-3 py-1.5 rounded-full focus:outline-none focus:bg-white/30 placeholder-white/70 w-full sm:w-40 md:w-48 lg:w-56 transition-all"
                      />
                    </div>
                    <select
                      value={topProductsFilter}
                      onChange={(e) => setTopProductsFilter(e.target.value)}
                      className="bg-white/20 border border-white/30 text-[11px] text-white px-2 py-1.5 rounded-md focus:outline-none cursor-pointer w-full sm:w-auto"
                    >
                      <option value="Today" className="text-black">Today</option>
                      <option value="This Week" className="text-black">This Week</option>
                      <option value="This Month" className="text-black">This Month</option>
                      <option value="This Year" className="text-black">This Year</option>
                    </select>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <div className="overflow-x-auto w-full ">
                    <table className="w-full text-left text-[11px] border-collapse relative">
                      <thead className="bg-[#6868f9] text-white sticky top-0 z-10 shadow-sm">
                        <tr>
                          <th className="py-2 px-3 font-medium w-8">#</th>
                          <th className="py-2 px-3 font-medium">Product</th>
                          <th className="py-2 px-3 font-medium text-right w-24">Revenue ($)</th>
                          <th className="py-2 px-3 font-medium text-right w-16">Orders</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cosmic-border/30 text-cosmic-text">
                        {topProductsPage.currentData.map((prod) => (
                          <tr key={prod.id} className="hover:bg-cosmic-card-hover transition-colors">
                            <td className="py-2 px-3 font-mono text-cosmic-muted">{prod.id}</td>
                            <td className="py-2 px-3 font-semibold text-cosmic-text">{prod.name}</td>
                            <td className="py-2 px-3 text-right font-semibold whitespace-nowrap">
                              {showRevenue ? formatDollar(prod.revenue) : '🔒 Restricted'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-cosmic-muted">{prod.orders.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <Pagination {...topProductsPage} />
              </div>
            </div>

            {/* Recent Orders */}
            <div className="bg-cosmic-card border border-cosmic-border rounded-xl flex flex-col justify-between overflow-hidden">
              <div className="p-3">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
                  <h4 className="font-semibold text-sm text-cosmic-text">Recent Orders</h4>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                    <div className="relative w-full sm:w-auto">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-cosmic-muted" />
                      <input
                        type="text"
                        placeholder="Search orders..."
                        value={recentOrdersSearch}
                        onChange={(e) => setRecentOrdersSearch(e.target.value)}
                        className="bg-cosmic-bg border border-cosmic-border text-[11px] text-cosmic-text pl-8 pr-3 py-1.5 rounded-full focus:outline-none focus:border-indigo-500/50 placeholder-cosmic-muted w-full sm:w-40 md:w-48 lg:w-56 transition-all"
                      />
                    </div>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setOrderPage(1);
                      }}
                      className="bg-cosmic-bg border border-cosmic-border text-[11px] text-cosmic-muted px-2 py-1.5 rounded-md focus:outline-none cursor-pointer w-full sm:w-auto"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                      <option value={999999}>All</option>
                    </select>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] border-collapse relative">
                    <thead className="bg-[#6868f9] text-white sticky top-0 z-10 shadow-sm">
                      <tr>
                        <th className="py-2 px-3 font-medium">Order ID</th>
                        <th className="py-2 px-3 font-medium">Date</th>
                        <th className="py-2 px-3 font-medium">Customer</th>
                        <th className="py-2 px-3 font-medium">Product Name</th>
                        <th className="py-2 px-3 font-medium text-right">Amount ($)</th>
                        <th className="py-2 px-3 font-medium text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cosmic-border/30 text-cosmic-text">
                      {(operationalData?.recentActivity?.orders?.filter(order =>
                        !recentOrdersSearch ||
                        order.OrderId?.toString().includes(recentOrdersSearch) ||
                        order.ProductName?.toLowerCase().includes(recentOrdersSearch.toLowerCase()) ||
                        order.UserName?.toLowerCase().includes(recentOrdersSearch.toLowerCase())
                      ) || []).map((order, idx) => (
                        <tr key={idx} className="hover:bg-cosmic-card-hover transition-colors">
                          <td className="py-2 px-3 font-mono text-indigo-400">#{order.OrderId}</td>
                          <td className="py-2 px-3 text-cosmic-muted">{order.DateStr}</td>
                          <td className="py-2 px-3">
                            <span className="block font-semibold text-cosmic-text truncate max-w-[120px]" title={order.UserName}>{order.UserName || '-'}</span>
                          </td>
                          <td className="py-2 px-3">
                            <div className="max-w-[150px] truncate" title={order.ProductName}>
                              {order.ProductName || '-'}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {showRevenue ? `$${Number(order.Revenue || 0).toLocaleString()}` : '🔒 Restricted'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${getStatusColor(order.Status)}`}>
                              {order.Status || 'Unknown'}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {(!operationalData?.recentActivity?.orders || operationalData.recentActivity.orders.length === 0) && (
                        <tr>
                          <td colSpan={6} className="text-center py-4 text-cosmic-muted">No orders found for the selected period.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {operationalData?.recentActivity?.ordersTotal > pageSize && (
                  <div className="mt-4 flex justify-between items-center bg-cosmic-bg/50 p-2 rounded-lg border border-cosmic-border">
                    <div className="text-[10px] text-cosmic-muted">
                      Showing {((orderPage - 1) * pageSize) + 1} to {Math.min(orderPage * pageSize, operationalData.recentActivity.ordersTotal)} of {operationalData.recentActivity.ordersTotal} entries
                    </div>
                    <Pagination
                      currentPage={orderPage}
                      totalPages={Math.ceil(operationalData.recentActivity.ordersTotal / pageSize)}
                      prev={() => setOrderPage(p => Math.max(1, p - 1))}
                      next={() => setOrderPage(p => Math.min(Math.ceil(operationalData.recentActivity.ordersTotal / pageSize), p + 1))}
                      jump={(p) => setOrderPage(p)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Revenue vs Target */}
            <div className="lg:col-span-2 bg-cosmic-card border border-cosmic-border p-4 rounded-xl">
              <div className="flex justify-between items-center mb-3">
                <h4 className="text-xs font-bold text-cosmic-text">Revenue vs Target</h4>
                <select
                  value={targetComparisonFilter}
                  onChange={(e) => setTargetComparisonFilter(e.target.value)}
                  className="bg-cosmic-bg border border-cosmic-border text-[10px] text-cosmic-muted px-2 py-0.5 rounded focus:outline-none cursor-pointer"
                >
                  <option value="Today">Today</option>
                  <option value="This Week">This Week</option>
                  <option value="This Month">This Month</option>
                  <option value="This Year">This Year</option>
                </select>
              </div>
              {showRevenue ? (
                <EChartWrapper option={targetOption} height="400px" />
              ) : (
                <div className="h-[400px] flex flex-col items-center justify-center text-xs text-cosmic-muted font-bold bg-cosmic-card border border-cosmic-border rounded-xl">
                  <span className="mb-1 text-base text-cosmic-accent">🔒 Access Restricted</span>
                  <span>Your role profile does not have permission to view target matching.</span>
                </div>
              )}
            </div>

          </div >


          {/* Daily Revenue Query Modal */}
          {
            showQueryModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 md:p-8">
                <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 animate-in fade-in zoom-in duration-200">
                  <div className="flex items-center justify-between p-4 md:p-5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                    <div className="flex items-center gap-2">
                      <Database className="text-blue-500" size={20} />
                      <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Daily Revenue SQL Query</h3>
                    </div>
                    <button
                      onClick={() => setShowQueryModal(false)}
                      className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                    >
                      <X size={20} />
                    </button>
                  </div>
                  <div className="p-4 md:p-6 overflow-auto flex-1 bg-slate-900">
                    <pre className="text-sm font-mono text-emerald-400 whitespace-pre-wrap break-words">
                      {`SELECT OrderId,customerid,OrderDate,ProductName,EventName,Quantity,Currency, UsdPrice,        
Cast(UsdPriceDiscount As Decimal(18,2)) As UsdPriceDiscount, OrderType,PrimaryTracking,SecondaryTracking ,TrafficCategory        
FROM (        
SELECT                   
  ORD.OrderId,               Sl.customerid,
  GP.OrderDate As OrderDate,   
  POD.ProductId,
PAT.Name AS ProductName,    
    CASE     
        WHEN LEN(PAI.EventName) > 0 THEN PAI.EventName    
        ELSE 'Regular Store Item'     
    END AS Eventname,        
  POD.Quantity,         
  POD.Currency,        
Pod.UsdPrice ,        
CASE      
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
END AS USDPriceDiscount,    
  CASE WHEN ISNULL(MOP.VerifiedBy, 0) = 0 THEN 'Online' ELSE 'Manual' END AS 'OrderType' ,
  Ts.TrackingCode As PrimaryTracking,
  TS.Comments As SecondaryTracking,
  CASE 
				WHEN  TS.TrackingCode LIKE '%NLW%'
					THEN 'Newsletter'
				WHEN  TS.TrackingCode LIKE 'NLI%'
					THEN 'Newsletter India'
				WHEN (
						 TS.TrackingCode LIKE '%mybrowser-search.com%'
						OR  TS.TrackingCode LIKE '%duckduckgo.com%'
						OR  TS.TrackingCode LIKE '%ecosia.org%'
						OR  TS.TrackingCode LIKE '%yahoo%'
						OR  TS.TrackingCode LIKE '%bing%'
						OR  TS.TrackingCode LIKE '%google%'
						OR  TS.TrackingCode LIKE '%int.search.tb.ask.com%'
						)
					THEN 'Organic'
				WHEN (
						 TS.TrackingCode LIKE '%YT_AV%'
						OR  TS.TrackingCode LIKE '%youtube%'
						OR  TS.TrackingCode LIKE '%YTB_AV%'
						OR  TS.TrackingCode LIKE '%YTB_AVT%'
						OR  TS.TrackingCode LIKE '%YTB_%'
						)
					THEN 'YouTube'
				WHEN (
						 TS.TrackingCode LIKE '%SMO/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%WA/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%ShareChat/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%SMS/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%yourstory%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%Twitter/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%quora.com/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%apsense.com/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%t.co/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%in.pinterest.com%'
						OR  TS.TrackingCode LIKE '%WEBINAR/_%' ESCAPE '/'
						)
					THEN 'Social Media'
				WHEN ( TS.TrackingCode LIKE '%facebook%')
					THEN 'Facebook'
				WHEN ( TS.TrackingCode LIKE '%FBP_%')
					THEN 'Facebook Paid Ad''s'
				WHEN ( TS.TrackingCode LIKE '%OML%')
					THEN 'NewsLetter Target'
				WHEN  TS.TrackingCode = 'ML_birthday'
					THEN 'Birthday Mailer'
				WHEN (
						 TS.TrackingCode LIKE '%ML_Dasha_Automated_Report%'
						OR  TS.TrackingCode LIKE '%DASHABHUKTI%'
						)
					THEN 'Dasa Mailer'
				WHEN (
						 TS.TrackingCode LIKE '%PUSH_%'
						OR  TS.TrackingCode LIKE '%PUSHAP_%'
						)
					THEN 'PUSH APP'
				WHEN (
						 TS.TrackingCode LIKE '%SL/_%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%SPL_Right%'
						)
					THEN 'Internal Ad''s'
				WHEN ( TS.TrackingCode LIKE '%AA/_%' ESCAPE '/')
					THEN 'Activity Alerts'
				WHEN (
						 TS.TrackingCode LIKE '%AVPGDS%'
						OR  TS.TrackingCode LIKE '%AVPGD%'
						OR  TS.TrackingCode LIKE '%AVPFT%'
						OR  TS.TrackingCode LIKE '%AVPGOD%'
						OR  TS.TrackingCode LIKE '%AVPVP%'
						OR  TS.TrackingCode LIKE '%AVPFES%'
						OR  TS.TrackingCode LIKE '%AVPFAS%'
						OR  TS.TrackingCode LIKE '%AVPMT%'
						OR  TS.TrackingCode LIKE '%AVPPT%'
						OR  TS.TrackingCode LIKE '%AVPFES%'
						OR  TS.TrackingCode LIKE '%ZODIAC_%'
						OR  TS.TrackingCode LIKE '%AVP_%'
						)
					THEN 'AstroPedia'
				WHEN (
						 TS.TrackingCode LIKE '%ML%' ESCAPE '/'
						OR  TS.TrackingCode LIKE '%CPNML%'
						OR  TS.TrackingCode LIKE '%HS_Daily_Horoscope1%'
						OR  TS.TrackingCode LIKE '%HS_Daily_Horoscope2%'
						OR  TS.TrackingCode LIKE '%HS_Daily_Horoscope3%'
						OR  TS.TrackingCode LIKE '%HS_Daily_Horoscope4%'
						OR  TS.TrackingCode LIKE '%AVHoro%'
						OR  TS.TrackingCode LIKE '%HS_Weekly_Horoscope1%'
						OR  TS.TrackingCode LIKE '%HS_Weekly_Horoscope2%'
						OR  TS.TrackingCode LIKE '%HS_Weekly_Horoscope3%'
						OR  TS.TrackingCode LIKE '%HS_Weekly_Horoscope4%'
						OR  TS.TrackingCode LIKE '%HS_Monthly_Horoscope1%'
						OR  TS.TrackingCode LIKE '%HS_Monthly_Horoscope2%'
						OR  TS.TrackingCode LIKE '%HS_Monthly_Horoscope3%'
						OR  TS.TrackingCode LIKE '%HS_Monthly_Horoscope4%'
						)
					AND (
						 TS.TrackingCode NOT LIKE '%SL_%'
						AND  TS.TrackingCode NOT LIKE '%ML_Dasha_Automated_Report%'
						AND  TS.TrackingCode NOT LIKE '%ML_birthday%'
						AND  TS.TrackingCode NOT LIKE '%avd%'
						AND  TS.TrackingCode NOT LIKE '%OML%'
						)
					THEN 'Other Mailer Promotions'
				WHEN ( TS.TrackingCode LIKE '%avd%')
					THEN 'Empoyee Sales'
				END AS TrafficCategory
FROM         
  Payment AS PA WITH (NOLOCK)         
  INNER JOIN [Order] AS ORD WITH (NOLOCK) ON PA.OrderId = ORD.OrderId         
  INNER JOIN SelectedList AS SL WITH (NOLOCK) ON ORD.OrderId = SL.SelectedListId         
  INNER JOIN SelectedItem AS SI ON SI.SelectedListId = SL.SelectedListId         
  INNER JOIN Vaaak.ProductwiseOrderDetail AS POD WITH (NOLOCK) ON POD.SelectedListId = SL.SelectedListId         
  AND POD.SelectedItemId = SI.SelectedItemId         
  INNER JOIN OrderDetail AS ODE ON ODE.OrderDetailId = POD.SelectedItemId AND ODE.OrderId = POD.SelectedListId  
  INNER JOIN GenericPayment AS GP ON GP.PaymentId = PA.PaymentId    
  JOIN Product P On P.ProductId=POD.ProductId
  JOIN ProductTranslation PT ON PT.ProductId = Pod.ProductId AND PT.ShopId = 1 AND PT.LocaleId = 1    
JOIN Vaaak.ProductAdditionalInfo PAI ON Pod.ProductId = PAI.ProductId    
JOIN Vaaak.ProductAdditionalTranslation PAT ON PT.ProductAdditionalTransId = PAT.ProductAdditionalTransId 
  LEFT JOIN vaaak.ManualOrderPayment MOP ON MOP.SelectedListId = ORD.OrderId  
  LEFT JOIN Vaaak.TrackingStatistics TS On Ts.OrderId=Ord.OrderId
  LEFT JOIN Vaaak.OrderDiscounts od      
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
    JOIN SelectedList Sl2         
        ON P2.OrderId = Sl2.SelectedListId         
        AND Sl2.CustomerId IS NOT NULL        
    JOIN GenericPayment Gp2         
        ON P2.PaymentId = Gp2.PaymentId         
        AND Gp2.Code = '9999999999'        
) TestAccounts         
    ON Sl.CustomerId = TestAccounts.CustomerId        
        
WHERE   
POD.USDPrice <> 0
AND PA.TypeId <> 19
 AND ODE.OrderDetailStatusId <> 6        
AND ORD.OrderStatusId <> 6        
AND Gp.Code <> '9999999999'        
AND TestAccounts.CustomerId IS NULL                
AND SL.ShopId = 1       
AND Convert(Date,GP.OrderDate) BETWEEN '2026-07-01' AND '2026-07-22'
)A
Order BY OrderDate`}
                    </pre>
                  </div>
                </div>
              </div>
            )
          }
        </>
      )}

    </div >
  );
};

export default Executive;
