import {
  DEFAULT_CONFIG,
  kgToLb,
  lbToKg,
  formatTemp,
  formatWeight,
  formatButter,
  generatePlan,
  formatRelativeOffset,
  formatClockTime,
  formatDayHeading,
  addMinutes,
  getDayKey,
  buildICalendar,
  buildGoogleCalendarUrl,
} from './culinary.js?v=4';

const STORAGE_KEY = 'turkeytime_config_v1';
const CHECKS_KEY = 'turkeytime_checks_v1';
const SHOP_CHECKS_KEY = 'turkeytime_shop_v1';
const SIDEBAR_KEY = 'turkeytime_sidebar_collapsed_v1';

// Deep clone helper
function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function mergeDeep(target, source) {
  const out = clone(target);
  if (!source || typeof source !== 'object') return out;
  for (const key of Object.keys(source)) {
    if (
      source[key] &&
      typeof source[key] === 'object' &&
      !Array.isArray(source[key]) &&
      out[key] &&
      typeof out[key] === 'object'
    ) {
      out[key] = mergeDeep(out[key], source[key]);
    } else {
      out[key] = source[key];
    }
  }
  return out;
}

// ============================================================================
// STATE MANAGEMENT
// ============================================================================
let config = loadInitialConfig();
let completedIds = loadCompletedIds();
let shopCheckedIds = loadShopCheckedIds();
let sidebarCollapsed = loadSidebarCollapsed();
let activeTab = 'timetable';
let activeFilter = 'all';
let hideCompleted = false;
let hideShopChecked = false;

function loadInitialConfig() {
  // Check URL hash first for shared plans
  try {
    if (window.location.hash && window.location.hash.startsWith('#plan=')) {
      const encoded = window.location.hash.slice(6);
      const json = decodeURIComponent(escape(atob(encoded)));
      const parsed = JSON.parse(json);
      return mergeDeep(DEFAULT_CONFIG, parsed);
    }
  } catch {
    // Ignore malformed hash
  }

  // Fallback to localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return mergeDeep(DEFAULT_CONFIG, JSON.parse(raw));
    }
  } catch {
    // Ignore storage errors
  }

  return clone(DEFAULT_CONFIG);
}

function saveConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCompletedIds() {
  try {
    const raw = localStorage.getItem(CHECKS_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveCompletedIds() {
  try {
    localStorage.setItem(CHECKS_KEY, JSON.stringify(Array.from(completedIds)));
  } catch {
    // Ignore
  }
}

function loadShopCheckedIds() {
  try {
    const raw = localStorage.getItem(SHOP_CHECKS_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveShopCheckedIds() {
  try {
    localStorage.setItem(SHOP_CHECKS_KEY, JSON.stringify(Array.from(shopCheckedIds)));
  } catch {
    // Ignore
  }
}

function loadSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

function saveSidebarCollapsed() {
  try {
    localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? '1' : '0');
  } catch {
    // Ignore
  }
}

function syncTopbarHeight() {
  const topbar = $('.topbar');
  if (!topbar) return;
  // Floor (never ceil) so sticky elements below tuck cleanly under the topbar with zero 1px Retina gap
  const h = Math.floor(topbar.getBoundingClientRect().height);
  if (h > 0) {
    document.documentElement.style.setProperty('--topbar-h', `${h}px`);
  }
}

function syncTabsCompact() {
  const toolbar = $('#scheduleToolbar');
  const tabs = $('#scheduleTabs');
  const progress = $('#progressWrap');
  if (!toolbar || !tabs) return;

  // Measure natural single-line width with labels visible
  toolbar.classList.remove('tabs-icon-only');
  const style = getComputedStyle(toolbar);
  const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const availWidth = toolbar.clientWidth - padX;
  const progressWidth = progress ? progress.offsetWidth + 14 : 0;
  const neededWidth = tabs.scrollWidth + progressWidth;

  if (availWidth > 0 && neededWidth > availWidth + 1) {
    toolbar.classList.add('tabs-icon-only');
  }
}

function syncSidebarState() {
  const workspace = $('#workspace');
  const btn = $('#btnCloseSidebar');
  if (workspace) workspace.classList.toggle('sidebar-collapsed', sidebarCollapsed);
  if (btn) {
    btn.setAttribute('aria-expanded', String(!sidebarCollapsed));
    const label = sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar';
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
}

function updateRailIndicators() {
  const railTurkey = $('#railTurkey');
  const railHam = $('#railHam');
  const railSidesCount = $('#railSidesCount');
  if (railTurkey) {
    railTurkey.classList.toggle('rail-off', !config.turkey.enabled);
    railTurkey.title = config.turkey.enabled
      ? `The Turkey (${formatWeight(config.turkey.weightKg, config.weightUnit)}) — click to expand`
      : 'The Turkey (off) — click to expand';
  }
  if (railHam) {
    railHam.classList.toggle('rail-off', !config.ham.enabled);
    railHam.title = config.ham.enabled
      ? `The Ham (${formatWeight(config.ham.weightKg, config.weightUnit)}) — click to expand`
      : 'The Ham (off) — click to expand';
  }
  if (railSidesCount) {
    const s = config.sides;
    const enabledCount =
      [
        s.stuffing.enabled,
        s.mashedPotatoes.enabled,
        s.greenBeans.enabled,
        s.brusselsSprouts.enabled,
        s.gravy.enabled,
        s.cranberrySauce.enabled,
        s.dinnerRolls.enabled,
      ].filter(Boolean).length + (config.customSides?.length || 0);
    railSidesCount.textContent = String(enabledCount);
  }
}

// ============================================================================
// DOM HELPERS
// ============================================================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDuration(mins) {
  if (mins >= 24 * 60) {
    const days = (mins / (24 * 60)).toFixed(1).replace(/\.0$/, '');
    return `${days}d`;
  }
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  return `${mins}m`;
}

let toastTimer = null;
function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ============================================================================
// SYNC FORM INPUTS FROM CONFIG
// ============================================================================
function setInputIfNotFocused(el, value) {
  if (el && document.activeElement !== el) {
    el.value = value;
  }
}

function syncInputsFromConfig() {
  setInputIfNotFocused($('#dinnerDateTime'), config.dinnerDateTime);
  setInputIfNotFocused($('#guests'), config.guests);
  $('#guestsDec').disabled = config.guests <= 2;
  $('#guestsInc').disabled = config.guests >= 40;
  $('#ovens').value = String(config.ovens);
  $('#butterLevel').value = config.butterLevel;

  // Unit segmented buttons
  $$('[data-weight-unit]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.weightUnit === config.weightUnit);
  });
  $$('[data-temp-unit]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tempUnit === config.tempUnit);
  });
  $$('[data-unit-label="weight"]').forEach((el) => {
    el.textContent = config.weightUnit;
  });
  $$('[data-temp]').forEach((el) => {
    const f = Number(el.dataset.temp);
    el.textContent = formatTemp(f, config.tempUnit);
  });

  // Turkey
  $('#turkeyEnabled').checked = config.turkey.enabled;
  $('#cardTurkey').classList.toggle('disabled-card', !config.turkey.enabled);
  const tDisplay =
    config.weightUnit === 'lb'
      ? Number(kgToLb(config.turkey.weightKg).toFixed(1))
      : Number(Number(config.turkey.weightKg).toFixed(2));
  const tRange = $('#turkeyWeightRange');
  const tInput = $('#turkeyWeight');
  if (config.weightUnit === 'lb') {
    tRange.min = '6';
    tRange.max = '28';
    tRange.step = '0.5';
    tInput.min = '4';
    tInput.max = '30';
    tInput.step = '0.5';
  } else {
    tRange.min = '3';
    tRange.max = '12.5';
    tRange.step = '0.25';
    tInput.min = '2';
    tInput.max = '14';
    tInput.step = '0.1';
  }
  tRange.value = tDisplay;
  setInputIfNotFocused(tInput, tDisplay);
  $('#turkeyWeightAlt').textContent =
    config.weightUnit === 'kg'
      ? `≈ ${kgToLb(config.turkey.weightKg).toFixed(1)} lb`
      : `≈ ${Number(config.turkey.weightKg).toFixed(2)} kg`;
  $('#turkeyState').value = config.turkey.frozen ? 'frozen' : 'fresh';
  $('#turkeyBrine').value = config.turkey.brine;
  $('#turkeyHighHeat').checked = config.turkey.highHeatStart;

  // Ham
  $('#hamEnabled').checked = config.ham.enabled;
  $('#cardHam').classList.toggle('disabled-card', !config.ham.enabled);
  const hDisplay =
    config.weightUnit === 'lb'
      ? Number(kgToLb(config.ham.weightKg).toFixed(1))
      : Number(Number(config.ham.weightKg).toFixed(2));
  const hRange = $('#hamWeightRange');
  const hInput = $('#hamWeight');
  if (config.weightUnit === 'lb') {
    hRange.min = '3';
    hRange.max = '18';
    hRange.step = '0.5';
    hInput.min = '2';
    hInput.max = '22';
    hInput.step = '0.5';
  } else {
    hRange.min = '1.5';
    hRange.max = '8';
    hRange.step = '0.25';
    hInput.min = '1';
    hInput.max = '10';
    hInput.step = '0.1';
  }
  hRange.value = hDisplay;
  setInputIfNotFocused(hInput, hDisplay);
  $('#hamWeightAlt').textContent =
    config.weightUnit === 'kg'
      ? `≈ ${kgToLb(config.ham.weightKg).toFixed(1)} lb`
      : `≈ ${Number(config.ham.weightKg).toFixed(2)} kg`;
  $('#hamType').value = config.ham.type;
  $('#hamMethod').value = config.ham.method || 'oven';
  $('#hamGlaze').value = config.ham.glaze;

  // Sides
  const s = config.sides;
  $('#sideStuffing').checked = s.stuffing.enabled;
  $('#sideItemStuffing').classList.toggle('side-off', !s.stuffing.enabled);
  setInputIfNotFocused($('#stuffingBoxes'), s.stuffing.boxes);
  $('#stuffingBoxesDec').disabled = s.stuffing.boxes <= 1;
  $('#stuffingBoxesInc').disabled = s.stuffing.boxes >= 10;
  $('#stuffingFinish').value = s.stuffing.finish;
  $('#stuffingAromatics').checked = s.stuffing.aromaticsUpgrade;
  $('#stuffingMakeAhead').checked = s.stuffing.makeAhead;
  $('#stuffingMakeAhead').disabled = !s.stuffing.aromaticsUpgrade;

  $('#sidePotatoes').checked = s.mashedPotatoes.enabled;
  $('#sideItemPotatoes').classList.toggle('side-off', !s.mashedPotatoes.enabled);
  $('#potatoesMakeAhead').checked = s.mashedPotatoes.makeAhead;
  $('#potatoesReheat').value = s.mashedPotatoes.reheatMethod;
  $('#potatoesReheatWrap').style.display = s.mashedPotatoes.makeAhead ? 'inline-flex' : 'none';

  $('#sideGreenBeans').checked = s.greenBeans.enabled;
  $('#sideItemGreenBeans').classList.toggle('side-off', !s.greenBeans.enabled);
  $('#greenBeansStyle').value = s.greenBeans.style;
  $('#greenBeansMakeAhead').checked = s.greenBeans.makeAhead;

  $('#sideBrussels').checked = s.brusselsSprouts.enabled;
  $('#sideItemBrussels').classList.toggle('side-off', !s.brusselsSprouts.enabled);
  $('#brusselsStyle').value = s.brusselsSprouts.style;
  $('#brusselsMakeAhead').checked = s.brusselsSprouts.makeAhead;

  $('#sideGravy').checked = s.gravy.enabled;
  $('#sideItemGravy').classList.toggle('side-off', !s.gravy.enabled);
  $('#gravyMakeAhead').checked = s.gravy.makeAhead;
  $('#gravyAheadWrap').style.display = s.gravy.enabled ? 'inline-flex' : 'none';

  $('#sideCranberry').checked = s.cranberrySauce.enabled;
  $('#sideItemCranberry').classList.toggle('side-off', !s.cranberrySauce.enabled);
  $('#cranberryMakeAhead').checked = s.cranberrySauce.makeAhead;
  $('#cranberryAheadWrap').style.display = s.cranberrySauce.enabled ? 'inline-flex' : 'none';

  $('#sideRolls').checked = s.dinnerRolls.enabled;

  renderCustomSidesList();
}

function renderCustomSidesList() {
  const container = $('#customSidesList');
  if (!config.customSides || config.customSides.length === 0) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = config.customSides
    .map(
      (side) => `
      <div class="custom-side-row">
        <div>
          <strong>${esc(side.name)}</strong>
          <div class="custom-side-meta">
            ${side.makeAhead ? 'Prep day before' : `Prep ${side.prepMin}m`} ·
            ${side.method === 'nocook' ? 'No cook' : `${side.method === 'oven' ? 'Oven' : 'Stovetop'} ${side.cookMin}m`}
          </div>
        </div>
        <button type="button" class="icon-remove" data-remove-custom="${esc(side.id)}" title="Remove custom side">&times;</button>
      </div>
    `
    )
    .join('');
}

// ============================================================================
// RENDER SCHEDULE VIEWS
// ============================================================================
let lastPlan = null;

function renderAll() {
  const plan = generatePlan(config);
  lastPlan = plan;

  renderMiniSummaries(plan);
  updateRailIndicators();
  renderKPIs(plan);
  renderPrintHeader(plan);
  renderProgress(plan);
  renderTimetable(plan);
  renderVisualGantt(plan);
  renderPrepSheet(plan);
  renderShoppingList(plan);
  syncTabsCompact();
}

function renderMiniSummaries(plan) {
  const tEl = $('#turkeySummary');
  if (config.turkey.enabled && plan.turkeyTimings) {
    const tt = plan.turkeyTimings;
    const pills = [];
    if (tt.thawHours > 0) {
      pills.push(`<span class="mini-stat mini-stat-brine">Thaw: ${(tt.thawHours / 24).toFixed(1).replace(/\.0$/, '')}d</span>`);
    }
    if (config.turkey.brine !== 'none') {
      pills.push(`<span class="mini-stat mini-stat-brine">${config.turkey.brine === 'wet' ? 'Wet' : 'Dry'} Brine: ${tt.brineHours}h</span>`);
    }
    pills.push(`<span class="mini-stat">Roast: ${formatDuration(tt.roastMinutes)}</span>`);
    pills.push(`<span class="mini-stat">Rest: ${tt.restMinutes}m</span>`);
    tEl.innerHTML = pills.join('');
  } else {
    tEl.innerHTML = '';
  }

  const hEl = $('#hamSummary');
  if (config.ham.enabled && plan.hamTimings) {
    const ht = plan.hamTimings;
    if (ht.method === 'slowcooker') {
      hEl.innerHTML = `
        <span class="mini-stat mini-stat-slow">Slow Cooker (LOW): ${formatDuration(ht.cookMinutes)}</span>
        <span class="mini-stat mini-stat-slow">Oven-Free</span>
        <span class="mini-stat">Target: ${formatTemp(ht.targetTempF, config.tempUnit)}</span>
      `;
    } else {
      hEl.innerHTML = `
        <span class="mini-stat">Bake Covered: ${formatDuration(ht.coveredMinutes)}</span>
        <span class="mini-stat">Glaze: ${ht.glazeMinutes}m</span>
        <span class="mini-stat">Target: ${formatTemp(ht.targetTempF, config.tempUnit)}</span>
      `;
    }
  } else {
    hEl.innerHTML = '';
  }
}

function renderKPIs(plan) {
  const earliest = plan.stats.earliestTask;
  const earliestDateStr = earliest
    ? earliest.startTime.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
    : '—';
  const earliestTimeStr = earliest ? formatClockTime(earliest.startTime) : '';

  const turkeyRoast = plan.tasks.find((t) => t.id === 'turkey-roast');
  const hamBake = plan.tasks.find((t) => t.id === 'ham-bake-covered');
  const hamSlow = plan.tasks.find((t) => t.id === 'ham-slowcook');
  let mainOvenLabel = 'First Oven Start';
  let mainOvenValue = 'No oven mains';
  let mainOvenSub = 'Stovetop & prep menu';

  if (turkeyRoast) {
    mainOvenLabel = 'Turkey In Oven';
    mainOvenValue = formatClockTime(turkeyRoast.startTime);
    mainOvenSub = `Roast ${formatDuration(turkeyRoast.durationMin)} · Out at ${formatClockTime(turkeyRoast.endTime)}`;
  } else if (hamBake) {
    mainOvenLabel = 'Ham In Oven';
    mainOvenValue = formatClockTime(hamBake.startTime);
    mainOvenSub = `Warm & glaze ${formatDuration(plan.hamTimings.cookMinutes)}`;
  } else if (hamSlow) {
    mainOvenLabel = 'Ham Slow Cooker';
    mainOvenValue = formatClockTime(hamSlow.startTime);
    mainOvenSub = `Cook on LOW ${formatDuration(plan.hamTimings.cookMinutes)}`;
  }

  const savedMin = plan.stats.makeAheadActiveMinutes;
  const feastActiveMin = plan.stats.feastDayActiveMinutes;

  const q = plan.quantities;

  $('#kpiGrid').innerHTML = `
    <div class="kpi-card">
      <span class="kpi-label">First Action</span>
      <span class="kpi-value">${esc(earliestDateStr)}</span>
      <span class="kpi-sub">${esc(earliestTimeStr)} · ${esc(earliest ? earliest.title.split('(')[0].trim() : '')}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">${esc(mainOvenLabel)}</span>
      <span class="kpi-value">${esc(mainOvenValue)}</span>
      <span class="kpi-sub">${esc(mainOvenSub)}</span>
    </div>
    <div class="kpi-card kpi-sage">
      <span class="kpi-label">Make-Ahead Saved</span>
      <span class="kpi-value">${formatDuration(savedMin)}</span>
      <span class="kpi-sub">${plan.stats.makeAheadCount} early tasks · Only ~${formatDuration(feastActiveMin)} hands-on feast day</span>
    </div>
    <div class="kpi-card kpi-butter">
      <span class="kpi-label">Butter Tally</span>
      <span class="kpi-value">${q.totalButterSticks} sticks <span class="nowrap">(${q.totalButterGrams}&nbsp;g)</span></span>
      <span class="kpi-sub">≈ ${q.totalButterPounds} lb total · Don't hold back!</span>
    </div>
  `;
}

function renderPrintHeader(plan) {
  const dStr = plan.dinnerTime.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const tStr = formatClockTime(plan.dinnerTime);
  const parts = [];
  if (config.turkey.enabled) {
    parts.push(
      `Turkey: ${formatWeight(config.turkey.weightKg, config.weightUnit)} (${config.turkey.frozen ? 'Frozen' : 'Fresh'}, ${config.turkey.brine === 'none' ? 'No Brine' : config.turkey.brine + ' brine'})`
    );
  }
  if (config.ham.enabled) {
    parts.push(
      `Ham: ${formatWeight(config.ham.weightKg, config.weightUnit)} (${config.ham.method === 'slowcooker' ? 'Slow Cooker' : 'Oven'})`
    );
  }
  parts.push(`${config.guests} guests`);
  parts.push(`${config.ovens} oven${config.ovens > 1 ? 's' : ''}`);
  parts.push(`Total Butter: ${plan.quantities.totalButterGrams}g (${plan.quantities.totalButterSticks} sticks)`);

  $('#printHeader').innerHTML = `
    <h1>TurkeyTime Feast Schedule — Dinner ${esc(dStr)} at ${esc(tStr)}</h1>
    <p>${esc(parts.join('  •  '))}</p>
  `;
}

function renderProgress(plan) {
  const validIds = new Set(plan.tasks.map((t) => t.id));
  let done = 0;
  for (const id of completedIds) {
    if (validIds.has(id)) done++;
  }
  const total = plan.tasks.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  $('#progressLabel').textContent = `${done} / ${total} done`;
  $('#progressFill').style.width = `${pct}%`;
  $('#btnClearChecks').hidden = done === 0;
}

const CATEGORY_LABELS = {
  turkey: 'Turkey',
  ham: 'Ham',
  potatoes: 'Potatoes',
  stuffing: 'Stuffing',
  veg: 'Greens',
  gravy: 'Gravy',
  sides: 'Sides',
  kitchen: 'Kitchen',
};

const STATION_LABELS = {
  fridge: 'Fridge',
  counter: 'Prep',
  oven: 'Oven',
  slowcooker: 'Slow Cooker',
  stovetop: 'Stovetop',
  rest: 'Resting',
  table: 'Table',
};

function matchesFilter(task) {
  if (hideCompleted && completedIds.has(task.id)) return false;
  switch (activeFilter) {
    case 'make-ahead':
      return task.dayDiff < 0;
    case 'feast-day':
      return task.dayDiff === 0;
    case 'turkey':
      return task.category === 'turkey';
    case 'ham':
      return task.category === 'ham';
    case 'sides':
      return ['potatoes', 'stuffing', 'veg', 'gravy', 'sides'].includes(task.category);
    default:
      return true;
  }
}

function renderTimetable(plan) {
  const container = $('#timetableContainer');

  const filteredDays = plan.days
    .map((day) => ({
      ...day,
      tasks: day.tasks.filter(matchesFilter),
    }))
    .filter((day) => day.tasks.length > 0);

  if (filteredDays.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>No tasks match the current filter. Try switching to <strong>All Steps</strong> or enabling courses on the left.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filteredDays
    .map((day) => {
      const heading = formatDayHeading(day.date, day.dayDiff);
      const dayClass =
        day.dayDiff === 0 ? 'day-feast' : day.dayDiff === -1 ? 'day-before' : '';

      const rowsHtml = day.tasks
        .map((task) => {
          const isDone = completedIds.has(task.id);
          const isServe = task.id === 'dinner-serve';
          const stationPill =
            task.station === 'oven'
              ? `<span class="pill pill-oven">Oven${config.ovens > 1 ? ` ${task.ovenIndex}` : ''} · ${formatTemp(task.ovenTempF || 350, config.tempUnit)}</span>`
              : task.station === 'slowcooker'
              ? `<span class="pill pill-slow">Slow Cooker · LOW</span>`
              : `<span class="pill pill-station">${STATION_LABELS[task.station] || task.station}</span>`;

          const aheadBadge =
            task.dayDiff < 0
              ? `<span class="pill pill-sage">Make Ahead</span>`
              : '';

          const hasIngredients = Array.isArray(task.ingredients) && task.ingredients.length > 0;
          const hasSteps = Array.isArray(task.steps) && task.steps.length > 0;

          let bodyHtml = '';
          if (hasIngredients || hasSteps) {
            bodyHtml = `
              <div class="task-recipe">
                ${
                  hasIngredients
                    ? `
                  <div class="task-recipe-section">
                    <span class="recipe-subhead">Ingredients</span>
                    <ul class="task-ingredients">
                      ${task.ingredients.map((item) => `<li>${esc(item)}</li>`).join('')}
                    </ul>
                  </div>
                `
                    : ''
                }
                ${
                  hasSteps
                    ? `
                  <div class="task-recipe-section">
                    ${hasIngredients ? '<span class="recipe-subhead">Steps</span>' : ''}
                    <ol class="task-steps">
                      ${task.steps.map((step) => `<li>${esc(step)}</li>`).join('')}
                    </ol>
                  </div>
                `
                    : ''
                }
              </div>
            `;
          } else {
            bodyHtml = `<p class="task-details">${esc(task.details)}</p>`;
          }

          return `
            <div class="task-row ${isDone ? 'task-done' : ''} ${isServe ? 'task-serve' : ''}">
              <div class="task-check">
                <input type="checkbox" data-task-check="${esc(task.id)}" ${isDone ? 'checked' : ''} aria-label="Mark ${esc(task.title)} done" />
              </div>
              <div class="task-time-col">
                <span class="task-clock">${esc(formatClockTime(task.startTime))}</span>
                <span class="task-offset">${esc(formatRelativeOffset(task.startOffsetMin))}</span>
                ${task.durationMin > 0 && !isServe ? `<span class="task-duration">Duration: ${formatDuration(task.durationMin)}</span>` : ''}
              </div>
              <div class="task-main">
                <div class="task-top-line">
                  <span class="task-title">${esc(task.title)}</span>
                  <span class="pill pill-cat-${esc(task.category)}">${CATEGORY_LABELS[task.category] || task.category}</span>
                  ${stationPill}
                  ${aheadBadge}
                </div>
                ${bodyHtml}
                ${task.tip ? `<div class="task-tip"><strong>Chef tip:</strong> ${esc(task.tip)}</div>` : ''}
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <section class="day-group ${dayClass}">
          <div class="day-header">
            <h3 class="day-title">${esc(heading.title)}</h3>
            <span class="day-badge">${esc(heading.badge)}</span>
          </div>
          <div class="task-list">${rowsHtml}</div>
        </section>
      `;
    })
    .join('');
}

// ============================================================================
// VISUAL FEAST DAY GANTT CHART
// ============================================================================
// Concise readable labels for the Feast Day visual Gantt bars
const SHORT_GANTT_LABELS = {
  'turkey-temper': 'Temper Turkey & Butter',
  'turkey-butter-truss': 'Herb Butter Bird',
  'turkey-roast': 'Roast Turkey',
  'turkey-rest': 'Rest Turkey (Foil)',
  'turkey-carve': 'Carve Turkey',
  'ham-prep': 'Prep Ham',
  'ham-bake-covered': 'Bake Ham Covered',
  'ham-slowcook': 'Slow-Cook Ham (LOW)',
  'ham-glaze-roast': 'Glaze Ham',
  'ham-rest-slice': 'Rest & Slice Ham',
  'potatoes-temper': 'Temper Garlic Mash',
  'potatoes-reheat': 'Reheat Garlic Mash',
  'potatoes-peel': 'Cube Potatoes & Garlic',
  'potatoes-cook-day-of': 'Skin-On Garlic Mash',
  'stuffing-stovetop': 'Make Stuffing',
  'stuffing-bake-crisp': 'Crisp Stuffing',
  'greenbeans-cook': 'Green Beans',
  'brussels-roast': 'Brussels Sprouts',
  'gravy-finish': 'Finish Gravy',
  'cranberry-serve': 'Plate Cranberry',
  'cranberry-cook': 'Cranberry Sauce',
  'rolls-warm': 'Warm Rolls',
  'oven-ramp-up': 'Oven → 400°F',
};

function getGanttLabel(task) {
  if (SHORT_GANTT_LABELS[task.id]) return SHORT_GANTT_LABELS[task.id];
  return task.title
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^(Bake \/ Reheat|Assemble Upgraded|Roast|Sauté|Warm|Prep)\s+/i, '');
}

function packIntoRows(decoratedItems) {
  const sorted = [...decoratedItems].sort((a, b) => a.visLeft - b.visLeft);
  const rows = [];
  for (const item of sorted) {
    let placed = false;
    for (const row of rows) {
      const last = row[row.length - 1];
      if (last.visRight + 1.5 <= item.visLeft) {
        row.push(item);
        placed = true;
        break;
      }
    }
    if (!placed) rows.push([item]);
  }
  return rows;
}

let ganttMeta = null;

function renderVisualGantt(plan) {
  const container = $('#ganttContainer');
  const feastTasks = plan.tasks.filter(
    (t) => t.dayDiff === 0 && t.id !== 'dinner-serve'
  );

  if (feastTasks.length === 0) {
    ganttMeta = null;
    container.innerHTML = `<div class="empty-state"><p>Enable at least one dish to see the Feast Day kitchen timeline.</p></div>`;
    return;
  }

  // Determine timeline bounds (in minutes relative to dinnerTime)
  const earliestMin = Math.min(...feastTasks.map((t) => t.startOffsetMin), -180);
  // Snap start down to the nearest hour, pad right edge by 25 min so ★ Dinner tick never clips
  const minOffset = Math.floor(earliestMin / 60) * 60;
  const maxOffset = 25;
  const span = maxOffset - minOffset;

  const pct = (offset) => Math.max(0, Math.min(100, ((offset - minOffset) / span) * 100));

  // Build hourly tick marks
  const ticks = [];
  for (let off = minOffset; off <= 0; off += 60) {
    ticks.push({
      offset: off,
      left: pct(off),
      label: formatClockTime(addMinutes(plan.dinnerTime, off)),
      isDinner: off === 0,
    });
  }
  if (!ticks.some((t) => t.isDinner)) {
    ticks.push({
      offset: 0,
      left: pct(0),
      label: formatClockTime(plan.dinnerTime),
      isDinner: true,
    });
  }

  // Organize swimlanes
  const lanes = [];
  if (config.ovens >= 2) {
    lanes.push({
      label: 'Oven 1',
      sub: 'Primary Roast',
      items: feastTasks.filter((t) => t.station === 'oven' && t.ovenIndex === 1),
    });
    lanes.push({
      label: 'Oven 2',
      sub: 'Ham & Sides',
      items: feastTasks.filter((t) => t.station === 'oven' && t.ovenIndex >= 2),
    });
  } else {
    lanes.push({
      label: 'Main Oven',
      sub: 'Roast → 400°F Finish',
      items: feastTasks.filter((t) => t.station === 'oven'),
    });
  }

  lanes.push({
    label: 'Slow Cooker',
    sub: 'LOW · Hands-Off',
    items: feastTasks.filter((t) => t.station === 'slowcooker'),
  });
  lanes.push({
    label: 'Resting Board',
    sub: 'Tented Foil',
    items: feastTasks.filter((t) => t.station === 'rest'),
  });
  lanes.push({
    label: 'Stovetop',
    sub: 'Burners & Gravy',
    items: feastTasks.filter((t) => t.station === 'stovetop'),
  });
  lanes.push({
    label: 'Counter Prep',
    sub: 'Hands-On & Carve',
    items: feastTasks.filter((t) => t.station === 'counter' || t.station === 'table'),
  });

  const nonEmptyLanes = lanes.filter((l) => l.items.length > 0);
  const dinnerLeft = pct(0);

  $('#visualSubtitle').textContent = `Feast Day (${plan.dinnerTime.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })}) from ${formatClockTime(addMinutes(plan.dinnerTime, minOffset))} until Dinner at ${formatClockTime(plan.dinnerTime)}.`;

  const axisHtml = `
    <div class="gantt-axis-row">
      <div></div>
      <div class="gantt-axis">
        ${ticks
          .map(
            (tk) =>
              `<span class="gantt-tick ${tk.isDinner ? 'gantt-tick-dinner' : ''}" style="left:${tk.left}%">${esc(tk.isDinner ? `★ ${tk.label}` : tk.label)}</span>`
          )
          .join('')}
      </div>
    </div>
  `;

  const gridlinesHtml = ticks
    .map((tk) => `<div class="gantt-gridline" style="left:${tk.left}%"></div>`)
    .join('');

  const lanesHtml = nonEmptyLanes
    .map((lane) => {
      // Pre-compute visual bounding box (bar + external pill label) so nothing ever overlaps
      const decorated = lane.items.map((task) => {
        const left = pct(task.startOffsetMin);
        const end = pct(Math.min(maxOffset, task.endOffsetMin));
        const width = Math.max(1.8, end - left);
        const shortTitle = getGanttLabel(task);
        const tempBadge = task.ovenTempF
          ? formatTemp(task.ovenTempF, config.tempUnit).split(' ')[0]
          : '';
        const extLabelText = tempBadge ? `${shortTitle} · ${tempBadge}` : shortTitle;
        const isNarrow = width < 16;
        const extSide = left > 58 ? 'ext-left' : 'ext-right';
        // Approximate pill width as % of a ~620px track
        const pillWidthPct = isNarrow ? Math.min(34, extLabelText.length * 1.18 + 3.5) : 0;
        const visLeft = isNarrow && extSide === 'ext-left' ? Math.max(0, left - pillWidthPct) : left;
        const visRight =
          isNarrow && extSide === 'ext-right' ? Math.min(100, left + width + pillWidthPct) : left + width;

        return {
          task,
          left,
          width,
          shortTitle,
          tempBadge,
          extLabelText,
          isNarrow,
          extSide,
          visLeft,
          visRight,
        };
      });

      const rows = packIntoRows(decorated);
      const rowsHtml = rows
        .map((row) => {
          const barsHtml = row
            .map(({ task, left, width, shortTitle, tempBadge, extLabelText, isNarrow, extSide }) => {
              const tooltip = `${task.title} (${formatClockTime(task.startTime)} – ${formatClockTime(task.endTime)})`;

              if (isNarrow) {
                return `
                  <div class="gantt-bar bar-narrow bar-${esc(task.category)}"
                       style="left:${left}%;width:${width}%"
                       data-start="${task.startOffsetMin}"
                       data-end="${task.endOffsetMin}"
                       data-label="${esc(shortTitle)}"
                       data-lane="${esc(lane.label)}"
                       data-category="${esc(task.category)}"
                       title="${esc(tooltip)}">
                    <span class="gantt-bar-ext-label ${extSide}">${esc(extLabelText)}</span>
                  </div>
                `;
              }

              return `
                <div class="gantt-bar bar-${esc(task.category)}"
                     style="left:${left}%;width:${width}%"
                     data-start="${task.startOffsetMin}"
                     data-end="${task.endOffsetMin}"
                     data-label="${esc(shortTitle)}"
                     data-lane="${esc(lane.label)}"
                     data-category="${esc(task.category)}"
                     title="${esc(tooltip)}">
                  <span>${esc(shortTitle)}</span>
                  ${tempBadge ? `<small>${esc(tempBadge)}</small>` : ''}
                </div>
              `;
            })
            .join('');
          return `<div class="gantt-row-inner">${barsHtml}</div>`;
        })
        .join('');

      return `
        <div class="gantt-lane">
          <div class="gantt-lane-label">
            <span>${esc(lane.label)}</span>
            <small>${esc(lane.sub)}</small>
          </div>
          <div class="gantt-track">
            ${gridlinesHtml}
            <div class="gantt-dinner-line" style="left:${dinnerLeft}%"></div>
            ${rowsHtml}
          </div>
        </div>
      `;
    })
    .join('');

  const overlayHtml = `
    <div class="gantt-crosshair-overlay" id="ganttCrosshair">
      <div class="gantt-cursor-pill" id="ganttCursorPill"></div>
      <div class="gantt-cursor-line" id="ganttCursorLine"></div>
    </div>
  `;

  ganttMeta = {
    minOffset,
    maxOffset,
    span,
    dinnerTime: plan.dinnerTime,
  };

  container.innerHTML = `<div class="gantt-grid" id="ganttGrid">${axisHtml}${lanesHtml}${overlayHtml}</div>`;
  resetGanttReadout();
}

function resetGanttReadout() {
  const readout = $('#ganttReadout');
  if (readout) {
    readout.innerHTML = `<span class="gantt-readout-hint">Hover across the timeline to inspect exact times and overlapping tasks.</span>`;
  }
}

function handleGanttPointerMove(e) {
  if (!ganttMeta) return;
  const grid = $('#ganttGrid');
  const overlay = $('#ganttCrosshair');
  const line = $('#ganttCursorLine');
  const pill = $('#ganttCursorPill');
  const readout = $('#ganttReadout');
  if (!grid || !overlay || !line || !pill) return;

  const rect = overlay.getBoundingClientRect();
  if (rect.width <= 0) return;

  // Hide crosshair if cursor is left of the track area (over lane labels)
  if (e.clientX < rect.left || e.clientX > rect.right) {
    handleGanttPointerLeave();
    return;
  }

  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const rawOffset = ganttMeta.minOffset + ratio * ganttMeta.span;
  const hoveredOffset = Math.round(rawOffset);
  const clampedPct = ratio * 100;

  grid.classList.add('is-scrubbing');
  line.style.left = `${clampedPct}%`;

  // Keep pill cleanly inside left/right bounds
  const pillPct = Math.max(5, Math.min(95, clampedPct));
  const hoveredDate = addMinutes(ganttMeta.dinnerTime, hoveredOffset);
  const clockStr = formatClockTime(hoveredDate);
  const relStr = formatRelativeOffset(hoveredOffset);

  pill.style.left = `${pillPct}%`;
  pill.textContent = clockStr;

  const activeTasks = [];
  const bars = grid.querySelectorAll('.gantt-bar');
  bars.forEach((bar) => {
    const start = Number(bar.dataset.start);
    const end = Number(bar.dataset.end);
    // Inclusive match (give 5-min tasks a tiny ±1 min feel so they are easy to hit)
    const isActive = hoveredOffset >= start && hoveredOffset <= end;
    bar.classList.toggle('bar-active', isActive);
    if (isActive) {
      activeTasks.push({
        label: bar.dataset.label,
        lane: bar.dataset.lane,
        category: bar.dataset.category,
      });
    }
  });

  if (readout) {
    const chipsHtml =
      activeTasks.length > 0
        ? activeTasks
            .map(
              (t) =>
                `<span class="gantt-readout-chip"><i class="swatch dot-${esc(t.category)}"></i>${esc(t.label)} <small>· ${esc(t.lane)}</small></span>`
            )
            .join('')
        : `<span class="gantt-readout-hint">No active tasks at this minute.</span>`;

    readout.innerHTML = `
      <span class="gantt-readout-time">${esc(clockStr)}</span>
      <span class="gantt-readout-offset">${esc(relStr)}</span>
      ${chipsHtml}
    `;
  }
}

function handleGanttPointerLeave() {
  const grid = $('#ganttGrid');
  if (grid) {
    grid.classList.remove('is-scrubbing');
    grid.querySelectorAll('.gantt-bar.bar-active').forEach((b) => b.classList.remove('bar-active'));
  }
  resetGanttReadout();
}

// ============================================================================
// RECIPES, BUTTER & PREP SHEET
// ============================================================================
function renderRecipeCard({ title, badge, badgeClass, ingredients = [], steps = [], note = '' }) {
  return `
    <article class="card prep-card">
      <div class="prep-card-head">
        <h3>${esc(title)}</h3>
        ${badge ? `<span class="pill ${esc(badgeClass || 'pill-station')}">${esc(badge)}</span>` : ''}
      </div>
      ${
        ingredients.length
          ? `
        <div class="prep-recipe-block">
          <span class="recipe-subhead">Ingredients</span>
          <ul class="prep-bullet-list">
            ${ingredients.map((i) => `<li>${esc(i)}</li>`).join('')}
          </ul>
        </div>
      `
          : ''
      }
      ${
        steps.length
          ? `
        <div class="prep-recipe-block">
          <span class="recipe-subhead">Steps</span>
          <ol class="prep-step-list">
            ${steps.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ol>
        </div>
      `
          : ''
      }
      ${note ? `<p class="prep-note">${note}</p>` : ''}
    </article>
  `;
}

function renderPrepSheet(plan) {
  const q = plan.quantities;
  const wUnit = config.weightUnit;
  const tUnit = config.tempUnit;
  const cards = [];

  // 1. Total Butter Command Card
  cards.push(`
    <article class="card prep-card butter-hero full-span">
      <div class="prep-card-head">
        <h3>Butter Master Tally ("Don't Be Afraid of Butter")</h3>
        <span class="pill pill-cat-potatoes">${esc(config.butterLevel.toUpperCase())} LEVEL</span>
      </div>
      <div class="butter-big">${q.totalButterGrams} g &nbsp;·&nbsp; Buy at least ${q.totalButterSticks} sticks (${q.totalButterPounds} lb) unsalted butter</div>
      <ul class="recipe-list">
        ${q.butterBreakdown
          .map(
            (b) => `
          <li>
            <div>
              <strong>${esc(b.dish)}</strong>
              <span class="recipe-note">${esc(b.note)}</span>
            </div>
            <span class="recipe-amt">${esc(formatButter(b.grams))}</span>
          </li>
        `
          )
          .join('')}
      </ul>
    </article>
  `);

  // 2. Turkey Herb Butter Recipe
  if (q.turkeyButter) {
    const tb = q.turkeyButter;
    cards.push(
      renderRecipeCard({
        title: 'Turkey Compound Herb Butter',
        badge: `For ${formatWeight(config.turkey.weightKg, wUnit)} bird`,
        badgeClass: 'pill-cat-turkey',
        ingredients: [
          `${formatButter(tb.butterGrams)} softened unsalted butter`,
          `${tb.sageTbsp} tbsp fresh sage, finely chopped`,
          `${tb.thymeTbsp} tbsp fresh thyme leaves`,
          `${tb.rosemaryTbsp} tbsp fresh rosemary, minced`,
          `${tb.garlicCloves} garlic cloves, minced`,
          `Zest of ${tb.lemonZest} lemon${tb.lemonZest > 1 ? 's' : ''} (save halves for cavity)`,
          `${tb.kosherSaltTsp} tsp kosher salt${tb.isBrined ? ' (reduced — bird is brined)' : ''}`,
          `${tb.blackPepperTsp} tsp cracked black pepper`,
        ],
        steps: [
          'Mash softened butter with chopped herbs, garlic, lemon zest, salt, and pepper until evenly blended.',
          'Wrap in parchment and chill overnight so flavors infuse; pull to room temp 1 hour before roasting.',
          'Push 60% directly under the breast skin and rub the rest generously over the outside skin before roasting.',
        ],
        note: '<strong>Cavity aromatics:</strong> 1 quartered yellow onion, the zested lemon halves, 1 halved garlic head, plus remaining fresh herb stems.',
      })
    );
  }

  // 3. Turkey Brine Recipe
  if (q.brineRecipe) {
    const br = q.brineRecipe;
    if (br.type === 'wet') {
      cards.push(
        renderRecipeCard({
          title: 'Classic Wet Brine Formula',
          badge: `Scaled to ${formatWeight(config.turkey.weightKg, wUnit)}`,
          badgeClass: 'pill-station',
          ingredients: [
            `${br.waterLiters} L cold water + ice (total liquid)`,
            `${br.kosherSaltGrams} g (${br.kosherSaltCups} cups) coarse kosher salt`,
            `${br.brownSugarGrams} g (${br.brownSugarCups} cups) brown sugar`,
            `${br.peppercornsTbsp} tbsp whole black peppercorns`,
            `${br.bayLeaves} bay leaves`,
            `${br.oranges} halved orange${br.oranges > 1 ? 's' : ''} & ${br.garlicHeads} smashed garlic head`,
          ],
          steps: [
            'Simmer 2 L of the water with salt, brown sugar, peppercorns, bay leaves, oranges, and garlic until dissolved.',
            `Add cold water and ice to bring total volume to ${br.waterLiters} L and chill to ≤ 4°C (40°F).`,
            `Submerge thawed turkey breast-side down for ${plan.turkeyTimings?.brineHours || 20} hours, then rinse, pat bone-dry, and air-dry uncovered overnight.`,
          ],
          note: '<strong>Food safety note:</strong> If using an "enhanced" or "self-basting" turkey (like Butterball), cut the kosher salt in half.',
        })
      );
    } else {
      cards.push(
        renderRecipeCard({
          title: 'Ultra-Crisp Dry Brine Rub',
          badge: 'No bucket required',
          badgeClass: 'pill-station',
          ingredients: [
            `${br.kosherSaltTbsp} tbsp coarse kosher salt`,
            `${br.bakingPowderTsp} tsp aluminum-free baking powder (crisps skin!)`,
            `${br.brownSugarTbsp} tbsp brown sugar`,
            `${br.blackPepperTsp} tsp freshly cracked black pepper`,
          ],
          steps: [
            'Pat thawed turkey completely dry inside and out with paper towels.',
            'Whisk salt, baking powder, brown sugar, and pepper together.',
            'Rub evenly under the breast skin, over the entire exterior, and inside the cavity.',
            'Chill uncovered on a wire rack over a sheet pan in the fridge — do not rinse before roasting.',
          ],
        })
      );
    }
  }

  // 4. Ham Glaze Recipe
  if (q.hamGlaze) {
    const hg = q.hamGlaze;
    const sweetenerLabel =
      hg.type === 'maple-dijon'
        ? `${hg.sweetenerCups} cup pure maple syrup (or half brown sugar)`
        : hg.type === 'brown-sugar'
        ? `${hg.sweetenerCups} cup dark brown sugar`
        : `${hg.sweetenerCups} cup liquid honey`;
    const liquidLabel =
      hg.type === 'brown-sugar'
        ? `${hg.ciderCups} cup pineapple juice`
        : `${hg.ciderCups} cup apple cider or orange juice`;

    const isSlowHam = config.ham.method === 'slowcooker';
    cards.push(
      renderRecipeCard({
        title: 'Glossy Butter Ham Glaze',
        badge: `${formatWeight(config.ham.weightKg, wUnit)} · ${isSlowHam ? 'Slow Cooker' : 'Oven'}`,
        badgeClass: 'pill-cat-ham',
        ingredients: [
          `${formatButter(hg.butterGrams)} unsalted butter`,
          sweetenerLabel,
          `${hg.dijonTbsp} tbsp Dijon or whole-grain mustard`,
          liquidLabel,
          '1/2 tsp warm spice (pinch clove, cinnamon & black pepper)',
        ],
        steps: isSlowHam
          ? [
              'Simmer all glaze ingredients in a saucepan for 5 min until syrupy and glossy.',
              'Place ham cut-side down in the slow cooker with 1/2 cup cider/juice, brush with half the glaze, cover, and cook on LOW until steaming hot.',
              'Brush remaining glaze over the ham for the final 30 min on LOW (or broil 5 min at the end for extra caramelized edges).',
            ]
          : [
              'Simmer all glaze ingredients in a saucepan for 5 min until syrupy and glossy.',
              `Bake ham tightly covered at ${formatTemp(325, tUnit)} until warmed through, then uncover.`,
              `Brush half the glaze over the ham, roast at ${formatTemp(400, tUnit)} for 10 min, brush with remaining glaze, and caramelize 10 min more.`,
            ],
      })
    );
  }

  // 5. Boxed Stuffing Upgrade Card
  if (config.sides.stuffing.enabled && q.stuffingQty) {
    const sq = q.stuffingQty;
    const boxLabel = `${sq.boxes} ${sq.boxes === 1 ? 'box' : 'boxes'}`;
    cards.push(
      renderRecipeCard({
        title: 'Upgraded Boxed Stuffing',
        badge: boxLabel,
        badgeClass: 'pill-cat-stuffing',
        ingredients: [
          `${boxLabel} boxed stuffing mix (e.g. Stove Top)`,
          `${sq.brothCups} cups chicken or turkey broth (replaces water 1:1)`,
          `${formatButter(sq.butterGrams)} unsalted butter`,
          ...(config.sides.stuffing.aromaticsUpgrade
            ? [`${sq.celeryCups} cup finely diced celery`, `${sq.onionCups} cup finely diced yellow onion`]
            : []),
        ],
        steps: [
          ...(config.sides.stuffing.aromaticsUpgrade
            ? ['Melt most of the butter in a wide pot and sauté celery & onion 5 min until tender.']
            : ['Combine broth and most of the butter in a wide pot.']),
          'Add broth and bring to a rolling boil; remove from heat, stir in stuffing mix, cover, and steam 5 min.',
          config.sides.stuffing.finish === 'oven'
            ? `Fluff into a buttered baking dish, dot with remaining butter, and crisp uncovered at ${formatTemp(400, tUnit)} for 15–18 min.`
            : 'Fluff gently with a fork and serve hot straight from the pot.',
        ],
      })
    );
  }

  // 6. Skin-On Garlic Mashed Potatoes Recipe Card
  if (config.sides.mashedPotatoes.enabled && q.potatoesQty) {
    const pq = q.potatoesQty;
    cards.push(
      renderRecipeCard({
        title: 'Skin-On Garlic Mashed Potatoes',
        badge: `${formatWeight(pq.weightKg, wUnit)} · Skin-On`,
        badgeClass: 'pill-cat-potatoes',
        ingredients: [
          `${formatWeight(pq.weightKg, wUnit)} Yukon Gold or red-skinned potatoes, scrubbed & cubed (skins ON)`,
          `${pq.boilGarlicCloves} whole peeled garlic cloves (boiled with potatoes)`,
          `${pq.butterGarlicCloves} garlic cloves, finely minced (for garlic butter)`,
          `${formatButter(pq.butterGrams)} unsalted butter (divided)`,
          `${pq.creamCups} cup heavy cream or whole milk`,
          `${pq.sourCreamCups} cup sour cream or cream cheese`,
          'Kosher salt, cracked black pepper & optional chopped chives',
        ],
        steps: [
          `Scrub potatoes well (no peeling!), cube evenly, and simmer with ${pq.boilGarlicCloves} whole peeled garlic cloves in heavily salted water 18–20 min until fork-tender.`,
          'Drain thoroughly and steam dry 2 min in the hot dry pot.',
          `Melt most of the butter on low heat, bloom the ${pq.butterGarlicCloves} minced garlic cloves 1 min until fragrant, then warm the cream right in the garlic butter.`,
          'Mash the skin-on potatoes and soft boiled garlic with the warm garlic butter-cream, sour cream, salt, and pepper until rich and velvety.',
          config.sides.mashedPotatoes.makeAhead
            ? `Spread in a buttered casserole, dot with extra butter, and refrigerate; reheat covered at ${formatTemp(375, tUnit)}–${formatTemp(400, tUnit)} for 35–40 min on Feast Day.`
            : 'Dot with extra butter, scatter with chives, and serve hot.',
        ],
      })
    );
  }

  // 7. Green Beans Recipe Card
  if (config.sides.greenBeans.enabled && q.greenBeansQty) {
    const gbq = q.greenBeansQty;
    const style = config.sides.greenBeans.style;
    const isAlmondine = style === 'almondine';
    const isCasserole = style === 'casserole';
    cards.push(
      renderRecipeCard({
        title: isCasserole
          ? 'Green Bean Casserole'
          : isAlmondine
          ? 'Green Beans Almondine in Butter'
          : 'Garlic Butter Green Beans',
        badge: formatWeight(gbq.weightKg, wUnit),
        badgeClass: 'pill-cat-veg',
        ingredients: [
          `${formatWeight(gbq.weightKg, wUnit)} fresh green beans, trimmed`,
          `${formatButter(gbq.butterGrams)} unsalted butter`,
          ...(isCasserole
            ? ['Creamy mushroom sauce & 1.5 cups crispy fried onions']
            : [
                `${gbq.garlicCloves} garlic cloves, thinly sliced`,
                ...(isAlmondine ? [`${gbq.almondCups} cup sliced almonds`] : []),
                'Lemon zest, flaky sea salt & black pepper',
              ]),
        ],
        steps: isCasserole
          ? [
              'Blanch trimmed green beans 3 min in boiling salted water, shock in ice water, and drain.',
              'Fold into creamy mushroom-butter sauce with half the crispy onions in a baking dish.',
              `Bake at ${formatTemp(375, tUnit)}–${formatTemp(400, tUnit)} for 22 min, top with remaining onions, and bake 5 min more.`,
            ]
          : [
              'Blanch trimmed green beans 3 min in boiling salted water, shock in ice water, and pat dry (can do the day before).',
              isAlmondine
                ? 'Melt butter in a wide skillet, toast almonds 2 min, then bloom sliced garlic 45 sec.'
                : 'Melt butter in a wide skillet and bloom sliced garlic 45 sec until fragrant.',
              'Toss green beans in the foaming butter for 5 min until glossy and hot; finish with lemon zest and flaky salt.',
            ],
      })
    );
  }

  // 8. Brussels Sprouts Recipe Card
  if (config.sides.brusselsSprouts.enabled && q.brusselsQty) {
    const bsq = q.brusselsQty;
    const isBacon = config.sides.brusselsSprouts.style === 'bacon-balsamic';
    cards.push(
      renderRecipeCard({
        title: isBacon
          ? 'Crispy Brussels Sprouts w/ Bacon & Balsamic'
          : 'Roasted Brussels Sprouts w/ Browned Butter',
        badge: formatWeight(bsq.weightKg, wUnit),
        badgeClass: 'pill-cat-veg',
        ingredients: [
          `${formatWeight(bsq.weightKg, wUnit)} Brussels sprouts, trimmed & halved`,
          `${bsq.oliveOilTbsp} tbsp olive oil + ${formatButter(bsq.butterGrams)} butter (divided)`,
          'Kosher salt & cracked black pepper',
          ...(isBacon
            ? [`${bsq.baconStrips} strips thick-cut bacon, crisped & chopped`, `${bsq.balsamicTbsp} tbsp balsamic glaze`]
            : ['Flaky sea salt & squeeze of fresh lemon']),
        ],
        steps: [
          'Toss halved sprouts with olive oil, half the butter (melted), salt, and pepper.',
          'Arrange cut-side down in a single layer on a dark sheet pan.',
          `Roast at ${formatTemp(400, tUnit)} for 25–28 min until deeply caramelized and crisp.`,
          isBacon
            ? 'Toss hot off the pan with remaining butter, crispy bacon, and balsamic glaze.'
            : 'Toss hot off the pan with remaining butter, flaky salt, and lemon juice.',
        ],
      })
    );
  }

  // 9. Pan Gravy Recipe Card
  if (config.sides.gravy.enabled && q.gravyQty) {
    const gq = q.gravyQty;
    cards.push(
      renderRecipeCard({
        title: 'Velvety Turkey Pan Gravy',
        badge: config.sides.gravy.makeAhead ? 'Make-Ahead Base' : 'Day-Of Scratch',
        badgeClass: 'pill-cat-gravy',
        ingredients: [
          'Turkey neck & giblets (or 500 g chicken wings) + onion, carrot, celery & thyme',
          `${gq.brothLiters} L chicken or turkey broth + defatted turkey pan drippings`,
          `${formatButter(gq.butterGrams)} unsalted butter (save 1 tbsp cold for finish)`,
          `${gq.flourTbsp} tbsp all-purpose flour`,
        ],
        steps: [
          'Simmer browned neck/giblets, aromatics, and broth 45 min, then strain.',
          'Melt butter, whisk in flour, and cook 2–3 min until golden; gradually whisk in strained stock and simmer 10 min.',
          'On Feast Day, whisk in defatted turkey roasting pan drippings, simmer 5–8 min, season, and mount with 1 tbsp cold butter off heat.',
        ],
      })
    );
  }

  // 10. Food Safety Temp Reference (auto full-span if even count of half-width cards so grid stays symmetrical!)
  const halfWidthCount = cards.length - 1; // excluding full-span butter card
  const tempFullSpan = halfWidthCount % 2 === 0;
  cards.push(`
    <article class="card prep-card ${tempFullSpan ? 'full-span' : ''}">
      <div class="prep-card-head">
        <h3>Target Internal Temperatures</h3>
        <span class="pill pill-sage">Thermometer Guide</span>
      </div>
      <ul class="recipe-list ${tempFullSpan ? 'recipe-list-2col' : ''}">
        <li><span>Turkey Breast (thickest part)</span><span class="recipe-amt">${formatTemp(165, tUnit)}</span></li>
        <li><span>Turkey Thigh (deepest joint, not touching bone)</span><span class="recipe-amt">${formatTemp(175, tUnit)}</span></li>
        <li><span>Pre-Cooked Ham (warmed through)</span><span class="recipe-amt">${formatTemp(140, tUnit)}</span></li>
        <li><span>Fresh Uncooked Ham</span><span class="recipe-amt">${formatTemp(145, tUnit)}</span></li>
        <li><span>Reheated Mashed Potatoes / Casseroles</span><span class="recipe-amt">${formatTemp(165, tUnit)}</span></li>
      </ul>
    </article>
  `);

  $('#prepSheetContainer').innerHTML = cards.join('');
}

// ============================================================================
// CUMULATIVE SHOPPING LIST
// ============================================================================
function renderShoppingList(plan) {
  const sl = plan.shoppingList;
  const allItems = sl.sections.flatMap((sec) => sec.items);
  const validIds = new Set(allItems.map((i) => i.id));
  let checkedCount = 0;
  for (const id of shopCheckedIds) {
    if (validIds.has(id)) checkedCount++;
  }

  $('#shopProgressLabel').textContent = `${checkedCount} / ${allItems.length} checked off`;
  $('#btnClearShopChecks').hidden = checkedCount === 0;

  const visibleSections = sl.sections
    .map((sec) => ({
      ...sec,
      items: hideShopChecked ? sec.items.filter((it) => !shopCheckedIds.has(it.id)) : sec.items,
    }))
    .filter((sec) => sec.items.length > 0);

  if (visibleSections.length === 0) {
    $('#shoppingContainer').innerHTML = `
      <div class="empty-state full-span">
        <p>${allItems.length > 0 ? 'All shopping items are checked off! Uncheck "Hide checked items" to review them.' : 'Enable dishes on the left to build your shopping list.'}</p>
      </div>
    `;
    return;
  }

  const renderSectionCard = (sec) => {
    const itemsHtml = sec.items
      .map((item) => {
        const isChecked = shopCheckedIds.has(item.id);
        const usesHtml =
          item.usedIn && item.usedIn.length > 0
            ? `<div class="shop-uses">${item.usedIn.map((u) => `<span class="shop-use-tag">${esc(u)}</span>`).join('')}</div>`
            : '';
        return `
          <label class="shop-item ${isChecked ? 'shop-done' : ''}">
            <input type="checkbox" data-shop-check="${esc(item.id)}" ${isChecked ? 'checked' : ''} />
            <div class="shop-item-body">
              <div class="shop-item-top">
                <span class="shop-item-name">${esc(item.name)}</span>
                <span class="shop-item-amt">${esc(item.amount)}</span>
              </div>
              ${item.note ? `<div class="shop-item-note">${esc(item.note)}</div>` : ''}
              ${usesHtml}
            </div>
          </label>
        `;
      })
      .join('');

    return `
      <section class="card shop-card">
        <div class="shop-card-head">
          <div>
            <h3>${esc(sec.title)}</h3>
            <p class="shop-card-sub">${esc(sec.subtitle)}</p>
          </div>
          <span class="pill pill-station">${sec.items.length}</span>
        </div>
        <div class="shop-item-list">
          ${itemsHtml}
        </div>
      </section>
    `;
  };

  // Pack sections into two tightly nested vertical columns (masonry-style, zero vertical row gaps)
  const colLeft = [];
  const colRight = [];
  let leftWeight = 0;
  let rightWeight = 0;

  for (const sec of visibleSections) {
    const weight = 1.6 + sec.items.length;
    if (leftWeight <= rightWeight) {
      colLeft.push(sec);
      leftWeight += weight;
    } else {
      colRight.push(sec);
      rightWeight += weight;
    }
  }

  $('#shoppingContainer').innerHTML = `
    <div class="shop-col">${colLeft.map(renderSectionCard).join('')}</div>
    <div class="shop-col">${colRight.map(renderSectionCard).join('')}</div>
  `;
}

function buildMarkdownShoppingList(plan) {
  const lines = [];
  const dStr = plan.dinnerTime.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  lines.push(`# TurkeyTime Shopping List — ${dStr} (${config.guests} guests)`);
  lines.push('');
  for (const sec of plan.shoppingList.sections) {
    lines.push(`## ${sec.title}`);
    for (const item of sec.items) {
      const box = shopCheckedIds.has(item.id) ? '[x]' : '[ ]';
      const uses = item.usedIn?.length ? ` *(${item.usedIn.join(', ')})*` : '';
      lines.push(`- ${box} **${item.name}** — ${item.amount}${uses}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

// ============================================================================
// EXPORT
// ============================================================================
function buildMarkdownChecklist(plan) {
  const lines = [];
  const dStr = plan.dinnerTime.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  lines.push(`# TurkeyTime Dinner Schedule — ${dStr} at ${formatClockTime(plan.dinnerTime)}`);
  lines.push(`**Total Butter Needed:** ${plan.quantities.totalButterGrams}g (${plan.quantities.totalButterSticks} sticks)`);
  lines.push('');

  for (const day of plan.days) {
    const h = formatDayHeading(day.date, day.dayDiff);
    lines.push(`## ${h.title} (${h.badge})`);
    for (const task of day.tasks) {
      const box = completedIds.has(task.id) ? '[x]' : '[ ]';
      lines.push(
        `- ${box} **${formatClockTime(task.startTime)}** (${formatRelativeOffset(task.startOffsetMin)}) — **${task.title}**`
      );
      if (task.ingredients?.length) {
        lines.push(`  - *Ingredients:*`);
        for (const ing of task.ingredients) {
          lines.push(`    - ${ing}`);
        }
      }
      if (task.steps?.length) {
        lines.push(`  - *Steps:*`);
        task.steps.forEach((step, idx) => {
          lines.push(`    ${idx + 1}. ${step}`);
        });
      } else if (task.details) {
        lines.push(`  - ${task.details}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

function getCalendarOptions() {
  return {
    scope: $('#calScope')?.value || 'all',
    includeRecipes: Boolean($('#calIncludeRecipes')?.checked ?? true),
    includeAlarms: Boolean($('#calIncludeAlarms')?.checked ?? true),
    alarmMinutes: 15,
  };
}

function renderCalendarModal() {
  if (!lastPlan) return;
  const opts = getCalendarOptions();
  const filteredCount = lastPlan.tasks.filter((t) => {
    if (opts.scope === 'feast-day') return t.dayDiff === 0;
    if (opts.scope === 'make-ahead') return t.dayDiff < 0;
    return true;
  }).length;

  const countEl = $('#calEventCountLabel');
  if (countEl) {
    countEl.textContent = `${filteredCount} calendar ${filteredCount === 1 ? 'event' : 'events'} ready`;
  }

  // Highlight key milestones for 1-tap direct Google Calendar adding
  const keyIds = [
    'turkey-thaw',
    'turkey-wet-brine',
    'turkey-dry-brine',
    'turkey-rinse-airdry',
    'potatoes-make-ahead',
    'turkey-roast',
    'ham-slowcook',
    'ham-bake-covered',
    'dinner-serve',
  ];
  const milestones = keyIds
    .map((id) => lastPlan.tasks.find((t) => t.id === id))
    .filter(Boolean);

  const listEl = $('#calMilestoneList');
  if (listEl) {
    listEl.innerHTML = milestones
      .map((task) => {
        const dayStr = task.startTime.toLocaleDateString([], {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        });
        const timeStr = formatClockTime(task.startTime);
        const url = buildGoogleCalendarUrl(task, { includeRecipes: opts.includeRecipes });
        return `
          <div class="cal-milestone-row">
            <div class="cal-milestone-info">
              <strong>${esc(task.title)}</strong>
              <span>${esc(dayStr)} · ${esc(timeStr)} (${esc(formatRelativeOffset(task.startOffsetMin))})</span>
            </div>
            <a class="cal-gcal-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">+ Google Cal</a>
          </div>
        `;
      })
      .join('');
  }
}

function downloadIcsFile() {
  if (!lastPlan) return;
  const opts = getCalendarOptions();
  const ics = buildICalendar(lastPlan, config, opts);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const suffix = opts.scope === 'all' ? '' : `-${opts.scope}`;
  a.href = url;
  a.download = `turkeytime-${getDayKey(lastPlan.dinnerTime)}${suffix}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Downloaded calendar file (.ics)!');
}

function openCalendarModal() {
  renderCalendarModal();
  const backdrop = $('#calendarModalBackdrop');
  if (backdrop) backdrop.hidden = false;
}

function closeCalendarModal() {
  const backdrop = $('#calendarModalBackdrop');
  if (backdrop) backdrop.hidden = true;
}

// ============================================================================
// EVENT BINDINGS
// ============================================================================
function updateConfig(mutator) {
  mutator(config);
  saveConfig();
  syncInputsFromConfig();
  renderAll();
}

function bindEvents() {
  // Sidebar drawer collapse/expand controls (button stays right on the sidebar!)
  const toggleSidebar = (forceCollapsed) => {
    sidebarCollapsed = typeof forceCollapsed === 'boolean' ? forceCollapsed : !sidebarCollapsed;
    saveSidebarCollapsed();
    syncSidebarState();
    requestAnimationFrame(syncTabsCompact);
  };

  $('#btnCloseSidebar').addEventListener('click', () => toggleSidebar());
  $('#sidebarBackdrop').addEventListener('click', () => toggleSidebar(true));

  // Clicking any icon on the collapsed rail expands the sidebar & scrolls only the drawer to that section
  $$('[data-rail-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.railTarget;
      toggleSidebar(false);
      requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        const scroller = $('.drawer-scroll');
        if (el && scroller) {
          if (el.tagName === 'DETAILS') el.open = true;
          const scrollerRect = scroller.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const targetTop = scroller.scrollTop + (elRect.top - scrollerRect.top) - 14;
          scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        }
      });
    });
  });

  document.addEventListener('keydown', (e) => {
    const calBackdrop = $('#calendarModalBackdrop');
    if (e.key === 'Escape' && calBackdrop && !calBackdrop.hidden) {
      closeCalendarModal();
      return;
    }
    if (e.key === 'Escape' && !sidebarCollapsed && window.innerWidth <= 1120) {
      toggleSidebar(true);
    }
  });

  // Helper for numeric inputs that NEVER fight cursor/backspace while typing,
  // updating live when valid & in-range and clamping cleanly on blur/change.
  function bindNumberControl({ inputEl, min, max, step = 1, decBtn, incBtn, getVal, onSet, isFloat = false }) {
    const parse = (raw) => {
      const s = String(raw).trim();
      if (s === '') return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    };

    inputEl.addEventListener('input', () => {
      const n = parse(inputEl.value);
      if (n === null) return; // Allow clearing the field completely without snapping back
      const bounds = typeof min === 'function' ? { lo: min(), hi: max() } : { lo: min, hi: max };
      if (n >= bounds.lo && n <= bounds.hi) {
        onSet(isFloat ? n : Math.round(n));
      }
    });

    const finalize = () => {
      const bounds = typeof min === 'function' ? { lo: min(), hi: max() } : { lo: min, hi: max };
      const n = parse(inputEl.value);
      const committed =
        n === null
          ? getVal()
          : Math.max(bounds.lo, Math.min(bounds.hi, isFloat ? n : Math.round(n)));
      onSet(committed);
      inputEl.value = committed;
    };

    inputEl.addEventListener('change', finalize);
    inputEl.addEventListener('blur', finalize);

    const stepBy = (delta) => {
      const bounds = typeof min === 'function' ? { lo: min(), hi: max() } : { lo: min, hi: max };
      const current = Number(getVal());
      const base = Number.isFinite(current) ? current : bounds.lo;
      const next = Math.max(bounds.lo, Math.min(bounds.hi, base + delta));
      onSet(next);
      inputEl.value = String(next);
    };

    if (decBtn) {
      decBtn.addEventListener('mousedown', (e) => e.preventDefault());
      decBtn.addEventListener('click', (e) => {
        e.preventDefault();
        stepBy(-step);
      });
    }
    if (incBtn) {
      incBtn.addEventListener('mousedown', (e) => e.preventDefault());
      incBtn.addEventListener('click', (e) => {
        e.preventDefault();
        stepBy(step);
      });
    }
  }

  // Dinner time & top meta
  $('#dinnerDateTime').addEventListener('change', (e) => {
    if (e.target.value) updateConfig((c) => (c.dinnerDateTime = e.target.value));
  });
  bindNumberControl({
    inputEl: $('#guests'),
    min: 2,
    max: 40,
    step: 1,
    decBtn: $('#guestsDec'),
    incBtn: $('#guestsInc'),
    getVal: () => config.guests,
    onSet: (v) => updateConfig((c) => (c.guests = v)),
  });
  $('#ovens').addEventListener('change', (e) => {
    updateConfig((c) => (c.ovens = Number(e.target.value)));
  });
  $('#butterLevel').addEventListener('change', (e) => {
    updateConfig((c) => (c.butterLevel = e.target.value));
  });

  // Unit toggles
  $$('[data-weight-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateConfig((c) => (c.weightUnit = btn.dataset.weightUnit));
    });
  });
  $$('[data-temp-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateConfig((c) => (c.tempUnit = btn.dataset.tempUnit));
    });
  });

  // Turkey controls
  $('#turkeyEnabled').addEventListener('change', (e) => {
    updateConfig((c) => (c.turkey.enabled = e.target.checked));
  });
  const handleTurkeyWeight = (val) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return;
    const kg = config.weightUnit === 'lb' ? lbToKg(num) : num;
    updateConfig((c) => (c.turkey.weightKg = Math.max(2, Math.min(14, Number(kg.toFixed(2))))));
  };
  $('#turkeyWeightRange').addEventListener('input', (e) => handleTurkeyWeight(e.target.value));
  bindNumberControl({
    inputEl: $('#turkeyWeight'),
    min: () => (config.weightUnit === 'lb' ? 4 : 2),
    max: () => (config.weightUnit === 'lb' ? 30 : 14),
    isFloat: true,
    getVal: () =>
      config.weightUnit === 'lb'
        ? Number(kgToLb(config.turkey.weightKg).toFixed(1))
        : Number(Number(config.turkey.weightKg).toFixed(2)),
    onSet: (val) => handleTurkeyWeight(val),
  });
  $('#turkeyState').addEventListener('change', (e) => {
    updateConfig((c) => (c.turkey.frozen = e.target.value === 'frozen'));
  });
  $('#turkeyBrine').addEventListener('change', (e) => {
    updateConfig((c) => (c.turkey.brine = e.target.value));
  });
  $('#turkeyHighHeat').addEventListener('change', (e) => {
    updateConfig((c) => (c.turkey.highHeatStart = e.target.checked));
  });

  // Ham controls
  $('#hamEnabled').addEventListener('change', (e) => {
    updateConfig((c) => (c.ham.enabled = e.target.checked));
  });
  const handleHamWeight = (val) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return;
    const kg = config.weightUnit === 'lb' ? lbToKg(num) : num;
    updateConfig((c) => (c.ham.weightKg = Math.max(1, Math.min(10, Number(kg.toFixed(2))))));
  };
  $('#hamWeightRange').addEventListener('input', (e) => handleHamWeight(e.target.value));
  bindNumberControl({
    inputEl: $('#hamWeight'),
    min: () => (config.weightUnit === 'lb' ? 2 : 1),
    max: () => (config.weightUnit === 'lb' ? 22 : 10),
    isFloat: true,
    getVal: () =>
      config.weightUnit === 'lb'
        ? Number(kgToLb(config.ham.weightKg).toFixed(1))
        : Number(Number(config.ham.weightKg).toFixed(2)),
    onSet: (val) => handleHamWeight(val),
  });
  $('#hamType').addEventListener('change', (e) => {
    updateConfig((c) => (c.ham.type = e.target.value));
  });
  $('#hamMethod').addEventListener('change', (e) => {
    updateConfig((c) => (c.ham.method = e.target.value));
  });
  $('#hamGlaze').addEventListener('change', (e) => {
    updateConfig((c) => (c.ham.glaze = e.target.value));
  });

  // Sides controls
  $('#sideStuffing').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.stuffing.enabled = e.target.checked));
  });
  bindNumberControl({
    inputEl: $('#stuffingBoxes'),
    min: 1,
    max: 10,
    step: 1,
    decBtn: $('#stuffingBoxesDec'),
    incBtn: $('#stuffingBoxesInc'),
    getVal: () => config.sides.stuffing.boxes,
    onSet: (v) => updateConfig((c) => (c.sides.stuffing.boxes = v)),
  });

  // Custom side prep/cook +/- steppers
  $$('[data-step-target]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(btn.dataset.stepTarget);
      if (!target) return;
      const min = Number(target.min) || 0;
      const max = Number(target.max) || 999;
      const delta = Number(btn.dataset.stepDelta) || 5;
      const cur = Number(target.value);
      const base = Number.isFinite(cur) ? cur : min;
      target.value = String(Math.max(min, Math.min(max, base + delta)));
    });
  });
  $('#stuffingFinish').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.stuffing.finish = e.target.value));
  });
  $('#stuffingAromatics').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.stuffing.aromaticsUpgrade = e.target.checked));
  });
  $('#stuffingMakeAhead').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.stuffing.makeAhead = e.target.checked));
  });

  $('#sidePotatoes').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.mashedPotatoes.enabled = e.target.checked));
  });
  $('#potatoesMakeAhead').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.mashedPotatoes.makeAhead = e.target.checked));
  });
  $('#potatoesReheat').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.mashedPotatoes.reheatMethod = e.target.value));
  });

  $('#sideGreenBeans').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.greenBeans.enabled = e.target.checked));
  });
  $('#greenBeansStyle').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.greenBeans.style = e.target.value));
  });
  $('#greenBeansMakeAhead').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.greenBeans.makeAhead = e.target.checked));
  });

  $('#sideBrussels').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.brusselsSprouts.enabled = e.target.checked));
  });
  $('#brusselsStyle').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.brusselsSprouts.style = e.target.value));
  });
  $('#brusselsMakeAhead').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.brusselsSprouts.makeAhead = e.target.checked));
  });

  $('#sideGravy').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.gravy.enabled = e.target.checked));
  });
  $('#gravyMakeAhead').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.gravy.makeAhead = e.target.checked));
  });

  $('#sideCranberry').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.cranberrySauce.enabled = e.target.checked));
  });
  $('#cranberryMakeAhead').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.cranberrySauce.makeAhead = e.target.checked));
  });

  $('#sideRolls').addEventListener('change', (e) => {
    updateConfig((c) => (c.sides.dinnerRolls.enabled = e.target.checked));
  });

  // Custom Side Form
  $('#customSideForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#customName').value.trim();
    if (!name) return;
    const newSide = {
      id: Date.now().toString(36),
      name,
      prepMin: Number($('#customPrep').value) || 15,
      cookMin: Number($('#customCook').value) || 0,
      method: $('#customMethod').value,
      makeAhead: $('#customMakeAhead').checked,
    };
    updateConfig((c) => {
      c.customSides = [...(c.customSides || []), newSide];
    });
    $('#customName').value = '';
    $('#addCustomDetails').open = false;
    showToast(`Added "${name}" to your schedule`);
  });

  $('#customSidesList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-custom]');
    if (!btn) return;
    const id = btn.dataset.removeCustom;
    updateConfig((c) => {
      c.customSides = (c.customSides || []).filter((s) => s.id !== id);
    });
  });

  // Reset
  $('#btnReset').addEventListener('click', () => {
    config = clone(DEFAULT_CONFIG);
    completedIds.clear();
    shopCheckedIds.clear();
    saveConfig();
    saveCompletedIds();
    saveShopCheckedIds();
    history.replaceState(null, '', window.location.pathname);
    syncInputsFromConfig();
    renderAll();
    showToast('Reset to default feast plan');
  });

  // Tabs
  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeTab = tab.dataset.tab;
      $$('.tab').forEach((t) => {
        const active = t.dataset.tab === activeTab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      $('#tabTimetable').classList.toggle('active', activeTab === 'timetable');
      $('#tabVisual').classList.toggle('active', activeTab === 'visual');
      $('#tabPrep').classList.toggle('active', activeTab === 'prep');
      $('#tabShopping').classList.toggle('active', activeTab === 'shopping');
    });
  });

  // Filters
  $$('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeFilter = chip.dataset.filter;
      $$('.filter-chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === activeFilter));
      if (lastPlan) renderTimetable(lastPlan);
    });
  });

  $('#hideCompleted').addEventListener('change', (e) => {
    hideCompleted = e.target.checked;
    if (lastPlan) renderTimetable(lastPlan);
  });

  // Task Checkboxes (delegated)
  $('#timetableContainer').addEventListener('change', (e) => {
    const box = e.target.closest('[data-task-check]');
    if (!box) return;
    const id = box.dataset.taskCheck;
    if (box.checked) completedIds.add(id);
    else completedIds.delete(id);
    saveCompletedIds();
    if (lastPlan) {
      renderProgress(lastPlan);
      renderTimetable(lastPlan);
    }
  });

  $('#btnClearChecks').addEventListener('click', () => {
    completedIds.clear();
    saveCompletedIds();
    if (lastPlan) {
      renderProgress(lastPlan);
      renderTimetable(lastPlan);
    }
  });

  // Gantt crosshair scrub interaction (delegated on container)
  const ganttEl = $('#ganttContainer');
  ganttEl.addEventListener('pointermove', handleGanttPointerMove);
  ganttEl.addEventListener('pointerleave', handleGanttPointerLeave);

  // Shopping List Checkboxes & Actions
  $('#shoppingContainer').addEventListener('change', (e) => {
    const box = e.target.closest('[data-shop-check]');
    if (!box) return;
    const id = box.dataset.shopCheck;
    if (box.checked) shopCheckedIds.add(id);
    else shopCheckedIds.delete(id);
    saveShopCheckedIds();
    if (lastPlan) renderShoppingList(lastPlan);
  });

  $('#hideShopChecked').addEventListener('change', (e) => {
    hideShopChecked = e.target.checked;
    if (lastPlan) renderShoppingList(lastPlan);
  });

  $('#btnClearShopChecks').addEventListener('click', () => {
    shopCheckedIds.clear();
    saveShopCheckedIds();
    if (lastPlan) renderShoppingList(lastPlan);
  });

  $('#btnCopyShopping').addEventListener('click', async () => {
    if (!lastPlan) return;
    const md = buildMarkdownShoppingList(lastPlan);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(md);
        showToast('Shopping list copied to clipboard!');
      } else {
        showToast('Clipboard unavailable in this browser');
      }
    } catch {
      showToast('Could not copy shopping list');
    }
  });

  // Mobile topbar overflow menu proxies
  $$('[data-proxy-click]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.proxyClick);
      const menu = $('#mobileTopbarMenu');
      if (menu) menu.open = false;
      if (target) target.click();
    });
  });

  document.addEventListener('click', (e) => {
    const menu = $('#mobileTopbarMenu');
    if (menu && menu.open && !menu.contains(e.target)) {
      menu.open = false;
    }
  });

  // Keep --topbar-h and single-line tab icon fallback synced dynamically
  const topbar = $('.topbar');
  const toolbar = $('#scheduleToolbar');
  if (typeof ResizeObserver !== 'undefined') {
    if (topbar) new ResizeObserver(syncTopbarHeight).observe(topbar);
    if (toolbar) new ResizeObserver(syncTabsCompact).observe(toolbar);
  }
  window.addEventListener('resize', () => {
    syncTopbarHeight();
    syncTabsCompact();
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncTabsCompact);
  }

  // Calendar export modal controls
  $('#btnCalendar').addEventListener('click', openCalendarModal);
  $('#btnCloseCalModal').addEventListener('click', closeCalendarModal);
  $('#calendarModalBackdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeCalendarModal();
  });
  $('#calScope').addEventListener('change', renderCalendarModal);
  $('#calIncludeRecipes').addEventListener('change', renderCalendarModal);
  $('#calIncludeAlarms').addEventListener('change', renderCalendarModal);
  $('#btnDownloadIcs').addEventListener('click', downloadIcsFile);

  // Topbar actions: Print, Share, Export
  $('#btnPrint').addEventListener('click', () => window.print());

  $('#btnShare').addEventListener('click', async () => {
    try {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(config))));
      const url = `${window.location.origin}${window.location.pathname}#plan=${encoded}`;
      history.replaceState(null, '', `#plan=${encoded}`);
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        showToast('Shareable link copied to clipboard!');
      } else {
        showToast('URL updated with your plan!');
      }
    } catch {
      showToast('Could not copy share link');
    }
  });

  $('#btnExport').addEventListener('click', async () => {
    if (!lastPlan) return;
    const md = buildMarkdownChecklist(lastPlan);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(md);
        showToast('Markdown checklist copied to clipboard!');
      } else {
        showToast('Clipboard unavailable in this browser');
      }
    } catch {
      showToast('Could not copy checklist');
    }
  });
}

// ============================================================================
// INIT
// ============================================================================
syncTopbarHeight();
syncSidebarState();
syncInputsFromConfig();
bindEvents();
renderAll();
