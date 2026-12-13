// Demonstrações de técnica em primeira pessoa: animações curtas e sem interação, desenhadas no próprio jogo (canvas).
// São ilustrativas. Se `data/demos.json` (ou um vídeo gravado) existir para o mesmo id, o jogo pode trocar a animação pelo vídeo real.
// Sem DOM além do canvas recebido; sem dependências.

export const DEMOS = {
  maos: {
    titulo: 'Higienização das mãos', icone: '🧼',
    passos: [
      { t: 'Retire adornos e molhe as mãos e os punhos com água.', d: 4.5, cena: 'molhar' },
      { t: 'Ensaboe bem e esfregue palma com palma.', d: 5, cena: 'palmas' },
      { t: 'Esfregue o dorso de cada mão com a palma da outra.', d: 5, cena: 'dorso' },
      { t: 'Entrelace os dedos e esfregue entre eles.', d: 5, cena: 'dedos' },
      { t: 'Esfregue os polegares e as pontas dos dedos (unhas) na palma oposta.', d: 5, cena: 'polegar' },
      { t: 'Enxágue, seque com papel toalha e feche a torneira com o papel, sem tocar nela.', d: 6, cena: 'secar' },
    ],
  },
  pa: {
    titulo: 'Aferição da pressão arterial', icone: '🩺',
    passos: [
      { t: 'Pessoa sentada, em repouso, com o braço apoiado na altura do coração.', d: 4.5, cena: 'posicao' },
      { t: 'Escolha o manguito do tamanho do braço e ajuste 2–3 cm acima da dobra do cotovelo.', d: 5, cena: 'manguito' },
      { t: 'Posicione o estetoscópio sobre a artéria braquial, na dobra do cotovelo.', d: 4.5, cena: 'estetoscopio' },
      { t: 'Insufle rapidamente até cerca de 30 mmHg acima do ponto em que o pulso some.', d: 5, cena: 'insuflar' },
      { t: 'Desinsufle devagar (2–3 mmHg por segundo) e ouça: o 1º som é a sistólica; quando some, a diastólica.', d: 8, cena: 'desinsuflar' },
      { t: 'Registre os valores e informe a pessoa. Se estiverem alterados, repita e comunique a enfermagem.', d: 5, cena: 'registro' },
    ],
  },
  glicemia: {
    titulo: 'Glicemia capilar', icone: '🩸',
    passos: [
      { t: 'Higienize as mãos, calce as luvas e separe o material (lanceta, fita, aparelho, algodão e álcool).', d: 4.5, cena: 'luvas' },
      { t: 'Limpe a ponta do dedo com algodão e álcool 70% e espere secar.', d: 5, cena: 'limpar' },
      { t: 'Puncione a lateral da ponta do dedo com a lanceta.', d: 4.5, cena: 'puncionar' },
      { t: 'Encoste a fita na gota de sangue, sem espremer o dedo.', d: 5, cena: 'fita' },
      { t: 'Aguarde a leitura e registre o valor. Oriente e comunique valores alterados.', d: 5.5, cena: 'leitura' },
      { t: 'Descarte a lanceta na caixa de perfurocortantes. Tire as luvas e higienize as mãos.', d: 5, cena: 'descarte' },
    ],
  },
};

/** Qual demonstração acompanha cada ação executada (id da ação → lista de demonstrações). */
export const DEMO_DA_ACAO = {
  triagem: ['maos', 'pa', 'glicemia'],
  sala_espera: ['pa'],
  curativos: ['maos'],
  aferir: ['pa'],
  esterilizar: ['maos'],
};
export const demoDaAcao = (id) => DEMO_DA_ACAO[id] || null;

/* ---------- desenho ---------- */
const DLARG = 360, DALT = 270;
function dsombra(hex, k) {
  const n = parseInt(hex.slice(1), 16), r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
  return `rgb(${r},${g},${b})`;
}
function drr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
const dsuave = (p) => p * p * (3 - 2 * p);
const dlim01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const dps = (a, b, p) => a + (b - a) * p;

