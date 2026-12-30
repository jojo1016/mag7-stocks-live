(() => {
  'use strict';

  // Holdings only (tickers, exchange, share count) — NO cost basis stored or displayed.
  const HOLDINGS = [
    { ticker: 'NVDA', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:NVDA', shares: 85, nameCn: '英伟达', nameEn: 'NVIDIA', sector: 'AI 算力芯片' },
    { ticker: 'TSM', exchange: 'NYSE', tvSymbol: 'NYSE:TSM', shares: 22, nameCn: '台积电', nameEn: 'TSMC', sector: '半导体晶圆代工' },
    { ticker: 'GOOGL', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:GOOGL', shares: 25, nameCn: '谷歌', nameEn: 'Alphabet', sector: '搜索 · AI · 云计算' },
    { ticker: 'AMZN', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:AMZN', shares: 20, nameCn: '亚马逊', nameEn: 'Amazon', sector: '电商 · AWS 云计算' },
    { ticker: 'UNH', exchange: 'NYSE', tvSymbol: 'NYSE:UNH', shares: 15, nameCn: '联合健康', nameEn: 'UnitedHealth', sector: '医疗健康保险' },
    { ticker: 'SPCX', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:SPCX', shares: 30, nameCn: 'SpaceX', nameEn: 'Space Exploration', sector: '商业航天 · 星链' },
    { ticker: 'TSLA', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:TSLA', shares: 9, nameCn: '特斯拉', nameEn: 'Tesla', sector: '电动车 · 自动驾驶' },
    { ticker: 'MSFT', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:MSFT', shares: 2, nameCn: '微软', nameEn: 'Microsoft', sector: '云计算 · AI' },
    { ticker: 'CRCL', exchange: 'NYSE', tvSymbol: 'NYSE:CRCL', shares: 10, nameCn: 'Circle', nameEn: 'Circle Internet', sector: '数字金融基建' },
    { ticker: 'MSTR', exchange: 'NASDAQ', tvSymbol: 'NASDAQ:MSTR', shares: 5, nameCn: 'Strategy', nameEn: 'Strategy Inc.', sector: '比特币财库 · 软件' }
  ];

  // Refined muted tones for allocation stacked bar
  const ALLOC_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c', '#64748b'];

  const DEFAULT_CASH_BALANCE = -1350;

  const STORAGE_KEYS = {
    theme: 'pf_theme',
    colorScheme: 'pf_color_scheme',
    privacy: 'pf_privacy',
    cashBalance: 'pf_cash_balance',
    sortBy: 'pf_sort',
    range: 'pf_range',
    ticker: 'pf_ticker',
    interval: 'pf_interval'
  };

  function readStr(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }

  function readNum(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === '') return fallback;
      const num = Number(raw);
      return Number.isFinite(num) ? num : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStr(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage errors in private mode
    }
  }

  const state = {
    theme: readStr(STORAGE_KEYS.theme, 'dark') === 'light' ? 'light' : 'dark',
    colorScheme: readStr(STORAGE_KEYS.colorScheme, 'cn') === 'us' ? 'us' : 'cn',
    privacyHidden: readStr(STORAGE_KEYS.privacy, 'false') === 'true',
    cashBalance: readNum(STORAGE_KEYS.cashBalance, DEFAULT_CASH_BALANCE),
    view: 'portfolio',
    sortBy: readStr(STORAGE_KEYS.sortBy, 'value'),
    range: readStr(STORAGE_KEYS.range, '1D'),
    selectedTicker: readStr(STORAGE_KEYS.ticker, 'NVDA'),
    interval: readStr(STORAGE_KEYS.interval, '15'),
    quotes: {},
    lastUpdated: null,
    quoteError: null,
    renderedViews: {
      cards: false,
      chart: false
    }
  };

  if (!HOLDINGS.some((h) => h.ticker === state.selectedTicker)) {
    state.selectedTicker = 'NVDA';
  }

  const els = {
    html: document.documentElement,
    metaTheme: document.getElementById('meta-theme-color'),
    sessionBadge: document.getElementById('session-badge'),
    clockText: document.getElementById('clock-text'),
    btnColorScheme: document.getElementById('btn-color-scheme'),
    btnRefresh: document.getElementById('btn-refresh'),
    btnTheme: document.getElementById('btn-theme'),
    btnPrivacy: document.getElementById('btn-privacy'),
    quoteStatus: document.getElementById('quote-status'),
    heroTotalValue: document.getElementById('hero-total-value'),
    heroDayChange: document.getElementById('hero-day-change'),
    metricStockVal: document.getElementById('metric-stock-val'),
    metricCashVal: document.getElementById('metric-cash-val'),
    metricSummary: document.getElementById('metric-summary'),
    btnEditCash: document.getElementById('btn-edit-cash'),
    cashEditor: document.getElementById('cash-editor'),
    cashInput: document.getElementById('cash-input'),
    btnCancelCash: document.getElementById('btn-cancel-cash'),
    allocationBar: document.getElementById('allocation-bar'),
    allocationLegend: document.getElementById('allocation-legend'),
    apiNotice: document.getElementById('api-notice'),
    holdingsList: document.getElementById('holdings-list'),
    cardsGrid: document.getElementById('cards-grid'),
    symbolStrip: document.getElementById('symbol-strip'),
    bannerStockName: document.getElementById('banner-stock-name'),
    bannerStockShares: document.getElementById('banner-stock-shares'),
    bannerStockValue: document.getElementById('banner-stock-value'),
    bannerStockWeight: document.getElementById('banner-stock-weight'),
    symbolInfoHost: document.getElementById('symbol-info-host'),
    advancedChartHost: document.getElementById('advanced-chart-host'),
    techAnalysisHost: document.getElementById('tech-analysis-host'),
    chartTitle: document.getElementById('chart-title')
  };

  function formatUSD(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) return '--';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount);
  }

  function formatSignedUSD(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) return '--';
    const sign = amount > 0 ? '+' : amount < 0 ? '-' : '';
    return `${sign}${formatUSD(Math.abs(amount))}`;
  }

  function formatSignedPct(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return '--';
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct.toFixed(2)}%`;
  }

  function getDir(val) {
    if (typeof val !== 'number' || !Number.isFinite(val) || Math.abs(val) < 0.0001) return 'flat';
    return val > 0 ? 'up' : 'down';
  }

  function maskIfPrivate(text) {
    return state.privacyHidden ? '••••••' : text;
  }

  function updateMarketClock() {
    const now = new Date();
    const etFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });

    const parts = {};
    for (const part of etFormatter.formatToParts(now)) {
      parts[part.type] = part.value;
    }

    const weekday = parts.weekday;
    const hour = Number(parts.hour === '24' ? '0' : parts.hour);
    const minute = Number(parts.minute);
    const totalMinutes = hour * 60 + minute;

    const isWeekend = weekday === 'Sat' || weekday === 'Sun';
    let label = '美股休市';
    let sessionState = 'closed';

    if (!isWeekend) {
      if (totalMinutes >= 240 && totalMinutes < 570) {
        label = '美股盘前';
        sessionState = 'extended';
      } else if (totalMinutes >= 570 && totalMinutes < 960) {
        label = '美股盘中 · 交易中';
        sessionState = 'open';
      } else if (totalMinutes >= 960 && totalMinutes < 1200) {
        label = '美股盘后';
        sessionState = 'extended';
      }
    }

    els.sessionBadge.textContent = label;
    els.sessionBadge.dataset.state = sessionState;
    els.clockText.textContent = `美东 ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  function applyTheme(theme) {
    state.theme = theme;
    els.html.setAttribute('data-theme', theme);
    if (els.metaTheme) {
      els.metaTheme.setAttribute('content', theme === 'dark' ? '#090b0e' : '#f4f6f9');
    }
    writeStr(STORAGE_KEYS.theme, theme);
  }

  function applyColorScheme(scheme) {
    state.colorScheme = scheme;
    els.html.setAttribute('data-color-scheme', scheme);
    els.btnColorScheme.textContent = scheme === 'cn' ? '红涨' : '绿涨';
    writeStr(STORAGE_KEYS.colorScheme, scheme);
  }

  function applyPrivacy(hidden) {
    state.privacyHidden = hidden;
    els.btnPrivacy.dataset.hidden = String(hidden);
    writeStr(STORAGE_KEYS.privacy, String(hidden));
    renderPortfolioView();
    updateChartBanner();
  }

  function computePortfolioMetrics() {
    let totalValue = 0;
    let totalPrevValue = 0;
    let pricedCount = 0;

    const enriched = HOLDINGS.map((h) => {
      const q = state.quotes[h.ticker] || null;
      const price = q ? q.price : null;
      const prevClose = q ? q.previousClose : null;
      const marketValue = price !== null ? price * h.shares : null;
      const dayChangeVal = q ? q.change * h.shares : null;

      if (marketValue !== null) {
        totalValue += marketValue;
        totalPrevValue += (prevClose !== null ? prevClose : price) * h.shares;
        pricedCount++;
      }

      return {
        ...h,
        quote: q,
        price,
        marketValue,
        dayChangeVal,
        changePercent: q ? q.changePercent : null
      };
    });

    enriched.forEach((item) => {
      item.weight =
        item.marketValue !== null && totalValue > 0
          ? (item.marketValue / totalValue) * 100
          : null;
    });

    const totalDayChange = pricedCount > 0 ? totalValue - totalPrevValue : null;
    const netValue = pricedCount > 0 ? totalValue + state.cashBalance : null;
    const prevNetValue = pricedCount > 0 ? totalPrevValue + state.cashBalance : null;
    const totalDayChangePct =
      pricedCount > 0 && prevNetValue > 0 ? (totalDayChange / prevNetValue) * 100 : null;

    return {
      enriched,
      totalStockValue: pricedCount > 0 ? totalValue : null,
      netValue,
      totalDayChange,
      totalDayChangePct,
      pricedCount
    };
  }

  function buildSparklineSvg(points, dir) {
    if (!Array.isArray(points) || points.length < 2) {
      return '<svg viewBox="0 0 68 28" aria-hidden="true"><line x1="2" y1="14" x2="66" y2="14" stroke="var(--border-strong)" stroke-width="1.5" stroke-dasharray="3 3" /></svg>';
    }

    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min || 1;
    const w = 68;
    const h = 28;
    const pad = 3;

    const coords = points.map((val, idx) => {
      const x = (idx / (points.length - 1)) * w;
      const y = h - pad - ((val - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const strokeColor =
      dir === 'up' ? 'var(--color-up)' : dir === 'down' ? 'var(--color-down)' : 'var(--color-flat)';

    return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline fill="none" stroke="${strokeColor}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(' ')}" /></svg>`;
  }

  function renderAllocation(enriched, totalValue) {
    if (!totalValue || totalValue <= 0) {
      els.allocationBar.innerHTML = '';
      els.allocationLegend.innerHTML = '';
      return;
    }

    const byVal = [...enriched]
      .filter((x) => x.marketValue !== null)
      .sort((a, b) => b.marketValue - a.marketValue);

    const topItems = byVal.slice(0, 6);
    const restItems = byVal.slice(6);
    const restWeight = restItems.reduce((sum, x) => sum + (x.weight || 0), 0);

    const segments = topItems.map((item, idx) => ({
      label: item.ticker,
      weight: item.weight || 0,
      color: ALLOC_COLORS[idx % ALLOC_COLORS.length]
    }));

    if (restWeight > 0.05) {
      segments.push({
        label: '其他',
        weight: restWeight,
        color: ALLOC_COLORS[ALLOC_COLORS.length - 1]
      });
    }

    els.allocationBar.innerHTML = segments
      .map(
        (seg) =>
          `<div class="alloc-seg" style="width:${seg.weight.toFixed(2)}%;background:${seg.color}" title="${seg.label} ${seg.weight.toFixed(1)}%"></div>`
      )
      .join('');

    els.allocationLegend.innerHTML = segments
      .map(
        (seg) =>
          `<span class="legend-item"><span class="legend-dot" style="background:${seg.color}"></span>${seg.label} ${seg.weight.toFixed(1)}%</span>`
      )
      .join('');
  }

  function renderPortfolioView() {
    const { enriched, totalStockValue, netValue, totalDayChange, totalDayChangePct, pricedCount } =
      computePortfolioMetrics();

    const totalShares = HOLDINGS.reduce((sum, h) => sum + h.shares, 0);
    els.metricSummary.textContent = state.privacyHidden
      ? `${HOLDINGS.length}只 · •••股`
      : `${HOLDINGS.length}只 · ${totalShares}股`;
    els.metricCashVal.textContent = maskIfPrivate(formatSignedUSD(state.cashBalance));

    if (netValue !== null) {
      els.heroTotalValue.textContent = maskIfPrivate(formatUSD(netValue));
      els.metricStockVal.textContent = maskIfPrivate(formatUSD(totalStockValue));
      const dir = getDir(totalDayChange);
      els.heroDayChange.dataset.dir = dir;
      const dayText = state.privacyHidden
        ? `今日估值 ${formatSignedPct(totalDayChangePct)}`
        : `今日估值 ${formatSignedUSD(totalDayChange)} (${formatSignedPct(totalDayChangePct)})`;
      els.heroDayChange.textContent = dayText;
    } else {
      els.heroTotalValue.textContent = state.quoteError ? '待同步' : '加载中…';
      els.metricStockVal.textContent = '--';
      els.heroDayChange.dataset.dir = 'flat';
      els.heroDayChange.textContent = state.quoteError ? '等待实时行情接口' : '正在获取最新报价…';
    }

    if (state.lastUpdated) {
      const timeStr = new Date(state.lastUpdated).toLocaleTimeString('zh-CN', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      els.quoteStatus.textContent = `已同步 ${pricedCount}/${HOLDINGS.length} · ${timeStr}`;
    }

    if (state.quoteError) {
      els.apiNotice.hidden = false;
      els.apiNotice.textContent = state.quoteError;
    } else {
      els.apiNotice.hidden = true;
    }

    renderAllocation(enriched, totalStockValue);

    const sorted = [...enriched].sort((a, b) => {
      if (state.sortBy === 'change') {
        const av = a.changePercent ?? -9999;
        const bv = b.changePercent ?? -9999;
        return bv - av;
      }
      if (state.sortBy === 'shares') {
        return b.shares - a.shares;
      }
      const av = a.marketValue ?? -1;
      const bv = b.marketValue ?? -1;
      return bv - av;
    });

    els.holdingsList.innerHTML = '';
    sorted.forEach((item) => {
      const dir = getDir(item.changePercent);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'holding-row';
      row.dataset.ticker = item.ticker;

      const sharesText = state.privacyHidden ? '•• 股' : `${item.shares} 股`;
      const weightText = item.weight !== null ? `占比 ${item.weight.toFixed(1)}%` : item.exchange;
      const mktValText =
        item.marketValue !== null ? maskIfPrivate(formatUSD(item.marketValue)) : '--';
      const priceText = item.price !== null ? formatUSD(item.price) : '--';
      const pctText = item.changePercent !== null ? formatSignedPct(item.changePercent) : '--';
      const sparkSvg = buildSparklineSvg(item.quote?.sparkline, dir);

      row.innerHTML = `
        <div class="holding-left">
          <div class="holding-title-line">
            <span class="holding-ticker">${item.ticker}</span>
            <span class="holding-name-cn">${item.nameCn}</span>
          </div>
          <div class="holding-sub-line">
            <span class="shares-pill">${sharesText}</span>
            <span>${weightText}</span>
          </div>
        </div>
        <div class="holding-spark">${sparkSvg}</div>
        <div class="holding-right">
          <div class="holding-mkt-val">${mktValText}</div>
          <div class="holding-price-line">
            <span class="holding-last-price">${priceText}</span>
            <span class="change-pill" data-dir="${dir}">${pctText}</span>
          </div>
        </div>
      `;

      els.holdingsList.appendChild(row);
    });
  }

  async function fetchLiveQuotes() {
    const symbols = HOLDINGS.map((h) => h.ticker).join(',');
    try {
      const res = await fetch(`./api/quotes?symbols=${encodeURIComponent(symbols)}`, {
        cache: 'no-store'
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('STATIC_ONLY');
      }

      const data = await res.json();
      if (!data || !data.quotes || Object.keys(data.quotes).length === 0) {
        throw new Error('EMPTY_QUOTES');
      }

      state.quotes = data.quotes;
      state.lastUpdated = data.updatedAt || Date.now();
      state.quoteError = null;
    } catch (err) {
      if (Object.keys(state.quotes).length === 0) {
        state.quoteError =
          err && err.message === 'STATIC_ONLY'
            ? '提示：当前地址为纯静态托管，实时总市值汇总需通过 Cloudflare 链接（m7.hengpeng.vip）访问；你也可以先切换到「走势卡片」或「深度 K 线」查看单股行情。'
            : '暂时无法拉取最新汇总报价，可点击右上角刷新重试，或切换到「走势卡片」查看单股行情。';
      }
    }

    renderPortfolioView();
    updateChartBanner();
  }

  /**
   * Mounts a TradingView external-embedding widget cleanly inside a host element.
   */
  function mountTradingViewWidget(host, scriptSrc, config) {
    if (!host) return;
    host.innerHTML = '';

    const container = document.createElement('div');
    container.className = 'tradingview-widget-container';
    container.style.width = '100%';
    container.style.height = '100%';

    const widgetInner = document.createElement('div');
    widgetInner.className = 'tradingview-widget-container__widget';
    widgetInner.style.width = '100%';
    widgetInner.style.height = '100%';
    container.appendChild(widgetInner);

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.async = true;
    script.src = scriptSrc;
    script.textContent = JSON.stringify(config);

    container.appendChild(script);
    host.appendChild(container);
  }

  function renderCardsView() {
    els.cardsGrid.innerHTML = '';
    const isDark = state.theme === 'dark';

    HOLDINGS.forEach((stock) => {
      const card = document.createElement('article');
      card.className = 'stock-card';
      card.dataset.ticker = stock.ticker;

      const sharesLabel = state.privacyHidden ? '•• 股' : `${stock.shares} 股`;

      card.innerHTML = `
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="ticker-chip">${stock.ticker}</span>
            <div class="company-meta">
              <div class="company-name">${stock.nameCn} · ${sharesLabel}</div>
              <div class="company-sector">${stock.exchange} · ${stock.sector}</div>
            </div>
          </div>
          <div class="card-controls">
            <button type="button" class="detail-btn" data-action="open-chart" data-ticker="${stock.ticker}">
              <span>K线</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M7 17 17 7M7 7h10v10" />
              </svg>
            </button>
          </div>
        </div>
        <div class="mini-widget-box"></div>
      `;

      els.cardsGrid.appendChild(card);

      const widgetBox = card.querySelector('.mini-widget-box');
      mountTradingViewWidget(
        widgetBox,
        'https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js',
        {
          symbol: stock.tvSymbol,
          width: '100%',
          height: '100%',
          locale: 'zh_CN',
          dateRange: state.range,
          colorTheme: state.theme,
          trendLineColor: isDark ? 'rgba(56, 189, 248, 1)' : 'rgba(2, 132, 199, 1)',
          underLineColor: isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(2, 132, 199, 0.16)',
          underLineBottomColor: isDark ? 'rgba(56, 189, 248, 0)' : 'rgba(2, 132, 199, 0)',
          isTransparent: true,
          autosize: true,
          chartOnly: false,
          noTimeScale: false,
          largeChartUrl: ''
        }
      );
    });

    state.renderedViews.cards = true;
  }

  function renderSymbolStrip() {
    els.symbolStrip.innerHTML = '';
    HOLDINGS.forEach((stock) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = `symbol-pill${stock.ticker === state.selectedTicker ? ' active' : ''}`;
      btn.dataset.ticker = stock.ticker;
      btn.setAttribute('aria-selected', stock.ticker === state.selectedTicker ? 'true' : 'false');
      btn.innerHTML = `<span class="pill-ticker">${stock.ticker}</span><span>${stock.nameCn}</span>`;
      els.symbolStrip.appendChild(btn);
    });
  }

  function updateChartBanner() {
    const { enriched } = computePortfolioMetrics();
    const item = enriched.find((h) => h.ticker === state.selectedTicker) || enriched[0];
    if (!item) return;

    els.bannerStockName.textContent = `${item.nameCn} (${item.ticker})`;
    els.bannerStockShares.textContent = state.privacyHidden
      ? '持仓 •• 股'
      : `持仓 ${item.shares} 股 · ${item.exchange}`;
    els.bannerStockValue.textContent =
      item.marketValue !== null ? maskIfPrivate(formatUSD(item.marketValue)) : '--';
    els.bannerStockWeight.textContent =
      item.weight !== null ? `仓位占比 ${item.weight.toFixed(1)}%` : '仓位占比 --';
  }

  function renderChartView() {
    const stock = HOLDINGS.find((h) => h.ticker === state.selectedTicker) || HOLDINGS[0];
    renderSymbolStrip();
    updateChartBanner();
    els.chartTitle.textContent = `${stock.nameCn} (${stock.ticker}) 实时交互 K 线`;

    mountTradingViewWidget(
      els.symbolInfoHost,
      'https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js',
      {
        symbol: stock.tvSymbol,
        width: '100%',
        locale: 'zh_CN',
        colorTheme: state.theme,
        isTransparent: true
      }
    );

    mountTradingViewWidget(
      els.advancedChartHost,
      'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js',
      {
        autosize: true,
        symbol: stock.tvSymbol,
        interval: state.interval,
        timezone: 'Asia/Shanghai',
        theme: state.theme,
        style: '1',
        locale: 'zh_CN',
        allow_symbol_change: true,
        calendar: false,
        support_host: 'https://www.tradingview.com'
      }
    );

    mountTradingViewWidget(
      els.techAnalysisHost,
      'https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js',
      {
        interval: '1D',
        width: '100%',
        isTransparent: true,
        height: 400,
        symbol: stock.tvSymbol,
        showIntervalTabs: true,
        displayMode: 'single',
        locale: 'zh_CN',
        colorTheme: state.theme
      }
    );

    state.renderedViews.chart = true;
  }

  function switchView(nextView) {
    state.view = nextView;
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${nextView}`);
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === nextView);
    });

    if (nextView === 'cards' && !state.renderedViews.cards) {
      renderCardsView();
    } else if (nextView === 'chart' && !state.renderedViews.chart) {
      renderChartView();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function syncControlStates() {
    document.querySelectorAll('.sort-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sort === state.sortBy);
    });
    document.querySelectorAll('.range-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.range === state.range);
    });
    document.querySelectorAll('.interval-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.interval === state.interval);
    });
  }

  function reloadTradingViewIfVisible() {
    state.renderedViews.cards = false;
    state.renderedViews.chart = false;
    if (state.view === 'cards') renderCardsView();
    if (state.view === 'chart') renderChartView();
  }

  function bindEvents() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('.sort-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sortBy = btn.dataset.sort;
        writeStr(STORAGE_KEYS.sortBy, state.sortBy);
        syncControlStates();
        renderPortfolioView();
      });
    });

    document.querySelectorAll('.range-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.range === state.range) return;
        state.range = btn.dataset.range;
        writeStr(STORAGE_KEYS.range, state.range);
        syncControlStates();
        renderCardsView();
      });
    });

    document.querySelectorAll('.interval-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.interval === state.interval) return;
        state.interval = btn.dataset.interval;
        writeStr(STORAGE_KEYS.interval, state.interval);
        syncControlStates();
        renderChartView();
      });
    });

    els.holdingsList.addEventListener('click', (event) => {
      const row = event.target.closest('.holding-row');
      if (!row) return;
      state.selectedTicker = row.dataset.ticker;
      writeStr(STORAGE_KEYS.ticker, state.selectedTicker);
      state.renderedViews.chart = false;
      switchView('chart');
    });

    els.cardsGrid.addEventListener('click', (event) => {
      const target = event.target.closest('button[data-action="open-chart"]');
      if (!target) return;
      state.selectedTicker = target.dataset.ticker;
      writeStr(STORAGE_KEYS.ticker, state.selectedTicker);
      state.renderedViews.chart = false;
      switchView('chart');
    });

    els.symbolStrip.addEventListener('click', (event) => {
      const pill = event.target.closest('.symbol-pill');
      if (!pill) return;
      const ticker = pill.dataset.ticker;
      if (ticker === state.selectedTicker) return;
      state.selectedTicker = ticker;
      writeStr(STORAGE_KEYS.ticker, ticker);
      renderChartView();
    });

    els.btnColorScheme.addEventListener('click', () => {
      applyColorScheme(state.colorScheme === 'cn' ? 'us' : 'cn');
      renderPortfolioView();
    });

    els.btnPrivacy.addEventListener('click', () => {
      applyPrivacy(!state.privacyHidden);
    });

    els.btnEditCash.addEventListener('click', () => {
      const willShow = els.cashEditor.hidden;
      els.cashEditor.hidden = !willShow;
      if (willShow) {
        els.cashInput.value = String(state.cashBalance);
        els.cashInput.focus();
        els.cashInput.select();
      }
    });

    els.btnCancelCash.addEventListener('click', () => {
      els.cashEditor.hidden = true;
    });

    els.cashEditor.addEventListener('submit', (event) => {
      event.preventDefault();
      const parsed = Number(els.cashInput.value);
      if (!Number.isFinite(parsed)) return;
      state.cashBalance = Number(parsed.toFixed(2));
      writeStr(STORAGE_KEYS.cashBalance, state.cashBalance);
      els.cashEditor.hidden = true;
      renderPortfolioView();
    });

    els.btnTheme.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      reloadTradingViewIfVisible();
    });

    els.btnRefresh.addEventListener('click', () => {
      els.btnRefresh.classList.remove('spinning');
      void els.btnRefresh.offsetWidth;
      els.btnRefresh.classList.add('spinning');
      updateMarketClock();
      fetchLiveQuotes();
      reloadTradingViewIfVisible();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        updateMarketClock();
        fetchLiveQuotes();
      }
    });
  }

  function init() {
    applyTheme(state.theme);
    applyColorScheme(state.colorScheme);
    els.btnPrivacy.dataset.hidden = String(state.privacyHidden);
    syncControlStates();
    updateMarketClock();
    renderPortfolioView();
    bindEvents();
    fetchLiveQuotes();

    setInterval(updateMarketClock, 30000);
    setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchLiveQuotes();
      }
    }, 30000);
  }

  init();
})();
