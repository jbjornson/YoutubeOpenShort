(function () {
  'use strict';

  // Keep in step with the SPEED_* constants and the storage keys in content.js.
  const SPEED_MIN = 0.5;
  const SPEED_MAX = 2.0;
  const SPEED_STEP = 0.05;
  const SPEED_TICK = 0.25;
  const DEFAULT_SPEED_KEY = 'defaultSpeed';
  const SHOW_OPEN_LABEL_KEY = 'showOpenLabel';

  const storage = globalThis.browser?.storage?.sync ?? globalThis.chrome?.storage?.sync;
  const slider = document.getElementById('default-speed');
  const readout = document.getElementById('readout');
  const ticks = document.getElementById('ticks');
  const reset = document.getElementById('reset');
  const status = document.getElementById('status');
  const showLabel = document.getElementById('show-open-label');
  const labelStatus = document.getElementById('label-status');

  function clampSpeed(rate) {
    const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, rate));
    return Math.round(clamped / SPEED_STEP) * SPEED_STEP;
  }

  function formatSpeed(rate) {
    return `${clampSpeed(rate).toFixed(2)}×`;
  }

  function show(rate) {
    const clamped = clampSpeed(rate);
    slider.value = String(clamped);
    readout.textContent = formatSpeed(clamped);
  }

  const statusTimers = new Map();
  function flash(el, text) {
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(statusTimers.get(el));
    statusTimers.set(el, setTimeout(() => el.classList.remove('visible'), 1200));
  }

  async function store(key, value, el) {
    try {
      await storage.set({ [key]: value });
      flash(el, 'Saved');
    } catch (err) {
      flash(el, 'Could not save');
      console.error(`[YoutubeOpenShort] save ${key} failed`, err);
    }
  }

  function save(rate) {
    const clamped = Math.round(clampSpeed(rate) * 100) / 100;
    show(clamped);
    return store(DEFAULT_SPEED_KEY, clamped, status);
  }

  for (
    let value = SPEED_MIN;
    value <= SPEED_MAX + SPEED_STEP / 2;
    value = Math.round((value + SPEED_TICK) * 100) / 100
  ) {
    const tick = document.createElement('span');
    tick.className = 'tick';
    if (value === 1) tick.classList.add('tick--unity');
    else if (Number.isInteger(value * 2)) tick.classList.add('tick--major');
    tick.style.left = `${((value - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100}%`;
    ticks.appendChild(tick);
  }

  slider.addEventListener('input', () => show(parseFloat(slider.value)));
  slider.addEventListener('change', () => save(parseFloat(slider.value)));
  reset.addEventListener('click', () => save(1));
  showLabel.addEventListener('change', () => store(SHOW_OPEN_LABEL_KEY, showLabel.checked, labelStatus));

  if (!storage) {
    show(1);
    showLabel.disabled = true;
    status.textContent = 'Storage unavailable';
    status.classList.add('visible');
    return;
  }

  storage
    .get([DEFAULT_SPEED_KEY, SHOW_OPEN_LABEL_KEY])
    .then((stored) => {
      const rate = Number(stored?.[DEFAULT_SPEED_KEY]);
      show(Number.isFinite(rate) ? rate : 1);
      showLabel.checked = stored?.[SHOW_OPEN_LABEL_KEY] !== false;
    })
    .catch(() => show(1));
})();
