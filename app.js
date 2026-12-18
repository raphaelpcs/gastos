const CFG = window.GASTOS_CONFIG, GL = window.GL;
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const API = "https://sheets.googleapis.com/v4/spreadsheets/" + CFG.SHEET_ID;
const brl = n => (n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = id => document.getElementById(id);
const dstr = s => { const d = new Date(Math.round((s - 25569) * 864e5)); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear(); };
const short = s => dstr(s).slice(0, 5);
const hojeSerial = () => { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 864e5 + 25569; };
const S = { rows: [], cfg: null, dict: [], sug: null, S: 0, tab: "painel", todas: false };
let token = null, exp = 0, tc = null;

function toast(t) { const m = $("msg"); m.textContent = t; m.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => m.style.display = "none", 2600); }

function pedeToken(prompt) {
  return new Promise((res, rej) => {
    if (!tc) tc = google.accounts.oauth2.initTokenClient({ client_id: CFG.CLIENT_ID, scope: SCOPE, callback: () => {} });
    tc.callback = r => { if (r.error) return rej(r); token = r.access_token; exp = Date.now() + (r.expires_in - 60) * 1000; localStorage.setItem("g_ok", "1"); res(); };
    tc.error_callback = e => rej(e);
    tc.requestAccessToken({ prompt });
  });
}
async function gapi(path, opt = {}) {
  if (!token || Date.now() > exp) await pedeToken(localStorage.getItem("g_ok") ? "" : "consent");
  const r = await fetch(API + path, { ...opt, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || r.status);
  return r.json();
}

async function carrega() {
  const rg = ["'Lançamentos'!A2:J", "Config!A3:B5", "Config!D3:G18", "Config!K3:L26", "'Dicionário'!A2:C"];
  const j = await gapi("/values:batchGet?" + rg.map(x => "ranges=" + encodeURIComponent(x)).join("&") + "&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER");
  const [L, C, Y, K, D] = j.valueRanges.map(v => v.values || []);
  S.rows = GL.parseRows(L); S.cfg = GL.parseConfig(C, Y, K); S.dict = D;
  S.sug = GL.montaSugestor(S.rows, D);
  if (!S.S) S.S = GL.cicloAtual(S.cfg.cycles, hojeSerial());
  monta();
}

function monta() {
  $("login")?.remove();
  $("nav").hidden = false; $("fat").hidden = false;
  const f = $("fat");
  f.innerHTML = S.cfg.cycles.map(c => `<option value="${c.idx}" ${c.idx === S.S ? "selected" : ""}>Fatura ${dstr(c.venc)} (${short(c.ini)}–${short(c.fim)})</option>`).join("");
  f.onchange = () => { S.S = +f.value; desenha(); };
  desenha();
}

const cicloSel = () => S.cfg.cycles.find(c => c.idx === S.S);
function desenha() {
  const itens = GL.itensDaFatura(S.rows, S.cfg, S.S), { m, tot } = GL.totais(itens);
  const c = cicloSel();
  const semCat = S.rows.filter(r => !r.cat && c && r.data >= c.ini && r.data <= c.fim);
  const nb = $("nfila"); nb.hidden = !semCat.length; nb.textContent = semCat.length;
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.t === S.tab));
  $("app").innerHTML = ({ painel: vPainel, fila: vFila, esc: vEsc, cfg: vCfg })[S.tab](itens, m, tot, semCat);
  ligaEventos();
}

function vPainel(itens, m, tot) {
  const c = cicloSel();
  const pes = { Débora: 0, Raphael: 0 }; itens.forEach(i => pes[i.pessoa === "Débora" ? "Débora" : "Raphael"] += i.parcela);
  const ordem = Object.keys(m).sort((a, b) => (m[b].Débora + m[b].Raphael) - (m[a].Débora + m[a].Raphael));
  let h = `<div class="card"><div class="mut">Fatura com vencimento ${dstr(c.venc)} · compras de ${dstr(c.ini)} a ${dstr(c.fim)}</div><div class="big">${brl(tot)}</div><div class="pp"><span>Raphael ${brl(pes.Raphael)}</span><span>Débora ${brl(pes.Débora)}</span></div></div><div class="card">`;
  h += ordem.map(k => {
    const t = m[k].Débora + m[k].Raphael, teto = S.cfg.tetos[k], p = teto ? t / teto : 0;
    return `<div class="cat"><div class="row"><b>${esc(k)}</b><b>${brl(t)}</b></div><div class="pp"><span>Raphael ${brl(m[k].Raphael)}</span><span>Débora ${brl(m[k].Débora)}</span>${teto ? `<span>${Math.round(p * 100)}% de ${brl(teto)}</span>` : ""}</div>${teto ? `<div class="bar"><i class="${p > 1 ? "x" : p > .8 ? "w" : ""}" style="width:${Math.min(100, p * 100)}%"></i></div>` : ""}</div>`;
  }).join("") || '<div class="mut">Sem lançamentos neste ciclo.</div>';
  return h + "</div>";
}

