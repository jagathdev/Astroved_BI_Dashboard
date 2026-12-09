import transporter from './transporter.js';

export const sendNewsletterDataEmail = async ({
  to,
  subject,
  scheduleName,
  dailyKpi,
  monthlyKpi,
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
  transporterOverride = null,
  fromEmailOverride = null
}) => {
  const mailTransporter = transporterOverride || transporter;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn("SMTP credentials not configured. Skipping email sending.");
    return false;
  }
  const smtpUser = process.env.SMTP_USER || '';
  const fromEmail = fromEmailOverride || process.env.SMTP_FROM || (smtpUser.includes('@') ? smtpUser : 'support@astroved.com');

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const dateStr = yesterday.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

  const renderKpiCards = (kpi) => {
    return `
      <div style="text-align: center; margin-bottom: 25px;">
        ${[
        { title: 'Overall NL', value: kpi.overall, color: '#f59e0b' },
        { title: 'Western NL (NLW)', value: kpi.western, color: '#f43f5e' },
        { title: 'Targetted NL (OML)', value: kpi.targeted, color: '#8b5cf6' },
        { title: 'India NL (NLI)', value: kpi.india, color: '#10b981' }
      ].map(card => `
          <div style="display: inline-block; width: 100%; max-width: 150px; margin: 5px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px 10px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); text-align: left; vertical-align: top; box-sizing: border-box;">
            <div style="font-size: 10px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; text-align: center;">
              ${card.title}
            </div>
            <div style="font-size: 18px; font-weight: 700; color: #1e293b; text-align: center;">
              $${card.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  };

  const mailOptions = {
    from: fromEmailOverride ? fromEmailOverride : `"AstroVed BI" <${fromEmail}>`,
    replyTo: fromEmail,
    to: to,
    subject: subject || `Newsletter Report: ${scheduleName}`,
    html: `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 900px; margin: 0 auto; color: #333;">
        <div style="text-align: center; padding: 20px 0;">
          <h2 style="color: #6868f9; margin: 0;">Newsletter Dashboard Report</h2>
          <p style="color: #64748b; margin-top: 5px;">Report for: <b>${dateStr}</b></p>
        </div>

        <h3 style="color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">1. Newsletter Insights Daily</h3>
        ${dailyKpi ? renderKpiCards(dailyKpi) : '<p>No daily data available.</p>'}
        
        
        <h3 style="color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">2. Newsletter Insights Monthly</h3>
        ${monthlyKpi ? renderKpiCards(monthlyKpi) : '<p>No monthly data available.</p>'}

        
        ${dailyCategorySales ? generateTableHtml('Category Wise Sales Insights (Daily)', ['Event Name', 'Net Revenue ($)'], dailyCategorySales.map(item => [item.name, parseFloat(item.revenue || 0).toFixed(2)])) : ''}
        ${monthlyCategorySales ? generateTableHtml('Category Wise Sales Insights (Monthly)', ['Event Name', 'Net Revenue ($)'], monthlyCategorySales.map(item => [item.name, parseFloat(item.revenue || 0).toFixed(2)])) : ''}

        
        ${dailyDateWisePerf ? generateTableHtml('Date Wise Newsletter Performance (Daily)', ['News Letter Sent Date', 'NewsLetter Name', 'Net Revenue ($)'], dailyDateWisePerf.map(item => [item.date, item.name, parseFloat(item.revenue || 0).toFixed(2)])) : ''}
        ${monthlyDateWisePerf ? generateTableHtml('Date Wise Newsletter Performance (Monthly)', ['News Letter Sent Date', 'NewsLetter Name', 'Net Revenue ($)'], monthlyDateWisePerf.map(item => [item.date, item.name, parseFloat(item.revenue || 0).toFixed(2)])) : ''}

        
        ${dailyBreakupSummary ? generateTableHtml('Breakup Summary of Overall Newsletters (Daily)', ['NewsLetter Type', 'NewsLetter Count', 'Net Revenue ($)'], dailyBreakupSummary.map(item => [item.type, item.count, parseFloat(item.revenue || 0).toFixed(2)])) : ''}
        ${monthlyBreakupSummary ? generateTableHtml('Breakup Summary of Overall Newsletters (Monthly)', ['NewsLetter Type', 'NewsLetter Count', 'Net Revenue ($)'], monthlyBreakupSummary.map(item => [item.type, item.count, parseFloat(item.revenue || 0).toFixed(2)])) : ''}

        
        ${dailyTypesCompared ? generateTableHtml('Types Of NewsLetter Compared With Last Day (Daily)', ['News Letter Type', 'News Letter Count', '%Change', 'Net Revenue ($)', '%Change'], dailyTypesCompared.map(item => [item.type, item.count, item.countPct !== null ? item.countPct.toFixed(1) + '%' : '-', parseFloat(item.revenue || 0).toFixed(2), item.revPct !== null ? item.revPct.toFixed(1) + '%' : '-'])) : ''}
        ${monthlyTypesCompared ? generateTableHtml('Types Of NewsLetter Compared With Last Month (Monthly)', ['News Letter Type', 'News Letter Count', '%Change', 'Net Revenue ($)', '%Change'], monthlyTypesCompared.map(item => [item.type, item.count, item.countPct !== null ? item.countPct.toFixed(1) + '%' : '-', parseFloat(item.revenue || 0).toFixed(2), item.revPct !== null ? item.revPct.toFixed(1) + '%' : '-'])) : ''}

        
        ${dailyOverallEvents ? generateTableHtml('Overall Newsletters Performance (Daily)', ['Event Name', 'NLW', 'NLI', 'OML'], dailyOverallEvents.map(item => [item.name, parseFloat(item.nlw || 0).toFixed(2), parseFloat(item.nli || 0).toFixed(2), parseFloat(item.oml || 0).toFixed(2)])) : ''}
        ${monthlyOverallEvents ? generateTableHtml('Overall Newsletters Performance (Monthly)', ['Event Name', 'NLW', 'NLI', 'OML'], monthlyOverallEvents.map(item => [item.name, parseFloat(item.nlw || 0).toFixed(2), parseFloat(item.nli || 0).toFixed(2), parseFloat(item.oml || 0).toFixed(2)])) : ''}

        
        ${dailySpecialEvents ? generateTableHtml('Special Events Newsletters Performance (Daily)', ['Event Name', 'NLW', 'NLI', 'OML'], dailySpecialEvents.map(item => [item.name, parseFloat(item.nlw || 0).toFixed(2), parseFloat(item.nli || 0).toFixed(2), parseFloat(item.oml || 0).toFixed(2)])) : ''}
        ${monthlySpecialEvents ? generateTableHtml('Special Events Newsletters Performance (Monthly)', ['Event Name', 'NLW', 'NLI', 'OML'], monthlySpecialEvents.map(item => [item.name, parseFloat(item.nlw || 0).toFixed(2), parseFloat(item.nli || 0).toFixed(2), parseFloat(item.oml || 0).toFixed(2)])) : ''}

        <p style="margin-top: 40px; font-size: 12px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 20px;">
          This is an automatically generated newsletter report email from AstroVed BI.
        </p>
      </div>
    `
  };

  try {
    const info = await mailTransporter.sendMail(mailOptions);
    console.log("Newsletter data email sent successfully: %s", info.messageId);
    return true;
  } catch (error) {
    console.error("Error sending newsletter data email:", error);
    throw error;
  }
};
