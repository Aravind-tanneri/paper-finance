# Paper Finance

A minimal single-page React app for practicing monthly SIPs (Systematic Investment Plans) with paper money on real, delayed market data—before putting in real capital.

## What It Does

- **Paper Portfolio (From Today)**: Log monthly SIP installments at the latest delayed NAV, track units bought, and watch your portfolio value move with real market volatility.
- **5Y Volatility Backtest**: Test any monthly allocation against 5 years of historical monthly prices, including Max Drawdown, Best/Worst Month, and Months in the Red.
- **1Y / 2Y / 3Y / 5Y Projections & Rough Costs**: Compounding outlook net of expense ratios (TER), `0.005%` stamp duty, and 1-year exit load estimates.
- **Excel Export / Import (`.xlsx`)**: Save your SIP plans, paper ledger, monthly timeline, and projections to an Excel file and reload it anytime.
- **Delayed Market Data + Offline Fallback**: Fetches delayed end-of-day mutual fund NAVs from `api.mfapi.in` and S&P 500 monthly closes via Vite proxy, with an offline historical dataset fallback.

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