/** Mão em primeira pessoa: (x, y) é o punho; a mão aponta para cima (ang gira). */
function dmao(c, x, y, ang, e, o) {
  const cor = o.luva || o.pele, borda = dsombra(cor.startsWith('#') ? cor : '#8899aa', 0.78);
  c.save(); c.translate(x, y); c.rotate(ang); c.scale(e, e);
  c.fillStyle = o.manga || '#f4f7f8'; drr(c, -30, 22, 60, 140, 12); c.fill();
  c.fillStyle = cor; c.strokeStyle = borda; c.lineWidth = 2;
  drr(c, -20, -6, 40, 34, 9); c.fill();
  drr(c, -27, -62, 54, 62, 17); c.fill(); c.stroke();
  const abre = o.abre === undefined ? 0.1 : o.abre;
  for (let i = 0; i < 4; i++) {
    const h = [34, 41, 38, 30][i];
    c.save(); c.translate(-20 + i * 13.3, -56); c.rotate((i - 1.5) * abre); drr(c, -6.4, -h, 12.8, h + 8, 6.4); c.fill(); c.stroke(); c.restore();
  }
  c.save(); c.translate(o.esq ? 26 : -26, -16); c.rotate((o.esq ? 1 : -1) * (0.95 - (o.polegar || 0))); drr(c, -7, -33, 14, 40, 7); c.fill(); c.stroke(); c.restore();
  if (o.espuma) {
    c.fillStyle = 'rgba(255,255,255,0.92)'; c.strokeStyle = 'rgba(180,200,215,0.9)'; c.lineWidth = 1;
    for (let i = 0; i < o.espuma; i++) { const a = i * 2.399, r = 8 + ((i * 37) % 26); c.beginPath(); c.arc(Math.cos(a) * r * 0.9, -30 + Math.sin(a) * r * 1.1, 5 + (i % 4) * 2, 0, 7); c.fill(); c.stroke(); }
  }
  c.restore();
}

function paredeEPia(c, agua) {
  const g = c.createLinearGradient(0, 0, 0, DALT); g.addColorStop(0, '#e8f1f3'); g.addColorStop(1, '#cfe0e4'); c.fillStyle = g; c.fillRect(0, 0, DLARG, DALT);
  c.strokeStyle = 'rgba(120,150,160,0.25)'; c.lineWidth = 1;
  for (let x = 0; x < DLARG; x += 36) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 150); c.stroke(); }
  for (let y = 0; y < 150; y += 36) { c.beginPath(); c.moveTo(0, y); c.lineTo(DLARG, y); c.stroke(); }
  c.fillStyle = '#b6c3c8'; c.fillRect(0, 168, DLARG, 102);
  c.fillStyle = '#dfe7ea'; drr(c, 40, 176, 280, 94, 14); c.fill();
  c.fillStyle = '#9fb0b6'; drr(c, 162, 12, 36, 14, 5); c.fill(); c.fillRect(174, 24, 12, 30); drr(c, 168, 50, 24, 12, 4); c.fill();
  if (agua) { c.strokeStyle = 'rgba(80,160,225,0.85)'; c.lineWidth = 5; c.lineCap = 'round'; for (let i = 0; i < 5; i++) { const o = ((agua.t * 3 + i * 0.2) % 1); c.beginPath(); c.moveTo(180 + (i - 2) * 1.5, 62 + o * 60); c.lineTo(180 + (i - 2) * 1.5, 62 + o * 60 + 22); c.stroke(); } c.lineCap = 'butt'; }
}

