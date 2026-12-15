"use strict";
const LS = "parkir-state-v2";
const $ = (s, r = document) => r.querySelector(s);
const rp = n => "Rp " + Math.round(n).toLocaleString("id-ID");
const fmtT = t => new Date(t).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" });

const defaultState = () => ({
  tariff: { mobil: { first: 5000, next: 3000 }, motor: { first: 2000, next: 1000 } },
  mode: "tetap", active: [], history: []
});
let state;
try { state = Object.assign(defaultState(), JSON.parse(localStorage.getItem(LS) || "{}")); } catch { state = defaultState(); }
const save = () => { try { localStorage.setItem(LS, JSON.stringify(state)); } catch {} };

let areas = [];
let current = null;   // area yang sedang dibuka
let selSlot = null;   // nomor slot terpilih

/* ---------- CSV ---------- */
async function loadCsv() {
  const txt = await (await fetch("data/parking.csv")).text();
  const lines = txt.trim().split(/\r?\n/);
  const head = lines.shift().split(",").map(s => s.trim());
  return lines.filter(Boolean).map(l => {
    const c = l.split(",").map(s => s.trim()), o = {};
    head.forEach((h, i) => o[h] = c[i]);
    return { id: Number(o.id), image: o.image, mask: o.mask, slots: [], loaded: false, hasData: false };
  });
}

