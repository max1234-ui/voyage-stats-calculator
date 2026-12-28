// ==UserScript==
// @name         Voyage Stats & Goal Planner
// @namespace    https://voyage.hackclub.com/
// @version      0.8.0
// @description  Zero-input Voyage auto-extractor + frosted purple glass UI, SVG rings, projection chart, multi-qty planner, and weekly schedule.
// @match        https://voyage.hackclub.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ╔══════════════════════════════════════════════════════════╗
  // ║  1. UI — Text, Side, Hotkey, Tabs & Quick Buttons        ║
  // ╚══════════════════════════════════════════════════════════╝
  const UI = {
    dockSide: 'right',                  // 'right' or 'left'
    startOpen: false,                   // true = open automatically on page load
    defaultTab: 'plan',                 // 'plan' | 'projects' | 'shop' | 'stats' | 'sync'
    tabLabel: 'VOYAGE PLAN',            // vertical edge tab text
    panelTitle: 'Voyage Goal Planner',  // header title inside drawer
    tabIcon: 'compass',                 // 'compass' | 'coin' | 'gem' | 'shell' | 'flame'
    customTabIconSvg: '',               // optional raw <svg>...</svg> string to override tabIcon
    toggleHotkey: 'v',                  // '' disables keyboard shortcut
    hotkeyModifiers: { alt: true, ctrl: false, shift: false },
    quickQtyButtons: [1, 2, 3, 4]       // quick multiplier pills in the Plan tab
  };

  // ╔══════════════════════════════════════════════════════════╗
  // ║  2. CONFIG — Defaults, Math, Schedule & Auto-Sync        ║
  // ╚══════════════════════════════════════════════════════════╝
  const CONFIG = {
    // Storage (bump storageKey + set migrateFromLegacy: false for a clean reset)
    storageKey: 'voyage_calc_state_v8',
    migrateFromLegacy: true,

    // Initial planner defaults (for fresh installs before saving via UI)
    defaultCoinsPerHour: 6.5,
    defaultDeadline: '2027-03-31',
    defaultSplitMode: 'wknd15',         // must match a key in splitModes below
    defaultGoalId: 'preset-p1s',
    defaultGoalQty: 1,
    defaultCustomGoalCoins: 0,
    defaultWeeklyBonusCoins: 4,         // 4 weekly quests of 1c each (adjust for circuit bonuses)
    defaultEurPerCoin: 0,               // 0 hides ~€ estimates
    defaultRoundDown: true,             // floor coins per project (Voyage rule)
    defaultAutoSync: true,
    defaultShopSavedOnly: false,

    // Goals, schedule & chart limits
    level10Coins: 650,
    circuitMinHours: 5,
    maxGoalQty: 99,
    maxScheduleWeeks: 40,
    maxScheduleDays: 400,
    activityDaysShown: 14,
    activityHighlightHours: 1,          // bars >= this use THEME.barHigh, below use THEME.barLow
    maxChartUnitLines: 5,               // dashed intermediate unit lines on projection chart
    maxChartDots: 24,                   // hide individual dots when more weeks than this

    // Optional per-weekday weights: [Sun, Mon, Tue, Wed, Thu, Fri, Sat]
    // Leave null to use splitModes dropdown; e.g. [2, 0.5, 0.5, 1.5, 0.5, 0.5, 2] overrides it
    dayWeights: null,

    // Daily Split dropdown options
    splitModes: {
      even: { label: 'Even (Mon–Sun)', wd: 1, we: 1 },
      wknd15: { label: '1.5× Weekends', wd: 1, we: 1.5 },
      wknd25: { label: '2.5× Weekends', wd: 1, we: 2.5 },
      wkndOnly: { label: 'Weekends only', wd: 0, we: 1 }
    },

    // Labels for weekly quests in the Stats tab
    weeklyQuestLabels: {
      weekly_hours: '5h Hackatime',
      weekly_devlog: 'Post a devlog',
      weekly_comments: '2 comments',
      weekly_cheer: '3 likes/follows'
    },

    // Auto-sync timers & crawler limits
    exportStaleMinutes: 10,
    shopStaleMinutes: 30,
    maxShopPages: 10,
    maxFallbackProjects: 30,
    fetchGapMs: 200,
    maxSyncLogEntries: 20,
    priceSanityMultiplier: 2.5,
    priceSanityFloor: 500,

    // Fallback shop items shown only before your first live /shop sync
    fallbackShopPresets: [
      { id: 'preset-uno', name: 'Arduino UNO R4 WiFi', coins: 46, gems: 0, approxHours: 7, isPreset: true },
      { id: 'preset-pinecil', name: 'Pinecil V2 soldering iron', coins: 65, gems: 0, approxHours: 10, isPreset: true },
      { id: 'preset-flipper', name: 'Flipper Zero', coins: 221, gems: 0, approxHours: 34, isPreset: true },
      { id: 'preset-rpi5', name: 'Raspberry Pi 5 8GB', coins: 241, gems: 0, approxHours: 37, isPreset: true },
      { id: 'preset-a1mini', name: 'Bambu Lab A1 mini', coins: 293, gems: 0, approxHours: 45, isPreset: true },
      { id: 'preset-q3s', name: 'Meta Quest 3S 128GB', coins: 455, gems: 0, approxHours: 70, isPreset: true },
      { id: 'preset-p1s', name: 'Bambu Lab P1S', coins: 520, gems: 0, approxHours: 80, isPreset: true },
      { id: 'preset-ipad', name: 'Apple iPad 11in (A16)', coins: 592, gems: 0, approxHours: 91, isPreset: true },
      { id: 'preset-switch2', name: 'Nintendo Switch 2', coins: 657, gems: 0, approxHours: 101, isPreset: true },
      { id: 'preset-deck', name: 'Steam Deck OLED 512GB', coins: 1027, gems: 0, approxHours: 158, isPreset: true },
      { id: 'preset-fw13', name: 'Framework Laptop 13 DIY', coins: 1196, gems: 0, approxHours: 184, isPreset: true }
    ]
  };

  // ╔══════════════════════════════════════════════════════════╗
  // ║  3. THEME — All Colors, Sizes, Blur, Charts & Icons      ║
  // ╚══════════════════════════════════════════════════════════╝
  const THEME = {
    // Layout, typography & motion
    panelWidth: '404px',
    panelMaxWidth: '96vw',
    tabTop: '50%',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontSize: '12px',
    radiusCard: '14px',
    radiusItem: '12px',
    radiusInput: '10px',
    radiusPill: '999px',
    blur: '14px',
    slideDuration: '0.28s',
    tabPulseEnabled: true,
    tabPulseDuration: '3.4s',
    tabPulseGlow: 'rgba(192, 132, 252, 0.45)',

    // Surfaces, background glows & borders
    bgPanel: 'rgba(20, 12, 34, 0.89)',
    bgHeader: 'rgba(16, 9, 28, 0.94)',
    bgTabs: 'rgba(13, 7, 23, 0.65)',
    bgCard: 'rgba(41, 27, 65, 0.72)',
    bgCardInner: 'rgba(21, 13, 36, 0.78)',
    bgInput: 'rgba(14, 8, 25, 0.88)',
    glowTopRight: 'rgba(192, 132, 252, 0.16)',
    glowBottomLeft: 'rgba(251, 191, 36, 0.10)',
    border: 'rgba(196, 159, 224, 0.22)',
    borderStrong: 'rgba(216, 180, 254, 0.42)',
    scrollbarThumb: 'rgba(192, 132, 252, 0.35)',

    // Text & main accents
    text: '#f6f2fb',
    textMuted: '#b9a9cb',
    accent: '#fbbf24',                  // gold
    accentText: '#fde68a',
    accent2: '#c084fc',                 // lavender
    accent2Text: '#e9d5ff',
    accent3: '#38bdf8',                 // sky

    // Edge tab, title, pills & buttons
    tabBgTop: 'rgba(84, 46, 108, 0.94)',
    tabBgBottom: 'rgba(31, 18, 49, 0.96)',
    tabHoverTop: 'rgba(109, 64, 134, 0.96)',
    tabHoverBottom: 'rgba(43, 25, 66, 0.98)',
    titleGradA: '#fde68a',
    titleGradB: '#e9d5ff',
    pillBgA: '#7c4d6f',
    pillBgB: '#5c3757',
    pillText: '#ffffff',
    btnBgA: '#f5f0fb',
    btnBgB: '#e2d4f4',
    btnText: '#1c102d',
    activePillBgA: '#fbbf24',
    activePillBgB: '#f59e0b',
    activePillText: '#1c102d',
    progressA: '#f59e0b',
    progressB: '#c084fc',
    progressC: '#38bdf8',

    // Schedule row highlights & badges
    rowGoalBg: 'rgba(251, 191, 36, 0.16)',
    rowGoalText: '#fef08a',
    rowUnitBg: 'rgba(56, 189, 248, 0.14)',
    rowUnitText: '#e0f2fe',
    rowNowBg: 'rgba(192, 132, 252, 0.15)',
    ok: '#34d399',
    okBg: 'rgba(16, 185, 129, 0.22)',
    okText: '#a7f3d0',
    warn: '#f59e0b',
    warnBg: 'rgba(245, 158, 11, 0.22)',
    warnText: '#fde68a',
    starBg: 'rgba(251, 191, 36, 0.26)',
    starText: '#fef08a',
    unitBg: 'rgba(56, 189, 248, 0.24)',
    unitText: '#bae6fd',

    // Circular SVG progress rings
    ringGoalA: '#fbbf24',
    ringGoalB: '#c084fc',
    ringLvlA: '#38bdf8',
    ringLvlB: '#c084fc',
    ringTrack: 'rgba(255, 255, 255, 0.10)',
    ringValueText: '#f6f2fb',
    ringLabelText: '#b9a9cb',

    // Coin projection curve chart
    chartLineA: '#38bdf8',
    chartLineB: '#c084fc',
    chartLineC: '#fbbf24',
    chartArea: '#c084fc',
    chartGoalLine: '#fbbf24',
    chartGoalText: '#fde68a',
    chartUnitLine: 'rgba(56, 189, 248, 0.42)',
    chartAxis: 'rgba(255, 255, 255, 0.12)',
    chartNowDot: '#38bdf8',
    chartDot: '#e9d5ff',
    chartGoalDot: '#fbbf24',
    chartGoalDotStroke: '#1c102d',

    // Activity bar chart
    barHigh: '#fbbf24',
    barLow: '#c084fc',
    barFrozen: '#64748b',

    // Inline SVG icon colors
    iconCoin: '#fbbf24',
    iconCoinRing: '#b45309',
    iconCoinDot: '#fef08a',
    iconGem: '#38bdf8',
    iconGemShine: '#bae6fd',
    iconShell: '#2dd4bf',
    iconShellLines: '#0f766e',
    iconFlame: '#fb7185',
    iconFlameCore: '#fde047'
  };

  // ╔══════════════════════════════════════════════════════════╗
  // ║  4. CUSTOM_CSS — Paste any extra CSS overrides here      ║
  // ╚══════════════════════════════════════════════════════════╝
  const CUSTOM_CSS = `
    /* Example:
    .stat-big { text-shadow: 0 0 16px rgba(251, 191, 36, 0.35); }
    .card { border-width: 1.5px; }
    */
  `;

  // ============================================================
  //  END OF SETTINGS — Core Script Logic Below
  // ============================================================
  const LEGACY_KEYS = ['voyage_calc_state_v7', 'voyage_calc_state_v6', 'voyage_calc_state_v5'];
  const EXPORT_STALE_MS = CONFIG.exportStaleMinutes * 60 * 1000;
  const SHOP_STALE_MS = CONFIG.shopStaleMinutes * 60 * 1000;
  const IS_LEFT = UI.dockSide === 'left';
  const HOTKEY_LABEL = UI.toggleHotkey
    ? [
        UI.hotkeyModifiers.ctrl ? 'Ctrl' : '',
        UI.hotkeyModifiers.alt ? 'Alt' : '',
        UI.hotkeyModifiers.shift ? 'Shift' : '',
        UI.toggleHotkey.toUpperCase()
      ].filter(Boolean).join('+')
    : '';
  const SECOND_QTY_BTN = CONFIG.quickQtyButtons.find((q) => q > 1) || 2;
  const USE_DAY_WEIGHTS = Array.isArray(CONFIG.dayWeights) && CONFIG.dayWeights.length === 7;

  const CSS_TEXT = `
    :host {
      all: initial;
      font-family: ${THEME.fontFamily};
      font-size: ${THEME.fontSize};

      --panel-width: ${THEME.panelWidth};
      --panel-max-width: ${THEME.panelMaxWidth};
      --tab-top: ${THEME.tabTop};
      --bg-panel: ${THEME.bgPanel};
      --bg-header: ${THEME.bgHeader};
      --bg-tabs: ${THEME.bgTabs};
      --bg-card: ${THEME.bgCard};
      --bg-card-inner: ${THEME.bgCardInner};
      --bg-input: ${THEME.bgInput};
      --border: ${THEME.border};
      --border-strong: ${THEME.borderStrong};
      --text: ${THEME.text};
      --text-muted: ${THEME.textMuted};
      --accent: ${THEME.accent};
      --accent-text: ${THEME.accentText};
      --accent-2: ${THEME.accent2};
      --accent-2-text: ${THEME.accent2Text};
      --accent-3: ${THEME.accent3};
      --ok: ${THEME.ok};
      --warn: ${THEME.warn};
      --radius-card: ${THEME.radiusCard};
      --radius-item: ${THEME.radiusItem};
      --radius-input: ${THEME.radiusInput};
      --radius-pill: ${THEME.radiusPill};
      --blur: ${THEME.blur};
      color: var(--text);
    }

    * { box-sizing: border-box; }
    .hidden { display: none !important; }
    .mt4 { margin-top: 4px; }
    .mt6 { margin-top: 6px; }
    .mt8 { margin-top: 8px; }
    .flex-between { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .btn-row { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
    .icon-inline { width: 13px; height: 13px; vertical-align: -2px; flex-shrink: 0; }

    .toggle-tab {
      position: fixed;
      top: var(--tab-top);
      ${IS_LEFT ? 'left: 0;' : 'right: 0;'}
      transform: translateY(-50%);
      z-index: 2147483646;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      background: linear-gradient(180deg, ${THEME.tabBgTop}, ${THEME.tabBgBottom});
      backdrop-filter: blur(var(--blur));
      -webkit-backdrop-filter: blur(var(--blur));
      color: var(--accent);
      border: 1px solid var(--border-strong);
      ${IS_LEFT ? 'border-left: none; border-radius: 0 14px 14px 0;' : 'border-right: none; border-radius: 14px 0 0 14px;'}
      padding: 13px 8px;
      cursor: pointer;
      box-shadow: ${IS_LEFT ? '4px' : '-4px'} 4px 16px rgba(0, 0, 0, 0.45);
      ${THEME.tabPulseEnabled ? `animation: vygTabPulse ${THEME.tabPulseDuration} ease-in-out infinite;` : ''}
      transition: padding 0.2s ease, color 0.2s ease, background 0.2s ease;
    }
    .toggle-tab:hover {
      ${IS_LEFT ? 'padding-left: 12px;' : 'padding-right: 12px;'}
      color: var(--accent-text);
      background: linear-gradient(180deg, ${THEME.tabHoverTop}, ${THEME.tabHoverBottom});
    }
    .tab-icon { width: 18px; height: 18px; transition: transform 0.35s ease; }
    .toggle-tab:hover .tab-icon { transform: rotate(25deg) scale(1.08); }
    .tab-label {
      writing-mode: vertical-rl;
      font-size: 10.5px;
      font-weight: 800;
      letter-spacing: 0.1em;
    }
    @keyframes vygTabPulse {
      0%, 100% { box-shadow: ${IS_LEFT ? '4px' : '-4px'} 4px 16px rgba(0, 0, 0, 0.45); }
      50% { box-shadow: ${IS_LEFT ? '7px' : '-7px'} 4px 24px ${THEME.tabPulseGlow}; }
    }

    .panel {
      position: fixed;
      top: 0;
      ${IS_LEFT ? 'left: 0; border-right: 1px solid var(--border-strong);' : 'right: 0; border-left: 1px solid var(--border-strong);'}
      width: var(--panel-width);
      max-width: var(--panel-max-width);
      height: 100vh;
      z-index: 2147483647;
      background:
        radial-gradient(circle at top ${IS_LEFT ? 'left' : 'right'}, ${THEME.glowTopRight}, transparent 46%),
        radial-gradient(circle at bottom ${IS_LEFT ? 'right' : 'left'}, ${THEME.glowBottomLeft}, transparent 40%),
        var(--bg-panel);
      backdrop-filter: blur(var(--blur));
      -webkit-backdrop-filter: blur(var(--blur));
      box-shadow: ${IS_LEFT ? '12px' : '-12px'} 0 38px rgba(0, 0, 0, 0.62);
      display: flex;
      flex-direction: column;
      transform: translateX(${IS_LEFT ? '-100%' : '100%'});
      transition: transform ${THEME.slideDuration} cubic-bezier(0.22, 1, 0.36, 1);
    }
    .panel.open { transform: translateX(0); }

    .header { padding: 12px 14px; border-bottom: 1px solid var(--border); background: var(--bg-header); }
    .brand-row { display: flex; align-items: center; gap: 7px; }
    .title {
      font-weight: 800;
      font-size: 14px;
      letter-spacing: 0.01em;
      background: linear-gradient(90deg, ${THEME.titleGradA}, ${THEME.titleGradB});
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .sub-status { font-size: 10px; color: var(--text-muted); margin-top: 2px; }

    .close-btn {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid var(--border);
      color: var(--text-muted);
      width: 26px;
      height: 26px;
      border-radius: var(--radius-pill);
      font-size: 16px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .close-btn:hover { background: rgba(255, 255, 255, 0.14); color: #fff; }

    .tabs {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      padding: 5px 8px 0;
      gap: 3px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-tabs);
    }
    .tab-btn {
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      border-radius: 8px 8px 0 0;
      color: var(--text-muted);
      padding: 8px 2px 7px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
    }
    .tab-btn:hover { color: var(--text); background: rgba(255, 255, 255, 0.05); }
    .tab-btn.active {
      color: var(--accent-text);
      border-bottom-color: var(--accent);
      background: rgba(109, 70, 98, 0.34);
    }

    .body {
      padding: 12px 13px 18px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 10px;
      scrollbar-width: thin;
      scrollbar-color: ${THEME.scrollbarThumb} transparent;
    }
    .body::-webkit-scrollbar, .log-box::-webkit-scrollbar { width: 6px; }
    .body::-webkit-scrollbar-thumb, .log-box::-webkit-scrollbar-thumb { background: ${THEME.scrollbarThumb}; border-radius: 99px; }
    .body::-webkit-scrollbar-track, .log-box::-webkit-scrollbar-track { background: transparent; }

    .card {
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius-card);
      padding: 11px 12px;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 6px 18px rgba(0, 0, 0, 0.24);
    }
    .section-pill {
      display: inline-block;
      background: linear-gradient(135deg, ${THEME.pillBgA}, ${THEME.pillBgB});
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: ${THEME.pillText};
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      padding: 3px 10px;
      border-radius: var(--radius-pill);
      margin-bottom: 7px;
    }

    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .hero-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .hero-rings { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
    .ring-svg { width: 70px; height: 70px; display: block; }
    .ring-svg-sm { width: 56px; height: 56px; display: block; }

    label { display: block; font-size: 10px; font-weight: 600; color: var(--text-muted); margin-bottom: 3px; }
    .qty-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .stepper { display: flex; align-items: center; gap: 4px; }
    .stepper label { margin-bottom: 0; margin-right: 2px; }
    .qty-input { width: 46px; text-align: center; padding: 4px; }
    .quick-qtys { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; justify-content: flex-end; }

    input, select {
      width: 100%;
      background: var(--bg-input);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: var(--radius-input);
      padding: 6px 8px;
      font-size: 12px;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    input:focus, select:focus {
      border-color: var(--accent-2);
      box-shadow: 0 0 0 2px rgba(192, 132, 252, 0.22);
    }
    input[type="checkbox"] { width: auto; margin: 0 6px 0 0; accent-color: var(--accent); }
    .inline-check { display: flex; align-items: center; font-size: 11px; color: var(--text); margin-top: 6px; cursor: pointer; }

    .btn {
      background: linear-gradient(135deg, ${THEME.btnBgA}, ${THEME.btnBgB});
      color: ${THEME.btnText};
      border: none;
      border-radius: var(--radius-pill);
      padding: 6px 12px;
      font-weight: 800;
      font-size: 11px;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      transition: transform 0.12s ease, filter 0.15s ease;
    }
    .btn:hover { filter: brightness(1.06); transform: translateY(-1px); }
    .btn:disabled { opacity: 0.6; cursor: wait; transform: none; }

    .btn-ghost {
      background: rgba(15, 9, 26, 0.72);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: var(--radius-pill);
      padding: 4px 9px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .btn-ghost:hover { background: rgba(192, 132, 252, 0.18); border-color: var(--border-strong); }
    .btn-sm { padding: 4px 8px; font-size: 10px; }
    .pill-active {
      background: linear-gradient(135deg, ${THEME.activePillBgA}, ${THEME.activePillBgB});
      color: ${THEME.activePillText};
      border-color: transparent;
      font-weight: 800;
    }

    @keyframes vygSpin { to { transform: rotate(360deg); } }
    .spinning .sync-ico { animation: vygSpin 0.85s linear infinite; }

    .stat-big { font-size: 23px; font-weight: 900; color: var(--accent); letter-spacing: -0.02em; line-height: 1.1; }
    .stat-med { font-weight: 800; font-size: 13px; color: var(--text); }
    .stat-amber { font-weight: 800; font-size: 14px; color: var(--accent); }
    .stat-sub { font-size: 11px; color: var(--text-muted); line-height: 1.35; }
    .stat-chip-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: rgba(18, 10, 32, 0.78);
      border: 1px solid var(--border);
      border-radius: var(--radius-pill);
      padding: 2px 8px;
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text);
    }
    .divider { border-top: 1px solid var(--border); margin: 8px 0; }

    progress.bar {
      appearance: none; -webkit-appearance: none;
      width: 100%; height: 8px; border: none; border-radius: var(--radius-pill);
      background: var(--bg-input); overflow: hidden; display: block; margin-top: 5px;
    }
    progress.bar::-webkit-progress-bar { background: var(--bg-input); border-radius: var(--radius-pill); }
    progress.bar::-webkit-progress-value { background: linear-gradient(90deg, ${THEME.progressA}, ${THEME.progressB}, ${THEME.progressC}); border-radius: var(--radius-pill); }
    progress.bar::-moz-progress-bar { background: linear-gradient(90deg, ${THEME.progressA}, ${THEME.progressB}, ${THEME.progressC}); border-radius: var(--radius-pill); }

    .chart-wrap { background: var(--bg-card-inner); border: 1px solid var(--border); border-radius: var(--radius-input); padding: 6px; margin-top: 6px; }
    .chart-svg { width: 100%; height: auto; display: block; }

    table.sched { width: 100%; border-collapse: collapse; font-size: 10.5px; margin-top: 4px; }
    table.sched th { text-align: left; color: var(--text-muted); border-bottom: 1px solid var(--border); padding: 5px 3px; font-weight: 700; font-size: 10px; }
    table.sched td { padding: 5px 3px; border-bottom: 1px solid rgba(255, 255, 255, 0.05); color: var(--text); vertical-align: middle; }
    table.sched tr.row-goal td { background: ${THEME.rowGoalBg}; color: ${THEME.rowGoalText}; font-weight: 700; }
    table.sched tr.row-unit td { background: ${THEME.rowUnitBg}; color: ${THEME.rowUnitText}; }
    table.sched tr.row-now td { background: ${THEME.rowNowBg}; }

    .list-item {
      background: var(--bg-card-inner);
      border: 1px solid var(--border);
      border-radius: var(--radius-item);
      padding: 9px 10px;
      margin-top: 7px;
      transition: border-color 0.15s ease;
    }
    .list-item:hover { border-color: var(--border-strong); }
    .list-title { font-weight: 700; color: var(--text); font-size: 12px; }
    .link { color: var(--accent-2-text); text-decoration: none; }
    .link:hover { color: var(--accent-text); text-decoration: underline; }
    .goal-highlight { border-color: var(--accent); box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.35), 0 4px 16px rgba(251, 191, 36, 0.12); }

    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: var(--radius-pill);
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      background: rgba(255, 255, 255, 0.10);
      color: var(--text);
    }
    .badge-ok { background: ${THEME.okBg}; color: ${THEME.okText}; }
    .badge-warn { background: ${THEME.warnBg}; color: ${THEME.warnText}; }
    .badge-star { background: ${THEME.starBg}; color: ${THEME.starText}; }
    .badge-unit { background: ${THEME.unitBg}; color: ${THEME.unitText}; }

    .quest-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      padding: 3px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      color: var(--text);
    }
    .quest-row:last-child { border-bottom: none; }
    .quest-done { color: var(--ok); font-weight: 700; }

    .log-box {
      background: var(--bg-input);
      border: 1px solid var(--border);
      border-radius: var(--radius-input);
      padding: 6px 8px;
      max-height: 150px;
      overflow-y: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: #d8c8eb;
    }
    .log-line { padding: 2px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
    .log-line:last-child { border-bottom: none; }
    .empty { color: var(--text-muted); font-size: 11px; text-align: center; padding: 14px 8px; }

    ${CUSTOM_CSS}
  `;

  // ---------- Inline SVG Icons & Graphics ----------
  const ICONS = {
    compass: (cls) => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" fill="currentColor" fill-opacity="0.3"/></svg>`,
    sync: (cls) => `<svg class="${cls} sync-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 1-15.4 6.4L3 16"/><path d="M3 12a9 9 0 0 1 15.4-6.4L21 8"/><polyline points="21 3 21 8 16 8"/><polyline points="3 21 3 16 8 16"/></svg>`,
    coin: (cls) => `<svg class="${cls}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${THEME.iconCoin}"/><circle cx="12" cy="12" r="7" fill="none" stroke="${THEME.iconCoinRing}" stroke-width="1.6"/><circle cx="12" cy="12" r="2.2" fill="${THEME.iconCoinDot}"/></svg>`,
    gem: (cls) => `<svg class="${cls}" viewBox="0 0 24 24"><polygon points="12 2 21 9 12 22 3 9" fill="${THEME.iconGem}"/><polygon points="12 2 16 9 12 22 8 9" fill="${THEME.iconGemShine}" fill-opacity="0.55"/></svg>`,
    shell: (cls) => `<svg class="${cls}" viewBox="0 0 24 24"><path d="M12 4C7 4 4 8.5 4 13c0 4 3.5 7 8 7s8-3 8-7c0-4.5-3-9-8-9z" fill="${THEME.iconShell}"/><path d="M12 6v12M8 9l4 9M16 9l-4 9" stroke="${THEME.iconShellLines}" stroke-width="1.5" fill="none"/></svg>`,
    flame: (cls) => `<svg class="${cls}" viewBox="0 0 24 24"><path d="M12 2c2 3.5 6 5.5 6 11a6 6 0 1 1-12 0c0-2.5 1.4-4.7 2.8-6 .2 1.8 1.2 2.5 1.2 2.5S11 6 12 2z" fill="${THEME.iconFlame}"/><path d="M12 11c1.3 1.7 2.7 2.7 2.7 4.7a2.7 2.7 0 0 1-5.4 0c0-1.5 1.2-2.9 2.7-4.7z" fill="${THEME.iconFlameCore}"/></svg>`
  };

  function getTabIconSvg() {
    if (UI.customTabIconSvg && UI.customTabIconSvg.trim()) return UI.customTabIconSvg.trim();
    return (ICONS[UI.tabIcon] || ICONS.compass)('tab-icon');
  }

  function makeRingSvg(pct, label, gradId, colorA, colorB, cls = 'ring-svg') {
    const r = 30;
    const c = 2 * Math.PI * r;
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    const offset = c * (1 - clamped / 100);
    return `
      <svg class="${cls}" viewBox="0 0 76 76" role="img" aria-label="${esc(label)} ${Math.round(clamped)}%">
        <defs>
          <linearGradient id="${esc(gradId)}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${colorA}"/>
            <stop offset="100%" stop-color="${colorB}"/>
          </linearGradient>
        </defs>
        <circle cx="38" cy="38" r="${r}" fill="none" stroke="${THEME.ringTrack}" stroke-width="7"/>
        <circle cx="38" cy="38" r="${r}" fill="none" stroke="url(#${esc(gradId)})" stroke-width="7"
          stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
          transform="rotate(-90 38 38)"/>
        <text x="38" y="37" text-anchor="middle" font-size="13.5" font-weight="800" fill="${THEME.ringValueText}">${Math.round(clamped)}%</text>
        <text x="38" y="50" text-anchor="middle" font-size="7.8" font-weight="700" fill="${THEME.ringLabelText}" letter-spacing="0.06em">${esc(label)}</text>
      </svg>`;
  }

  function makeProjectionChartSvg(startCoins, weeks, goalCoins, unitCoins, qty) {
    if (!weeks.length) {
      return `<div class="empty">Pick a future target date to plot your projection curve.</div>`;
    }
    const pts = [
      { label: 'Now', coins: startCoins, hitsGoal: goalCoins > 0 && startCoins >= goalCoins },
      ...weeks.map((wk) => ({ label: fmtShortDay(wk.mon), coins: wk.cumTotalCoins, hitsGoal: !!wk.hitsGoal }))
    ];

    const W = 340, H = 114, padL = 8, padR = 10, padT = 18, padB = 20;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(goalCoins || 0, ...pts.map((p) => p.coins), 10) * 1.1;

    const xFor = (i) => padL + (pts.length > 1 ? (i / (pts.length - 1)) * plotW : plotW / 2);
    const yFor = (v) => padT + plotH - (Math.max(0, v) / maxVal) * plotH;
    const yBase = padT + plotH;

    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(p.coins).toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${xFor(pts.length - 1).toFixed(1)},${yBase} L${xFor(0).toFixed(1)},${yBase} Z`;

    let unitLines = '';
    if (qty > 1 && unitCoins > 0) {
      for (let u = 1; u < qty && u <= CONFIG.maxChartUnitLines; u++) {
        const uy = yFor(u * unitCoins);
        unitLines += `<line x1="${padL}" y1="${uy.toFixed(1)}" x2="${W - padR}" y2="${uy.toFixed(1)}" stroke="${THEME.chartUnitLine}" stroke-width="1" stroke-dasharray="3 3"/>`;
      }
    }

    let goalLine = '';
    if (goalCoins > 0) {
      const gy = yFor(goalCoins);
      goalLine = `
        <line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="${THEME.chartGoalLine}" stroke-width="1.2" stroke-dasharray="4 3"/>
        <text x="${W - padR}" y="${Math.max(10, gy - 4).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="700" fill="${THEME.chartGoalText}">Goal ${goalCoins}c</text>
      `;
    }

    const goalIdx = pts.findIndex((p) => p.hitsGoal);
    const goalDot = goalIdx >= 0
      ? `<circle cx="${xFor(goalIdx).toFixed(1)}" cy="${yFor(pts[goalIdx].coins).toFixed(1)}" r="4" fill="${THEME.chartGoalDot}" stroke="${THEME.chartGoalDotStroke}" stroke-width="1.5"><title>${esc(pts[goalIdx].label)}: ${pts[goalIdx].coins}c (Goal!)</title></circle>`
      : '';

    const dots = pts.length <= CONFIG.maxChartDots
      ? pts.map((p, i) => `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.coins).toFixed(1)}" r="${i === 0 ? 3 : 2}" fill="${i === 0 ? THEME.chartNowDot : THEME.chartDot}"><title>${esc(p.label)}: ${p.coins}c</title></circle>`).join('')
      : `<circle cx="${xFor(0).toFixed(1)}" cy="${yFor(pts[0].coins).toFixed(1)}" r="3" fill="${THEME.chartNowDot}"><title>Now: ${pts[0].coins}c</title></circle>`;

    const midIdx = pts.length >= 5 ? Math.floor((pts.length - 1) / 2) : -1;
    const midLabel = midIdx > 0
      ? `<text x="${xFor(midIdx).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="8.5" fill="${THEME.textMuted}">${esc(pts[midIdx].label)}</text>`
      : '';

    return `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected coins curve">
        <defs>
          <linearGradient id="vyg-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${THEME.chartArea}" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="${THEME.chartArea}" stop-opacity="0.02"/>
          </linearGradient>
          <linearGradient id="vyg-line-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${THEME.chartLineA}"/>
            <stop offset="60%" stop-color="${THEME.chartLineB}"/>
            <stop offset="100%" stop-color="${THEME.chartLineC}"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${yBase}" x2="${W - padR}" y2="${yBase}" stroke="${THEME.chartAxis}" stroke-width="1"/>
        ${unitLines}
        ${goalLine}
        <path d="${areaD}" fill="url(#vyg-area-grad)"/>
        <path d="${lineD}" fill="none" stroke="url(#vyg-line-grad)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
        ${goalDot}
        <text x="${padL}" y="${H - 5}" text-anchor="start" font-size="8.5" fill="${THEME.textMuted}">Now (${startCoins}c)</text>
        ${midLabel}
        <text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="8.5" fill="${THEME.textMuted}">${esc(pts[pts.length - 1].label)}</text>
      </svg>`;
  }

  function makeActivityBarSvg(recent) {
    if (!recent.length) {
      return `<div class="stat-sub mt4">Activity chart loads once Data Export JSON syncs.</div>`;
    }
    const W = 340, H = 96, padX = 8, plotH = 66, baseY = 76;
    const maxSec = Math.max(3600, ...recent.map((d) => d.seconds));
    const slot = (W - padX * 2) / recent.length;
    const barW = Math.max(6, Math.min(18, slot - 4));
    const highSec = CONFIG.activityHighlightHours * 3600;

    const bars = recent.map((d, i) => {
      const h = Math.max(d.seconds > 0 ? 4 : 2, Math.round((d.seconds / maxSec) * plotH));
      const x = padX + i * slot + (slot - barW) / 2;
      const y = baseY - h;
      const fill = d.source === 'frozen' ? THEME.barFrozen : (d.seconds >= highSec ? THEME.barHigh : THEME.barLow);
      const lbl = `${d.on}: ${(d.seconds / 3600).toFixed(2)}h (${d.source})`;
      return `
        <g>
          <title>${esc(lbl)}</title>
          <rect x="${x.toFixed(1)}" y="${y}" width="${barW.toFixed(1)}" height="${h}" rx="3.5" fill="${fill}"/>
          <text x="${(x + barW / 2).toFixed(1)}" y="90" text-anchor="middle" font-size="8" fill="${THEME.textMuted}">${esc(d.on.slice(8))}</text>
        </g>`;
    }).join('');

    return `
      <div class="chart-wrap">
        <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
          <line x1="${padX}" y1="${baseY}" x2="${W - padX}" y2="${baseY}" stroke="${THEME.chartAxis}" stroke-width="1"/>
          ${bars}
        </svg>
      </div>`;
  }

  // ---------- State & Storage ----------
  const DEFAULT_STATE = {
    open: UI.startOpen,
    activeTab: UI.defaultTab,
    autoSync: CONFIG.defaultAutoSync,
    liveCoins: null,
    liveGems: null,
    liveShells: null,
    liveStreak: null,
    referrals: null,
    exportedAt: '',
    guild: '',
    streakDays: 0,
    longestStreakDays: 0,
    inActiveCircuit: false,
    lifetimeCoins: 0,
    spentCoins: 0,
    exportSpendableCoins: 0,
    exportGems: 0,
    xp: 0,
    exportShells: 0,
    coinBreakdown: { approved: 0, devlogged: 0, weekly_quest: 0, onboarding: 0, other: 0 },
    projectsSource: '',
    projects: [],
    activityDays: [],
    weeklyQuestsDone: [],
    currentWeekOf: '',
    savedShopIds: [],
    shopItems: CONFIG.fallbackShopPresets,
    selectedGoalId: CONFIG.defaultGoalId,
    goalQty: CONFIG.defaultGoalQty,
    customGoalCoins: CONFIG.defaultCustomGoalCoins,
    deadline: CONFIG.defaultDeadline,
    splitMode: CONFIG.defaultSplitMode,
    coinsPerHour: CONFIG.defaultCoinsPerHour,
    roundDown: CONFIG.defaultRoundDown,
    weeklyBonusCoins: CONFIG.defaultWeeklyBonusCoins,
    eurPerCoin: CONFIG.defaultEurPerCoin,
    shopFilter: '',
    shopSavedOnly: CONFIG.defaultShopSavedOnly,
    lastExportAttempt: 0,
    lastExportOk: 0,
    lastShopSync: 0,
    syncLog: []
  };

  let state = loadState();
  let isSyncing = false;
  let lastSyncRunMsg = '';

  function readRawStore(key) {
    try {
      if (typeof GM_getValue === 'function') {
        const saved = GM_getValue(key, null);
        if (saved && typeof saved === 'object') return saved;
      }
    } catch {}
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  function loadState() {
    const cur = readRawStore(CONFIG.storageKey);
    if (cur) return mergeState(cur);

    if (CONFIG.migrateFromLegacy) {
      for (const oldKey of LEGACY_KEYS) {
        if (oldKey === CONFIG.storageKey) continue;
        const old = readRawStore(oldKey);
        if (old) {
          return mergeState(oldKey === 'voyage_calc_state_v5'
            ? { ...old, shopItems: CONFIG.fallbackShopPresets, lastShopSync: 0, goalQty: 1 }
            : old);
        }
      }
    }
    return { ...DEFAULT_STATE };
  }

  function mergeState(saved) {
    const validSplitKeys = Object.keys(CONFIG.splitModes);
    const splitMode = CONFIG.splitModes[saved.splitMode] ? saved.splitMode : (CONFIG.splitModes[CONFIG.defaultSplitMode] ? CONFIG.defaultSplitMode : validSplitKeys[0]);
    return {
      ...DEFAULT_STATE,
      ...saved,
      splitMode,
      goalQty: Math.max(1, Math.min(CONFIG.maxGoalQty, Math.floor(Number(saved.goalQty) || 1))),
      coinBreakdown: { ...DEFAULT_STATE.coinBreakdown, ...(saved.coinBreakdown || {}) },
      projects: Array.isArray(saved.projects) ? saved.projects : [],
      activityDays: Array.isArray(saved.activityDays) ? saved.activityDays : [],
      weeklyQuestsDone: Array.isArray(saved.weeklyQuestsDone) ? saved.weeklyQuestsDone : [],
      savedShopIds: Array.isArray(saved.savedShopIds) ? saved.savedShopIds.map(String) : [],
      shopItems: Array.isArray(saved.shopItems) && saved.shopItems.length ? saved.shopItems : CONFIG.fallbackShopPresets,
      syncLog: Array.isArray(saved.syncLog) ? saved.syncLog.slice(0, CONFIG.maxSyncLogEntries) : []
    };
  }

  function saveState() {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(CONFIG.storageKey, state);
        return;
      }
    } catch {}
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(state));
    } catch {}
  }

  function addLog(msg) {
    const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    state.syncLog = [`[${t}] ${msg}`, ...state.syncLog].slice(0, CONFIG.maxSyncLogEntries);
    lastSyncRunMsg = msg;
    const statusEl = shadow?.querySelector('#syncStatusMini');
    if (statusEl) statusEl.textContent = msg;
    const logEl = shadow?.querySelector('#syncLogBox');
    if (logEl) logEl.innerHTML = state.syncLog.map((line) => `<div class="log-line">${esc(line)}</div>`).join('');
  }

  // ---------- Safe Helpers ----------
  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(href) {
    if (!href) return '';
    try {
      const u = new URL(href, location.origin);
      if (u.origin !== location.origin) return '';
      return u.pathname + u.search;
    } catch {
      return '';
    }
  }

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  function parseNum(raw) {
    if (raw == null) return null;
    let s = String(raw).replace(/[\s\u00a0\u202f]/g, '').trim();
    if (!s) return null;
    const hasComma = s.includes(','), hasDot = s.includes('.');
    if (hasComma && hasDot) {
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (hasComma) {
      s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
  }

  function parseDurationToHours(str) {
    if (!str) return null;
    const s = String(str);
    let m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hours?)\s+(\d+)\s*(?:m|min|mins|minutes?)\b/i);
    if (m) return +(parseNum(m[1]) + parseNum(m[2]) / 60).toFixed(2);
    m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hours?)\b/i);
    if (m) return +parseNum(m[1]).toFixed(2);
    m = s.match(/\b(\d+)\s*(?:m|min|mins|minutes?)\b/i);
    if (m) return +(parseNum(m[1]) / 60).toFixed(2);
    m = s.match(/\b(\d{1,3}):([0-5]\d)\b/);
    if (m) return +(parseNum(m[1]) + parseNum(m[2]) / 60).toFixed(2);
    return null;
  }

  function toLocalDateStr(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseLocalDate(str) {
    const m = String(str || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : null;
  }

  function getMondayLocal(d) {
    const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
    copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
    return copy;
  }

  function mondayKeyUTC(dateInput) {
    const d = dateInput ? new Date(dateInput) : new Date();
    const diff = (d.getUTCDay() + 6) % 7;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff)).toISOString().slice(0, 10);
  }

  function fmtShortDay(d) { return d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  function fmtHours(sec) { return ((Number(sec) || 0) / 3600).toFixed(2); }

  function cleanText(el) {
    if (!el) return '';
    const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);
    const parts = [];
    const walk = (n) => {
      if (n.nodeType === Node.TEXT_NODE) {
        if (n.textContent.trim()) parts.push(n.textContent.trim());
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE || skip.has(n.tagName) || n.id === 'voyage-calc-host') return;
      for (const c of n.childNodes) walk(c);
    };
    walk(el);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  async function fetchDoc(path) {
    const res = await fetch(path, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'text/html,application/xhtml+xml' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} (${path})`);
    if (/\/(login|sign_in)|auth\.hackclub\.com/i.test(res.url)) throw new Error('Not signed in');
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('html')) throw new Error(`Non-HTML (${ct || 'unknown'})`);
    return new DOMParser().parseFromString(await res.text(), 'text/html');
  }

  // ---------- Stage 1: Live Top-Bar Pills ----------
  function scrapeTopBar(doc = document) {
    const scopes = [...doc.querySelectorAll('header, nav')];
    if (!scopes.length) scopes.push(doc.body || doc.documentElement);

    const candidates = [];
    for (const scope of scopes) {
      if (!scope) continue;
      scope.querySelectorAll('a, div, span, li').forEach((el) => {
        if (el.closest('#voyage-calc-host')) return;
        const m = cleanText(el).match(/^(\d[\d,]*)\s*days?$/i);
        if (m && el.children.length <= 2) candidates.push({ el, streak: parseNum(m[1]) });
      });
    }
    if (!candidates.length && doc.body) {
      doc.body.querySelectorAll('a, div, span').forEach((el) => {
        if (el.closest('#voyage-calc-host')) return;
        const txt = cleanText(el);
        if (!/^(\d[\d,]*)\s*days?$/i.test(txt) || el.children.length > 2) return;
        if (doc === document && el.getBoundingClientRect().top > 180) return;
        candidates.push({ el, streak: parseNum(txt.match(/^(\d[\d,]*)/)[1]) });
      });
    }

    for (const cand of candidates) {
      let cur = cand.el;
      for (let depth = 0; depth < 3; depth++) {
        const parent = cur.parentElement;
        if (!parent || parent.tagName === 'BODY') break;
        const items = [...parent.children].filter((ch) => !ch.closest('#voyage-calc-host'));
        const nums = [];
        for (const sib of items.slice(0, items.indexOf(cur))) {
          const st = cleanText(sib);
          if (/^\d[\d,]*$/.test(st)) nums.push(parseNum(st));
        }
        if (nums.length >= 3) {
          const [coins, gems, shells] = nums.slice(-3);
          state.liveCoins = coins;
          state.liveGems = gems;
          state.liveShells = shells;
          state.liveStreak = cand.streak;
          return { coins, gems, shells, streak: cand.streak };
        }
        cur = parent;
      }
    }
    return null;
  }

  function scrapeReferrals(doc) {
    if (!doc?.body) return null;
    for (const el of doc.body.querySelectorAll('div, p, span, td, th, dt, dd, h3, h4, li')) {
      if (el.closest('#voyage-calc-host') || el.children.length > 1) continue;
      if (/^referrals$/i.test(cleanText(el))) {
        let p = el.parentElement;
        for (let i = 0; i < 2 && p; i++) {
          const m = cleanText(p).match(/(\d+)\s+(?:people|person|users?|friends?)\s+signed\s+up/i) ||
                    cleanText(p).match(/referrals?\s+(\d+)/i);
          if (m) return parseInt(m[1], 10);
          p = p.parentElement;
        }
      }
    }
    return null;
  }

  // ---------- Stage 2: Zero-Input Auto Data Export (Zero PII Stored) ----------
  function isVoyageExportObject(obj) {
    return obj && typeof obj === 'object' &&
      (Array.isArray(obj.projects) || Array.isArray(obj.coin_history)) &&
      (obj.account !== undefined || obj.hackatime_links !== undefined || obj.activity_days !== undefined);
  }

  function ingestExportJson(raw) {
    const coinHistory = Array.isArray(raw.coin_history) ? raw.coin_history : [];
    const shopOrders = Array.isArray(raw.shop_orders) ? raw.shop_orders : [];
    const shellHistory = Array.isArray(raw.shell_history) ? raw.shell_history : [];
    const rawProjects = Array.isArray(raw.projects) ? raw.projects : [];
    const devlogs = Array.isArray(raw.devlogs) ? raw.devlogs : [];
    const hackatimeLinks = Array.isArray(raw.hackatime_links) ? raw.hackatime_links : [];
    const activityDays = Array.isArray(raw.activity_days) ? raw.activity_days : [];
    const weeklyDone = Array.isArray(raw.weekly_quest_completions) ? raw.weekly_quest_completions : [];
    const savedShop = Array.isArray(raw.saved_shop_items) ? raw.saved_shop_items : [];
    const circuits = Array.isArray(raw.circuit_memberships) ? raw.circuit_memberships : [];

    const devlogToProject = new Map();
    for (const dl of devlogs) {
      if (dl && dl.id != null && dl.project_id != null) devlogToProject.set(dl.id, dl.project_id);
    }

    let lifetimeCoins = 0, earnedGems = 0, xp = 0;
    const breakdown = { approved: 0, devlogged: 0, weekly_quest: 0, onboarding: 0, other: 0 };
    const paidByProject = new Map(), devlogPaidByProject = new Map();

    for (const entry of coinHistory) {
      const c = Number(entry?.coins) || 0;
      lifetimeCoins += c;
      earnedGems += Number(entry?.gems) || 0;
      xp += Number(entry?.xp) || 0;

      const kind = String(entry?.kind || '');
      if (kind === 'approved') breakdown.approved += c;
      else if (kind === 'devlogged') breakdown.devlogged += c;
      else if (kind === 'weekly_quest') breakdown.weekly_quest += c;
      else if (kind === 'onboarding_completed' || kind === 'first_project_created') breakdown.onboarding += c;
      else breakdown.other += c;

      if (entry?.source_type === 'Project' && kind === 'approved' && entry.source_id != null) {
        paidByProject.set(entry.source_id, (paidByProject.get(entry.source_id) || 0) + c);
      }
      if (entry?.source_type === 'Devlog' && kind === 'devlogged' && entry.source_id != null) {
        const pid = devlogToProject.get(entry.source_id);
        if (pid != null) devlogPaidByProject.set(pid, (devlogPaidByProject.get(pid) || 0) + c);
      }
    }

    let spentCoins = 0, spentGems = 0;
    for (const order of shopOrders) {
      if (!order || order.rejected_at || order.refunded_at) continue;
      if (/rejected|refunded|cancelled|canceled/i.test(String(order.status || ''))) continue;
      spentCoins += Number(order.total_coins) || 0;
      spentGems += Number(order.total_gems) || 0;
    }

    let shells = 0;
    for (const sh of shellHistory) shells += Number(sh?.amount) || 0;

    const hackByProject = new Map();
    for (const hl of hackatimeLinks) {
      if (!hl || hl.project_id == null) continue;
      hackByProject.set(hl.project_id, (hackByProject.get(hl.project_id) || 0) + (Number(hl.counted_seconds) || 0));
    }

    const dlByProject = new Map();
    for (const dl of devlogs) {
      if (!dl || dl.project_id == null) continue;
      const cur = dlByProject.get(dl.project_id) || { seconds: 0, count: 0, pending: 0, approved: 0 };
      cur.seconds += Number(dl.covered_seconds) || 0;
      cur.count += 1;
      if (String(dl.status).toLowerCase() === 'approved') cur.approved += 1;
      else cur.pending += 1;
      dlByProject.set(dl.project_id, cur);
    }

    const prevInclude = new Map(state.projects.map((p) => [String(p.id), p.include]));
    const projects = rawProjects
      .filter((p) => p && !p.deleted_at)
      .map((p) => {
        const title = String(p.title || `Project ${p.id}`).trim().slice(0, 80);
        const isTutorial = /^practice project$/i.test(title) || (!p.project_type && /tutorial/i.test(String(p.description || '')));
        const ds = dlByProject.get(p.id) || { seconds: 0, count: 0, pending: 0, approved: 0 };
        const prevInc = prevInclude.get(String(p.id));
        return {
          id: p.id, title,
          status: String(p.status || 'unknown'),
          projectType: String(p.project_type || 'other'),
          isTutorial,
          hackatimeSeconds: hackByProject.get(p.id) || 0,
          devlogSeconds: ds.seconds,
          devlogCount: ds.count,
          pendingDevlogs: ds.pending,
          approvedDevlogs: ds.approved,
          paidCoins: paidByProject.get(p.id) || 0,
          devlogPaidCoins: devlogPaidByProject.get(p.id) || 0,
          include: prevInc !== undefined ? prevInc : !isTutorial
        };
      });

    const cleanActivity = activityDays
      .filter((a) => a && typeof a.on === 'string')
      .map((a) => ({ on: a.on.slice(0, 10), seconds: Number(a.seconds) || 0, source: String(a.source || 'tracked') }))
      .sort((a, b) => a.on.localeCompare(b.on));

    const refWeek = mondayKeyUTC(raw.exported_at || Date.now());
    state.exportedAt = String(raw.exported_at || new Date().toISOString());
    state.guild = String(raw.account?.guild || '');
    state.streakDays = Number(raw.account?.streak_days) || 0;
    state.longestStreakDays = Number(raw.account?.longest_streak_days) || 0;
    state.inActiveCircuit = circuits.some((c) => c && c.left_at == null);
    state.lifetimeCoins = lifetimeCoins;
    state.spentCoins = spentCoins;
    state.exportSpendableCoins = Math.max(0, lifetimeCoins - spentCoins);
    state.exportGems = Math.max(0, earnedGems - spentGems);
    state.xp = xp;
    state.exportShells = shells;
    state.coinBreakdown = breakdown;
    state.projectsSource = 'export';
    state.projects = projects;
    state.activityDays = cleanActivity;
    state.currentWeekOf = refWeek;
    state.weeklyQuestsDone = [...new Set(weeklyDone.filter((w) => w && w.week_of === refWeek && w.quest_key).map((w) => String(w.quest_key)))];
    state.savedShopIds = savedShop.map((s) => String(s.shop_item_id)).filter(Boolean);
    state.lastExportOk = Date.now();
  }

  function findDataExportControl(doc) {
    if (!doc?.body) return null;
    const isBlocked = (t) => /\b(create|disconnect|delete|destroy|revoke|logout|sign\s*out|refresh|save|remove)\b/i.test(t);
    const isExportBtn = (t) => /\b(download|export|extract)\b/i.test(t) && !isBlocked(t);

    const labels = [...doc.body.querySelectorAll('div, p, span, td, th, dt, h3, h4, label, li')]
      .filter((el) => !el.closest('#voyage-calc-host') && el.children.length <= 1)
      .filter((el) => /^data\s+export$/i.test(cleanText(el)));

    for (const lbl of labels) {
      let box = lbl.parentElement;
      for (let d = 0; d < 3 && box && box.tagName !== 'BODY'; d++) {
        const hit = [...box.querySelectorAll('a[href], button, input[type="submit"]')]
          .filter((el) => !el.closest('#voyage-calc-host'))
          .find((el) => isExportBtn(cleanText(el) || el.value || el.getAttribute('aria-label') || ''));
        if (hit) return { el: hit, form: hit.closest('form') };
        box = box.parentElement;
      }
    }

    const fallback = [...doc.body.querySelectorAll('a[href*="export"], button, input[type="submit"]')]
      .filter((el) => !el.closest('#voyage-calc-host'))
      .find((el) => {
        const txt = (cleanText(el) || el.value || '') + ' ' + (el.getAttribute('href') || '');
        return /(data[_\s-]*export|export[_\s-]*data|extract[_\s-]*data)/i.test(txt) && !isBlocked(txt);
      });
    return fallback ? { el: fallback, form: fallback.closest('form') } : null;
  }

  async function tryParseExportResponse(res) {
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const trimmed = (await res.text()).trim();
    if (!trimmed.startsWith('{')) return { ok: false, reason: `Not JSON (${res.headers.get('content-type') || 'unknown'})` };
    try {
      const json = JSON.parse(trimmed);
      return isVoyageExportObject(json) ? { ok: true, json } : { ok: false, reason: 'JSON missing Voyage export keys' };
    } catch {
      return { ok: false, reason: 'Invalid JSON body' };
    }
  }

  async function autoFetchExportJson() {
    state.lastExportAttempt = Date.now();
    let settingsDoc = location.pathname === '/settings' ? document : null;
    if (!settingsDoc) {
      for (const path of ['/settings?tab=profile', '/settings']) {
        try { settingsDoc = await fetchDoc(path); break; } catch {}
      }
    }

    if (settingsDoc) {
      const refs = scrapeReferrals(settingsDoc);
      if (refs !== null) state.referrals = refs;
      if (state.liveCoins === null) scrapeTopBar(settingsDoc);

      const ctrl = findDataExportControl(settingsDoc);
      if (ctrl) {
        const { el, form } = ctrl;
        try {
          if (el.tagName === 'A' && el.getAttribute('href')) {
            const url = safeUrl(el.getAttribute('href'));
            if (url) {
              const res = await fetch(url, { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json, */*' } });
              const parsed = await tryParseExportResponse(res);
              if (parsed.ok) {
                ingestExportJson(parsed.json);
                addLog(`Auto-export OK via ${url.split('?')[0]} (${state.projects.length} projects)`);
                return true;
              }
              addLog(`Export link ${url.split('?')[0]} failed: ${parsed.reason}`);
            }
          } else if (form) {
            const action = safeUrl(form.getAttribute('action') || '/settings');
            const method = (form.querySelector('input[name="_method"]')?.value || form.getAttribute('method') || 'GET').toUpperCase();
            if (action) {
              const params = new URLSearchParams();
              form.querySelectorAll('input[name]').forEach((inp) => {
                if (inp.type === 'file') return;
                if ((inp.type === 'checkbox' || inp.type === 'radio') && !inp.checked) return;
                if (inp.name) params.append(inp.name, inp.value || '');
              });
              const csrf = params.get('authenticity_token') ||
                settingsDoc.querySelector('meta[name="csrf-token"]')?.content ||
                document.querySelector('meta[name="csrf-token"]')?.content || '';

              const fetchOpts = {
                method,
                credentials: 'same-origin',
                headers: { Accept: 'application/json, */*', ...(csrf && method !== 'GET' ? { 'X-CSRF-Token': csrf } : {}) }
              };
              let targetUrl = action;
              if (method === 'GET') {
                const qs = params.toString();
                if (qs) targetUrl += (targetUrl.includes('?') ? '&' : '?') + qs;
              } else {
                fetchOpts.headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
                fetchOpts.body = params.toString();
              }
              const res = await fetch(targetUrl, fetchOpts);
              const parsed = await tryParseExportResponse(res);
              if (parsed.ok) {
                ingestExportJson(parsed.json);
                addLog(`Auto-export OK via ${method} ${action.split('?')[0]} (${state.projects.length} projects)`);
                return true;
              }
              addLog(`Export form ${method} ${action.split('?')[0]} failed: ${parsed.reason}`);
            }
          } else {
            addLog('Found Data export button,
