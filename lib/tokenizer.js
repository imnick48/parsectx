/**
 * Fast token estimation without external dependencies.
 * Calibrated to approximate GPT-4 / Claude tokenization.
 */
export function estimateTokens(text) {
  if (!text || text.length === 0) return 0;

  let count = 0;
  const tokens = text.match(/[a-zA-Z_]+|\d+|\s+|[^\s\w]/g) || [];

  for (const t of tokens) {
    if (/^\s+$/.test(t)) {
      count += 1;
    } else if (/^[a-zA-Z_]+$/.test(t)) {
      count += Math.max(1, Math.ceil(t.length / 4));
    } else if (/^\d+$/.test(t)) {
      count += Math.max(1, Math.ceil(t.length / 3));
    } else if (t.length === 1) {
      count += 1;
    } else {
      count += Math.max(1, Math.ceil(t.length / 2));
    }
  }

  return Math.ceil(count * 1.05);
}
