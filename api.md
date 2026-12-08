# Astroved BI Dashboard — API Reference

Base URL: `http://localhost:5000` (or `VITE_API_URL`)

All protected endpoints require the `Authorization` header:
```http
Authorization: Bearer <jwt_token>
```

---

## 1. Authentication (`/api/auth`)

### `POST /api/auth/login`
Authenticate a user and receive a JWT token.
```json
// Request Body
{
  "email": "admin@astroved.com",
  "password": "your_password"
}
```
```json
// Sample Response (200 OK)
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "65f1...",
    "name": "System Admin",
    "email": "admin@astroved.com",
    "role": "Super Admin",
    "permissions": {
      "viewRevenue": true,
      "download": true
    }
  }
}
```

### `POST /api/auth/logout`
Log out the current user.
```json
// Request Body (optional)
{
  "user": "Super Admin"
}
```

---

## 2. Dashboard (`/api/dashboard`)

### `POST /api/dashboard/clear-cache`
Clear the backend dashboard cache.

### `GET /api/dashboard/executive`
Fetch Executive Performance KPIs, trends, categories, channels, and traffic.
- **Query Params:** `startDate` (`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD`)
```json
// Sample Response (200 OK)
{
  "kpi": {
    "dailyRevenue": { "current": 378.17, "compChange": -12.4 },
    "mtdRevenue": { "current": 616.66, "compChange": -15.8 },
    "qtdRevenue": { "current": 29557.64, "compChange": 8.2 },
    "ytdRevenue": { "current": 2128904.58, "compChange": 153.6 },
    "orders": { "current": 13, "compChange": 0 },
    "customers": { "current": 11, "compChange": 0 },
    "aov": { "current": 29.09, "compChange": 0 },
    "arpu": { "current": 56.06, "compChange": 0 },
    "yoyGrowth": { "current": 153.6, "compChange": 0 },
    "forecast": { "current": 924.99, "compChange": 5.0 }
  },
  "revenueTrendDay": [],
  "revenueTrendWeek": [],
  "revenueTrendMonth": [],
  "revenueTrendYear": [],
  "categoriesMonth": [],
  "channelsMonth": []
}
```

### `GET /api/dashboard/sales/daily`
Fetch Daily Sales Insights (KPIs, event sales, currency growth).
- **Query Params:** `startDate` (`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD`), `refresh` (`true|false`)

### `GET /api/dashboard/sales/monthly`
Fetch Monthly Sales Insights (MTD KPIs, `salesByEventName`, `quarterSpecials`, `currencyGrowth`).
- **Query Params:** `startDate` (`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD`), `refresh` (`true|false`)
```json
// Sample Response (200 OK)
{
  "salesKpiData": {
    "mtdRevenue": { "current": 616.66, "compChange": -15.8 }
  },
  "salesByEventName": [
    { "id": 1, "name": "Brzee Homas 2026", "qty": 1, "revenue": 256.82 },
    { "id": 2, "name": "Priest Services", "qty": 3, "revenue": 176.16 }
  ],
  "quarterSpecials": [
    {
      "id": 1,
      "name": "Brzee Homas 2019",
      "eventName": "Brzee Homas 2019",
      "date": "Oct 12, 2026",
      "qty": 32,
      "quantity": 32,
      "revenue": 12808.20,
      "currentRevenue": 12808.20,
      "previousRevenue": 0,
      "change": "+100%"
    }
  ],
  "currencyGrowth": {
    "labels": ["Day 1", "Day 2"],
    "usd": [256.82, 359.84],
    "inr": [0, 0],
    "myr": [0, 0],
    "usdPrev": [0, 0],
    "inrPrev": [0, 0],
    "myrPrev": [0, 0]
  }
}
```

### `GET /api/dashboard/sales/banner`
Fetch Home Page Banner Clicks & sales attribution.
- **Query Params:** `startDate` (`YYYY-MM-DD`), `endDate` (`YYYY-MM-DD`)

### `GET /api/dashboard/operations`
Fetch Operations Dashboard metrics, trends, and paginated orders/refunds.
- **Query Params:** `startDate`, `endDate`, `period` (`daily|weekly|monthly|quarterly|yearly`), `orderPage`, `refundPage`, `pageSize`

### `GET /api/dashboard/marketing`
Fetch Marketing Dashboard metrics and campaigns.
- **Query Params:** `startDate`, `endDate`

### `POST /api/dashboard/marketing/meta/sync`
Sync Meta Ads data.

### `POST /api/dashboard/marketing/google/sync`
Sync Google Ads data.

