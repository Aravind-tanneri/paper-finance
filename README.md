

# Paper Finance

https://github.com/user-attachments/assets/f4d24f6a-0823-4a12-b1c8-33026304ee90

A minimal single-page React app for practicing monthly SIPs (Systematic Investment Plans) with paper money on real, delayed market data—before putting in real capital.

## What It Does

- **Paper Portfolio (From Today)**: Log monthly SIP installments at the actual delayed NAV for any date, track units bought, and monitor XIRR, drawdown, and portfolio growth.
- **5Y Volatility Backtest**: Test any monthly allocation against 60 months of real market prices, including Max Drawdown, Best/Worst Month, and Months Below Invested.
- **Fund-Wise Allocation**: Interactive donut chart and per-fund weight breakdown across `Now`, `1Y`, `3Y`, `5Y`, `7Y`, and `10Y` horizons.
- **1Y–10Y Projections & Rough Costs**: Compounding outlook (including existing holdings) net of expense ratios (TER), `0.005%` stamp duty, 1-year exit load estimates, and 6% inflation-adjusted real value.
- **Excel Export / Import (`.xlsx`)**: Save your SIP plans, paper ledger, monthly timeline, holdings, and projections to an Excel workbook (`xlsx`) and reload it anytime.
- **Delayed Market Data + Offline Fallback**: Fetches delayed end-of-day mutual fund NAVs from `api.mfapi.in` and S&P 500 closes via Vite proxy, with an offline historical dataset fallback.

## Architecture & Flow

```mermaid
flowchart LR
  MF["api.mfapi.in / YF Proxy"] -->|"6h Cache"| Cache["localStorage"]
  Offline["Historical Fallback"] -->|"If Offline"| Engine["Simulator & XIRR Engine"]
  Cache --> Engine
  Engine --> UI["Charts, Allocation & Projections"]
  Engine -->|"SheetJS"| XLSX["paper-finance-sip.xlsx"]
```

```mermaid
flowchart LR
  SIP["Configure Monthly SIPs"] --> Paper["Paper Portfolio (From Today)"]
  SIP --> Backtest["5Y Volatility Backtest"]
  Paper --> Insights["Allocation + 1Y–10Y Outlook"]
  Backtest --> Insights
```

## Core Formulae

- **XIRR (Annualized Return)**: Solves for rate $r$ (via 60-step bisection over $[-95\%, +500\%]$) where the net present value of all dated cashflows equals zero:
  $$\sum_{i=0}^{n} \frac{CF_i}{(1 + r)^{\frac{d_i - d_0}{365}}} = 0$$

- **Monthly SIP Compounding (Net of TER & Stamp Duty)**:
  $$r_{\text{net}} = \left(1 + \frac{\text{CAGR} - \text{TER}}{100}\right)^{\frac{1}{12}} - 1, \quad V_m = \left(V_{m-1} + A_m (1 - \text{duty})\right)(1 + r_{\text{net}})$$

- **Inflation-Adjusted (Real) Value** ($6\%$ annual CPI):
  $$V_{\text{real}} = \frac{V_{\text{nominal}}}{(1.06)^{\text{years}}}$$

- **Max Drawdown**:
  $$\text{MDD} = \max_{t} \left(\frac{\text{Peak}_t - V_t}{\text{Peak}_t} \times 100\%\right)$$

## Default Setup

Pre-configured with a **₹20,000/month** paper SIP split (editable in the UI):

- **HDFC Flexi Cap Fund (Direct)** (`118955`) — ₹10,000/mo
- **Invesco India Smallcap Fund (Direct)** (`145137`) — ₹10,000/mo

## Tech Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4 (`@tailwindcss/vite`)
- Recharts, Lucide Icons, SheetJS (`xlsx`), `react-hot-toast`

## Run Locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

> **Disclaimer**: Paper/mock simulator for learning and volatility familiarity only. Not financial advice.