/* ---------- Data slot (data/slots.json, hasil ekstraksi dari gambar boxes) ---------- */
// Status slot: 0 = kosong, 1 = terisi (ada mobil di gambar), 2 = lainnya (garis kuning)
async function loadSlots() {
  let data = {};
  try { data = await (await fetch("data/slots.json")).json(); } catch {}
  areas.forEach(a => {
    const d = data[a.id];
    a.hasData = !!(d && d.slots.length);
    a.slots = d ? d.slots.map((s, i) => ({ n: i + 1, p: s.p, s: s.s })) : [];
    a.loaded = true;
  });
  areas = areas.filter(a => a.hasData);   // area tanpa data slot tidak ditampilkan
}
function pointIn(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const slotClass = (s, byslot) => byslot[s.n] ? "sys" : s.s === 1 ? "used" : s.s === 2 ? "oth" : "";

/* ---------- Helper data ---------- */
const activeIn = id => state.active.filter(a => a.areaId === id);
const baseUsed = area => area.slots.filter(s => s.s !== 0).length;      // terisi menurut gambar
const usedCount = area => baseUsed(area) + activeIn(area.id).length;    // gambar + check-in sistem
const total = area => area.slots.length;
const freeCount = area => total(area) - usedCount(area);
const areaOcc = areaId => {
  const a = areas.find(x => x.id === areaId);
  return a && total(a) ? Math.min(100, usedCount(a) / total(a) * 100) : 0;
};
// Tarif dinamis: tarif/jam hasil fuzzy x jam (dibulatkan ke atas), motor 50%, dibulatkan ke Rp 500
const fuzzyFee = (type, start, end, areaId) => {
  const hours = (end - start) / 3600000;
  const rate = Fuzzy.compute(areaOcc(areaId), hours).rate * (type === "motor" ? 0.5 : 1);
  return Math.max(1000, Math.round(rate * Math.max(1, Math.ceil(hours)) / 500) * 500);
};
const feeFor = (type, start, end = Date.now(), areaId) => {
  if (state.mode === "fuzzy") return fuzzyFee(type, start, end, areaId);
  const t = state.tariff[type] || state.tariff.mobil;
  const hours = Math.max(1, Math.ceil((end - start) / 3600000));
  return t.first + (hours - 1) * t.next;
};
const dur = ms => { const m = Math.floor(ms / 60000); return `${Math.floor(m / 60)}j ${m % 60}m`; };

/* ---------- Render ---------- */
function renderStats() {
  const cap = areas.reduce((s, a) => s + total(a), 0);
  const used = areas.reduce((s, a) => s + usedCount(a), 0);
  const today = new Date().toDateString();
  const income = state.history.filter(h => new Date(h.end).toDateString() === today).reduce((s, h) => s + h.fee, 0);
  $("#stats").innerHTML = [
    ["Total slot", cap], ["Terisi", used], ["Kosong", Math.max(0, cap - used)],
    ["Check-in lewat sistem", state.active.length], ["Pendapatan hari ini", rp(income)]
  ].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join("");
}

function renderGrid() {
  const q = $("#search").value.trim(), f = $("#filter").value;
  const list = areas.filter(a => {
    if (q && !String(a.id).includes(q)) return false;
    if (f === "free" && !(a.hasData && usedCount(a) < total(a))) return false;
    if (f === "full" && !(a.hasData && usedCount(a) >= total(a))) return false;
    return true;
  });
  $("#grid").innerHTML = list.map(a => {
    const t = total(a), u = usedCount(a), pct = t ? Math.round(u / t * 100) : 0, full = t && u >= t;
    const badge = !a.hasData ? `<span class="badge full">Tanpa data</span>` : `<span class="badge ${full ? "full" : ""}">${full ? "Penuh" : "Tersedia"}</span>`;
    return `<div class="card" data-id="${a.id}">
      <div class="thumb" style="background-image:url('${a.image}')">${a.loaded && !a.hasData ? "Data slot belum tersedia" : ""}</div>
      <div class="body">
        <div class="row"><b>Area ${a.id}</b>${badge}</div>
        <small>${!a.loaded ? "Memuat…" : a.hasData ? `${freeCount(a)} kosong dari ${t} slot` : "Gambar atau mask belum ada"}</small>
        <div class="bar"><i class="${pct > 85 ? "hi" : ""}" style="width:${pct}%"></i></div>
      </div></div>`;
  }).join("") || `<div class="empty">Tidak ada area yang cocok.</div>`;
}

function renderActive() {
  const rows = state.active.slice().sort((a, b) => b.start - a.start);
  $("#activeTable").innerHTML = rows.length ? `<table><thead><tr><th>Plat</th><th>Jenis</th><th>Area</th><th>Slot</th><th>Masuk</th><th>Durasi</th><th>Biaya saat ini</th><th></th></tr></thead><tbody>` +
    rows.map(r => `<tr><td><b>${r.plate}</b></td><td>${r.type}</td><td>${r.areaId}</td><td>${r.slot}</td><td>${fmtT(r.start)}</td><td>${dur(Date.now() - r.start)}</td><td>${rp(feeFor(r.type, r.start, Date.now(), r.areaId))}</td><td><button class="btn" data-out="${r.id}">Check-out</button></td></tr>`).join("") +
    `</tbody></table>` : `<div class="empty">Belum ada kendaraan yang parkir.</div>`;
}

function renderHistory() {
  const rows = state.history.slice().sort((a, b) => b.end - a.end);
  $("#historyTable").innerHTML = rows.length ? `<table><thead><tr><th>Plat</th><th>Jenis</th><th>Area/Slot</th><th>Masuk</th><th>Keluar</th><th>Durasi</th><th>Biaya</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td><b>${r.plate}</b></td><td>${r.type}</td><td>${r.areaId}/${r.slot}</td><td>${fmtT(r.start)}</td><td>${fmtT(r.end)}</td><td>${dur(r.end - r.start)}</td><td>${rp(r.fee)}</td></tr>`).join("") +
    `</tbody></table>` : `<div class="empty">Belum ada riwayat.</div>`;
}

function renderTariff() {
  const f = $("#tariffForm");
  f.innerHTML = `<label>Mode tarif
      <select name="mode">
        <option value="tetap" ${state.mode === "tetap" ? "selected" : ""}>Tetap (jam pertama + jam berikutnya)</option>
        <option value="fuzzy" ${state.mode === "fuzzy" ? "selected" : ""}>Dinamis dengan Fuzzy Mamdani</option>
      </select></label>
    <p class="hint">Mode Fuzzy: tarif per jam dihitung dari okupansi area dan durasi parkir (lihat tab Fuzzy Mamdani). Motor dikenai 50% dari tarif mobil. Tarif tetap di bawah dipakai bila mode Tetap.</p>` + ["mobil", "motor"].map(t => `
    <fieldset style="border:1px solid var(--line);border-radius:10px">
      <legend style="text-transform:capitalize">${t}</legend>
      <label>Jam pertama (Rp)<input type="number" min="0" name="${t}-first" value="${state.tariff[t].first}"></label>
      <label>Tiap jam berikutnya (Rp)<input type="number" min="0" name="${t}-next" value="${state.tariff[t].next}"></label>
    </fieldset>`).join("") + `<button class="btn primary">Simpan tarif</button>`;
}