const CENAS = {
  molhar(c, t, p, o) {
    paredeEPia(c, { t });
    dmao(c, 135, 262, -0.28, 1.15, { ...o, abre: 0.25, polegar: 0.2, esq: true }); dmao(c, 225, 262, 0.28, 1.15, { ...o, abre: 0.25, polegar: 0.2 });
    c.fillStyle = 'rgba(120,190,240,0.7)'; for (let i = 0; i < 7; i++) { const a = ((t * 2 + i / 7) % 1); c.beginPath(); c.arc(150 + i * 10 + Math.sin(i) * 6, 150 - a * 12, 3, 0, 7); c.fill(); }
  },
  palmas(c, t, p, o) {
    paredeEPia(c); const m = Math.sin(t * 6) * 16;
    dmao(c, 168, 262 + m, 0.04, 1.2, { ...o, espuma: 22, esq: true }); dmao(c, 194, 262 - m, -0.04, 1.2, { ...o, espuma: 22 });
  },
  dorso(c, t, p, o) {
    paredeEPia(c); const m = Math.sin(t * 5) * 14, troca = p > 0.5;
    dmao(c, troca ? 215 : 150, 266, troca ? 0.1 : -0.1, 1.2, { ...o, espuma: 14, esq: !troca, abre: 0.05 });
    dmao(c, troca ? 145 + m : 220 + m, 218, troca ? 1.35 : -1.35, 1.2, { ...o, espuma: 10, esq: troca });
  },
  dedos(c, t, p, o) {
    paredeEPia(c); const m = (Math.sin(t * 5) + 1) * 8;
    dmao(c, 140 + m, 262, 0.42, 1.2, { ...o, espuma: 16, esq: true, abre: 0.18 }); dmao(c, 222 - m, 262, -0.42, 1.2, { ...o, espuma: 16, abre: 0.18 });
  },
  polegar(c, t, p, o) {
    paredeEPia(c); const r = Math.sin(t * 6) * 0.18;
    dmao(c, 170, 264, -0.08, 1.2, { ...o, espuma: 10, abre: -0.12, polegar: 0.5, esq: true }); dmao(c, 205, 258, 0.5 + r, 1.15, { ...o, espuma: 14, abre: -0.15, polegar: 0.3 });
  },
  secar(c, t, p, o) {
    paredeEPia(c, p < 0.35 ? { t } : null);
    if (p < 0.35) { dmao(c, 150, 262, -0.2, 1.15, { ...o, espuma: Math.round(16 * (1 - p / 0.35)), esq: true }); dmao(c, 212, 262, 0.2, 1.15, { ...o, espuma: Math.round(16 * (1 - p / 0.35)) }); return; }
    const q = dlim01((p - 0.35) / 0.4), fim = p > 0.75;
    c.fillStyle = '#ffffff'; c.strokeStyle = '#c9d3d6'; c.lineWidth = 2; drr(c, 120, 110, 120, 110, 6); c.fill(); c.stroke();
    c.strokeStyle = '#e1e8ea'; for (let y = 124; y < 214; y += 14) { c.beginPath(); c.moveTo(128, y); c.lineTo(232, y); c.stroke(); }
    const m = fim ? 0 : Math.sin(q * 18) * 8;
    dmao(c, 150 + m, 262, -0.25, 1.12, { ...o, esq: true }); dmao(c, 212 - m, 262, 0.25, 1.12, o);
    if (fim) { c.fillStyle = '#9fb0b6'; drr(c, 162, 12, 36, 14, 5); c.fill(); c.fillStyle = '#ffffff'; drr(c, 166, 28, 28, 34, 5); c.fill(); c.strokeStyle = '#c9d3d6'; c.stroke(); }
  },

  /* ----- pressão arterial ----- */
  _mesa(c) {
    c.fillStyle = '#e6eef0'; c.fillRect(0, 0, DLARG, DALT);
    c.fillStyle = 'rgba(120,150,160,0.18)'; for (let i = 0; i < 6; i++) c.fillRect(0, i * 28, DLARG, 1);
    c.fillStyle = '#b98a5a'; c.fillRect(0, 168, DLARG, 102); c.fillStyle = '#a57649'; c.fillRect(0, 168, DLARG, 6);
  },
  _braco(c, x0) {
    const pele = '#d9a577', borda = '#a8774e';
    c.fillStyle = pele; c.strokeStyle = borda; c.lineWidth = 2;
    drr(c, x0, 122, DLARG + 40 - x0, 50, 22); c.fill(); c.stroke();
    c.fillStyle = '#e6edf0'; drr(c, 300, 108, 110, 80, 10); c.fill();
    c.strokeStyle = 'rgba(160,100,60,0.5)'; c.beginPath(); c.arc(x0 + 40, 148, 14, 1.2, 2.8); c.stroke();
  },
  _manguito(c, x, pressao) {
    const e = pressao === undefined ? 0 : pressao / 260 * 6;
    c.fillStyle = '#3b6fa8'; c.strokeStyle = '#27507d'; c.lineWidth = 2; drr(c, x, 113 - e, 82, 68 + 2 * e, 10); c.fill(); c.stroke();
    c.fillStyle = '#5b8fc4'; for (let i = 0; i < 3; i++) c.fillRect(x + 8 + i * 24, 120 - e, 14, 54 + 2 * e);
    c.strokeStyle = '#1f3d63'; c.lineWidth = 4; c.beginPath(); c.moveTo(x + 6, 172 + e); c.bezierCurveTo(x - 30, 215, 240, 220, 290, 242); c.stroke();
  },
  _mostrador(c, valor) {
    c.save(); c.translate(70, 212);
    c.fillStyle = '#f5f7f8'; c.strokeStyle = '#2d3a40'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 50, 0, 7); c.fill(); c.stroke();
    c.lineWidth = 1.5; c.fillStyle = '#2d3a40'; c.font = '9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let v = 0; v <= 260; v += 20) { const a = Math.PI * 0.75 + (v / 260) * Math.PI * 1.5; c.beginPath(); c.moveTo(Math.cos(a) * 42, Math.sin(a) * 42); c.lineTo(Math.cos(a) * 48, Math.sin(a) * 48); c.stroke(); if (v % 40 === 0) c.fillText(String(v), Math.cos(a) * 33, Math.sin(a) * 33); }
    const a = Math.PI * 0.75 + (valor / 260) * Math.PI * 1.5; c.strokeStyle = '#c0392b'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 38, Math.sin(a) * 38); c.stroke();
    c.fillStyle = '#2d3a40'; c.beginPath(); c.arc(0, 0, 4, 0, 7); c.fill(); c.restore();
  },
  _pera(c, aperto) {
    c.save(); c.translate(292, 246); c.scale(1 + aperto * 0.1, 1 - aperto * 0.14);
    c.fillStyle = '#2f3b41'; c.beginPath(); c.ellipse(0, 0, 30, 20, 0, 0, 7); c.fill(); c.restore();
  },
  _estetoscopio(c, x, y) {
    c.strokeStyle = '#2d3a40'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + 10, y + 70, 120, 230, 120, 270); c.stroke();
    c.fillStyle = '#9fb0b6'; c.strokeStyle = '#2d3a40'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 12, 0, 7); c.fill(); c.stroke();
  },
  posicao(c, t, p, o) {
    CENAS._mesa(c); CENAS._braco(c, 60);
    c.setLineDash([6, 5]); c.strokeStyle = '#d33f49'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 147); c.lineTo(DLARG, 147); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#d33f49'; c.font = 'bold 13px sans-serif'; c.textAlign = 'left'; c.fillText('altura do coração', 12, 136);
    dmao(c, 120, 262, 0.1, 1.0, { ...o, esq: true }); 
  },
  manguito(c, t, p, o) {
    CENAS._mesa(c); CENAS._braco(c, 60);
    const x = dps(330, 226, dsuave(dlim01(p * 1.6))); CENAS._manguito(c, x);
    c.strokeStyle = '#d33f49'; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(150, 100); c.lineTo(150, 118); c.moveTo(226, 100); c.lineTo(226, 118); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#d33f49'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.fillText('2–3 cm', 188, 98);
    dmao(c, dps(330, 262, dsuave(dlim01(p * 1.6))), 250, -0.5, 1.0, o);
  },
  estetoscopio(c, t, p, o) {
    CENAS._mesa(c); CENAS._braco(c, 60); CENAS._manguito(c, 226);
    const q = dsuave(dlim01(p * 1.5)), x = dps(120, 195, q), y = dps(250, 160, q);
    CENAS._estetoscopio(c, x, y); dmao(c, x + 8, y + 46, 0.15, 0.9, { ...o, esq: true });
  },
  insuflar(c, t, p, o) {
    const v = dps(0, 180, dsuave(p)); CENAS._mesa(c); CENAS._braco(c, 60); CENAS._manguito(c, 226, v);
    CENAS._estetoscopio(c, 195, 160); CENAS._mostrador(c, v);
    const ap = (Math.sin(t * 9) + 1) / 2; CENAS._pera(c, ap); dmao(c, 292, 262 - ap * 6, -0.1, 1.0, o);
    c.fillStyle = '#2d3a40'; c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.fillText(Math.round(v) + ' mmHg', 70, 150);
  },
  desinsuflar(c, t, p, o) {
    const v = dps(180, 55, p); CENAS._mesa(c); CENAS._braco(c, 60); CENAS._manguito(c, 226, v * 0.3);
    CENAS._estetoscopio(c, 195, 160); CENAS._mostrador(c, v);
    CENAS._pera(c, 0); dmao(c, 292, 262, -0.1, 1.0, { ...o, abre: 0.2 });
    c.fillStyle = '#2d3a40'; c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.fillText(Math.round(v) + ' mmHg', 70, 150);
    if (v < 124 && v > 78) { const b = (t * 1.6) % 1; c.strokeStyle = `rgba(211,63,73,${1 - b})`; c.lineWidth = 3; c.beginPath(); c.arc(195, 160, 14 + b * 26, 0, 7); c.stroke(); c.fillStyle = '#d33f49'; c.font = 'bold 14px sans-serif'; c.fillText('tum', 238, 120 - b * 10); }
    if (v <= 124 && v > 118) { c.fillStyle = '#d33f49'; c.font = 'bold 13px sans-serif'; c.fillText('1º som: sistólica', 250, 95); }
    if (v <= 80) { c.fillStyle = '#2f7d4f'; c.font = 'bold 13px sans-serif'; c.fillText('sons somem: diastólica', 250, 95); }
  },
  registro(c, t, p, o) {
    CENAS._mesa(c);
    c.fillStyle = '#fffdf3'; c.strokeStyle = '#c9c2a3'; c.lineWidth = 2; drr(c, 90, 70, 190, 150, 8); c.fill(); c.stroke();
    c.strokeStyle = '#dcd6bb'; for (let y = 96; y < 210; y += 20) { c.beginPath(); c.moveTo(102, y); c.lineTo(268, y); c.stroke(); }
    c.fillStyle = '#2d3a40'; c.font = 'bold 15px sans-serif'; c.textAlign = 'left'; c.fillText('PA:', 108, 92);
    const txt = '120 x 80 mmHg', n = Math.round(txt.length * dsuave(dlim01(p * 1.4))); c.font = 'bold 22px sans-serif'; c.fillText(txt.slice(0, n), 108, 128);
    dmao(c, 260, 262, -0.45, 1.0, { ...o, abre: -0.2 });
  },

  /* ----- glicemia capilar ----- */
  _dedo(c, x) {
    c.fillStyle = '#d9a577'; c.strokeStyle = '#a8774e'; c.lineWidth = 2; drr(c, x, 118, DLARG + 40 - x, 34, 17); c.fill(); c.stroke();
    c.fillStyle = '#f1d4b8'; drr(c, x + 3, 122, 20, 12, 6); c.fill();
  },
  luvas(c, t, p, o) {
    CENAS._mesa(c);
    const itens = [[70, 150, '#fff', 'algodão'], [150, 150, '#9fb0b6', 'lanceta'], [230, 150, '#e8eef0', 'fita'], [300, 150, '#cfd8dc', 'aparelho']];
    itens.forEach(([x, y, cor, nome]) => { c.fillStyle = cor; c.strokeStyle = '#7b8b92'; c.lineWidth = 2; drr(c, x - 22, y - 12, 44, 24, 8); c.fill(); c.stroke(); c.fillStyle = '#2d3a40'; c.font = '11px sans-serif'; c.textAlign = 'center'; c.fillText(nome, x, y + 30); });
    const q = dsuave(dlim01(p * 1.5)); dmao(c, 130, 262, 0.1, 1.1, { ...o, esq: true, luva: q > 0.5 ? '#6fb8e8' : undefined }); dmao(c, 230, 262, -0.1, 1.1, { ...o, luva: q > 0.5 ? '#6fb8e8' : undefined });
  },
  limpar(c, t, p, o) {
    CENAS._mesa(c); CENAS._dedo(c, 140); const luva = '#6fb8e8';
    dmao(c, 250, 262, -0.4, 1.0, { ...o, luva, esq: true, abre: -0.15, polegar: 0.5 });
    const a = Math.sin(t * 8) * 8; c.fillStyle = '#fff'; c.strokeStyle = '#b8c4c9'; c.lineWidth = 2; c.beginPath(); c.arc(155 + a, 140, 15, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#4a90c2'; c.font = '11px sans-serif'; c.textAlign = 'center'; c.fillText('álcool 70%', 160, 108);
  },
  puncionar(c, t, p, o) {
    CENAS._mesa(c); CENAS._dedo(c, 140); const luva = '#6fb8e8'; const q = dsuave(dlim01(p * 1.8)), clique = p > 0.55;
    dmao(c, 250, 262, -0.4, 1.0, { ...o, luva, esq: true, abre: -0.15, polegar: 0.5 });
    c.save(); c.translate(dps(230, 158, q), dps(60, 112, q)); c.rotate(0.9);
    c.fillStyle = '#9fb0b6'; drr(c, -8, -40, 16, 60, 6); c.fill(); c.fillStyle = '#e35d6a'; drr(c, -8, -44, 16, 18, 6); c.fill(); c.restore();
    if (clique) { c.fillStyle = '#c0392b'; c.beginPath(); c.arc(146, 140, 2 + (p - 0.55) * 10, 0, 7); c.fill(); }
  },
  fita(c, t, p, o) {
    CENAS._mesa(c); CENAS._dedo(c, 140); const luva = '#6fb8e8'; const q = dsuave(dlim01(p * 1.5));
    c.fillStyle = '#c0392b'; c.beginPath(); c.arc(146, 142, 6, 0, 7); c.fill();
    dmao(c, 250, 262, -0.4, 1.0, { ...o, luva, esq: true, abre: -0.15, polegar: 0.5 });
    c.save(); c.translate(dps(300, 170, q), dps(220, 150, q)); c.rotate(-0.55); c.fillStyle = '#cfd8dc'; c.strokeStyle = '#7b8b92'; c.lineWidth = 2; drr(c, -26, -6, 130, 52, 8); c.fill(); c.stroke();
    c.fillStyle = '#eef3f5'; drr(c, -48, 8, 36, 12, 3); c.fill(); c.stroke(); c.restore();
  },
  leitura(c, t, p, o) {
    CENAS._mesa(c); const luva = '#6fb8e8';
    c.fillStyle = '#cfd8dc'; c.strokeStyle = '#6a7b83'; c.lineWidth = 3; drr(c, 80, 70, 200, 130, 14); c.fill(); c.stroke();
    c.fillStyle = '#c7d9c0'; drr(c, 98, 88, 164, 60, 8); c.fill(); c.stroke();
    c.fillStyle = '#26332c'; c.textAlign = 'center'; c.font = 'bold 30px monospace';
    c.fillText(p < 0.55 ? String(Math.max(1, 5 - Math.floor(p / 0.55 * 5))) : '98', 180, 128);
    if (p >= 0.55) { c.font = '12px monospace'; c.fillText('mg/dL', 236, 142); }
    dmao(c, 110, 262, 0.35, 1.0, { ...o, luva, esq: true }); dmao(c, 250, 262, -0.35, 1.0, { ...o, luva });
  },
  descarte(c, t, p, o) {
    CENAS._mesa(c); const luva = '#6fb8e8', q = dsuave(dlim01(p * 1.6));
    c.fillStyle = '#f2c230'; c.strokeStyle = '#9b7a10'; c.lineWidth = 3; drr(c, 130, 90, 100, 100, 8); c.fill(); c.stroke();
    c.fillStyle = '#2d3a40'; c.fillRect(150, 100, 60, 8); c.font = '30px sans-serif'; c.textAlign = 'center'; c.fillText('⚠️', 180, 156);
    c.save(); c.translate(dps(250, 182, q), dps(200, 92, q)); c.rotate(0.5 - q * 0.5); c.fillStyle = '#9fb0b6'; drr(c, -7, -34, 14, 50, 5); c.fill(); c.fillStyle = '#e35d6a'; drr(c, -7, -38, 14, 14, 5); c.fill(); c.restore();
    dmao(c, dps(262, 200, q), 262, -0.3, 1.0, { ...o, luva, abre: -0.1, polegar: 0.6 });
  },
};

