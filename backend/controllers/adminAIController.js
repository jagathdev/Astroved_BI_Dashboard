import AISetting from '../models/AISetting.js';
import { getExecutiveDashboard } from './dashboardController.js';

export const getAISettings = async (req, res) => {
  try {
    let settings = await AISetting.findOne({});
    if (!settings) {
      settings = await AISetting.create({});
    }
    res.json(settings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateAISettings = async (req, res) => {
  try {
    const settings = await AISetting.findOneAndUpdate({}, req.body, { new: true, upsert: true });
    res.json(settings);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const generateAIInsights = async (req, res) => {
  try {
    const isDbConnected = mongoose.connection.readyState === 1;
    let settings = null;

    if (isDbConnected) {
      try {
        settings = await AISetting.findOne({}).maxTimeMS(2000);
      } catch (dbError) {
        console.warn("MongoDB Offline: Skipping AISetting lookup.", dbError.message);
      }
    } else {
      console.warn("MongoDB disconnected. Skipping AISetting lookup.");
    }

    let apiKey = settings ? settings.apiKey : '';
    const model = settings ? settings.model : 'gpt-4o';
    const temperature = 0.9; // Forced high variance to guarantee non-repetitive insights
    const maxTokens = settings ? settings.maxTokens : 2048;

    // If key is empty, invalid, dummy or placeholder, return an error
    if (!apiKey || apiKey === '' || apiKey.includes('••••') || apiKey.includes('***') || apiKey.toLowerCase().includes('your_openai_key')) {
      return res.status(400).json({ message: 'Valid OpenAI API Key is missing. Please configure it in AI Settings.' });
    }

    // Fetch live dashboard data programmatically
    const period = req.query.period || 'This Month';
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    let execData = null, salesData = null, newsletterData = null, opsData = null, customerData = null;
    const mockReq = { query: { period: period, startDate, endDate } };

    if (isDbConnected) {
      console.log("Starting to fetch live dashboard data concurrently...");
      const createMockRes = (name, setter) => ({
        json: (d) => { console.log(`${name} fetched successfully`); setter(d); },
        status: (code) => { console.log(`${name} status: ${code}`); return createMockRes(name, setter); }
      });

      try {
        await Promise.all([
          getExecutiveDashboard(mockReq, createMockRes('Executive', d => { execData = d; })).catch(e => console.error("Exec error", e)),
          getMonthlySalesDashboard(mockReq, createMockRes('Sales', d => { salesData = d; })).catch(e => console.error("Sales error", e)),
          getNewsletterDashboard(mockReq, createMockRes('Newsletter', d => { newsletterData = d; })).catch(e => console.error("News error", e)),
          getOperationalDashboard(mockReq, createMockRes('Operations', d => { opsData = d; })).catch(e => console.error("Ops error", e)),
          getCustomerDashboard(mockReq, createMockRes('Customer', d => { customerData = d; })).catch(e => console.error("Cust error", e))
        ]);
        console.log("All dashboard data fetched successfully");
      } catch (err) {
        console.warn("Failed to fetch live dashboard data for AI:", err.message);
      }
    } else {
      console.warn("MongoDB is offline. Skipping real-time dashboard data aggregation to prevent timeout.");
    }

    const businessMetrics = {
      period: period,
      executive: execData ? { kpi: execData.kpi, topProducts: (execData.topProductsMonth || []).slice(0, 10) } : null,
      sales: salesData ? { kpi: salesData.salesKpiData, bestSellers: (salesData.bestSellers || []).slice(0, 10), lowPerformers: (salesData.lowPerformers || []).slice(0, 10) } : null,
      newsletter: newsletterData ? { kpi: newsletterData.kpiData } : null,
      operations: opsData ? { kpi: opsData.kpis, trends: (opsData.trends || []).slice(0, 10) } : null,
      customer: customerData ? { kpi: customerData.kpiData, segments: (customerData.segments || []).slice(0, 5) } : null
    };

    const userPrompt = 'Perform a comprehensive, detailed, and highly analytical deep-dive into ALL provided dashboard metrics (Executive, Sales, Newsletter, Operations, Customer). You MUST generate multiple unique, diverse, and completely novel insights. Ensure you generate at least one insight for different dashboards. Explicitly categorize them into Positives, Negatives, and areas for Improvement.';
    const systemPrompt = `You are an advanced business intelligence AI analyst specialized in the AstroVed platform.
You perform deeply comprehensive and detailed analysis of all dashboard data including user behavior, traffic performance, purchase trends, and operational checkouts.
Your job is to generate strategic, highly actionable, and completely unique insights.
CRITICAL: You must ensure you generate entirely novel and distinct insights from any previous analysis. Do NOT repeat standard or generic advice. Base your insights on the exact numbers provided.
Request Timestamp (to guarantee variation): ${new Date().toISOString()}
Random Seed: ${Math.random()}

For each insight, output:
1. id: unique string ID like AI-001, AI-002, etc.
2. dashboard: The name of the dashboard this insight primarily relates to (e.g., 'Executive', 'Sales', 'Newsletter', 'Operations', 'Customer').
3. type: 'positive' (for successes/increases), 'negative' (for drops/failures), or 'improvement' (for anomalies or areas that need fixing).
4. title: A concise, impactful title (e.g., "Consultation Revenue Spike in US market").
5. summary: A clear, detailed 2-3 sentence business description of the observation, citing specific numbers from the data.
6. cause: A detailed explanation of why this trend/anomaly happened based on the data.
7. actions: A string array of exactly 2 precise, actionable, and concrete recommendations on WHAT TO IMPROVE or how to leverage the finding.

You MUST respond with a strict, valid JSON array of objects matching this exact structure, with no wrapper, no markdown backticks, no text before or after the JSON:
[
  {
    "id": "AI-001",
    "dashboard": "Sales",
    "type": "positive",
    "title": "US Consultation Revenue Spike",
    "summary": "Revenue from US Astrology Consultations increased by 24.8% over the selected period.",
    "cause": "Driven by optimization of Google Ads campaign targeting high-intent US audiences for the Yearly Career Forecast report.",
    "actions": [
      "Increase daily ad-spend budget on Career Consultation keywords by 15%.",
      "Deploy email campaign to prior report buyers with customized consultation upsells."
    ]
  }
]`;

    try {
      const cleanModel = (model && model.includes('gpt-5.5')) ? 'gpt-4o' : (model || 'gpt-4o');
      const cleanTemp = Number(temperature) || 0.7;
      const cleanTokens = Number(maxTokens) || 4096;

      const requestBody = {
        model: cleanModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Analyze these metrics according to this directive: "${userPrompt}"\n\nMetrics:\n${JSON.stringify(businessMetrics, null, 2)}` }
        ],
        temperature: cleanTemp,
        max_tokens: cleanTokens
      };

      console.log("Sending request to OpenAI API...");
      console.log("Payload size:", JSON.stringify(businessMetrics).length, "characters");

      // Implement an explicit timeout to prevent hanging that leads to 504 Gateway Timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30-second limit

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errBody = await response.text();
        console.error("OpenAI Error Response:", errBody);
        throw new Error(`OpenAI API rejected the request with status ${response.status}: ${errBody}`);
      }

      const data = await response.json();
      let content = data.choices[0].message.content.trim();

      if (content.startsWith('```')) {
        content = content.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      }

      const insights = JSON.parse(content);
      return res.json({ insights, rawData: businessMetrics });
    } catch (apiError) {
      console.error('OpenAI request failed:', apiError.message);
      if (apiError.name === 'AbortError') {
        return res.status(504).json({ message: 'OpenAI API took too long to respond (over 30 seconds) and was aborted.' });
      }
      return res.status(500).json({ message: `AI Engine Error: ${apiError.message}` });
    }

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Integrations
