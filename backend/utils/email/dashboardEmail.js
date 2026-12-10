import transporter from './transporter.js';

export const sendDashboardEmail = async ({ to, subject, imageBuffer, dateStr }) => {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn("SMTP credentials not configured. Skipping email sending.");
    return false;
  }

  const mailOptions = {
    from: `"AstroVed BI" <${process.env.SMTP_USER}>`,
    to: to,
    subject: subject || `AstroVed BI: Daily Sales Insights - ${dateStr || new Date().toISOString().split('T')[0]}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 1200px; margin: 0 auto; color: #333;">
        <h2 style="color: #6868f9; text-align: center;">AstroVed BI Dashboard Snapshot</h2>
        <p style="text-align: center;">Here is your latest dashboard report snapshot for <b>${dateStr || new Date().toISOString().split('T')[0]}</b>.</p>
        <div style="margin-top: 20px; text-align: center; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; padding: 10px; background-color: #f8fafc;">
          <!-- Embedded Image using CID -->
          <img src="cid:dashboard-snapshot" alt="Dashboard Snapshot" style="max-width: 100%; height: auto; border-radius: 8px;" />
        </div>
        <p style="margin-top: 30px; font-size: 12px; color: #64748b; text-align: center;">
          This is an automatically generated email from AstroVed BI.
        </p>
      </div>
    `,
    attachments: [
      {
        filename: `dashboard_snapshot_${dateStr}.jpg`,
        content: imageBuffer,
        cid: 'dashboard-snapshot', // same cid value as in the html img src
        contentType: 'image/jpeg'
      }
    ]
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log("Email sent successfully: %s", info.messageId);
    return true;
  } catch (error) {
    console.error("Error sending email:", error);
    throw error;
  }
};

const _generateTableHtml = (title, headers, rows, colWidths = []) => `
  <div style="margin-top: 20px; border: 1px solid #e2e8f0; border-radius: 8px; width: 100%; max-width: 100%;">
    <h3 style="background-color: #f8fafc; margin: 0; padding: 12px; font-size: 16px; color: #334155; border-bottom: 1px solid #e2e8f0;">${title}</h3>
    <table style="width: 100%; border-collapse: collapse; text-align: left; table-layout: fixed;">
      <thead>
        <tr style="background-color: #6868f9; color: white;">
          ${headers.map((h, i) => `<th style="padding: 10px; font-size: 14px; word-wrap: break-word; overflow-wrap: break-word;${colWidths[i] ? ` width: ${colWidths[i]};` : ''}">${h}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${rows.length > 0 ? rows.map((row, i) => `
          <tr style="background-color: ${i % 2 === 0 ? '#ffffff' : '#f8fafc'}; border-bottom: 1px solid #e2e8f0;">
            ${row.map(cell => `<td style="padding: 10px; font-size: 14px; color: #475569; word-wrap: break-word; overflow-wrap: break-word;">${cell}</td>`).join('')}
          </tr>
        `).join('') : `<tr><td colspan="${headers.length}" style="padding: 10px; text-align: center; color: #94a3b8; word-wrap: break-word; overflow-wrap: break-word;">No data available</td></tr>`}
      </tbody>
    </table>
  </div>
`;

const _renderTotalSales = (sales) => `
        <div style="text-align: center; margin-bottom: 20px;">
          <!-- Card 1 -->
          <div style="display: inline-block; width: 100%; max-width: 150px; margin: 5px; padding: 20px 10px; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center; background-color: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.05); vertical-align: top; box-sizing: border-box;">
            <p style="margin: 0; color: #64748b; font-size: 12px; font-weight: 600;">Total (USD)</p>
            <h3 style="margin: 10px 0; font-size: 20px; color: #1e293b; font-weight: 500;">$${sales.totalUsd || '0.00'}</h3>
          </div>
          <!-- Card 2 -->
          <div style="display: inline-block; width: 100%; max-width: 150px; margin: 5px; padding: 20px 10px; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center; background-color: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.05); vertical-align: top; box-sizing: border-box;">
            <p style="margin: 0; color: #64748b; font-size: 12px; font-weight: 600;">Sales (USD)</p>
            <h3 style="margin: 10px 0; font-size: 20px; color: #1e293b; font-weight: 500;">$${sales.usdSales || '0.00'}</h3>
          </div>
          <!-- Card 3 -->
          <div style="display: inline-block; width: 100%; max-width: 150px; margin: 5px; padding: 20px 10px; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center; background-color: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.05); vertical-align: top; box-sizing: border-box;">
            <p style="margin: 0; color: #64748b; font-size: 12px; font-weight: 600;">INR Rev</p>
            <h3 style="margin: 10px 0; font-size: 20px; color: #1e293b; font-weight: 500;">$${sales.inr || '0.00'}</h3>
          </div>
          <!-- Card 4 -->
          <div style="display: inline-block; width: 100%; max-width: 150px; margin: 5px; padding: 20px 10px; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center; background-color: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.05); vertical-align: top; box-sizing: border-box;">
            <p style="margin: 0; color: #64748b; font-size: 12px; font-weight: 600;">MYR Rev</p>
            <h3 style="margin: 10px 0; font-size: 20px; color: #1e293b; font-weight: 500;">$${sales.myr || '0.00'}</h3>
          </div>
        </div>
`;