/** Cria um reprodutor no canvas. Devolve { iniciar(), parar(), pular() }. */
export function criarDemo(canvas, id, op) {
  const def = DEMOS[id], o = { pele: (op && op.pele) || '#eab98e' };
  const ctx = canvas.getContext('2d');
  let raf = 0, ini = 0, passo = -1, rodando = false;
  const dur = def.passos.reduce((s, x) => s + x.d, 0);
  function dquadro(agora) {
    if (!rodando) return;
    if (!ini) ini = agora;
    const t = (agora - ini) / 1000;
    if (t >= dur) { rodando = false; if (op && op.aoFim) op.aoFim(); return; }
    let a = 0, k = 0;
    while (k < def.passos.length - 1 && t >= a + def.passos[k].d) { a += def.passos[k].d; k++; }
    if (k !== passo) { passo = k; if (op && op.aoPasso) op.aoPasso(def.passos[k].t, k, def.passos.length); }
    const lt = t - a, p = dlim01(lt / def.passos[k].d);
    const sx = canvas.width / DLARG, sy = canvas.height / DALT;
    ctx.setTransform(sx, 0, 0, sy, 0, 0); ctx.clearRect(0, 0, DLARG, DALT);
    try { CENAS[def.passos[k].cena](ctx, lt, p, o); } catch (e) { if (typeof window !== "undefined") window.__demoErro = String(e && e.stack || e); /* a demonstração nunca deve derrubar o jogo */ }
    // viés de primeira pessoa: leve vinheta
    const g = ctx.createRadialGradient(DLARG / 2, DALT / 2, DALT * 0.45, DLARG / 2, DALT / 2, DALT * 0.95); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.28)'); ctx.fillStyle = g; ctx.fillRect(0, 0, DLARG, DALT);
    raf = requestAnimationFrame(dquadro);
  }
  return {
    iniciar() { rodando = true; ini = 0; passo = -1; raf = requestAnimationFrame(dquadro); },
    parar() { rodando = false; cancelAnimationFrame(raf); },
    duracao: dur,
  };
}
