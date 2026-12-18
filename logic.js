// Lógica pura (sem rede): ciclos, parcelas, totais, sugestão de categoria.
(function (root) {
  const norm = s => String(s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

  // linhas cruas da aba Lançamentos (A2:J) -> objetos; r = nº da linha na planilha
  function parseRows(vals) {
    const out = [];
    vals.forEach((a, i) => {
      if (!a || typeof a[0] !== "number") return;
      out.push({ r: i + 2, data: a[0], estab: String(a[2] || ""), valor: Number(a[3]) || 0,
        parc: Math.max(1, parseInt(a[4], 10) || 1), cartao: String(a[5] || ""), cat: String(a[6] || ""),
        quem: String(a[7] || ""), status: String(a[8] || "") });
    });
    return out;
  }

  // Config: cartões (A3:B5), ciclos (D3:G18), categorias+teto (K3:L26)
  function parseConfig(C, Y, K) {
    const cards = (C || []).filter(x => x && x[0]).map(x => ({ k: String(x[0]), v: String(x[1] || "") }));
    const cycles = (Y || []).filter(x => x && typeof x[0] === "number").map(x => ({ ini: x[0], fim: x[1], venc: x[2], idx: x[3] }));
    const cats = [], tetos = {};
    (K || []).forEach(x => { if (x && x[0]) { cats.push(String(x[0])); const t = Number(x[1]); if (t > 0) tetos[String(x[0])] = t; } });
    return { cards, cycles, cats, tetos };
  }

  const pessoaDe = (cards, cartao) => {
    const dig = (String(cartao).match(/\d{3,4}/) || [""])[0];
    const c = cards.find(x => x.k === cartao) || cards.find(x => dig && x.k.indexOf(dig) !== -1);
    return c ? c.v : "Raphael";
  };

  const faturaIdx = (cycles, serial) => {
    let idx = 0;
    for (const c of cycles) if (c.ini <= serial) idx = c.idx;
    return idx;
  };

  const cicloAtual = (cycles, hoje) => (cycles.find(c => c.ini <= hoje && hoje <= c.fim) || cycles[cycles.length - 1] || {}).idx;

  // itens (parcelas) que caem na fatura S
  function itensDaFatura(rows, cfg, S) {
    const out = [];
    for (const r of rows) {
      const k = faturaIdx(cfg.cycles, r.data);
      if (k > 0 && k <= S && S < k + r.parc)
        out.push({ ...r, k, n: r.parc, i: S - k + 1, parcela: r.valor / r.parc, pessoa: pessoaDe(cfg.cards, r.cartao) });
    }
    return out;
  }

  function totais(itens) {
    const m = {};
    let tot = 0;
    for (const it of itens) {
      const c = it.cat || "Sem categoria";
      (m[c] = m[c] || { Débora: 0, Raphael: 0 })[it.pessoa === "Débora" ? "Débora" : "Raphael"] += it.parcela;
      tot += it.parcela;
    }
    return { m, tot };
  }

  // sugestão: histórico (mesmo nome normalizado -> categoria mais frequente), depois Dicionário (maior chave contida)
  function montaSugestor(rows, dict) {
    const hist = {};
    for (const r of rows) if (r.cat) { const k = norm(r.estab); (hist[k] = hist[k] || {})[r.cat] = (hist[k][r.cat] || 0) + 1; }
    const d = (dict || []).filter(x => x && x[0]).map(x => [norm(x[0]), String(x[1] || "")]).filter(x => x[0] && x[1]).sort((a, b) => b[0].length - a[0].length);
    return estab => {
      const k = norm(estab), h = hist[k];
      if (h) { const e = Object.entries(h).sort((a, b) => b[1] - a[1]); return { cat: e[0][0], fonte: "histórico" }; }
      for (const [chave, cat] of d) if (k.indexOf(chave) !== -1) return { cat, fonte: "dicionário" };
      return null;
    };
  }

  const api = { norm, parseRows, parseConfig, pessoaDe, faturaIdx, cicloAtual, itensDaFatura, totais, montaSugestor };
  if (typeof module !== "undefined") module.exports = api; else root.GL = api;
})(this);
