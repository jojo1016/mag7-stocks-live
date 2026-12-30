(() => {
  'use strict';

  const MAG7_STOCKS = [
    { symbol: 'NASDAQ:AAPL', ticker: 'AAPL', nameCn: '苹果', nameEn: 'Apple', sector: '消费电子 · 生态服务' },
    { symbol: 'NASDAQ:MSFT', ticker: 'MSFT', nameCn: '微软', nameEn: 'Microsoft', sector: '云计算 · 企业软件 · AI' },
    { symbol: 'NASDAQ:GOOGL', ticker: 'GOOGL', nameCn: '谷歌', nameEn: 'Alphabet', sector: '搜索 · AI · 云服务' },
    { symbol: 'NASDAQ:AMZN', ticker: 'AMZN', nameCn: '亚马逊', nameEn: 'Amazon', sector: '电商 · AWS 云计算' },
    { symbol: 'NASDAQ:NVDA', ticker: 'NVDA', nameCn: '英伟达', nameEn: 'NVIDIA', sector: 'AI 算力芯片 · GPU' },
    { symbol: 'NASDAQ:META', ticker: 'META', nameCn: 'Meta', nameEn: 'Meta Platforms', sector: '社交网络 · AI 广告' },
    { symbol: 'NASDAQ:TSLA', ticker: 'TSLA', nameCn: '特斯拉', nameEn: 'Tesla', sector: '智能电动车 · 储能 · 自动驾驶' }
  ];

  const STORAGE_KEYS = {
    theme: 'mag7_theme',
    pins: 'mag7_pins',
    range: 'mag7_range',
    symbol: 'mag7_symbol',
    interval: 'mag7_interval'
  };

  function safeReadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeReadStr(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  const state = {
    theme: safeReadStr(STORAGE_KEYS.theme, 'dark') === 'light' ? 'light' : 'dark',
    view: 'cards',
    range: safeReadStr(STORAGE_KEYS.range, '1D'),
    selectedSymbol: safeReadStr(STORAGE_KEYS.symbol, 'NASDAQ:NVDA'),
    interval: safeReadStr(STORAGE_KEYS.interval, '15'),
    pinned: new Set(safeReadJSON(STORAGE_KEYS.pins, [])),
    renderedViews: {
      cards: false,
      table: false,
      chart: false
    }
  };

  if (!MAG7_STOCKS.some((s) => s.symbol === state.selectedSymbol)) {
    state.selectedSymbol = 'NASDAQ:NVDA';
  }

  const els = {
    html: document.documentElement,
    metaTheme: document.getElementById('meta-theme-color'),
    sessionBadge: document.getElementById('session-badge'),
    clockText: document.getElementById('clock-text'),
    tickerMount: document.getElementById('ticker-mount'),
    cardsGrid: document.getElementById('cards-grid'),
    tableHost: document.getElementById('table-widget-host'),
    symbolStrip: document.getElementById('symbol-strip'),
    symbolInfoHost: document.getElementById('symbol-info-host'),
    advancedChartHost: document.getElementById('advanced-chart-host'),
    techAnalysisHost: document.getElementById('tech-analysis-host'),
    chartTitle: document.getElementById('chart-title'),
    btnTheme: document.getElementById('btn-theme'),
    btnRefresh: document.getElementById('btn-refresh')
  };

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

  /**
   * Computes current US market session using America/New_York timezone (DST-aware).
   */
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

    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    els.clockText.textContent = `美东 ${hh}:${mm}`;
  }

  function applyTheme(theme) {
    state.theme = theme;
    els.html.setAttribute('data-theme', theme);
    if (els.metaTheme) {
      els.metaTheme.setAttribute('content', theme === 'dark' ? '#090b0e' : '#f4f6f9');
    }
    safeWrite(STORAGE_KEYS.theme, theme);
  }

  function renderTickerTape() {
    mountTradingViewWidget(
      els.tickerMount,
      'https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js',
      {
        symbols: [
          ...MAG7_STOCKS.map((s) => ({
            proName: s.symbol,
            title: `${s.nameCn} ${s.ticker}`
          })),
          { proName: 'NASDAQ:QQQ', title: '纳指100 QQQ' },
          { proName: 'AMEX:SPY', title: '标普500 SPY' }
        ],
        showSymbolLogo: true,
        isTransparent: true,
        displayMode: 'adaptive',
        colorTheme: state.theme,
        locale: 'zh_CN'
      }
    );
  }

  function getOrderedStocks() {
    return [...MAG7_STOCKS].sort((a, b) => {
      const aPinned = state.pinned.has(a.symbol) ? 1 : 0;
      const bPinned = state.pinned.has(b.symbol) ? 1 : 0;
      return bPinned - aPinned;
    });
  }

  function renderCardsView() {
    const stocks = getOrderedStocks();
    els.cardsGrid.innerHTML = '';

    stocks.forEach((stock) => {
      const isPinned = state.pinned.has(stock.symbol);
      const card = document.createElement('article');
      card.className = 'stock-card';
      card.dataset.symbol = stock.symbol;

      card.innerHTML = `
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="ticker-chip">${stock.ticker}</span>
            <div class="company-meta">
              <div class="company-name">${stock.nameCn} · ${stock.nameEn}</div>
              <div class="company-sector">${stock.sector}</div>
            </div>
          </div>
          <div class="card-controls">
            <button type="button" class="pin-btn ${isPinned ? 'pinned' : ''}" data-action="pin" data-symbol="${stock.symbol}" aria-label="${isPinned ? '取消置顶' : '置顶'}${stock.nameCn}" title="${isPinned ? '取消置顶' : '置顶'}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>
            <button type="button" class="detail-btn" data-action="open-chart" data-symbol="${stock.symbol}">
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
      const isDark = state.theme === 'dark';
      mountTradingViewWidget(
        widgetBox,
        'https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js',
        {
          symbol: stock.symbol,
          width: '100%',
          height: '100%',
          locale: 'zh_CN',
          dateRange: state.range,
          colorTheme: state.theme,
          trendLineColor: isDark ? 'rgba(52, 211, 153, 1)' : 'rgba(5, 150, 105, 1)',
          underLineColor: isDark ? 'rgba(52, 211, 153, 0.22)' : 'rgba(5, 150, 105, 0.18)',
          underLineBottomColor: isDark ? 'rgba(52, 211, 153, 0)' : 'rgba(5, 150, 105, 0)',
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

  function renderTableView() {
    mountTradingViewWidget(
      els.tableHost,
      'https://s3.tradingview.com/external-embedding/embed-widget-market-quotes.js',
      {
        width: '100%',
        height: 450,
        symbolsGroups: [
          {
            name: '美股七姐妹',
            originalName: 'Magnificent 7',
            symbols: MAG7_STOCKS.map((s) => ({
              name: s.symbol,
              displayName: `${s.nameCn} (${s.ticker})`
            }))
          },
          {
            name: '美股大盘参考',
            originalName: 'Benchmarks',
            symbols: [
              { name: 'NASDAQ:QQQ', displayName: '纳斯达克 100 ETF (QQQ)' },
              { name: 'AMEX:SPY', displayName: '标普 500 ETF (SPY)' },
              { name: 'NASDAQ:NDX', displayName: '纳斯达克 100 指数' }
            ]
          }
        ],
        showSymbolLogo: true,
        isTransparent: true,
        colorTheme: state.theme,
        locale: 'zh_CN'
      }
    );
    state.renderedViews.table = true;
  }

  function renderSymbolStrip() {
    els.symbolStrip.innerHTML = '';
    MAG7_STOCKS.forEach((stock) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = `symbol-pill${stock.symbol === state.selectedSymbol ? ' active' : ''}`;
      btn.dataset.symbol = stock.symbol;
      btn.setAttribute('aria-selected', stock.symbol === state.selectedSymbol ? 'true' : 'false');
      btn.innerHTML = `<span class="pill-ticker">${stock.ticker}</span><span>${stock.nameCn}</span>`;
      els.symbolStrip.appendChild(btn);
    });
  }

  function renderChartView() {
    const stock = MAG7_STOCKS.find((s) => s.symbol === state.selectedSymbol) || MAG7_STOCKS[0];
    renderSymbolStrip();
    els.chartTitle.textContent = `${stock.nameCn} (${stock.ticker}) 实时交互 K 线`;

    mountTradingViewWidget(
      els.symbolInfoHost,
      'https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js',
      {
        symbol: stock.symbol,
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
        symbol: stock.symbol,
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
        symbol: stock.symbol,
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
    } else if (nextView === 'table' && !state.renderedViews.table) {
      renderTableView();
    } else if (nextView === 'chart' && !state.renderedViews.chart) {
      renderChartView();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function syncRangeButtons() {
    document.querySelectorAll('.range-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.range === state.range);
    });
  }

  function syncIntervalButtons() {
    document.querySelectorAll('.interval-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.interval === state.interval);
    });
  }

  function reloadActiveWidgets() {
    renderTickerTape();
    state.renderedViews.cards = false;
    state.renderedViews.table = false;
    state.renderedViews.chart = false;

    if (state.view === 'cards') renderCardsView();
    if (state.view === 'table') renderTableView();
    if (state.view === 'chart') renderChartView();
  }

  function bindEvents() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('.range-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.range === state.range) return;
        state.range = btn.dataset.range;
        safeWrite(STORAGE_KEYS.range, state.range);
        syncRangeButtons();
        renderCardsView();
      });
    });

    document.querySelectorAll('.interval-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.interval === state.interval) return;
        state.interval = btn.dataset.interval;
        safeWrite(STORAGE_KEYS.interval, state.interval);
        syncIntervalButtons();
        renderChartView();
      });
    });

    els.cardsGrid.addEventListener('click', (event) => {
      const target = event.target.closest('button[data-action]');
      if (!target) return;
      const { action, symbol } = target.dataset;

      if (action === 'pin') {
        if (state.pinned.has(symbol)) {
          state.pinned.delete(symbol);
        } else {
          state.pinned.add(symbol);
        }
        safeWrite(STORAGE_KEYS.pins, Array.from(state.pinned));
        renderCardsView();
      } else if (action === 'open-chart') {
        state.selectedSymbol = symbol;
        safeWrite(STORAGE_KEYS.symbol, symbol);
        state.renderedViews.chart = false;
        switchView('chart');
      }
    });

    els.symbolStrip.addEventListener('click', (event) => {
      const pill = event.target.closest('.symbol-pill');
      if (!pill) return;
      const symbol = pill.dataset.symbol;
      if (symbol === state.selectedSymbol) return;
      state.selectedSymbol = symbol;
      safeWrite(STORAGE_KEYS.symbol, symbol);
      renderChartView();
    });

    els.btnTheme.addEventListener('click', () => {
      const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      reloadActiveWidgets();
    });

    els.btnRefresh.addEventListener('click', () => {
      els.btnRefresh.classList.remove('spinning');
      void els.btnRefresh.offsetWidth;
      els.btnRefresh.classList.add('spinning');
      updateMarketClock();
      reloadActiveWidgets();
    });
  }

  function init() {
    applyTheme(state.theme);
    syncRangeButtons();
    syncIntervalButtons();
    updateMarketClock();
    setInterval(updateMarketClock, 30000);
    bindEvents();
    renderTickerTape();
    renderCardsView();
  }

  init();
})();
