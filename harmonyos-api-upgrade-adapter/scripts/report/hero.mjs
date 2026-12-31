// Both reports remain standalone, including when opened offline or printed.
export function heroIntro(title, status, tone, content) {
  return `<div class="hero-intro"><div class="hero-top" data-status="${tone}"><h1>${title}</h1><span class="hero-status">${status}</span></div>${content}</div>`;
}

export const heroStyles = `
  .hero { --inset:32px; min-width:0; border-radius:18px; background:white; overflow-wrap:anywhere; color:#192840; font:14px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; box-shadow:0 0 0 1px #1928400d,0 4px 16px #19284008; }
  .hero-intro { padding:26px var(--inset) 21px; border-radius:inherit; background:linear-gradient(112deg,#192840,#2c507e); color:#fff; }
  .hero-intro:not(:last-child) { border-end-start-radius:0; border-end-end-radius:0; }
  .hero-top { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px 20px; }
  .hero-top h1 { font-size:30px; line-height:1.35; letter-spacing:-.6px; }
  .hero-status { margin-inline-start:auto; display:inline-flex; align-items:center; gap:8px; max-width:100%; padding:8px 14px; border-radius:9px; font-size:16px; line-height:1.45; font-weight:650; color:#193c62; background:#e5f0ff; }
  .hero-status::before { content:"i"; flex:none; border:2px solid; width:1.2em; height:1.2em; display:grid; place-content:center; border-radius:50%; font:700 14px/1 sans-serif; }
  [data-status="success"] .hero-status { color:#126347; background:#c7f3dd; }
  [data-status="warning"] .hero-status { color:#704000; background:#ffe3a5; }
  [data-status="error"] .hero-status { color:#941f28; background:#ffd6d1; }
  [data-status="success"] .hero-status::before { content:"✓"; }
  [data-status="warning"] .hero-status::before { content:"!"; }
  [data-status="error"] .hero-status::before { content:"×"; }
  .hero-meta,.hero-meta div { display:flex; flex-wrap:wrap; gap:3px 6px; }
  .hero-meta { gap:4px 20px; margin-top:10px; color:#e8f1ff; }
  .hero-meta dt { color:#c1d4ec; }
  .hero .comparison-basis { color:#d4e1f2; font-size:13px; line-height:1.75; margin-top:8px; }
  .hero .report-usage { margin-top:18px; border-top:1px solid #ffffff38; padding-top:14px; }
  .hero .report-usage > div { margin-block:5px; gap:4px 36px; color:#d4e1f2; }
  .hero .report-usage b { color:white; font-weight:600; font-size:16px; }
  .hero .report-usage summary { width:fit-content; padding:3px 0; color:#d4e1f2; font-size:13px; background:transparent; border:none; }
  .hero .report-usage summary:hover { color:white; text-decoration:underline; }
  .hero :focus-visible { outline:2px solid white; outline-offset:3px; }
  .hero-results { padding:18px var(--inset) 20px; }
  .hero-results .acceptance { padding:0; border:0; justify-content:space-between; }
  .hero-results .acceptance h2 { font-size:17px; }
  .hero-results .scope { display:flex; flex-wrap:wrap; gap:4px 18px; margin:6px 0 15px; color:#4b5c70; }
  .hero-results .metrics { padding-top:16px; background:none; gap:12px 0; grid-template-columns:repeat(4,minmax(0,1fr)); }
  .hero-results .metric { padding:0; border-top:none; }
  .hero-results .metric + .metric { padding-left:22px; border-left:1px solid #dfe5ee; }
  @media (max-width:700px) {
    .hero { --inset:18px; border-radius:14px; }
    .hero-intro { padding-block:19px 15px; }
    .hero-top h1 { font-size:23px; }
    .hero .report-usage summary { min-height:36px; padding-block:7px; }
    .hero-status { font-size:14px; padding:6px 10px; gap:6px; }
    .hero-results .metrics { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .hero-results .metric:nth-child(odd) { padding-left:0; border-left:none; }
    .hero-results .metric:nth-child(even) { padding-left:12px; }
  }
  @media print {
    .hero,.hero-intro,.hero .hero-status { background:white; box-shadow:none; color:#192840; }
    .hero { break-inside:avoid; border:1px solid #9aabbe; }
    .hero-intro * { color:inherit!important; }
    .hero .hero-status { border:1px solid; }
    .hero .report-usage,.hero-results { border-top:1px solid #9aabbe; }
    .hero details::details-content { content-visibility:visible; }
  }`;