### `POST /api/dashboard/marketing/campaigns`
Create a marketing campaign.
```json
{
  "name": "Diwali Special Campaign",
  "platform": "Meta",
  "budget": 5000,
  "status": "Active"
}
```

### `PATCH /api/dashboard/marketing/campaigns/:id`
Update a marketing campaign.
```json
{
  "status": "Paused",
  "budget": 6000
}
```

### `GET /api/dashboard/seo`
Fetch SEO Dashboard metrics.

### `GET /api/dashboard/customer`
Fetch Customer Dashboard metrics.

### `GET /api/dashboard/customer-metrics`
Fetch detailed customer metrics.

### `GET /api/dashboard/mssql`
Fetch raw MSSQL data summary.

### `GET /api/dashboard/newsletter`
Fetch Newsletter Performance metrics.
- **Query Params:** `startDate`, `endDate`, `eventName`

### `GET /api/dashboard/newsletter/events`
Fetch all available newsletter event names.

---

## 3. Admin (`/api/admin`)

### Users & Roles
- `GET /api/admin/users` — List all users
- `POST /api/admin/users` — Create a user
  ```json
  {
    "empId": "EMP001",
    "name": "Jane Doe",
    "email": "jane@astroved.com",
    "password": "password123",
    "role": "Analyst"
  }
  ```
- `PATCH /api/admin/users/:empId` — Update a user
  ```json
  {
    "role": "Manager",
    "status": "Active"
  }
  ```
- `DELETE /api/admin/users/:empId` — Delete a user
- `GET /api/admin/roles` — List all roles & permissions
- `PUT /api/admin/roles/:role` — Update role permissions
  ```json
  {
    "permissions": {
      "viewRevenue": true,
      "download": true
    }
  }
  ```

### KPIs & Targets
- `GET /api/admin/kpis` — List KPIs
- `POST /api/admin/kpis` — Create KPI
  ```json
  {
    "name": "Quarterly Revenue",
    "target": 500000,
    "unit": "USD"
  }
  ```
- `DELETE /api/admin/kpis/:id` — Delete KPI
- `GET /api/admin/targets` — List targets
- `POST /api/admin/targets` — Create target
  ```json
  {
    "title": "Q4 Revenue Target",
    "amount": 1000000,
    "period": "quarterly"
  }
  ```
- `PATCH /api/admin/targets/:id` — Update target
- `DELETE /api/admin/targets/:id` — Delete target

### Report Schedules & Alerts
- `GET /api/admin/schedules` — List scheduled reports
- `POST /api/admin/schedules` — Create a scheduled report
  ```json
  {
    "name": "Daily Sales Insights",
    "type": "daily",
    "recipients": ["team@astroved.com"],
    "time": "09:00",
    "enabled": true
  }
  ```
- `DELETE /api/admin/schedules/:id` — Delete a scheduled report
- `POST /api/admin/schedules/trigger-test` — Trigger a test email report
  ```json
  {
    "recipients": ["test@astroved.com"],
    "type": "daily"
  }
  ```
- `POST /api/admin/alerts/trigger-test` — Trigger a test Slack/system alert

### Notifications, AI, Integrations, Audit & System
- `GET /api/admin/notifications` — Get notification settings (Slack webhook, email alerts)
- `POST /api/admin/notifications` — Update notification settings
  ```json
  {
    "slackWebhook": "https://hooks.slack.com/services/XXX/YYY/ZZZ",
    "emailAlerts": true
  }
  ```
- `GET /api/admin/ai` — Get AI settings
- `POST /api/admin/ai` — Update AI settings
- `POST /api/admin/ai/insights` — Generate AI insights
  ```json
  {
    "context": "executive",
    "startDate": "2026-12-01",
    "endDate": "2026-12-08"
  }
  ```
- `GET /api/admin/integrations` — List integrations
- `PATCH /api/admin/integrations/:id` — Toggle integration enabled/disabled
- `PUT /api/admin/integrations/:id` — Update integration config
- `GET /api/admin/audit` — Get audit logs
- `POST /api/admin/audit` — Create audit log
  ```json
  {
    "user": "Super Admin",
    "action": "Exported Report",
    "module": "Executive Dashboard"
  }
  ```
- `GET /api/admin/system` — Get system config
- `POST /api/admin/system` — Update system config
- `GET /api/admin/system/backup` — Trigger database backup
- `GET /api/admin/export/:collection` — Export collection (`csv` / `excel`)
- `POST /api/admin/import/:collection` — Import collection data
