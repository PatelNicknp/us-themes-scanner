# Themes Scanner

A morning page for US stocks. It groups the names that show up in three scans, so you can see which themes are leading before the open.

This is research only. It is not advice, and it is not a signal to buy or sell.

The page is public at https://patelnicknp.github.io/us-themes-scanner-site/

It uses free public prices only. There is no API key, no TradingView, and no alerts.

## The weekday clock

A keeper job is the clock. It stays running, sleeps until each weekday slot in Pacific time, and starts the scan if that slot has not already run. Pacific daylight saving is part of the clock. The slots are :20 past the hour from 5:20 AM through 1:20 PM, plus 6:50 AM so the open check does not depend on the 7:20 start. Full NYSE closures are skipped. Early closes still scan. After about five and a half hours the keeper starts a fresh one and exits.

The guard is the same either way. A weekday start from 5:15 AM through 2:00 PM Pacific scans once per hour. The open check runs once, on a start from 6:40 through 7:25 AM Pacific, a little after the 6:30 AM open. A manual run from the Actions tab still uses `morning` or `open-check`, and those ignore the clock.

GitHub's own timer is only a backup. The list in `.github/workflows/morning-scan.yml` is one simple UTC time per hour, twice, for standard time and daylight time. Nothing is scheduled at the top of the hour. A Sunday backup run updates a small keepalive file. A watchdog wakes four times an hour and starts a keeper when none is running. Each scan does that too.

That job saves the new numbers in this repo, builds the page, and publishes it. A second job, `.github/workflows/deploy-site.yml`, publishes the page again whenever the code on `main` changes. It does not run a scan.

The published files live in the public repo [PatelNicknp/us-themes-scanner-site](https://github.com/PatelNicknp/us-themes-scanner-site). That repo is only the built page. The code stays here. GitHub Pages serves that repo from `main`, at the root of the site.

## Open it on this computer

In this folder:

```bash
npm install
npm run dev
```

Then open http://127.0.0.1:3847/us-themes-scanner-site

The first time, if you have not run a scan yet, the page shows example numbers so you can see the layout. They are labeled Example data.

To open the same static page GitHub hosts:

```bash
npm run build
npm start
```

Then open http://127.0.0.1:3847/us-themes-scanner-site

## Run a real scan

```bash
npm run scan
```

That downloads a free US stock list and free daily prices, applies the filters, and saves the result. Refresh the page. The example label goes away.

The after-the-open check:

```bash
npm run open-check
```

Run that on a weekday after 6:30 AM Pacific, once the morning scan has real premarket prices. It says which of the morning gappers are holding and which are fading. If the market is closed, it tells you that and leaves the morning list alone.

On this computer, those commands are how you refresh the numbers. The public page updates from the weekday job.

## What the morning scan keeps

A stock has to pass all of these:

- Average daily dollar volume over $100 million
- Average daily range (ADR) over 4%. 7% or more is highlighted
- Price above the 50-day average
- Common stock, not a fund or a warrant

Then three lists:

1. Pre-market gappers on strong volume. If premarket is closed, this uses stocks that opened up on volume in the last session, and the page says so.
2. Yesterday's top gainers.
3. Leaders over about the past month (21 trading days).

Themes are the industries those names share. A theme needs at least two stocks. Names that were mislabeled by the industry list (nuclear, crypto, quantum, space, AI chips, and so on) are grouped by hand.

Hotter, steady, or cooling compares the theme with about a week ago. After this has run for a week, it uses the saved runs. Before that, it rebuilds last week from the same price history.

## Switches

Settings has an on/off switch for each part:

- Pre-market gappers
- Yesterday's top gainers
- One-month leaders
- After-the-open check
- Trend arrows
- Pullback badges
- Watchlists
- Market health

Risk check, on its own page:

- Factor exposure
- Past stress
- What-if sliders
- Loss estimates
- Correlation and crowding
- Liquidity
- Macro dashboard

Turning one off only changes what you see. The saved scan still has the full result.

The clock has two more switches, in `config.json` on main. The jobs read that file, so these are not the switches on the settings page.

- `keeper` runs the self-timer. Off means it stops and does not start the next one.
- `watchdog` restarts a keeper when none is running. Off leaves a live keeper alone.

## Risk check

Open Risk check in the header, or run `npm run risk` after a real scan. The morning scan refreshes it too. If the macro download fails, the stock scan still saves and the previous risk check stays put.

The checks cover the US market (SPY), the Nasdaq 100 (QQQ), small caps (IWM), the 11 sector ETFs, and the themes in the latest scan. Each theme is an equal weight of the stocks in that theme. There is no personal portfolio.

Loss estimates use past daily moves and a simple seeded model. The sliders multiply those factor fits by the move you pick. Neither one is a forecast.

## Market history

The same Risk check page has a market-history section. It uses free data only: Shiller's monthly US stock file from 1871, daily S&P prices where Yahoo has them, NBER recession dates, EIA oil, the geopolitical risk index, and the Jorda-Schularick-Taylor country file from 1870. Named events carry a source link. The percent moves are calculated here, not typed in.

`npm run history` rebuilds it. The morning scan does too.

Market news is the last block on the same page. It reads free US headlines from the last 48 hours, tags the cause with keywords, and lines each one up with the past-reaction stats. `npm run news` rebuilds it. The switch is Market news (`riskNews`, feature.risk_news).

A pullback badge means the stock peaked 3 to 7 sessions ago and is back near its 9 EMA, its 21 EMA, or the average price since that peak. Extended means it is still at the highs, well above those averages.

## If a run fails

The page keeps the last scan that worked and shows the time. A short note says the newer run did not finish.

Daily prices come from Nasdaq's public stock list and daily history. Premarket prices, when the market is in premarket, come from Yahoo Finance. No API key. Prices are delayed. This is not advice.