function refreshAll() { renderStats(); renderGrid(); renderActive(); renderHistory(); renderFuzzy(); if (current) renderDialog(); }

/* ---------- Dialog area ---------- */
async function openArea(id) {
  current = areas.find(a => a.id === id); selSlot = null;
  $("#dlgTitle").textContent = `Area ${current.id}`;
  const img = $("#areaImg");
  $("#imgHint").textContent = current.hasData ? "Status slot mengikuti gambar: slot yang sudah ada mobilnya tidak bisa dipakai check-in." : "Data slot untuk area ini belum tersedia (gambar atau mask belum ada di repo).";
  img.onload = () => drawOverlay();
  img.onerror = () => { img.removeAttribute("src"); $("#imgHint").textContent = "Gambar area tidak ditemukan. Pastikan file di folder images/ ada di repo."; drawOverlay(); };
  img.src = current.image;
  $("#areaDialog").showModal();
  renderDialog();
}

function renderDialog() {
  const a = current, act = activeIn(a.id);
  const byslot = Object.fromEntries(act.map(r => [r.slot, r]));
  $("#slotList").innerHTML = a.slots.map(s =>
    `<button type="button" class="slot ${slotClass(s, byslot)} ${selSlot === s.n ? "sel" : ""}" data-slot="${s.n}">${s.n}</button>`).join("");
  const info = $("#slotInfo"), form = $("#checkinForm");
  if (selSlot == null) { info.innerHTML = `<b>${freeCount(a)} slot kosong</b> dari ${total(a)} slot.<br>Klik slot hijau pada gambar atau daftar di bawah untuk check-in.`; form.classList.add("hidden"); }
  else if (byslot[selSlot]) {
    const r = byslot[selSlot]; form.classList.add("hidden");
    info.innerHTML = `<b>Slot ${selSlot}</b> — terisi<br>Plat: <b>${r.plate}</b> (${r.type})<br>Masuk: ${fmtT(r.start)}<br>Durasi: ${dur(Date.now() - r.start)}<br>
      <div class="fee">${rp(feeFor(r.type, r.start, Date.now(), r.areaId))}</div><button class="btn primary" data-out="${r.id}">Check-out &amp; bayar</button>`;
  } else {
    const sl = a.slots.find(s => s.n === selSlot);
    if (sl && sl.s === 1) { form.classList.add("hidden"); info.innerHTML = `<b>Slot ${selSlot}</b> — terisi<br>Pada gambar sudah ada kendaraan di slot ini, jadi tidak bisa untuk check-in.`; }
    else if (sl && sl.s === 2) { form.classList.add("hidden"); info.innerHTML = `<b>Slot ${selSlot}</b> — status lainnya<br>Slot ini bergaris kuning pada gambar (kategori ketiga di dataset), jadi tidak dipakai untuk check-in.`; }
    else { info.innerHTML = `<b>Slot ${selSlot}</b> — kosong. Isi data kendaraan untuk check-in.`; form.classList.remove("hidden"); }
  }
  drawOverlay();
}

