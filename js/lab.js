// The speaker test (letsbelt.com/?mic → "Speaker test"): for real phone recordings that decide Belt's mic settings.
// While it's on, songs on a speaker alternate between two mic settings:
//   A: echo cancelling, noise suppression and level control on (what Belt does today)
//   B: all three off (what headphones get)
// and each results screen gets "Export take data": a small JSON file, no audio, with the setting the browser
// applied, the pitch frames' summary, the findings, and the score from the old and the new pitch tracker side by
// side. Nothing is uploaded; you share the file yourself.
const KEY = 'belt.ab', N = 'belt.abN';
export const labOn = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
export const setLab = (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {} };
// the setting for the next speaker take, alternating A, B, A, B…
export function nextSetting() {
  let n = 0; try { n = +(localStorage.getItem(N) || 0); localStorage.setItem(N, String(n + 1)); } catch (e) {}
  return n % 2 ? 'B' : 'A';
}
let cur = null; // {setting, listen, mic}: what the current take is using
export const takeSetting = (v) => { if (v !== undefined) cur = v; return cur; };

// the stage's mic (songs from Belt and your own files): A keeps echo cancelling on, as today; B turns it off
export async function stageMic(getMic, micReport, speaker) {
  const setting = speaker ? (labOn() ? nextSetting() : 'A') : 'off', ok = await getMic(setting === 'A'), r = ok && micReport();
  takeSetting({ setting, listen: speaker ? 'speaker' : 'phones', mic: r ? { asked: r.asked, got: { ...r.got }, out_lat: r.outLat } : null });
  return ok;
}
const device = () => { const u = navigator.userAgent; return /iPhone|iPad|iPod/.test(u) ? 'ios' : /Android/.test(u) ? 'android' : /Mac/.test(u) ? 'mac' : /Windows/.test(u) ? 'windows' : 'other'; };
const browser = () => { const u = navigator.userAgent; return /CriOS|Chrome/.test(u) && !/Edg/.test(u) ? 'chrome' : /Firefox|FxiOS/.test(u) ? 'firefox' : /Edg/.test(u) ? 'edge' : /Safari/.test(u) ? 'safari' : 'other'; };
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };
const r1 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 10) / 10);
export function logSummary(log) {
  if (!log || !log.t.length) return { tracker: log ? log.tracker : 'none', frames: 0 };
  const v = log.c.filter((c) => c >= 0.5).length;
  return { tracker: log.tracker, frames: log.t.length, seconds: r1(log.t.length * 0.016), voiced_share: Math.round((v / log.t.length) * 1000) / 1000,
    confidence_median: Math.round(pct(log.c, 0.5) * 100) / 100, loudness_db: { p10: r1(pct(log.db, 0.1)), p50: r1(pct(log.db, 0.5)), p90: r1(pct(log.db, 0.9)) } };
}
// The file: everything about one take except the audio
export function takeData(x) {
  const s = cur || {};
  return { belt_take_data: 1, made: new Date().toISOString(), kind: x.kind, song: x.song, device: device(), browser: browser(),
    listen: s.listen || null, setting: s.setting || null, mic: s.mic || null, frames: logSummary(x.log), findings: x.findings || null, scores: x.scores };
}
export async function shareTake(data) {
  const name = `belt-take-${data.kind}-${data.setting || 'x'}-${data.made.slice(0, 19).replace(/[:T]/g, '-')}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  try {
    const f = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Belt take data' }); return 'shared'; }
  } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
// show or hide the export button and point it at this take
export function labButton(btn, make) {
  if (!btn) return;
  btn.hidden = !labOn();
  btn.onclick = async () => { btn.disabled = true; try { await shareTake(takeData(make())); } catch (e) { console.warn('belt lab: export', e); } btn.disabled = false; };
}
