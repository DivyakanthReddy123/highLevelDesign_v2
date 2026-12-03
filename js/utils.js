window.HLD_UTILS = (() => {
  const clone = obj => (typeof structuredClone === 'function' ? structuredClone(obj) : JSON.parse(JSON.stringify(obj)));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  const titleCase = s => String(s || '').replace(/[-_]/g, ' ').replace(/\w/g, c => c.toUpperCase());
  const unique = arr => [...new Set((arr || []).filter(Boolean))];
  const safeArray = value => Array.isArray(value) ? value : [];
  const firstExisting = arr => safeArray(arr).find(Boolean);
  const normalizeText = s => String(s || '').toLowerCase().replace(/[^a-z0-9+.#\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  const keywordHits = (text, keywords = []) => {
    const normalized = normalizeText(text);
    const words = new Set(normalized.split(' ').filter(Boolean));
    return safeArray(keywords).filter(keyword => {
      const k = normalizeText(keyword);
      if (!k) return false;
      if (normalized.includes(k)) return true;
      const parts = k.split(' ').filter(Boolean);
      if (parts.length === 1) return words.has(parts[0]);
      const meaningful = parts.filter(part => part.length > 3);
      return meaningful.length && meaningful.every(part => words.has(part));
    });
  };
  const clamp01 = n => Math.max(0, Math.min(1, Number(n) || 0));
  return { clone, esc, titleCase, unique, safeArray, firstExisting, normalizeText, keywordHits, clamp01 };
})();
