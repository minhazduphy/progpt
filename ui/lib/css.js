/**
 * sx() — turn a CSS string into a React style object.
 *
 * This design was authored with inline CSS strings; sx() lets us keep those
 * strings verbatim instead of hand-converting every declaration to camelCase.
 *
 *   <div style={sx("display:flex;gap:10px;background:#fff")} />
 *
 * Vendor / custom props are preserved; kebab-case keys become camelCase.
 * For a production refactor you may prefer to replace these with plain style
 * objects, CSS Modules, or Tailwind — the values are all here to lift directly.
 */
export function sx(css) {
  const out = {};
  if (!css) return out;
  for (const decl of css.split(";")) {
    const idx = decl.indexOf(":");
    if (idx < 0) continue;
    const rawKey = decl.slice(0, idx).trim();
    const value = decl.slice(idx + 1).trim();
    if (!rawKey) continue;
    // keep CSS custom properties (--foo) as-is; camelCase the rest
    const key = rawKey.startsWith("--")
      ? rawKey
      : rawKey.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[key] = value;
  }
  return out;
}
