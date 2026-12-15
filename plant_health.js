'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const loader = byId('data-load');
  const input = byId('data-file');
  const status = byId('data-status');
  const number = Number.isFinite;
  const format = (value, digits = 1) => new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: digits
  }).format(value);
  const datefmt = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Berlin', timeZoneName: 'short'
  });
  const clamp = value => Math.max(0, Math.min(100, value));

  function meter(node, value) {
    const bar = node.firstElementChild;
    const valid = number(value);
    const percent = valid ? clamp(value) : 0;
    bar.style.width = percent + '%';
    bar.classList.toggle('low', valid && percent < 50);
    bar.classList.toggle('mid', valid && percent >= 50 && percent < 70);
    if (valid) {
      node.setAttribute('role', 'meter');
      node.setAttribute('aria-valuemin', '0');
      node.setAttribute('aria-valuemax', '100');
      node.setAttribute('aria-valuenow', String(percent));
      node.removeAttribute('aria-hidden');
    } else {
      node.removeAttribute('role');
      node.removeAttribute('aria-valuenow');
      node.setAttribute('aria-hidden', 'true');
    }
  }

  function show(data) {
    if (!data || typeof data.version !== 'string' ||
        (data.latest != null && (!data.latest.health || !data.latest.measurements))) {
      throw new Error('Please select plant_health.json from the image analysis.');
    }
    byId('data-version').textContent = 'v' + data.version;
    const row = data.latest;
    if (!row) {
      byId('dashboard').hidden = true;
      byId('timestamp').hidden = true;
      byId('empty').hidden = false;
      status.textContent = 'Run the image analysis first.';
      loader.hidden = false;
      return;
    }
    const {health, measurements} = row;
    const score = health.health_score;
    const reason = key => row.missing?.[key] || 'Not available for this capture';

    const time = byId('capture-time');
    const knownTime = row.captured_at && number(Date.parse(row.captured_at));
    time.hidden = !knownTime;
    byId('capture-unknown').hidden = Boolean(knownTime);
    if (knownTime) {
      time.dateTime = row.captured_at;
      time.textContent = datefmt.format(new Date(row.captured_at));
    }
    byId('timestamp').hidden = false;

    const photo = byId('plant-photo');
    const fallback = byId('no-photo');
    byId('photo-name').textContent = row.file_name || 'Unknown file name';
    byId('photo-size').textContent = '—';
    photo.hidden = true;
    fallback.hidden = false;
    photo.onload = () => {
      photo.hidden = false;
      fallback.hidden = true;
      byId('photo-size').textContent = `${photo.naturalWidth} × ${photo.naturalHeight} px`;
    };
    photo.onerror = () => {
      photo.hidden = true;
      fallback.hidden = false;
      byId('photo-size').textContent = '—';
    };
    if (typeof row.photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(row.photo)) {
      photo.src = row.photo;
      if (photo.complete && photo.naturalWidth) photo.onload();
    } else {
      photo.removeAttribute('src');
    }

    const validScore = number(score);
    const percent = validScore ? clamp(score) : 0;
    const categoryText = row.category_label || 'No score';
    const category = byId('health-category');
    category.textContent = categoryText;
    category.classList.toggle('check', !validScore || score < 70);
    byId('ring-category').textContent = categoryText;
    byId('score-value').textContent = validScore ? format(score) : '—';
    byId('score-unit').hidden = !validScore;
    const note = byId('score-status');
    note.textContent = row.status_label || (validScore ? '' : 'No score');
    note.title = validScore ? '' : reason('health_score');
    note.hidden = !note.textContent;
    const ring = byId('score-meter');
    ring.classList.toggle('low', validScore && score < 50);
    ring.classList.toggle('mid', validScore && score >= 50 && score < 70);
    ring.classList.toggle('unavailable', !validScore);
    byId('ring-progress').setAttribute('stroke-dasharray', `${percent} 100`);
    if (validScore) {
      ring.setAttribute('role', 'meter');
      ring.setAttribute('aria-valuemin', '0');
      ring.setAttribute('aria-valuemax', '100');
      ring.setAttribute('aria-valuenow', String(percent));
      ring.setAttribute('aria-valuetext', `${format(score)} out of 100, ${categoryText}`);
    } else {
      for (const attr of ['role', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']) ring.removeAttribute(attr);
    }

    for (const part of document.querySelectorAll('[data-part]')) {
      const key = part.dataset.part;
      const value = health[key];
      const label = part.querySelector('strong');
      label.textContent = number(value) ? format(value) : '—';
      label.title = number(value) ? '' : reason(key);
      part.querySelector('small').hidden = !number(value);
      meter(part.querySelector('[data-meter]'), value);
    }
    for (const entry of document.querySelectorAll('[data-field]')) {
      const key = entry.dataset.field;
      const value = measurements[key];
      entry.textContent = number(value) ? format(value, Number(entry.dataset.digits || 1)) : '—';
      entry.title = number(value) ? '' : reason(key);
      const unit = entry.parentElement.querySelector('small');
      if (unit) unit.hidden = !number(value);
    }
    const color = measurements.color_hex;
    const validColor = typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
    const swatch = byId('color-swatch');
    swatch.hidden = !validColor;
    swatch.style.backgroundColor = validColor ? color : '';
    byId('color-hex').textContent = validColor ? color.toUpperCase() : '—';
    byId('empty').hidden = true;
    byId('dashboard').hidden = false;
  }

  function askForFile(message) {
    status.textContent = message;
    byId('empty').hidden = false;
    loader.hidden = false;
  }
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      show(JSON.parse(await file.text()));
    } catch (error) {
      askForFile(error instanceof SyntaxError ? 'The JSON file could not be read.' : error.message);
      input.value = '';
    }
  });
  if (location.protocol === 'file:') {
    askForFile('Please select plant_health.json.');
    return;
  }
  (async () => {
    try {
      const response = await fetch('plant_health.json', {cache: 'no-store'});
      if (!response.ok) throw new Error('No health data available. Run the image analysis first.');
      show(await response.json());
    } catch (error) {
      askForFile(error instanceof SyntaxError ? 'The JSON file could not be read.' : error.message);
    }
  })();
})();
