// Wiring for the RFP Intake Dashboard: file upload, text extraction,
// handing off to rfp-parser.js, and rendering the dashboard.
//
// No backend exists on this static site. PDF/text extraction and all
// "agent" analysis run in the browser (see rfp-parser.js's top comment).

const PDFJS_VERSION = '4.5.136';
let pdfjsLibPromise = null;

function loadPdfJs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = import(`https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`).then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.mjs`;
      return mod;
    });
  }
  return pdfjsLibPromise;
}

async function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

async function readPdfAsText(file) {
  const pdfjsLib = await loadPdfJs();
  const buffer = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => it.str).join(' '));
  }
  return pages.join('\n\n');
}

async function extractText(file) {
  if (file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
    return readPdfAsText(file);
  }
  return readFileAsText(file);
}

function setStatus(message, isError = false) {
  const el = document.getElementById('rfp-status');
  if (!message) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = message;
  el.classList.toggle('rfp-status--error', isError);
}

function renderStats(stats) {
  const root = document.getElementById('rfp-stats');
  root.innerHTML = '';
  const tiles = [
    { label: 'Words', value: stats.wordCount.toLocaleString() },
    { label: 'Est. pages', value: stats.estimatedPages },
    { label: 'Deliverables found', value: stats.deliverableCount },
    { label: 'Dates found', value: stats.dateCount },
    { label: 'Dollar figures found', value: stats.moneyCount },
  ];
  for (const t of tiles) {
    const tile = document.createElement('div');
    tile.className = 'rfp-stat-tile';
    tile.innerHTML = `<p class="rfp-stat-tile__value">${t.value}</p><p class="rfp-stat-tile__label">${t.label}</p>`;
    root.append(tile);
  }
}

let categoryChart = null;
let moneyChart = null;

function renderCategoryChart(categories) {
  const ctx = document.getElementById('chart-categories');
  const data = {
    labels: ['PM', 'Financial', 'Retail'],
    datasets: [{
      data: [categories.pm, categories.financial, categories.retail],
      backgroundColor: ['#2F6BFF', '#5B8CFF', '#9db4ff'],
      borderRadius: 6,
    }],
  };
  if (categoryChart) categoryChart.destroy();
  categoryChart = new Chart(ctx, {
    type: 'bar',
    data,
    options: {
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#d8d8dc' }, grid: { display: false } },
        y: { ticks: { color: '#d8d8dc', precision: 0 }, grid: { color: 'rgba(255,255,255,.08)' } },
      },
    },
  });
}

function renderMoneyChart(money) {
  const ctx = document.getElementById('chart-money');
  if (moneyChart) moneyChart.destroy();
  if (!money.length) {
    ctx.getContext('2d').clearRect(0, 0, ctx.width, ctx.height);
    const card = ctx.closest('.rfp-chart-card');
    let note = card.querySelector('.rfp-chart-empty');
    if (!note) {
      note = document.createElement('p');
      note.className = 'rfp-chart-empty';
      card.append(note);
    }
    note.textContent = 'No dollar figures found in this document.';
    ctx.hidden = true;
    return;
  }
  ctx.hidden = false;
  const parsed = money.map((m) => parseMoneyValue(m.value));
  moneyChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: money.map((_, i) => `#${i + 1}`),
      datasets: [{ data: parsed, backgroundColor: '#5B8CFF', borderRadius: 6 }],
    },
    options: {
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (item) => money[item.dataIndex].context } },
      },
      scales: {
        x: { ticks: { color: '#d8d8dc' }, grid: { display: false } },
        y: { ticks: { color: '#d8d8dc' }, grid: { color: 'rgba(255,255,255,.08)' } },
      },
    },
  });
}