function drawOverlay() {
  const cv = $("#overlay"), st = $("#stage");
  if (!current) return;
  const w = st.clientWidth, h = st.clientHeight;
  cv.width = w; cv.height = h;
  const cx = cv.getContext("2d"); cx.clearRect(0, 0, w, h);
  if (!$("#showMask").checked) return;
  const sys = new Set(activeIn(current.id).map(r => r.slot));
  current.slots.forEach(s => {
    const col = selSlot === s.n ? "#f0a500" : sys.has(s.n) ? "#8a4fd6" : s.s === 1 ? "#d9363e" : s.s === 2 ? "#e0a800" : "#1a9d55";
    cx.beginPath();
    s.p.forEach(([px, py], i) => i ? cx.lineTo(px * w, py * h) : cx.moveTo(px * w, py * h));
    cx.closePath();
    cx.fillStyle = col + (selSlot === s.n ? "70" : "38"); cx.strokeStyle = col; cx.lineWidth = selSlot === s.n ? 3 : 2;
    cx.fill(); cx.stroke();
    const mx = s.p.reduce((t, q) => t + q[0], 0) / s.p.length * w, my = s.p.reduce((t, q) => t + q[1], 0) / s.p.length * h;
    cx.font = "bold 12px system-ui"; cx.textAlign = "center"; cx.textBaseline = "middle";
    cx.lineWidth = 3; cx.strokeStyle = "rgba(0,0,0,.75)"; cx.strokeText(s.n, mx, my);
    cx.fillStyle = "#fff"; cx.fillText(s.n, mx, my);
  });
}

function checkout(id) {
  const i = state.active.findIndex(r => r.id === id);
  if (i < 0) return;
  const r = state.active[i], end = Date.now(), fee = feeFor(r.type, r.start, end, r.areaId);
  if (!confirm(`Check-out ${r.plate}\nDurasi ${dur(end - r.start)}\nBiaya ${rp(fee)}\n\nLanjutkan?`)) return;
  state.active.splice(i, 1);
  state.history.push({ ...r, end, fee });
  save(); selSlot = null; refreshAll();
}

/* ---------- Event ---------- */
document.addEventListener("click", e => {
  const tab = e.target.closest(".tab");
  if (tab) {
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".panel").forEach(p => p.classList.add("hidden"));
    $("#tab-" + tab.dataset.tab).classList.remove("hidden");
    refreshAll(); return;
  }
  const card = e.target.closest(".card"); if (card) return openArea(Number(card.dataset.id));
  const out = e.target.closest("[data-out]"); if (out) return checkout(out.dataset.out);
  const sl = e.target.closest("[data-slot]"); if (sl) { selSlot = Number(sl.dataset.slot); renderDialog(); }
});

$("#overlay").addEventListener("click", e => {
  const r = e.target.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const hit = current.slots.find(s => pointIn(s.p, x, y));
  if (hit) { selSlot = hit.n; renderDialog(); }
});
$("#showMask").addEventListener("change", drawOverlay);
$("#dlgClose").addEventListener("click", () => { $("#areaDialog").close(); });
$("#areaDialog").addEventListener("close", () => { current = null; selSlot = null; });
window.addEventListener("resize", () => current && drawOverlay());
$("#search").addEventListener("input", renderGrid);
$("#filter").addEventListener("change", renderGrid);

$("#checkinForm").addEventListener("submit", e => {
  e.preventDefault();
  const fd = new FormData(e.target), plate = fd.get("plate").toUpperCase().replace(/\s+/g, " ").trim();
  if (state.active.some(r => r.plate === plate)) return alert("Kendaraan dengan plat ini masih tercatat parkir.");
  const sl = current.slots.find(s => s.n === selSlot);
  if (!sl || sl.s !== 0) return alert("Slot ini sudah terisi atau tidak bisa dipakai.");
  if (state.active.some(r => r.areaId === current.id && r.slot === selSlot)) return alert("Slot sudah terisi.");
  state.active.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), areaId: current.id, slot: selSlot, plate, type: fd.get("type"), start: Date.now() });
  save(); e.target.reset(); refreshAll();
});

$("#tariffForm").addEventListener("submit", e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  state.mode = fd.get("mode") === "fuzzy" ? "fuzzy" : "tetap";
  ["mobil", "motor"].forEach(t => state.tariff[t] = { first: Number(fd.get(t + "-first")) || 0, next: Number(fd.get(t + "-next")) || 0 });
  save(); refreshAll(); alert("Tarif disimpan.");
});

