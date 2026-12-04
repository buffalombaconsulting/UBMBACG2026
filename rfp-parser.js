// Heuristic, client-side RFP parser.
//
// This is NOT a real AI agent run — there is no backend on this static
// site, so nothing here calls an LLM. It's pattern matching (regex,
// keyword dictionaries, heading detection) standing in for the PM / Fin.
// Analyst / Retail skills until a real backend is wired up. Treat every
// extracted figure as a rough first pass for a consultant to verify, not
// a verified read of the document.

const KEYWORDS = {
  pm: ['scope', 'deliverable', 'timeline', 'milestone', 'stakeholder', 'requirement', 'kickoff', 'project plan', 'schedule', 'phase', 'objective'],
  financial: ['budget', 'cost', 'pricing', 'payment', 'invoice', 'revenue', 'roi', 'financial', 'expense', 'funding', 'grant'],
  retail: ['store', 'retail', 'merchandising', 'inventory', 'customer', 'sales floor', 'category management', 'point of sale', 'assortment'],
};

const SITE_VISIT_KEYWORDS = ['site visit', 'on-site', 'onsite', 'in-person', 'in person', 'facility tour', 'walkthrough', 'walk-through', 'visit our', 'visit the'];

const DATE_RE = /\b(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})\b/g;

const MONEY_RE = /\$\s?\d[\d,]*(?:\.\d{2})?(?:\s?(?:k|K|million|M))?/g;

const DELIVERABLE_HEADING_RE = /^(?:#{1,6}\s*)?(deliverables?|scope of work|project scope|statement of work|objectives?|requirements?)\s*:?\s*$/i;

const BULLET_RE = /^\s*(?:[-*•]|\d+[.)])\s+(.*\S)\s*$/;

function countKeywordHits(text, words) {
  const lower = text.toLowerCase();
  let count = 0;
  for (const w of words) {
    const re = new RegExp(escapeRegExp(w), 'gi');
    const m = lower.match(re);
    if (m) count += m.length;
  }
  return count;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractContextList(text, re, contextChars = 40) {
  const out = [];
  let m;
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  while ((m = r.exec(text))) {
    const start = Math.max(0, m.index - contextChars);
    const end = Math.min(text.length, m.index + m[0].length + contextChars);
    out.push({ value: m[0], context: text.slice(start, end).replace(/\s+/g, ' ').trim() });
    if (out.length >= 40) break;
  }
  return out;
}

function extractDeliverables(text) {
  const lines = text.split(/\r?\n/);
  const sectioned = [];
  let inSection = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (DELIVERABLE_HEADING_RE.test(line)) {
      inSection = true;
      continue;
    }
    if (inSection) {
      // Leaving the section when we hit what looks like a new heading.
      if (/^[A-Z][A-Za-z0-9 ]{2,40}:?$/.test(line) && line === line.toUpperCase()) {
        inSection = false;
        continue;
      }
      const bm = line.match(BULLET_RE);
      if (bm) sectioned.push(bm[1]);
    }
  }
  if (sectioned.length > 0) return dedupe(sectioned).slice(0, 24);

  // Fallback: any bulleted line anywhere that sounds like a deliverable.
  const fallbackHints = ['deliver', 'provide', 'develop', 'create', 'produce', 'submit', 'complete', 'design', 'build', 'implement', 'analyze', 'analyse', 'recommend'];
  const fallback = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const bm = line.match(BULLET_RE);
    if (!bm) continue;
    const lower = bm[1].toLowerCase();
    if (fallbackHints.some((h) => lower.includes(h))) fallback.push(bm[1]);
  }
  return dedupe(fallback).slice(0, 24);
}

function dedupe(arr) {
  return Array.from(new Set(arr.map((s) => s.trim()))).filter(Boolean);
}

function splitHalf(arr) {
  const mid = Math.ceil(arr.length / 2);
  return [arr.slice(0, mid), arr.slice(mid)];
}

function buildRoadmap(deliverables, flags) {
  const [firstHalf, secondHalf] = splitHalf(deliverables);
  const hasMoney = flags.hasMoney;
  const siteVisitDetected = flags.siteVisitDetected;

  const kickoffItems = [
    `Confirm final scope and acceptance criteria for all ${deliverables.length || 'identified'} deliverable(s).`,
    hasMoney
      ? 'Confirm budget figures and payment terms referenced in the RFP.'
      : 'Clarify any budget constraints not stated in the RFP.',
    'Identify key stakeholders and decision-makers on the client side.',
    'Confirm project timeline, review cadence, and any hard deadlines.',
  ];
  if (siteVisitDetected) kickoffItems.push('Confirm logistics for an on-site visit mentioned in the RFP.');

  const midpointItems = firstHalf.length
    ? firstHalf.map((d) => `Status check: ${d}`)
    : ['Status check: no distinct deliverables were extracted — confirm progress against the RFP scope directly with the team.'];

  const checkinItems = secondHalf.length
    ? secondHalf.map((d) => `Client check-in: ${d}`)
    : ['Client check-in: review overall direction and gather feedback.'];
  if (siteVisitDetected) checkinItems.unshift('Site visit recommended — the RFP references in-person/on-site work.');

  const finalItems = deliverables.length
    ? deliverables.map((d) => `Final delivery: ${d}`)
    : ['Final delivery: confirm all deliverables are complete and accepted by the client.'];

  return [
    { key: 'kickoff', title: '1 · Kickoff meeting questions', items: kickoffItems },
    { key: 'midpoint', title: '2 · Midpoint review on deliverables', items: midpointItems },
    { key: 'checkin', title: '3 · Client check-in' + (siteVisitDetected ? ' / site visit' : ''), items: checkinItems },
    { key: 'final', title: '4 · Final deliverables', items: finalItems },
  ];
}

function parseRFP(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const dates = extractContextList(text, DATE_RE);
  const money = extractContextList(text, MONEY_RE);
  const deliverables = extractDeliverables(text);
  const siteVisitDetected = SITE_VISIT_KEYWORDS.some((k) => text.toLowerCase().includes(k));

  const categories = {
    pm: countKeywordHits(text, KEYWORDS.pm),
    financial: countKeywordHits(text, KEYWORDS.financial),
    retail: countKeywordHits(text, KEYWORDS.retail),
  };

  const roadmap = buildRoadmap(deliverables, { hasMoney: money.length > 0, siteVisitDetected });

  return {
    stats: {
      wordCount: words.length,
      charCount: text.length,
      estimatedPages: Math.max(1, Math.round(words.length / 500)),
      deliverableCount: deliverables.length,
      dateCount: dates.length,
      moneyCount: money.length,
    },
    dates,
    money,
    deliverables,
    categories,
    siteVisitDetected,
    roadmap,
  };
}