function vFila(_i, _m, _t, semCat) {
  const lista = (S.todas ? S.rows.filter(r => !r.cat) : semCat).sort((a, b) => b.data - a.data).slice(0, 60);
  let h = `<div class="row" style="margin-bottom:8px"><span class="mut">${lista.length} para classificar${S.todas ? " (todas)" : " neste ciclo"}</span><button class="s" id="tgTodas">${S.todas ? "Só este ciclo" : "Ver todas"}</button></div>`;
  h += lista.map(r => {
    const sg = S.sug(r.estab), pes = GL.pessoaDe(S.cfg.cards, r.cartao);
    return `<div class="card" data-r="${r.r}"><div class="row"><b>${esc(r.estab)}</b><b>${brl(r.valor)}</b></div><div class="mut">${short(r.data)} · ${esc(pes)}${r.parc > 1 ? " · " + r.parc + "x" : ""}</div>
    <div>${sg ? `<span class="chip sug" data-c="${esc(sg.cat)}" title="${sg.fonte}">✓ ${esc(sg.cat)}</span>` : ""}</div>
    <select class="sel" data-pick="${r.r}"><option value="">Outra categoria…</option>${S.cfg.cats.map(x => `<option>${esc(x)}</option>`).join("")}</select></div>`;
  }).join("") || '<div class="card mut">Tudo classificado 🎉</div>';
  return h;
}

function vEsc(itens) {
  const l = itens.filter(i => i.cat === "Escritório").sort((a, b) => a.data - b.data);
  const t = l.reduce((s, i) => s + i.parcela, 0);
  const txt = l.map(i => `${dstr(i.data)} - ${i.estab} - ${brl(i.parcela)}${i.n > 1 ? " (parcela " + i.i + "/" + i.n + ")" : ""}`).join("\n") + `\nTotal: ${brl(t)}`;
  window._escTxt = txt;
  return `<div class="card"><div class="mut">Reembolso MLMS · categoria Escritório</div><div class="big">${brl(t)}</div>${l.length ? '<button class="s" id="cp" style="margin-top:8px">Copiar lista</button>' : ""}</div><div class="card">` +
    (l.map(i => `<div class="cat row"><span>${short(i.data)} · ${esc(i.estab)}${i.n > 1 ? ` <span class="mut">(${i.i}/${i.n})</span>` : ""}</span><b>${brl(i.parcela)}</b></div>`).join("") || '<div class="mut">Nada em Escritório neste ciclo.</div>') + "</div>";
}

function vCfg() {
  return `<div class="card"><div class="mut" style="margin-bottom:8px">Teto mensal por categoria (R$). Vazio = sem teto.</div>` +
    S.cfg.cats.map((k, i) => `<div class="row cat"><span>${esc(k)}</span><input type="number" inputmode="decimal" min="0" step="10" data-teto="${i}" value="${S.cfg.tetos[k] || ""}"></div>`).join("") +
    `<button id="saveTetos" style="margin-top:12px;width:100%">Salvar tetos</button></div>`;
}

async function classifica(r, cat) {
  const row = S.rows.find(x => x.r === r), pes = GL.pessoaDe(S.cfg.cards, row.cartao);
  await gapi(`/values/${encodeURIComponent("'Lançamentos'!G" + r + ":I" + r)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [[cat, pes, "Confirmado ✅"]] }) });
  row.cat = cat; row.quem = pes; row.status = "Confirmado ✅";
  S.sug = GL.montaSugestor(S.rows, S.dict);
  toast("✓ " + row.estab + " → " + cat);
  desenha();
}

function ligaEventos() {
  document.querySelectorAll(".chip.sug").forEach(b => b.onclick = () => classifica(+b.closest("[data-r]").dataset.r, b.dataset.c).catch(e => toast("Erro: " + e.message)));
  document.querySelectorAll("select[data-pick]").forEach(s => s.onchange = () => s.value && classifica(+s.dataset.pick, s.value).catch(e => toast("Erro: " + e.message)));
  const tg = $("tgTodas"); if (tg) tg.onclick = () => { S.todas = !S.todas; desenha(); };
  const cp = $("cp"); if (cp) cp.onclick = () => navigator.clipboard.writeText(window._escTxt).then(() => toast("Lista copiada"));
  const sv = $("saveTetos"); if (sv) sv.onclick = async () => {
    const vals = S.cfg.cats.map((_, i) => { const v = document.querySelector(`[data-teto="${i}"]`).value; return [v === "" ? "" : Number(v)]; });
    try {
      await gapi(`/values/${encodeURIComponent("Config!L3:L" + (2 + vals.length))}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: vals }) });
      S.cfg.tetos = {}; S.cfg.cats.forEach((k, i) => { if (vals[i][0] > 0) S.cfg.tetos[k] = vals[i][0]; });
      toast("Tetos salvos");
    } catch (e) { toast("Erro: " + e.message); }
  };
}

document.querySelectorAll("nav button").forEach(b => b.onclick = () => { S.tab = b.dataset.t; if (S.cfg) desenha(); });
let tentou = false;
function entrar() {
  if (CFG.CLIENT_ID.startsWith("COLE")) { $("login").innerHTML = '<p class="mut">Falta colar o Client ID do Google em <b>config.js</b>.</p>'; return; }
  pedeToken(localStorage.getItem("g_ok") ? "" : "consent").then(carrega).catch(e => { $("login").innerHTML = '<p class="mut">Não consegui entrar (' + esc(e.error || e.message || e) + ').</p><button id="btnLogin">Tentar de novo</button>'; $("btnLogin").onclick = entrar; });
}
$("btnLogin").onclick = entrar;
window.addEventListener("load", () => { const t = setInterval(() => { if (window.google?.accounts && !tentou) { tentou = true; clearInterval(t); if (localStorage.getItem("g_ok")) entrar(); } }, 200); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
