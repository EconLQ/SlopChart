# SlopChart

[![Netlify Status](https://api.netlify.com/api/v1/badges/b1591bef-6fc5-4426-a83f-a3756ce49496/deploy-status)](https://app.netlify.com/projects/slopchart/deploys)

A browser-based market charting app with a TradingView-style interface. It is built with TypeScript, Vite and [KLineChart](https://klinecharts.com), and gets its market data from Yahoo Finance.

## Features

- **Timeframes:** 1H, 4H, 1D, 1W and 1M
- **Chart styles:** candles, hollow candles and area
- **Themes and colors:** light and dark mode, plus a chart color editor for the canvas background and bullish/bearish candle body, border and wick colors
- **Indicators:** EMA (20, 50), MA (20, 50, 200), Bollinger Bands, RSI (14), MACD and volume
- **Drawing tools:** trend line, horizontal line, ray, price line, parallel channel, Fibonacci retracement, long position, short position and text note (double-click a text note to edit it; right-click any drawing to remove it)
- **Watchlist:** add and remove symbols, collapse categories, lazy-load quotes for visible rows, and import a TradingView `.txt` export
- **Local storage:** drawings, watchlist, collapsed categories, theme, chart colors, last symbol and timeframe are saved in IndexedDB (theme and chart colors are also stored in `localStorage` for instant restore on load)
- **Caching:** chart bars, quotes and symbol searches are cached in IndexedDB with per-timeframe TTLs, stale-cache fallback when offline or rate-limited, negative-caching for invalid tickers, and automatic pruning of expired entries

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `A`–`Z` | Search for a ticker |
| `0`–`9` | Change the timeframe |
| `/` | Open symbol search |
| `↑` `↓`, `Enter` | Pick a search result |
| `Esc` | Close the open dialog or color editor, or return to the crosshair |

## Getting started

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>.

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Type-check and build into `dist/` |
| `npm run preview` | Serve the production build locally |

Do not copy `node_modules` between operating systems. It contains platform-specific binaries, so run `npm install` on each machine.

## Importing a watchlist

Export a watchlist from TradingView as a `.txt` file, then click **.txt** in the watchlist panel. Importing **replaces** the current watchlist.

Symbols are separated by commas or new lines, and `###` starts a category:

```txt
###INDICES,SP:SPX,AMEX:IWM
###CRYPTO,BINANCE:BTCUSDT
```

TradingView symbols are converted to their Yahoo Finance equivalents. Some may have no match and show as `N/A`. The file must be 2 MB or smaller.

## How data is fetched

The app requests `/api/yahoo/*`, which is forwarded to Yahoo Finance:

- **Locally:** by the Vite proxy in `vite.config.ts`
- **In production:** by the Netlify function in `netlify/functions/yahoo.mjs`

No API key is needed. These Yahoo endpoints are unofficial, so they can change or rate-limit requests without notice.

## Deployment

The app is hosted on Netlify. Every push or merge to `main` triggers a deploy, using the settings in `netlify.toml`.

## Project structure

```
src/
  api/       Yahoo Finance client, response parsing and caching rules
  chart/     Chart setup, indicators and custom overlays
  db/        IndexedDB storage and expired-entry pruning
  styles/    Stylesheet and light/dark theme tokens
  ui/        Toolbars, color editor, watchlist, search dialog and overlay
  utils/     Formatting, appearance helpers, validation and TradingView watchlist parsing
  types.ts   Shared types and default watchlist
  main.ts    Application entry point
netlify/
  functions/ Production API proxy
```

## License

[Apache License 2.0](LICENSE)

Market data comes from Yahoo Finance and is for information only, not financial advice. This project is not affiliated with TradingView or Yahoo.
