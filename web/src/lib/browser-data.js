// Browser storage and shared links are untrusted JSON, even when they came from our
// old address. Keep these validators in one self-contained factory: moved-in.js
// embeds it in the early inline script, and the regular modules use the same rules.
export function browserDataValidation() {
  const LIMIT_FILTERS = 50, LIMIT_SAVED = 500, LIMIT_SEEN = 5000;
  const LIMIT_SELECTION = 100, LIMIT_LINK = 64_000;
  const FILTER_NAMES = ["role", "city", "hq", "seniority", "career", "company", "notcompany", "industry", "size", "stage", "firm"];
  const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const text = (v, max) => typeof v === "string" && v.length <= max;
  const stamp = (v) => Number.isFinite(v) && v > 0;
  const id = (v) => typeof v === "string" && /^[\w.:-]{1,300}$/.test(v);
  const oneOf = (v, choices, fallback) => choices.includes(v) ? v : fallback;
  const parsed = (raw, max) => {
    if (!text(raw, max) || new TextEncoder().encode(raw).length > max) return null;
    try { return JSON.parse(raw); } catch { return null; }
  };
  const cleanSelection = (value) => Array.isArray(value)
    ? [...new Set(value.slice(0, LIMIT_SELECTION).filter((v) => text(v, 300) && v))] : [];

  function cleanFilters(value) {
    if (!record(value) || !record(value.selected)) return null;
    const selected = {};
    for (const key of FILTER_NAMES) {
      const values = cleanSelection(value.selected[key]);
      if (values.length) selected[key] = values;
    }
    return {
      selected,
      query: text(value.query, 500) ? value.query : "",
      range: oneOf(value.range, ["all", "7", "30", "90"], "all"),
      salary: oneOf(value.salary, ["all", "150", "200", "250", "300"], "all"),
      sort: oneOf(value.sort, ["newest", "count", "company", "title", "salary", "oldest"], "newest"),
      hideOpened: value.hideOpened === true,
      hideOpenedCompanies: value.hideOpenedCompanies === true,
    };
  }

  function unique(items) {
    const seen = new Set();
    return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
  }
  function cleanPresets(list) {
    if (!Array.isArray(list)) return null;
    return unique(list.slice(-LIMIT_FILTERS).flatMap((p) => {
      if (!record(p) || !id(p.id) || p.id.length > 64 || !text(p.name, 80) || !stamp(p.createdAt)) return [];
      const filters = cleanFilters(p.filters);
      return filters ? [{ id: p.id, name: p.name, filters, createdAt: p.createdAt }] : [];
    }));
  }
  function cleanSaved(list) {
    if (!Array.isArray(list)) return null;
    const nullable = (v, max) => v == null || text(v, max);
    return unique(list.slice(0, LIMIT_SAVED).flatMap((s) => {
      const job = s?.job;
      if (!record(s) || !id(s.id) || !stamp(s.at) || !record(job) || !text(job.title, 300)
        || !text(job.company, 200) || !nullable(job.city, 120) || !nullable(job.posted, 40)
        || !(job.url == null || text(job.url, 1000) && /^https?:\/\//.test(job.url))) return [];
      return [{ id: s.id, at: s.at, job: { title: job.title, company: job.company,
        city: job.city ?? null, url: job.url ?? null, posted: job.posted ?? null } }];
    }));
  }

  function storageValue(key, raw) {
    // The sender already limits the whole fragment. Bound the individual values, too,
    // and never copy arbitrary names (including our own migration bookkeeping).
    switch (key) {
      case "vc-directory-theme": return oneOf(raw, ["light", "dark"], null);
      case "vc-directory-country": return oneOf(raw, ["US", "IN"], null);
      case "find-jobs-column-ratio": return text(raw, 24) && Number(raw) > 0 && Number(raw) < 1 ? raw : null;
      case "vc-directory-liked":
      case "vc-directory-feedback-sent":
        return raw === "1" ? raw : null;
      case "find-jobs-jd-marks": return oneOf(raw, ["on", "off"], null);
      // Account-linked identifiers and resume-upload choices are not portable settings.
      case "vc-feedback-gate": {
        const v = parsed(raw, 256);
        return record(v) && stamp(v.sent) ? JSON.stringify({ sent: v.sent }) : null;
      }
      case "vc-pay-intent": {
        const v = parsed(raw, 256);
        return record(v) && typeof v.feedback === "boolean" ? JSON.stringify({ feedback: v.feedback }) : null;
      }
      case "vc-directory-seen": {
        const v = parsed(raw, 300 * 1024);
        return record(v) ? JSON.stringify(Object.fromEntries(Object.entries(v)
          .filter(([k, ts]) => id(k) && stamp(ts)).sort((a, b) => b[1] - a[1]).slice(0, LIMIT_SEEN))) : null;
      }
      case "vc-directory-filters": {
        const original = parsed(raw, 100 * 1024);
        const v = cleanPresets(original);
        return v === null || (original.length && !v.length) ? null : JSON.stringify(v);
      }
      case "find-jobs-saved": {
        const original = parsed(raw, 400 * 1024);
        const v = cleanSaved(original);
        return v === null || (original.length && !v.length) ? null : JSON.stringify(v);
      }
      default: return null;
    }
  }
  return { cleanFilters, cleanPresets, cleanSelection, storageValue, LIMIT_LINK, LIMIT_FILTERS };
}
export const { cleanFilters, cleanPresets, cleanSelection, storageValue, LIMIT_LINK, LIMIT_FILTERS } = browserDataValidation();
