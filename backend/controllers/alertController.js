import mongoose from 'mongoose';
import cron from 'node-cron';
import NotificationSetting from '../models/NotificationSetting.js';
import TargetMetric from '../models/TargetMetric.js';
import KPI from '../models/KPI.js';

// -------------------------------------------------------------------------
// SLACK & ALERTS SCHEDULER
// -------------------------------------------------------------------------

export const dispatchSlackAlert = async (webhookUrl, messageBlocks) => {
  if (!webhookUrl || webhookUrl.trim() === '') return;
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blocks: messageBlocks })
    });
    if (response.ok) {
      console.log('[Alert Dispatcher] Successfully sent Slack alert!');
    } else {
      const errText = await response.text().catch(() => '');
      console.warn('[Alert Dispatcher] Slack API returned status:', response.status, errText);
    }
  } catch (error) {
    console.error('[Alert Dispatcher] Failed to dispatch Slack alert:', error);
  }
};

export const evaluateAndDispatchAlerts = async (isManualTest = false) => {
  try {
    const settings = await NotificationSetting.findOne({});
    const webhookUrl = (settings?.slackWebhook || '').trim() || process.env.SLACK_WEBHOOK_URL;

    if (!webhookUrl) {
      if (isManualTest) throw new Error('Slack webhook is not configured in Notification Settings or .env file.');
      return;
    }

    // 1. Revenue Alert
    if (settings.rules?.revenueAlerts || isManualTest) {
      // Find Daily Revenue Target
      const revenueTargetDoc = await TargetMetric.findOne({ name: 'Daily Revenue', type: 'Revenue' });
      const revenueTarget = revenueTargetDoc ? parseFloat(revenueTargetDoc.value.replace(/[^0-9.]/g, '')) : 1000000;

      // In a real app, this would query the live GA4/Stripe DB.
      // For now, we simulate today's revenue.
      const simulatedTodayRevenue = 820000;

      if (simulatedTodayRevenue < revenueTarget) {
        const dropPercentage = Math.round(((revenueTarget - simulatedTodayRevenue) / revenueTarget) * 100);

        const revenueAlertBlocks = [
          {
            type: 'header',
            text: { type: 'plain_text', text: '📉 Revenue Alert', emoji: true }
          },
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: `*Today's Revenue:* ₹${simulatedTodayRevenue.toLocaleString('en-IN')}` },
              { type: 'mrkdwn', text: `*Target:* ₹${revenueTarget.toLocaleString('en-IN')}` }
            ]
          },
          {
            type: 'section',
            text: { type: 'mrkdwn', text: `⚠️ Revenue is below target by *${dropPercentage}%*.` }
          }
        ];

        await dispatchSlackAlert(webhookUrl, revenueAlertBlocks);
      }
    }

    // 2. KPI Alert
    if (settings.rules?.kpiAlerts || isManualTest) {
      // Example: Newsletter Open Rate drops below 30%
      const _nlpKPI = await KPI.findOne({ name: 'Newsletter Open Rate' });

      const simulatedPrevOpenRate = 42;
      const simulatedCurrentOpenRate = 28;

      if (simulatedCurrentOpenRate < 30) {
        const kpiAlertBlocks = [
          {
            type: 'header',
            text: { type: 'plain_text', text: '📊 KPI Alert', emoji: true }
          },
          {
            type: 'section',
            text: { type: 'mrkdwn', text: `Newsletter Open Rate dropped from *${simulatedPrevOpenRate}%* to *${simulatedCurrentOpenRate}%*.` }
          }
        ];

        await dispatchSlackAlert(webhookUrl, kpiAlertBlocks);
      }
    }

    return { success: true, message: 'Alerts evaluated and dispatched.' };

  } catch (err) {
    console.error('[Alert Dispatcher] Error evaluating alerts:', err);
    throw err;
  }
};

export const triggerTestAlert = async (req, res) => {
  try {
    const result = await evaluateAndDispatchAlerts(true);
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

let alertCronJob = null;

export const startAlertCronJobs = () => {
  if (mongoose.connection.readyState !== 1) {
    console.log('[Alert Cron] Skipping alert cron: Database offline.');
    return;
  }

  if (alertCronJob) {
    alertCronJob.stop();
  }

  // Run every minute to check for alert thresholds
  alertCronJob = cron.schedule('* * * * *', async () => {
    console.log('[Alert Cron] Evaluating system alerts...');
    await evaluateAndDispatchAlerts(false);
  });

  console.log('[Alert Cron] Initialized alert cron job to run every minute.');
};