function parseMoneyValue(raw) {
  let s = raw.replace(/\$|,|\s/g, '');
  let mult = 1;
  if (/k$/i.test(s)) { mult = 1_000; s = s.replace(/k$/i, ''); }
  if (/million$|m$/i.test(s)) { mult = 1_000_000; s = s.replace(/million$|m$/i, ''); }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n * mult : 0;
}

function renderDeliverables(deliverables) {
  const root = document.getElementById('rfp-deliverables');
  root.innerHTML = '';
  if (!deliverables.length) {
    const li = document.createElement('li');
    li.className = 'rfp-deliverable rfp-deliverable--empty';
    li.textContent = 'No distinct deliverables were detected — review the RFP directly for scope of work.';
    root.append(li);
    return;
  }
  for (const d of deliverables) {
    const li = document.createElement('li');
    li.className = 'rfp-deliverable';
    li.innerHTML = `<input type="checkbox"> <span>${escapeHtml(d)}</span>`;
    root.append(li);
  }
}

function renderRoadmap(roadmap, siteVisitFirst) {
  const root = document.getElementById('rfp-roadmap');
  root.innerHTML = '';
  const order = siteVisitFirst
    ? [roadmap[0], roadmap[2], roadmap[1], roadmap[3]]
    : roadmap;
  order.forEach((stage, i) => {
    const col = document.createElement('div');
    col.className = 'rfp-stage';
    const ul = stage.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
    col.innerHTML = `<h3>${escapeHtml(stage.title)}</h3><ul>${ul}</ul>`;
    root.append(col);
    if (i < order.length - 1) {
      const arrow = document.createElement('div');
      arrow.className = 'rfp-stage-arrow';
      arrow.textContent = '→';
      root.append(arrow);
    }
  });
}

function renderDates(dates) {
  const group = document.getElementById('rfp-dates-group');
  const root = document.getElementById('rfp-dates');
  root.innerHTML = '';
  if (!dates.length) {
    group.hidden = true;
    return;
  }
  group.hidden = false;
  for (const d of dates) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(d.value)}</strong> — <span class="rfp-list__context">${escapeHtml(d.context)}</span>`;
    root.append(li);
  }
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

let lastParsed = null;

function renderAll(parsed) {
  lastParsed = parsed;
  document.getElementById('rfp-results').hidden = false;
  renderStats(parsed.stats);
  renderCategoryChart(parsed.categories);
  renderMoneyChart(parsed.money);
  renderDeliverables(parsed.deliverables);
  const siteVisitFirst = document.getElementById('site-visit-first').checked;
  renderRoadmap(parsed.roadmap, siteVisitFirst);
  renderDates(parsed.dates);
}

async function handleFile(file) {
  document.getElementById('rfp-file-name').textContent = file.name;
  setStatus('Running PM / Fin. Analyst / Retail agents…');
  document.getElementById('rfp-results').hidden = true;
  try {
    const text = await extractText(file);
    if (!text.trim()) {
      setStatus('Could not extract any text from this file.', true);
      return;
    }
    const parsed = parseRFP(text);
    setStatus('');
    renderAll(parsed);
  } catch (err) {
    console.error(err);
    setStatus(`Could not process this file: ${err.message || err}`, true);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const userId = requireAuth('login.html');
  if (!userId) return;
  document.getElementById('who').textContent = USERS[userId].label;
  document.getElementById('logout-btn').addEventListener('click', () => logout('login.html'));

  const fileInput = document.getElementById('rfp-file');
  const pickBtn = document.getElementById('rfp-pick-btn');
  const dropZone = document.getElementById('rfp-upload');

  pickBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    if (fileInput.files[0]) handleFile(fileInput.files[0]);
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('rfp-upload--drag');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('rfp-upload--drag'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('rfp-upload--drag');
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  document.getElementById('site-visit-first').addEventListener('change', () => {
    if (lastParsed) {
      const siteVisitFirst = document.getElementById('site-visit-first').checked;
      renderRoadmap(lastParsed.roadmap, siteVisitFirst);
    }
  });
});