$("#exportCsv").addEventListener("click", () => {
  const rows = [["plat", "jenis", "area", "slot", "masuk", "keluar", "biaya"]]
    .concat(state.history.map(r => [r.plate, r.type, r.areaId, r.slot, new Date(r.start).toISOString(), new Date(r.end).toISOString(), r.fee]));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv" }));
  a.download = "riwayat-parkir.csv"; a.click();
});
$("#resetAll").addEventListener("click", () => {
  if (confirm("Hapus semua data kendaraan dan riwayat?")) { state.active = []; state.history = []; save(); refreshAll(); }
});

/* ---------- Tab Fuzzy Mamdani ---------- */
const COL = { Rendah: "#1a9d55", Sedang: "#1f6feb", Tinggi: "#d9363e", Singkat: "#1a9d55", Lama: "#d9363e", Murah: "#1a9d55", Mahal: "#d9363e" };
const n3 = n => String(Math.round(n * 1000) / 1000);

function plot(x0, x1, curves, mark, unit) {
  const W = 320, H = 120, p = 20, X = x => p + (x - x0) / (x1 - x0) * (W - 2 * p), Y = y => H - 22 - y * (H - 40);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="plot"><line x1="${p}" y1="${Y(0)}" x2="${W - p}" y2="${Y(0)}" stroke="#9aa5b4"/>`;
  curves.forEach(c => {
    let d = "";
    for (let i = 0; i <= 200; i++) { const x = x0 + (x1 - x0) * i / 200; d += (i ? "L" : "M") + X(x).toFixed(1) + "," + Y(c.f(x)).toFixed(1); }
    if (c.fill) d += `L${X(x1)},${Y(0)}L${X(x0)},${Y(0)}Z`;
    s += `<path d="${d}" fill="${c.fill || "none"}" stroke="${c.color}" stroke-width="2"/>`;
  });
  if (mark != null) s += `<line x1="${X(mark)}" y1="${Y(0)}" x2="${X(mark)}" y2="${Y(1) - 4}" stroke="#d9363e" stroke-dasharray="4 3"/>`;
  return s + `<text x="${p}" y="${H - 6}" font-size="10" fill="#6b7685">${x0}</text><text x="${W - p}" y="${H - 6}" font-size="10" text-anchor="end" fill="#6b7685">${x1} ${unit}</text></svg>`;
}
const legend = names => `<div class="lg">${names.map(k => `<span><i style="background:${COL[k]}"></i>${k}</span>`).join("")}</div>`;

function renderFuzzy() {
  const out = $("#fzOut"); if (!out) return;
  const occ = Number($("#fzOcc").value), dur = Number($("#fzDur").value);
  $("#fzOccV").textContent = occ + " %"; $("#fzDurV").textContent = dur.toFixed(1) + " jam";
  const r = Fuzzy.compute(occ, dur);
  const curvesOf = defs => Object.keys(defs).map(k => ({ f: defs[k], color: COL[k] }));

  const rulesRows = r.rules.map(x => `<tr class="${x.alpha > 0 ? "on" : "off"}"><td>R${x.id}</td><td>Okupansi ${x.occ} AND Durasi ${x.dur}</td><td>Tarif ${x.out}</td><td>min(${n3(r.fo[x.occ])}; ${n3(r.fd[x.dur])}) = ${n3(x.alpha)}</td></tr>`).join("");
  const ptsRows = r.points.map(p => `<tr><td>${p.z}</td><td>${n3(p.mu)}</td><td>${n3(p.zmu)}</td></tr>`).join("");
  const motor = Math.max(1000, Math.round(r.rate * 0.5 * Math.max(1, Math.ceil(dur)) / 500) * 500);
  const mobil = Math.max(1000, Math.round(r.rate * Math.max(1, Math.ceil(dur)) / 500) * 500);

  out.innerHTML = `<div class="fz">
    <h4>1. Fuzzifikasi</h4>
    <div class="fzgrid">
      <div><b>Okupansi = ${occ}%</b>${legend(["Rendah", "Sedang", "Tinggi"])}${plot(0, 100, curvesOf(Fuzzy.OCC), occ, "%")}
        <table class="tbl-sm"><tr><td>Rendah</td><td>Sedang</td><td>Tinggi</td></tr><tr><td>${n3(r.fo.Rendah)}</td><td>${n3(r.fo.Sedang)}</td><td>${n3(r.fo.Tinggi)}</td></tr></table></div>
      <div><b>Durasi = ${dur.toFixed(1)} jam</b>${legend(["Singkat", "Lama"])}${plot(0, 5, curvesOf(Fuzzy.DUR), dur, "jam")}
        <table class="tbl-sm"><tr><td>Singkat</td><td>Lama</td></tr><tr><td>${n3(r.fd.Singkat)}</td><td>${n3(r.fd.Lama)}</td></tr></table></div>
    </div>

    <h4>2. Inferensi (operator AND = min)</h4>
    <table class="tbl-sm"><thead><tr><th>Rule</th><th>Kondisi</th><th>Hasil</th><th>α</th></tr></thead><tbody>${rulesRows}</tbody></table>

    <h4>3. Agregasi (operator max)</h4>
    <div class="fzgrid">
      <div>${legend(["Murah", "Sedang", "Mahal"])}
        <table class="tbl-sm"><tr><td>Murah</td><td>Sedang</td><td>Mahal</td></tr><tr><td>${n3(r.agg.Murah)}</td><td>${n3(r.agg.Sedang)}</td><td>${n3(r.agg.Mahal)}</td></tr></table></div>
      <div>${plot(0, 10, [...Object.keys(Fuzzy.OUT).map(k => ({ f: Fuzzy.OUT[k], color: COL[k] + "88" })), { f: z => Math.max(...Object.keys(Fuzzy.OUT).map(k => Math.min(r.agg[k], Fuzzy.OUT[k](z)))), color: "#1f6feb", fill: "rgba(31,111,235,.22)" }], r.z, "ribu Rp")}</div>
    </div>

    <h4>4. Defuzzifikasi (centroid, titik diskrit z = 0 sampai 10)</h4>
    <div class="fzgrid">
      <table class="tbl-sm"><thead><tr><th>z</th><th>μ(z)</th><th>z · μ(z)</th></tr></thead><tbody>${ptsRows}
        <tr><th>Jumlah</th><th>${n3(r.sumMu)}</th><th>${n3(r.sumZMu)}</th></tr></tbody></table>
      <div>z* = Σ(z · μ) / Σμ = ${n3(r.sumZMu)} / ${n3(r.sumMu)} = <b>${r.z.toFixed(2)}</b>
        <div class="res">Tarif = <b>${rp(r.rate)}</b> / jam (mobil)</div>
        <p class="hint">Contoh biaya untuk ${Math.max(1, Math.ceil(dur))} jam: mobil ${rp(mobil)}, motor ${rp(motor)} (motor 50%, dibulatkan ke Rp 500, minimal Rp 1.000).<br>Durasi di atas 5 jam dihitung sebagai 5 jam saat menentukan tarif per jam.</p></div>
    </div></div>`;
}
$("#fzOcc").addEventListener("input", renderFuzzy);
$("#fzDur").addEventListener("input", renderFuzzy);
$("#fzSync").addEventListener("click", () => {
  const cap = areas.reduce((s, a) => s + total(a), 0), used = areas.reduce((s, a) => s + usedCount(a), 0);
  $("#fzOcc").value = cap ? Math.round(used / cap * 100) : 0; renderFuzzy();
});

/* ---------- Start ---------- */
(async function init() {
  renderTariff();
  try { areas = await loadCsv(); } catch (err) {
    $("#grid").innerHTML = `<div class="empty">Gagal memuat data/parking.csv. Buka lewat server (GitHub Pages), bukan file:// langsung.</div>`; return;
  }
  renderGrid(); renderStats();
  await loadSlots(); refreshAll();
  setInterval(() => { renderActive(); }, 60000);
})();
