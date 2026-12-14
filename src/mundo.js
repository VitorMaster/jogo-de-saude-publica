// Mundo em tempo real (estilo "vida simulada"). O jogador controla UM personagem — um morador (paciente) ou um
// profissional da unidade — e todos os demais agem sozinhos. Sem DOM. Os desfechos de saúde continuam vindo do
// motor (engine.js); aqui nascem o comportamento (hábitos), a rotina, a fila e as ações da equipe.
import { clamp, rnd, rint } from './rng.js';
import { climaDoDia, climaAgora } from './clima.js';
import { nivelDe, nvPaciente, nvAfazer, nvBloco, somaPontos, NIVEIS, NV_PACIENTE, NV_AFAZER } from './nivel.js';
import {
  avancarMes, achaPessoa, achaFamilia, todasPessoas, adesao, sintomasDengueVisiveis, CONDS,
  acaoVisita, acaoMedir, acaoConsulta, acaoOrientar, acaoMutirao, acaoTratamento,
  cuidadoDiario, acaoCuidador, pedirCuidador, encaminharReferencia, criterioReferencia, dependencia, copagamento, estratoHAS,
} from './engine.js';

const CAMINHAVEL = new Set(['.', ',', 'c', 'F', '_', '+']);
export const MIN_DIA = 1440;
export const DIAS_MES = 30;
const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const PAPEIS = ['acs', 'tecnico', 'enfermeiro', 'medico'];

/* ---------- Configuração por cenário ---------- */
function mesclar(a, b) {
  for (const k of Object.keys(b || {})) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = mesclar(a[k] && typeof a[k] === 'object' ? a[k] : {}, b[k]);
    else a[k] = b[k];
  }
  return a;
}

/** Junta regras gerais + cenário escolhido. */
export function montarCfg(base, id) {
  const c = base.cenarios.cenarios[id];
  const game = mesclar(JSON.parse(JSON.stringify(base.game)), c.game);
  return {
    game, cond: base.cond, territorio: c.territorio, cenario: { id, ...c },
    modelos: base.cenarios.modelos, objetos: base.cenarios.objetos, terreno: base.cenarios.terreno, pisos: base.cenarios.pisos, papeis: base.cenarios.papeis,
  };
}

/* ---------- Tempo ---------- */
export const diaDoJogo = (s) => Math.floor(s.mundo.min / MIN_DIA);
export const diaSemana = (s) => (diaDoJogo(s) + 1) % 7; // o jogo começa numa terça-feira
export const minutoDoDia = (s) => s.mundo.min % MIN_DIA;
export function rotuloRelogio(s) {
  const m = Math.floor(minutoDoDia(s));
  return `${DIAS_SEMANA[diaSemana(s)]} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export const diaDoMes = (s) => (diaDoJogo(s) % DIAS_MES) + 1;

/** Minutos de jogo por segundo real a 1×: devagar no expediente (7h–17h), mais rápido à noite. */
export function minutosPorSegundo(s, profissional = false) {
  const h = minutoDoDia(s) / 60;
  if (profissional && (h >= 22 || h < 6)) return 60; // madrugada sem expediente: passa em ritmo ultrarrápido para o profissional
  if (h >= 7 && h < 17) return 3;
  if (h >= 17 && h < 22) return 5;
  return 12;
}

/** Tempo agora (4D: chuva, calor e vento mudam o que as pessoas fazem e a proliferação do mosquito). */
export function climaDe(S, cfg) {
  const dia = climaDoDia(S.mes, diaDoJogo(S), cfg.cenario.id);
  return { dia, agora: climaAgora(dia, minutoDoDia(S) / 60) };
}

/* ---------- Mapa ---------- */
const ruidoM = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function construirMapa(cfg) {
  const m = cfg.cenario.mapa;
  const { w, h } = m;
  const idx = (x, y) => y * w + x;
  const terr = new Array(w * h).fill(m.base);
  const piso = new Array(w * h).fill(null);
  const objs = [];
  const casas = {};
  let ubs = null;
  const lugares = [];

  for (const r of m.retangulos || []) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (x >= 0 && y >= 0 && x < w && y < h) terr[idx(x, y)] = r.c;
  }
  for (const s of m.carimbos) {
    // casas e apartamentos mudam de padrão conforme a classe da família (baixa/média/alta)
    const famCasa = s.casa ? (cfg.cenario.territorio.familias || []).find((f) => f.id === s.casa) : null;
    const padrao = famCasa && cfg.modelos[`${s.m}_${famCasa.classe}`] ? famCasa.classe : null;
    const mod = cfg.modelos[padrao ? `${s.m}_${padrao}` : s.m];
    const linhas = [...mod.linhas];
    if (s.flip) linhas.reverse();
    const info = { modelo: s.m, padrao, x: s.x, y: s.y, w: linhas[0].length, h: linhas.length, casa: s.casa || null, predio: s.predio || null, porta: null, piso: cfg.pisos[mod.piso] };
    linhas.forEach((ln, j) => {
      for (let i = 0; i < ln.length; i++) {
        const ch = ln[i], x = s.x + i, y = s.y + j, k = idx(x, y);
        if (ch === ' ') continue;
        if (ch === '#') { terr[k] = '#'; continue; }
        piso[k] = cfg.pisos[mod.piso];
        if (ch === '+') {
          terr[k] = '+';
          if (j === 0 || j === linhas.length - 1) {
            const dir = j === 0 ? -1 : 1;
            info.porta = { x, y, fora: { x, y: y + dir }, dentro: { x, y: y - dir } };
          }
        } else if (ch === '_') terr[k] = '_';
        else if (cfg.objetos[ch]) { terr[k] = '_'; objs.push({ t: ch, x, y, casa: s.casa || null, lugar: s.m }); }
      }
    });
    if (s.casa) casas[s.casa] = info;
    if (s.m === 'ubs') ubs = info;
    lugares.push(info);
  }
  for (const o of m.objetos || []) objs.push({ t: o.t, x: o.x, y: o.y, casa: null, lugar: 'publico' });

  // decoração de fundo (prédios, igreja, celeiro, lago…): ocupa terreno e bloqueia a passagem
  const decoracao = (cfg.cenario.decoracao || []).map((d) => ({ ...d }));
  const bloqDecor = new Set();
  for (const d of decoracao) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) bloqDecor.add(idx(x, y));
  // árvores decorativas: moldura do mapa e áreas de grama, sempre longe de ruas, portas e prédios
  const ocupado = new Set([...objs.map((o) => idx(o.x, o.y)), ...bloqDecor]);
  const gramado = (x, y) => x >= 0 && y >= 0 && x < w && y < h && terr[idx(x, y)] === ',' && !bloqDecor.has(idx(x, y));
  const planta = (x, y) => { const k = idx(x, y); if (!ocupado.has(k) && (terr[k] === ',' || terr[k] === 'c')) { ocupado.add(k); objs.push({ t: 'T', x, y, casa: null, lugar: 'decor', decor: true }); } };
  for (let x = 3; x < w - 2; x += 4) { planta(x, 1); planta(x, h - 2); }
  for (let y = 3; y < h - 2; y += 4) { planta(1, y); planta(w - 2, y); }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    if (!gramado(x, y) || ruidoM(x, y, 3) < 0.9) continue;
    let ok = true;
    for (let dy = -2; dy <= 2 && ok; dy++) for (let dx = -2; dx <= 2; dx++) if (!gramado(x + dx, y + dy)) { ok = false; break; }
    if (ok) planta(x, y);
  }

  const bloq = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) if (!CAMINHAVEL.has(terr[k])) bloq[k] = 1;
  for (const o of objs) bloq[idx(o.x, o.y)] = 1;
  for (const k of bloqDecor) bloq[k] = 1;

  const porTipo = {};
  for (const o of objs) (porTipo[o.t] = porTipo[o.t] || []).push(o);
  return { w, h, terr, piso, objs, casas, ubs, lugares, bloq, porTipo, decoracao };
}

const caminhavel = (W, x, y) => x >= 0 && y >= 0 && x < W.w && y < W.h && !W.bloq[y * W.w + x];

function pontosDeUso(W, o) {
  if (o.pontos) return o.pontos;
  o.pontos = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: o.x + dx, y: o.y + dy })).filter((q) => caminhavel(W, q.x, q.y));
  return o.pontos;
}

function caminhoAte(W, sx, sy, alvos) {
  const { w, h } = W;
  const objetivo = new Set(alvos.map((q) => q.y * w + q.x));
  const ini = Math.round(sy) * w + Math.round(sx);
  if (objetivo.has(ini)) return [];
  const prev = new Int32Array(w * h).fill(-2);
  prev[ini] = -1;
  const fila = [ini];
  for (let qi = 0; qi < fila.length; qi++) {
    const c = fila[qi];
    const cx = c % w, cy = (c / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const k = ny * w + nx;
      if (prev[k] !== -2 || W.bloq[k]) continue;
      prev[k] = c;
      if (objetivo.has(k)) {
        const rota = [];
        for (let t = k; t !== ini; t = prev[t]) rota.push({ x: t % w, y: (t / w) | 0 });
        return rota.reverse();
      }
      fila.push(k);
    }
  }
  return null;
}

/* ---------- Estado persistente do mundo (S.mundo) ---------- */
const NECESSIDADES = ['fome', 'energia', 'higiene', 'disp', 'humor'];
export const ROTULO_NEC = { fome: ['🍽️', 'Fome'], energia: ['😴', 'Energia'], higiene: ['🚿', 'Higiene'], disp: ['🏃', 'Disposição'], humor: ['😊', 'Humor'] };

function contadoresNovos() {
  return { exMin: 0, sedMin: 0, saudavel: 0, fast: 0, sonoMin: 0, humorSoma: 0, humorN: 0, trabMin: 0, pescaMin: 0, cafe: false, almoco: false, jantar: false };
}

export function iniciarEstadoMundo(S) {
  const M = { v: 2, min: 6 * 60, rng: (S.seed ^ 0x9e3779b9) >>> 0 || 7, needs: {}, dia: {}, intencao: {}, fumar: {}, remedios: {}, cuidou: {}, cuidadosDia: {} };
  for (const p of todasPessoas(S)) {
    M.needs[p.id] = { fome: rint(M, 60, 95), energia: rint(M, 70, 100), higiene: rint(M, 60, 95), disp: rint(M, 50, 90), humor: rint(M, 55, 90) };
    M.dia[p.id] = contadoresNovos();
    M.intencao[p.id] = { atividade: 0, alimentacao: 0, sono: 0, estresse: 0 };
    M.fumar[p.id] = 8 * 60 + rint(M, 0, 120);
    M.remedios[p.id] = { dias: 0, hoje: false };
  }
  S.mundo = M;
}

/** Define quem o jogador será: { modo: 'paciente', pid } ou { modo: 'profissional', papel }. */
export function escolherPersonagem(S, escolha) {
  S.jogador = { ...escolha, vontade: true, seguir: true, notas: [] };
}

/* ---------- Criação do mundo em execução (não é salvo; é reconstruído) ---------- */
export function criarMundo(S, cfg) {
  const W = construirMapa(cfg);
  W.agentes = [];
  W.ordens = [];
  W.tarefasACS = [];
  W.agenda = {}; // afazeres do dia de cada profissional (não é salvo)
  W.pedidos = []; W.pedSeq = 0; // pedidos à coordenação (enfermeira)
  W.apoio = {}; // até quando cada profissional trabalha mais rápido após discutir um caso
  W.reuniao = null; W.ultReuniao = null;
  W.vel = (cfg.cenario.mundo.velocidade || 1) * 0.7; // caminhar mais devagar (só visual; o relógio do jogo não muda)
  W.msgs = [];
  W.relatorio = null;
  W.sinal = 0;
  for (const f of S.familias) for (const p of f.pessoas) W.agentes.push(novoAgente('res', p.id, { pid: p.id }));
  sincronizarEquipe(W, S); sincronizarCuidadores(W, S);
  const j = S.jogador;
  for (const a of W.agentes) {
    a.jogador = !!j && ((a.k === 'res' && j.modo === 'paciente' && a.pid === j.pid) || (a.k === 'staff' && j.modo === 'profissional' && a.papel === j.papel && a.ind === 0));
    if (a.k === 'res') posicionarEmCasa(W, S, a);
  }
  return W;
}

function novoAgente(k, id, extra) {
  return { k, id, x: 0, y: 0, path: [], acao: null, pend: null, facing: 1, vis: false, espera: null, atend: null, tarefa: null, fila: [], proximos: [], pausa: 0, ocioso: 0, jogador: false, ...extra };
}

export function numACS(S) { return 1 + S.predios.acs; }
const duracaoConsulta = (S) => 30 - 5 * Math.max(0, S.predios.consultorio - 1);

export function sincronizarEquipe(W, S) {
  const quer = [['tecnico', 1], ['enfermeiro', 1], ['medico', 1], ['acs', numACS(S)]];
  for (const [papel, n] of quer) {
    for (let i = 0; i < n; i++) {
      const id = `${papel}-${i}`;
      if (!W.agentes.some((a) => a.id === id)) W.agentes.push(novoAgente('staff', id, { papel, ind: i }));
    }
  }
}

function posicionarEmCasa(W, S, a) {
  const casa = W.casas[achaPessoa(S, a.pid).familiaId];
  const q = casa.porta.dentro;
  a.x = q.x; a.y = q.y; a.path = []; a.acao = null; a.pend = null; a.vis = true; a.proximos = [];
}

/** Troca o personagem controlado sem reiniciar a história (mesmo mundo, mesmo tempo). */
export function trocarPersonagem(W, S, escolha) {
  for (const a of W.agentes) if (a.jogador) { a.jogador = false; a.fila = []; a.proximos = []; a.path = []; a.pend = null; soltaAfazer(W, a); if (a.k === 'res' && a.acao && a.acao.k !== 'dormir') a.acao = null; }
  escolherPersonagem(S, escolha);
  const novo = W.agentes.find((a) => (a.k === 'res' && escolha.modo === 'paciente' && a.pid === escolha.pid) || (a.k === 'staff' && escolha.modo === 'profissional' && a.papel === escolha.papel && a.ind === 0));
  if (novo) { novo.jogador = true; novo.fila = []; novo.ocioso = 0; if (novo.k === 'res') novo.procurou = false; }
  W.sinal++;
  return novo;
}

export const agenteJogador = (W) => W.agentes.find((a) => a.jogador) || null;

/* ---------- Utilidades ---------- */
const hash = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; };

function objetosDe(W, tipo, casa) {
  return (W.porTipo[tipo] || []).filter((o) => (casa === undefined ? true : casa ? o.casa === casa : o.casa === null));
}
function irPara(W, a, alvos) {
  const rota = caminhoAte(W, a.x, a.y, alvos);
  if (!rota) return false;
  a.path = rota;
  return true;
}
function escolhe(M, opcoes) {
  const total = opcoes.reduce((t, [, w]) => t + w, 0);
  let r = rnd(M) * total;
  for (const [k, w] of opcoes) { r -= w; if (r <= 0) return k; }
  return opcoes[0][0];
}
function vizinhosDe(W, x, y) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: Math.round(x) + dx, y: Math.round(y) + dy })).filter((q) => caminhavel(W, q.x, q.y));
}

export function ubsAberta(W, S, cfg, medico = false) {
  const [ini, fim] = cfg.cenario.mundo.expediente;
  const m = minutoDoDia(S), dow = diaSemana(S);
  if (dow > 4 || m < ini * 60 || m >= fim * 60) return false;
  if (medico && !cfg.cenario.mundo.medicoDias.includes(dow)) return false;
  return true;
}

/** Rótulos do que cada nível libera (para o aviso de subida de nível). */
function liberadoNoNivel(S, cfg, n) {
  const j = S.jogador, l = [];
  if (j.modo === 'paciente') {
    const nomes = { cozinhar_rapido: 'comer algo rápido', ler: 'ler na poltrona', praca: 'sentar na praça', lanche: 'lanche na lanchonete', fumar: 'fumar', ir_praca: 'ir à praça', academia: 'academia', pescar: 'pescar', pedir_cuidador: 'pedir um cuidador' };
    for (const id of Object.keys(NV_PACIENTE)) if (NV_PACIENTE[id] === n && nomes[id]) l.push(nomes[id]);
  } else {
    for (const d of AFAZERES[j.papel] || []) if (nvAfazer(j.papel, d.id) === n) l.push(d.rot.charAt(0).toLowerCase() + d.rot.slice(1));
    if (nvBloco('equipe') === n) l.push('conversar com colegas e reuniões de equipe');
    if (j.papel === 'enfermeiro' && nvBloco('pedidos') === n) l.push('pedidos da equipe (coordenação)');
    if (j.papel === 'acs' && nvBloco('mutirao') === n) l.push('mutirão contra focos');
  }
  return l;
}
export function ganhaPontos(W, S, cfg, n) {
  const novo = somaPontos(S, n);
  if (!novo) return;
  const lib = liberadoNoNivel(S, cfg, novo);
  avisar(W, S, `🎉 Nível ${novo} — ${NIVEIS[novo - 1].nome}! ${lib.length ? 'Novas ações liberadas: ' + lib.join('; ') + '.' : 'Continue praticando.'}`, 'bom');
}

function avisar(W, S, texto, tipo = 'info', extra = {}) {
  W.msgs.push({ texto, tipo, ...extra });
  S.diario.push({ mes: S.mes, ano: S.ano, tipo, texto, ...extra });
  if (S.diario.length > 600) S.diario.splice(0, S.diario.length - 500); // limita o tamanho do salvamento
}

/* ---------- Ações dos moradores ---------- */
// pose/onde dizem ao desenho como mostrar: 'objeto' = em cima do móvel; 'frente' = de pé/sentado ao lado, olhando para ele.
export const ACOES = {
  dormir: { ic: '💤', rot: 'Dormindo', obj: 'B', casa: true, dur: 720, max: 720, pose: 'deitar', onde: 'objeto', ef: (n, dt) => { n.energia += 0.1 * dt; n.fome -= 0.02 * dt; }, fim: (n) => n.energia >= 97, cont: 'sonoMin' },
  descansar: { ic: '🛏️', rot: 'Descansando na cama', obj: 'B', casa: true, dur: 90, pose: 'deitar', onde: 'objeto', ef: (n, dt) => { n.energia += 0.06 * dt; n.humor += 0.05 * dt; } },
  doente: { ic: '🤒', rot: 'Acamado(a), com febre', obj: 'B', casa: true, dur: 240, pose: 'deitar', onde: 'objeto', ef: (n, dt) => { n.energia += 0.03 * dt; n.humor -= 0.02 * dt; } },
  banho: { ic: '🚿', rot: 'Tomando banho', obj: 'C', casa: true, dur: 15, pose: 'banho', onde: 'objeto', ef: (n, dt) => { n.higiene += 6 * dt; } },
  cozinhar: { ic: '🍳', rot: 'Cozinhando', obj: 'G', casa: true, dur: 14, pose: 'cozinhar', onde: 'frente', ef: (n, dt) => { n.fome += 0.5 * dt; } },
  comer_mesa: { ic: '🍽️', rot: 'Fazendo a refeição', obj: 'm', casa: true, dur: 14, pose: 'comer', onde: 'frente', cadeira: true, ef: (n, dt) => { n.fome += 3.4 * dt; }, fimC: (c, p, int, M, a) => { if (a.refeicao && a.refeicao.saudavel === false) c.fast++; else c.saudavel++; } },
  lanche: { ic: '🍔', rot: 'Comendo um lanche', obj: 'L', dur: 20, pose: 'comer', onde: 'frente', ef: (n, dt) => { n.fome += 4.5 * dt; n.humor += 0.4 * dt; }, fimC: (c) => { c.fast++; } },
  ler: { ic: '📖', rot: 'Lendo', obj: 'N', casa: true, dur: 45, pose: 'ler', onde: 'objeto', ef: (n, dt) => { n.humor += 0.25 * dt; n.disp -= 0.02 * dt; }, cont: 'sedMin' },
  tv: { ic: '📺', rot: 'Assistindo TV', obj: 'S', casa: true, dur: 60, pose: 'sentar', onde: 'objeto', ef: (n, dt) => { n.humor += 0.18 * dt; n.disp -= 0.04 * dt; }, cont: 'sedMin' },
  praca: { ic: '🌳', rot: 'Descansando na praça', obj: 'P', dur: 40, pose: 'sentar', onde: 'objeto', ef: (n, dt) => { n.humor += 0.3 * dt; n.disp += 0.05 * dt; } },
  academia: { ic: '🏋️', rot: 'Exercitando-se', obj: 'A', dur: 40, pose: 'exercitar', onde: 'frente', ef: (n, dt) => { n.disp += 0.8 * dt; n.humor += 0.2 * dt; }, cont: 'exMin' },
  trabalho: { ic: '💼', rot: 'Trabalhando', obj: 'O', dur: 120, pose: 'digitar', onde: 'frente', cadeira: true, ef: (n, dt) => { n.disp -= 0.03 * dt; n.humor -= 0.04 * dt; }, cont: 'trabMin' },
  roca: { ic: '🌽', rot: 'Trabalhando na roça', obj: 'R', dur: 120, pose: 'enxada', onde: 'frente', ef: (n, dt) => { n.disp += 0.1 * dt; n.humor -= 0.03 * dt; n.fome -= 0.02 * dt; }, cont: 'trabMin', exLeve: 0.15 },
  escola: { ic: '📚', rot: 'Estudando', obj: 'E', dur: 120, pose: 'digitar', onde: 'frente', cadeira: true, ef: (n, dt) => { n.humor += 0.02 * dt; }, cont: 'trabMin' },
  fumar: { ic: '🚬', rot: 'Fumando', dur: 6, local: 'porta', pose: 'fumar', onde: 'local', ef: (n, dt) => { n.humor += 0.8 * dt; } },
  conversar: { ic: '💬', rot: 'Conversando', dur: 25, local: 'rua', pose: 'falar', onde: 'local', ef: (n, dt) => { n.humor += 0.3 * dt; n.disp += 0.05 * dt; } },
  caminhar: { ic: '🚶', rot: 'Fazendo uma caminhada', dur: 1, local: 'rua', pose: 'parado', onde: 'local', ef: (n, dt) => { n.disp += 0.5 * dt; n.humor += 0.2 * dt; }, andarExercicio: true },
  remedio: { ic: '💊', rot: 'Tomando o remédio', obj: 'G', casa: true, dur: 2, pose: 'comer', onde: 'frente', fimC: (c, p, int, M) => { const r = M.remedios[p.id]; if (!r.hoje) { r.hoje = true; r.dias += 1; } } },
  esperar: { ic: '⏳', rot: 'Esperando', dur: 5, pose: 'parado', onde: 'local' },
  acamado: { ic: '🛌', rot: 'Acamado(a), dependendo de cuidados', obj: 'B', casa: true, dur: 600, pose: 'deitar', onde: 'objeto', ef: (n, dt) => { n.energia += 0.02 * dt; }, fim: () => false },
  cuidar: { ic: '🤲', rot: 'Cuidando de quem está acamado(a)', obj: 'B', casa: true, dur: 20, pose: 'parado', onde: 'frente', fimC: (c, p) => registraCuidado(p) },
  spinning: { ic: '🚴', rot: 'Aula de spinning', obj: 'y', dur: 40, pose: 'exercitar', onde: 'frente', ef: (n, dt) => { n.disp += 1.0 * dt; n.humor += 0.25 * dt; n.fome -= 0.03 * dt; }, cont: 'exMin' },
  danca: { ic: '💃', rot: 'Aula de dança', obj: 'd', dur: 40, pose: 'danca', onde: 'objeto', ef: (n, dt) => { n.disp += 0.7 * dt; n.humor += 0.55 * dt; }, cont: 'exMin' },
  pedalar: { ic: '🚲', rot: 'Passeando de bicicleta', dur: 1, local: 'rua', pose: 'parado', onde: 'local', ef: (n, dt) => { n.disp += 0.7 * dt; n.humor += 0.3 * dt; }, andarExercicio: true, bike: true },
  doces: { ic: '🍩', rot: 'Comendo doces e salgadinhos', obj: 'c', dur: 15, pose: 'comer', onde: 'frente', ef: (n, dt) => { n.fome += 3.2 * dt; n.humor += 0.7 * dt; }, fimC: (c) => { c.fast += 1.5; } },
  pescar: { ic: '🎣', rot: 'Pescando no lago', obj: 'f', dur: 50, pose: 'pescar', onde: 'objeto', ef: (n, dt) => { n.humor += 0.35 * dt; n.disp -= 0.02 * dt; n.fome -= 0.02 * dt; }, cont: 'pescaMin' },
  farmacia: { ic: '💊', rot: 'Comprando remédio na farmácia', obj: 'I', dur: 8, pose: 'parado', onde: 'frente', fimC: (c, p) => compraRemedio(p) },
};
export const ACOES_INFO = ACOES;
export const ROTULO_ACAO = Object.fromEntries(Object.entries(ACOES).map(([k, v]) => [k, v.rot]));

/* ---------- Sintomas (o que o paciente sente) ---------- */
export function sintomasDe(S, cfg, pid) {
  const p = achaPessoa(S, pid);
  const dia = diaDoJogo(S);
  const out = [];
  if (p.dengue.ativa) out.push(...cfg.cond.dengue.queixas.slice(0, 3));
  for (const id of ['dm', 'dep']) {
    if (p.cond[id].estagio >= 2 && !p.cond[id].ctrl) { const q = cfg.cond[id].queixas; out.push(q[hash(`${pid}${id}${Math.floor(dia / 4)}`) % q.length]); }
  }
  if (S.mundo.needs[pid].energia < 25) out.push('cansaço');
  return [...new Set(out)];
}

/* ---------- Cuidadores, acamados e compra de remédio ---------- */
let CTX = null; // { W, S, cfg } do passo em andamento (usado pelas ações que mexem em dinheiro e cuidado)
const acamadoDe = (S, p) => todasPessoas(S).find((q) => q.acamado && q.cuidador && q.cuidador.pid === p.id && !q.internado) || null;

/** Um cuidado foi prestado: as necessidades do acamado são atendidas e o dia conta para a qualidade do cuidado. */
function registraCuidado(cuidador) {
  const { S } = CTX, M = S.mundo;
  const q = cuidador.cuidador !== undefined && cuidador.acamado ? cuidador : acamadoDe(S, cuidador);
  if (!q) return;
  const n = M.needs[q.id];
  n.fome = clamp(n.fome + 30, 0, 100); n.higiene = clamp(n.higiene + 30, 0, 100); n.humor = clamp(n.humor + 6, 0, 100);
  M.cuidou[q.id] = minutoDoDia(S);
  M.cuidadosDia[q.id] = (M.cuidadosDia[q.id] || 0) + 1;
}

/** O paciente compra o remédio em falta na Farmácia Popular (parte do preço) com o dinheiro da família. */
function compraRemedio(p) {
  const { W, S, cfg } = CTX;
  const f = achaFamilia(S, p.familiaId);
  const pagos = [];
  for (const id of [...p.semRemedio]) {
    const v = copagamento(cfg, id);
    if (f.saldo >= v) { f.saldo -= v; p.semRemedio = p.semRemedio.filter((x) => x !== id); pagos.push(`${cfg.cond[id].nome} R$ ${v}`); }
  }
  avisar(W, S, pagos.length ? `💊 Remédio comprado na Farmácia Popular (${pagos.join('; ')}). Saldo da família: R$ ${f.saldo}.` : `💸 Sem dinheiro para o remédio na Farmácia Popular (saldo R$ ${f.saldo}). Procure a unidade de saúde.`, pagos.length ? 'bom' : 'alerta', { pessoaId: p.id });
}

/** Garante um cuidador (figura no mapa) para quem tem cuidador contratado; remove quando deixa de existir. */
export function sincronizarCuidadores(W, S) {
  for (const f of S.familias) for (const p of f.pessoas) {
    if (!p.cuidador || p.cuidador.tipo !== 'contratado') continue;
    const id = `cuid-${p.id}`;
    if (!W.agentes.some((a) => a.id === id)) W.agentes.push(novoAgente('cuid', id, { pid: p.id, papel: 'cuidador' }));
  }
  W.agentes = W.agentes.filter((a) => { if (a.k !== 'cuid') return true; const p = achaPessoa(S, a.pid); return p && p.cuidador && p.cuidador.tipo === 'contratado'; });
}

function passoCuidador(W, S, cfg, a, dt) {
  const p = achaPessoa(S, a.pid), m = minutoDoDia(S);
  if (m < 7 * 60 || m >= 19 * 60 || p.internado) { a.vis = false; a.path = []; a.acao = null; a.alvo = null; return; }
  if (!a.vis) { const q = W.casas[p.familiaId].porta.dentro; a.x = q.x; a.y = q.y; a.vis = true; a.path = []; a.acao = null; }
  if (a.path.length) { mover(a, dt, W.vel); return; }
  if (a.alvo && !a.acao) { a.acao = { k: a.alvo.k, obj: a.alvo.obj, restante: a.alvo.k === 'cuidar' ? 20 : 15 }; a.alvo = null; return; }
  if (a.acao) {
    a.acao.restante -= dt;
    if (a.acao.restante <= 0) { if (a.acao.k === 'cuidar') registraCuidado(p); a.acao = null; a.ocioso = 0; }
    return;
  }
  a.ocioso = (a.ocioso || 0) + dt;
  if (a.ocioso < 40) return;
  a.ciclo = ((a.ciclo || 0) + 1) % 3;
  const tipo = a.ciclo === 0 ? 'cozinhar' : 'cuidar', obj = objetosDe(W, tipo === 'cozinhar' ? 'G' : 'B', p.familiaId)[0];
  if (obj && irPara(W, a, pontosDeUso(W, obj))) a.alvo = { k: tipo, obj };
}

/* ---------- Decisão autônoma ("vontade própria") ---------- */
function decidir(W, S, cfg, a, p, f, n, c, int) {
  if (p.acamado) return { k: 'acamado', dur: 600 };
  const M = S.mundo, m = minutoDoDia(S), dow = diaSemana(S), util = dow < 5;
  const oc = p.ocupacao || 'casa';
  const mundo = cfg.cenario.mundo;
  const temLanche = (W.porTipo.L || []).length > 0;

  // atendimento marcado (convite, retorno ou procura espontânea)
  const ord = W.ordens.find((o) => o.pid === p.id);
  if (ord && ord.estado === 'pendente' && !(a.acao && a.acao.k === 'dormir')) {
    const abre = ubsAberta(W, S, cfg, ord.tipo === 'consulta') && m >= mundo.expediente[0] * 60 + 15 && m < mundo.expediente[1] * 60 - 60;
    if (abre) {
      if (!ord.rolou) {
        ord.rolou = true;
        if (!ord.espontaneo && rnd(M) > adesao(f)) {
          W.ordens.splice(W.ordens.indexOf(ord), 1);
          avisar(W, S, `${p.nome} não compareceu à unidade (vínculo baixo: é mais difícil ir).`, 'info', { pessoaId: p.id });
          return null;
        }
      }
      ord.estado = 'indo';
      return { k: 'ubs', ord };
    }
  }
  if (p.dengue.ativa && f.vinculo >= 50 && !a.procurou && !ord) {
    a.procurou = true;
    W.ordens.push({ pid: p.id, tipo: 'consulta', estado: 'pendente', espontaneo: true, rolou: false, origem: 'sintoma', t0: M.min });
  }
  if (p.dengue.ativa) return { k: 'doente' };

  // sono
  const dormeAs = 22 * 60 + Math.round(((100 - p.habitos.sono) / 100) * 150) - Math.round(60 * int.sono);
  const noite = m >= dormeAs || m < 5 * 60;
  if ((noite && n.energia < 97) || n.energia < 18) return { k: 'dormir' };

  // higiene e refeições
  const refeicao = (forcaRapida) => {
    const ph = clamp(0.3 + 0.65 * p.habitos.alimentacao / 100 + 0.4 * int.alimentacao, 0, 0.98);
    return { k: 'cozinhar', saudavel: forcaRapida ? false : rnd(M) < ph };
  };
  if (n.higiene < 35 || (m >= 6 * 60 && m < 8 * 60 && n.higiene < 80)) return { k: 'banho' };
  if (m >= 6 * 60 && m < 9 * 60 && !c.cafe && n.fome < 85) { c.cafe = true; return refeicao(); }
  if (m >= 12 * 60 && m < 14 * 60 && !c.almoco && n.fome < 92) {
    c.almoco = true;
    const pFast = clamp(((100 - p.habitos.alimentacao) / 100) * 0.9 - int.alimentacao * 0.5, 0, 0.9);
    if (temLanche && mundo.almoco === 'lanchonete' && rnd(M) < Math.max(0.15, pFast)) return { k: 'lanche' };
    return refeicao();
  }
  if (m >= 19 * 60 && m < 21 * 60 && !c.jantar && n.fome < 92) { c.jantar = true; return refeicao(); }
  if (n.fome < 25) return refeicao();

  if (p.tabagismo && m >= M.fumar[p.id] && m < 22 * 60) { M.fumar[p.id] = m + 150 + rint(M, 0, 60); return { k: 'fumar' }; }

  // cuidador familiar: cuida de quem está acamado a cada ~2h30 durante o dia
  const dependente = acamadoDe(S, p);
  if (dependente && m >= 7 * 60 && m < 21 * 60 && m - (M.cuidou[dependente.id] === undefined ? -999 : M.cuidou[dependente.id]) >= 150 && !p.dengue.ativa) return { k: 'cuidar', obj: objetosDe(W, 'B', p.familiaId)[0] };

  // trabalho e escola
  if (util && oc === 'trabalho' && !p.dengue.ativa && !dependente) {
    if (m >= 7.5 * 60 && m < 12 * 60) return { k: mundo.trabalho === 'R' ? 'roca' : 'trabalho', fim: 12 * 60 };
    if (m >= 13 * 60 && m < 17 * 60) return { k: mundo.trabalho === 'R' ? 'roca' : 'trabalho', fim: 17 * 60 };
  }
  if (util && oc === 'escola' && m >= 7 * 60 && m < 12 * 60) return { k: 'escola', fim: 12 * 60 };

  // lazer
  if (m < 6 * 60 + 30 || m >= 22 * 60) return { k: 'tv' };
  const temPraca = objetosDe(W, 'P', null).length > 0, temAcad = objetosDe(W, 'A', null).length > 0;
  const lz = mundo.lazer || {}, fam = achaFamilia(S, p.familiaId), rendaF = { baixa: 0.35, media: 1, alta: 1.4 }[fam.classe] || 1; // academia paga e spinning: mais comum em quem tem renda
  const ativ = p.habitos.atividade / 100 + int.atividade * 0.8;
  const fresco = (m >= 6.5 * 60 && m < 10 * 60) || (m >= 16 * 60 && m < 20 * 60);
  const tempo = climaDe(S, cfg).agora;
  const fatorTempo = (tempo.chovendo ? 0.12 : 1) * (tempo.temp >= 32 && m >= 11 * 60 && m < 16 * 60 ? 0.5 : 1); // chuva e calor forte esvaziam a rua
  const fatorEx = (fresco ? 1 : 0.15) * (c.exMin >= 60 ? 0.1 : 1) * (!util ? 1.3 : 1) * fatorTempo;
  const op = [['tv', 0.9 + (1 - ativ) * 1.6 + (n.humor < 40 ? 0.5 : 0)]];
  op.push(['caminhar', (0.15 + ativ * 0.9) * fatorEx]);
  if (temPraca) op.push(['praca', (0.25 + (1 - ativ) * 0.3) * fatorTempo]);
  if (temAcad && p.idade >= 14) op.push(['academia', (0.05 + ativ * 0.6 + int.atividade * 0.6) * fatorEx * (lz.academia ?? 1) * rendaF]);
  if (p.idade >= 14 && p.idade < 70 && objetosDe(W, 'y', null).length) op.push(['spinning', (0.03 + ativ * 0.5 + int.atividade * 0.5) * fatorEx * (lz.spinning ?? 0) * rendaF]);
  if (p.idade >= 8 && objetosDe(W, 'd', null).length) op.push(['danca', (0.1 + (p.idade >= 55 ? 0.25 : 0) + (p.habitos.estresse / 100) * 0.3) * fatorTempo * (lz.danca ?? 0.5) * (fresco || !util ? 1 : 0.4)]);
  if (p.idade >= 7 && p.idade < 75 && objetosDe(W, 'b', null).length) op.push(['pedalar', (0.08 + ativ * 0.6) * fatorEx * (lz.bicicleta ?? 0.5)]);
  if (p.idade >= 8 && objetosDe(W, 'c', null).length) op.push(['doces', (0.05 + ((100 - p.habitos.alimentacao) / 100) * 0.7 + (n.humor < 45 ? 0.3 : 0) - int.alimentacao * 0.4) * (lz.doces ?? 0.5) * ((m >= 15 * 60 && m < 21 * 60) || !util ? 1 : 0.3)]);
  if (!temPraca) op.push(['conversar', (0.2 + ativ * 0.5) * fatorEx]);
  if (p.idade >= 10 && objetosDe(W, 'f', null).length) op.push(['pescar', (0.1 + (p.habitos.estresse / 100) * 0.9 + (n.humor < 50 ? 0.3 : 0)) * ((m >= 15 * 60 && m < 19 * 60) || !util ? 1 : 0.3) * fatorTempo * (lz.pesca ?? 1)]); // o lago alivia o estresse
  if (p.idade >= 6 && objetosDe(W, 'N', p.familiaId).length) op.push(['ler', 0.3 + (1 - ativ) * 0.4 + (p.idade >= 60 ? 0.5 : 0) + (p.ocupacao === 'escola' ? 0.2 : 0)]);
  if (temLanche && mundo.almoco === 'lanchonete' && m >= 17 * 60 && p.idade >= 14) op.push(['lanche', 0.1 + ((100 - p.habitos.alimentacao) / 100) * 0.8 - int.alimentacao * 0.4]);
  if (p.idade < 12) return { k: escolhe(M, [['tv', 1], ['praca', temPraca ? 0.9 * fatorEx : 0], ['caminhar', 0.5 * fatorEx], ['conversar', temPraca ? 0 : 0.5 * fatorEx]]) };
  return { k: escolhe(M, op.map(([k, w]) => [k, Math.max(0.02, w)])) };
}

const CAPACIDADE = { B: 2 };
/** Quantas pessoas (além de `a`) estão usando ou indo usar o móvel. */
function ocupantes(W, o, a) {
  let n = 0;
  for (const x of W.agentes) {
    if (x === a || !x.vis) continue;
    if (x.acao && x.acao.k === 'acamado') continue; // a cama do acamado continua livre para o resto da família
    if ((x.acao && x.acao.obj === o) || (x.pend && x.pend.obj === o) || x.cadeira === o) n++;
  }
  return n;
}
/** Escolhe um móvel livre da lista, começando por um ponto "preferido" estável para cada pessoa. */
function moveLivre(W, lista, p, a, ini = 0) {
  if (!lista.length) return null;
  const base = hash(p.id) % lista.length;
  for (let k = 0; k < lista.length; k++) {
    const o = lista[(base + ini + k) % lista.length];
    if (ocupantes(W, o, a) < (CAPACIDADE[o.t] || 1)) return o;
  }
  return null;
}
/** Pontos de uso sem ninguém parado em cima (se todos estiverem ocupados, usa todos). */
function pontosLivres(W, pontos, a) {
  const livres = pontos.filter((q) => !W.agentes.some((x) => x !== a && x.vis && !x.path.length && Math.round(x.x) === q.x && Math.round(x.y) === q.y));
  return livres.length ? livres : pontos;
}

function partir(W, S, cfg, a, p, alvos) {
  if (!irPara(W, a, alvos)) return false;
  if (!a.path.length) chegada(W, S, cfg, a, p);
  return true;
}

function pontoAleatorio(W, M, a) {
  for (let t = 0; t < 40; t++) {
    const x = clamp(Math.round(a.x) + rint(M, -9, 9), 0, W.w - 1), y = clamp(Math.round(a.y) + rint(M, -9, 9), 0, W.h - 1);
    const k = y * W.w + x;
    if (!W.bloq[k] && (W.terr[k] === '.' || W.terr[k] === ',' || W.terr[k] === 'c')) return { x, y };
  }
  return null;
}

/** Primeiro ponto caminhável (ao ar livre) perto de (x, y). */
function pontoLivreEm(W, x, y) {
  for (let r = 0; r <= 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const nx = Math.round(x) + dx, ny = Math.round(y) + dy;
    if (nx < 1 || ny < 1 || nx >= W.w - 1 || ny >= W.h - 1) continue;
    const k = ny * W.w + nx, c = W.terr[k];
    if (!W.bloq[k] && (c === '.' || c === ',' || c === 'c')) return { x: nx, y: ny };
  }
  return null;
}

/** Percurso de uma caminhada de verdade: um circuito em volta da praça (ou do quarteirão) e de volta para casa. */
function planejarCaminhada(W, a, p) {
  const refs = [...(W.porTipo.P || []), ...(W.porTipo.K || []), ...(W.porTipo.A || [])];
  const centro = refs.length ? { x: refs.reduce((s, o) => s + o.x, 0) / refs.length, y: refs.reduce((s, o) => s + o.y, 0) / refs.length } : { x: a.x, y: a.y };
  const raio = refs.length ? 5 : 7;
  const pontos = [];
  const n = 5;
  const inicio = hash(p.id) % 360;
  for (let i = 0; i < n; i++) {
    const ang = ((inicio + (360 / n) * i) * Math.PI) / 180;
    const q = pontoLivreEm(W, centro.x + Math.cos(ang) * raio, centro.y + Math.sin(ang) * raio * 0.8);
    if (q && !pontos.some((o) => o.x === q.x && o.y === q.y)) pontos.push(q);
  }
  const casa = W.casas[p.familiaId].porta.fora;
  pontos.push({ x: casa.x, y: casa.y });
  return pontos;
}

function planejarPedal(W, a, p) {
  const refs = W.porTipo.b && W.porTipo.b.length ? W.porTipo.b : [...(W.porTipo.P || []), ...(W.porTipo.K || [])];
  const o = refs.length ? refs[hash(p.id) % refs.length] : { x: a.x, y: a.y };
  const raio = 9 + (hash(p.id) % 4), pontos = [], n = 7, inicio = hash(p.id + 'b') % 360;
  for (let i = 0; i < n; i++) {
    const ang = ((inicio + (360 / n) * i) * Math.PI) / 180;
    const q = pontoLivreEm(W, o.x + Math.cos(ang) * raio, o.y + Math.sin(ang) * raio * 0.7);
    if (q && !pontos.some((r) => r.x === q.x && r.y === q.y)) pontos.push(q);
  }
  const casa = W.casas[p.familiaId].porta.fora; pontos.push({ x: casa.x, y: casa.y });
  return pontos;
}

/** Começa a executar uma decisão (ou comando): escolhe o objeto/local e calcula a rota. */
function iniciarDecisao(W, S, cfg, a, p, d) {
  if (d.k === 'ubs') {
    const livres = objetosDe(W, 'H', null).filter((o) => ocupantes(W, o, a) === 0);
    const lista = livres.length ? livres : objetosDe(W, 'H', null);
    const alvos = lista.flatMap((o) => pontosDeUso(W, o));
    a.pend = { k: 'ubs', ord: d.ord };
    a.cadeira = null;
    if (!partir(W, S, cfg, a, p, alvos)) { a.pend = null; d.ord.estado = 'pendente'; return; }
    return;
  }
  const def = ACOES[d.k];
  const dur = d.dur || def.dur || 30;
  if (!d.continua) {
    a.proximos = d.proximos ? [...d.proximos] : [];
    if (d.k === 'cozinhar') a.proximos.push({ k: 'comer_mesa' });
    if (d.k === 'caminhar' || d.k === 'pedalar') {
      const rota = d.k === 'pedalar' ? planejarPedal(W, a, p) : planejarCaminhada(W, a, p);
      d = { ...d, alvo: rota[0] };
      a.proximos = rota.slice(1).map((q) => ({ k: d.k, alvo: q }));
    }
  }
  if (d.k === 'cozinhar') a.refeicao = { saudavel: d.saudavel !== false };
  const semLocal = () => { a.pend = null; a.proximos = []; a.acao = { k: d.k, restante: Math.min(30, dur), sem: true }; };
  const ocupado = () => {
    a.pend = null; a.proximos = [];
    if (a.jogador && (d.tent || 0) < 40) {
      // o jogador espera a vez: a ordem volta para o início da fila
      a.fila.unshift({ k: 'acao', acao: d.k, obj: d.obj, saudavel: d.saudavel, dur: d.dur, tent: (d.tent || 0) + 1 });
      a.acao = { k: 'esperar', restante: 3, sem: true };
    } else if (a.jogador) avisar(W, S, 'Esse lugar continua ocupado. Tente de novo mais tarde.', 'info');
    else a.acao = { k: 'esperar', restante: 4, sem: true };
  };
  if (def.obj || d.obj) {
    const casa = def.casa ? p.familiaId : null;
    let lista = d.obj ? [d.obj] : objetosDe(W, def.obj, casa);
    if (!lista.length && d.k === 'comer_mesa') lista = objetosDe(W, 'G', casa);
    if (!lista.length) return semLocal();
    const o = d.obj && lista.length === 1 ? (ocupantes(W, d.obj, a) < (CAPACIDADE[d.obj.t] || 1) ? d.obj : null) : moveLivre(W, lista, p, a);
    if (!o) {
      if (!a.jogador && ['tv', 'praca', 'academia', 'spinning', 'danca', 'doces'].includes(d.k)) return iniciarDecisao(W, S, cfg, a, p, { k: 'caminhar' });
      return ocupado();
    }
    a.pend = { k: d.k, dur, fim: d.fim, obj: o };
    if (!partir(W, S, cfg, a, p, pontosLivres(W, pontosDeUso(W, o), a))) semLocal();
    return;
  }
  if (def.local === 'porta') {
    a.pend = { k: d.k, dur };
    if (!partir(W, S, cfg, a, p, [W.casas[p.familiaId].porta.fora])) semLocal();
    return;
  }
  if (def.local === 'rua') {
    const q = d.alvo || pontoAleatorio(W, S.mundo, a);
    a.pend = { k: d.k, dur, andar: true, bike: !!def.bike };
    if (!q || !partir(W, S, cfg, a, p, [q])) semLocal();
  }
}

/* ---------- Moradores ---------- */
function mover(a, dt, vel) {
  let d = vel * dt;
  while (d > 0 && a.path.length) {
    const t = a.path[0];
    const dx = t.x - a.x, dy = t.y - a.y, dist = Math.hypot(dx, dy);
    if (dx) a.facing = dx > 0 ? 1 : -1;
    if (dist <= d) { a.x = t.x; a.y = t.y; a.path.shift(); d -= dist; } else { a.x += (dx / dist) * d; a.y += (dy / dist) * d; d = 0; }
  }
}

function limparOrdens(W, pid) { W.ordens = W.ordens.filter((o) => o.pid !== pid); }

function passoMorador(W, S, cfg, a, dt) {
  const p = achaPessoa(S, a.pid), f = achaFamilia(S, p.familiaId), M = S.mundo;
  const n = M.needs[a.pid], c = M.dia[a.pid], int = M.intencao[a.pid];
  if (p.internado) { a.vis = false; a.path = []; a.acao = null; a.pend = null; a.espera = null; a.atend = null; a.fila = []; a.proximos = []; limparOrdens(W, p.id); return; }
  if (!a.vis) posicionarEmCasa(W, S, a);

  const dormindo = a.acao && a.acao.k === 'dormir';
  n.fome -= (dormindo ? 0.02 : 0.065) * dt;
  if (!dormindo) n.energia -= 0.05 * dt;
  n.higiene -= 0.03 * dt;
  n.disp -= 0.03 * dt;
  const media = (n.fome + n.energia + n.higiene + n.disp) / 4;
  n.humor += (media - n.humor) * 0.004 * dt;
  if (p.cond.dep.estagio >= 2 && !p.cond.dep.ctrl) n.humor -= 0.02 * dt;

  if (a.pausa > 0) { a.pausa -= dt; } // conversando com um profissional
  else if (a.path.length) {
    mover(a, dt, W.vel * (a.pend && a.pend.bike ? 1.3 : 1));
    c.exMin += dt * 0.25;
    if (a.pend && a.pend.bike) c.exMin += dt * 0.6;
    if (a.pend && a.pend.andar) c.exMin += dt * 0.5;
    if (!a.path.length) chegada(W, S, cfg, a, p);
  } else if (a.atend) {
    n.humor -= 0.005 * dt;
  } else if (a.espera) {
    n.humor -= 0.01 * dt;
    a.espera.esperou = (a.espera.esperou || 0) + dt;
    if (a.espera.esperou > 200 && !(a.jogador && S.jogador.modo === 'paciente' && false)) {
      avisar(W, S, `${p.nome} cansou de esperar e foi embora sem ser atendido(a).`, 'alerta', { pessoaId: p.id });
      limparOrdens(W, p.id); a.espera = null; a.cadeira = null; n.humor = clamp(n.humor - 10, 0, 100);
    }
  } else if (a.acao) {
    const def = ACOES[a.acao.k];
    if (def.ef) def.ef(n, dt);
    if (def.cont) c[def.cont] = (c[def.cont] || 0) + dt;
    if (def.exLeve) c.exMin += dt * def.exLeve;
    a.acao.restante -= dt;
    const alarme = a.acao.k === 'dormir' && minutoDoDia(S) >= 6 * 60 && minutoDoDia(S) < 12 * 60 && diaSemana(S) < 5 && ['trabalho', 'escola'].includes(p.ocupacao) && !a.jogador;
    const fim = alarme || (def.fim && def.fim(n)) || a.acao.restante <= 0 || (def.max && (a.acao.t = (a.acao.t || 0) + dt) > def.max);
    if (fim) {
      if (def.fimC) def.fimC(c, p, int, M, a);
      const prox = a.proximos.shift();
      a.acao = null;
      a.ocioso = 0;
      if (prox) iniciarDecisao(W, S, cfg, a, p, { ...prox, continua: true });
    }
  } else {
    a.ocioso += dt;
    if (a.jogador) {
      if (a.fila.length) { const cmd = a.fila.shift(); executarComando(W, S, cfg, a, p, cmd); }
      else if (S.jogador.vontade && a.ocioso >= 12) { const d = decidir(W, S, cfg, a, p, f, n, c, int); if (d) iniciarDecisao(W, S, cfg, a, p, d); }
    } else {
      const d = decidir(W, S, cfg, a, p, f, n, c, int);
      if (d) iniciarDecisao(W, S, cfg, a, p, d);
      else a.acao = { k: 'esperar', restante: 5, sem: true };
    }
  }
  for (const k of NECESSIDADES) n[k] = clamp(n[k], 0, 100);
  c.humorSoma += n.humor * dt; c.humorN += dt;
}

function chegada(W, S, cfg, a, p) {
  const pend = a.pend;
  a.pend = null;
  if (!pend) return;
  if (pend.k === 'ubs') {
    const ord = pend.ord;
    ord.estado = 'espera';
    ord.t0 = S.mundo.min; // a espera conta a partir da chegada à unidade
    a.espera = ord;
    a.cadeira = (W.porTipo.H || []).find((o) => Math.abs(o.x - a.x) + Math.abs(o.y - a.y) === 1 && ocupantes(W, o, a) === 0) || null;
    return;
  }
  if (pend.k === 'atendido') { a.atend.pronto = true; return; }
  if (pend.k === 'chegar') return;
  const def = ACOES[pend.k];
  if (!def) return;
  const dur = pend.fim != null ? Math.max(5, pend.fim - minutoDoDia(S)) : (pend.dur || def.dur || 30);
  a.acao = { k: pend.k, restante: dur, obj: pend.obj };
}

/** Executa um comando do jogador (paciente). */
function executarComando(W, S, cfg, a, p, cmd) {
  a.ocioso = 0;
  if (cmd.k === 'ir') {
    a.pend = { k: 'chegar' };
    const alvo = caminhavel(W, cmd.x, cmd.y) ? [{ x: cmd.x, y: cmd.y }] : vizinhosDe(W, cmd.x, cmd.y);
    if (!alvo.length || !irPara(W, a, alvo)) { a.pend = null; avisar(W, S, 'Não consigo chegar até lá.', 'info'); }
    return;
  }
  if (cmd.k === 'ubs') {
    const m = minutoDoDia(S);
    if (!ubsAberta(W, S, cfg, cmd.tipo === 'consulta')) { avisar(W, S, `A unidade não atende agora${cmd.tipo === 'consulta' && !ubsAberta(W, S, cfg) ? '' : ' (sem médico hoje)'}. Veja o horário na aba Unidade.`, 'alerta'); return; }
    if (m >= cfg.cenario.mundo.expediente[1] * 60 - 60) { avisar(W, S, 'Já é tarde: a unidade está quase fechando. Tente amanhã cedo.', 'alerta'); return; }
    limparOrdens(W, p.id);
    const ord = { pid: p.id, tipo: 'triagem', estado: 'indo', espontaneo: true, rolou: true, origem: 'paciente', meta: { consulta: cmd.tipo === 'consulta' }, t0: S.mundo.min };
    W.ordens.push(ord);
    iniciarDecisao(W, S, cfg, a, p, { k: 'ubs', ord });
    return;
  }
  if (cmd.k === 'acao') iniciarDecisao(W, S, cfg, a, p, { k: cmd.acao, obj: cmd.obj, saudavel: cmd.saudavel, dur: cmd.dur, proximos: cmd.proximos, tent: cmd.tent });
}

/* ---------- Equipe da UBS ---------- */
function postoDe(W, papel, ind) {
  if (papel === 'tecnico') { const o = (W.porTipo.U || [])[0]; return o ? pontosDeUso(W, o) : []; }
  if (papel === 'medico') { const o = (W.porTipo.D || [])[0]; return o ? pontosDeUso(W, o) : []; }
  if (papel === 'enfermeiro') { const o = (W.porTipo.D || [])[1] || (W.porTipo.D || [])[0]; return o ? pontosDeUso(W, o) : []; }
  const copa = (W.porTipo.W || []).flatMap((o) => pontosDeUso(W, o));
  if (copa.length) return [copa[ind % copa.length]]; // ACS espera na copa, fora da passagem dos pacientes
  const p = W.ubs.porta.fora;
  return [{ x: p.x + ind - 1, y: p.y }];
}
const servicoDe = (papel) => (papel === 'tecnico' ? 'triagem' : papel === 'enfermeiro' ? 'enfermagem' : 'consulta');
/** Filas que cada papel atende: o técnico afere; a enfermeira faz o acolhimento (classificação de risco) e a consulta de enfermagem; o médico consulta. */
export const servicosDe = (papel) => (papel === 'tecnico' ? ['triagem'] : papel === 'enfermeiro' ? ['acolhimento', 'enfermagem'] : ['consulta']);
const proximaDaFila = (W, papel) => filaEspera(W, servicosDe(papel)).find((o) => { const pac = W.agentes.find((x) => x.pid === o.pid); return pac && pac.espera && !pac.atend; });
const objetoDoServico = (W, papel) => (papel === 'tecnico' ? (W.porTipo.U || [])[0] : (W.porTipo.D || [])[papel === 'enfermeiro' ? 1 : 0] || (W.porTipo.D || [])[0]);

export function filaEspera(W, tipo) {
  const tipos = Array.isArray(tipo) ? tipo : tipo ? [tipo] : null;
  const peso = (o) => (o.prioridade ? -1e9 : 0) + (tipos ? tipos.indexOf(o.tipo) * 1e6 : 0); // sinal de alerta e acolhimento passam na frente
  return W.ordens.filter((o) => o.estado === 'espera' && (!tipos || tipos.includes(o.tipo))).sort((x, y) => (peso(x) + x.t0) - (peso(y) + y.t0));
}

function piorHabito(p) {
  const h = p.habitos;
  const c = [['atividade', h.atividade], ['alimentacao', h.alimentacao], ['sono', h.sono]];
  if (p.tabagismo) c.push(['fumo', 15]);
  if (h.estresse > 60) c.push(['estresse', 100 - h.estresse]);
  return c.sort((x, y) => x[1] - y[1])[0][0];
}

/** O profissional chama o próximo paciente da fila do seu serviço. */
function chamarPaciente(W, S, cfg, a, ord) {
  const pac = W.agentes.find((x) => x.k === 'res' && x.pid === ord.pid);
  if (!pac || !pac.espera) return false;
  const obj = objetoDoServico(W, a.papel);
  const posto = postoDe(W, a.papel, a.ind);
  const pontos = pontosDeUso(W, obj).filter((q) => !posto.length || q.x !== posto[0].x || q.y !== posto[0].y);
  const spot = pontos[0] || posto[0];
  ord.estado = 'atendimento';
  S.metricas.esperaTotal += Math.max(0, S.mundo.min - ord.t0);
  pac.atend = { staff: a.id, spot, pronto: false, tipo: ord.tipo };
  pac.pend = { k: 'atendido' };
  if (!irPara(W, pac, [spot]) || !pac.path.length) { pac.pend = null; pac.atend.pronto = true; }
  a.tarefa = { tipo: ord.tipo, pac: pac.id, ord, fase: 'chamando', restante: 0 };
  return true;
}

const duracaoServico = (W, S, cfg, a, tipo) => Math.max(5, Math.round((tipo === 'triagem' ? 10 : tipo === 'acolhimento' ? 6 : tipo === 'enfermagem' ? 18 : duracaoConsulta(S)) * fatorEquipe(W, S, cfg, a)));

function aplicarServico(W, S, cfg, a, t) {
  const p = achaPessoa(S, t.ord.pid);
  const partes = [];
  if (t.tipo === 'triagem') {
    if (t.ord.meta && t.ord.meta.motivo) partes.push(`(${t.ord.meta.motivo})`);
    const r = p.idade >= 18 ? acaoMedir(S, cfg, p.id) : { ok: true, msg: 'Sinais vitais normais para a idade.' };
    partes.push(r.msg); S.metricas.triagens++;
    t.alerta = sinalDeAlerta(p);
    if (t.alerta) { t.ord.alerta = true; partes.push(`⚠️ SINAL DE ALERTA (${t.alerta}): avise a enfermeira com prioridade.`); }
  } else if (t.tipo === 'acolhimento') {
    partes.push('Acolhimento com escuta qualificada e classificação de risco.');
    if (t.ord.meta && t.ord.meta.motivo) partes.push(`Queixa: ${t.ord.meta.motivo}.`);
    const sint = sintomasDe(S, cfg, p.id);
    if (sint.length) partes.push(`Relata: ${sint.join(', ')}.`);
    if (p.idade >= 18 && p.conhecido.medidasTurno !== S.turno) partes.push(acaoMedir(S, cfg, p.id).msg);
    else if (p.conhecido.medidas && p.conhecido.medidasTurno === S.turno) partes.push(`Medidas de hoje: PA ${p.conhecido.medidas.pas}/${p.conhecido.medidas.pad}, glicemia ${p.conhecido.medidas.glic}.`);
    if (t.ord.alerta) partes.push('⚠️ Veio sinalizado pelo técnico (sinal de alerta).');
    S.metricas.acolhimentos = (S.metricas.acolhimentos || 0) + 1;
  } else if (t.tipo === 'enfermagem') {
    if (t.ord.meta && t.ord.meta.motivo) partes.push(`(${t.ord.meta.motivo})`);
    if (p.idade >= 18 && p.conhecido.medidasTurno !== S.turno) partes.push(acaoMedir(S, cfg, p.id).msg);
    const foco = (t.opts && t.opts.foco) || piorHabito(p);
    const r = acaoOrientar(S, cfg, p.id, foco);
    if (r.ok && foco !== 'fumo') { const it = S.mundo.intencao[p.id]; if (foco in it) it[foco] = clamp(it[foco] + 0.5, 0, 1); }
    partes.push(r.msg); S.metricas.orientacoes++;
    const est = p.idade >= 18 ? estratoHAS(p) : null;
    if (est) { p.estratoTurno = S.turno; partes.push(`Estratificação de risco: ${est.texto}.`); }
    const emTrat = CONDS.some((id) => p.cond[id].diag && p.cond[id].trat);
    const controlado = CONDS.filter((id) => p.cond[id].diag && p.cond[id].trat).every((id) => p.cond[id].ctrl);
    const consultaMedicaRecente = p.medTurno !== undefined && S.turno - p.medTurno < 12;
    if (emTrat && controlado && consultaMedicaRecente) { p.retornoTurno = S.turno; partes.push('Renovação de receita e solicitação de exames de rotina conforme protocolo (condição já diagnosticada, controlada e com consulta médica nos últimos 12 meses).'); }
    else if (emTrat) { t.precisaMedico = true; partes.push(`Encaminhar ao médico: ${controlado ? 'a última consulta médica tem mais de 12 meses (o acompanhamento médico é pelo menos anual)' : 'a condição não está controlada'}`); }
    else if (t.ord.meta && t.ord.meta.leve) partes.push('Queixa leve resolvida na consulta de enfermagem por protocolo.');
    if (t.ord.meta && t.ord.meta.rastreio) partes.push('Rastreamento de HAS indicado pelo agente comunitário (maiores de 20 anos, pelo menos uma vez ao ano).');
  } else {
    const leve = t.ord.meta && t.ord.meta.leve && !p.dengue.ativa && !CONDS.some((id) => p.cond[id].estagio >= 2 && !p.cond[id].diag);
    if (leve) partes.push(`Queixa leve (${t.ord.meta.motivo}): examinado(a), orientado(a) e liberado(a).`);
    else partes.push(acaoConsulta(S, cfg, p.id).msg);
    if (!leve) p.retornoTurno = S.turno;
    S.metricas.atendidos++;
  }
  const texto = `${{ triagem: '📏 Aferição', acolhimento: '🤝 Acolhimento', enfermagem: '🩺 Enfermagem' }[t.tipo] || '🩺 Consulta'} — ${p.nome}: ${partes.join(' ')}`;
  if (a.jogador) praticaCompetencia(W, S, cfg, a, { triagem: 'sinais', acolhimento: 'acolhimento', enfermagem: 'consulta_enf', consulta: 'consulta' }[t.tipo]);
  t.resultado = partes.join(' ');
  avisar(W, S, texto, 'info', { pessoaId: p.id });
}

const sinalDeAlerta = (p) => {
  const m = p.conhecido.medidas;
  if (!m) return null;
  if (m.pas >= 180 || m.pad >= 110) return `PA ${m.pas}/${m.pad}, HAS estágio 3`;
  if (m.glic >= 300 || m.glic < 60) return `glicemia ${m.glic}`;
  return null;
};

/** Termina o atendimento: libera a pessoa ou a encaminha ao próximo serviço. */
function concluirAtendimento(W, S, cfg, a, destino) {
  const t = a.tarefa;
  if (!t) return;
  const pac = W.agentes.find((x) => x.id === t.pac);
  const ord = t.ord;
  if (pac) { pac.atend = null; pac.pend = null; pac.espera = null; pac.cadeira = null; pac.ocioso = 0; }
  if (destino === 'liberar' || !pac) {
    W.ordens = W.ordens.filter((o) => o !== ord);
  } else {
    if (destino === 'acolhimento_urgente') { ord.alerta = true; ord.prioridade = true; }
    ord.tipo = destino === 'acolhimento_urgente' ? 'acolhimento' : destino;
    const receptor = destino === 'consulta' ? 'medico' : 'enfermeiro';
    const vinc = vinculoEquipe(S, cfg, a.papel, receptor);
    if (a.papel !== receptor && rnd(S.mundo) < 0.28 * (1 - vinc / 100)) {
      ord.t0 = S.mundo.min + 25; // o encaminhamento se perde: a pessoa volta para o fim da fila
      S.metricas.falhasComunicacao = (S.metricas.falhasComunicacao || 0) + 1;
      if (a.jogador) avisar(W, S, `⚠️ Falha de comunicação: faltou alinhamento com ${nomePapel(cfg, receptor).toLowerCase()} e o encaminhamento de ${achaPessoa(S, ord.pid).nome} se perdeu — ela volta para o fim da fila. Cuide do vínculo com a equipe.`, 'alerta');
    } else mudaEquipe(S, cfg, a.papel, receptor, 0.4);
    if (destino === 'consulta' && !ubsAberta(W, S, cfg, true)) { ord.estado = 'pendente'; ord.rolou = true; ord.espontaneo = true; avisar(W, S, `${achaPessoa(S, ord.pid).nome} precisa de consulta médica, mas o médico não atende hoje: volta no próximo dia de médico.`, 'info', { pessoaId: ord.pid }); }
    else { ord.estado = 'espera'; if (pac) pac.espera = ord; }
  }
  a.tarefa = null;
  W.sinal++;
}

/** Classificação de risco "esperada" no acolhimento (usada pela enfermeira do computador e para dar retorno ao jogador). */
function esperadoNoAcolhimento(S, cfg, p, ord) {
  if (criterioReferencia(S, p)) return { destino: 'referencia', aceitos: ['referencia'], porque: 'o caso extrapola a atenção primária (média/alta complexidade): encaminhe à UPA/hospital' };
  const sint = sintomasDe(S, cfg, p.id).length > 0;
  if (p.dengue.ativa || p.conhecido.suspeitas.length || sint || (ord.meta && ord.meta.consulta) || ['retorno', 'contrarreferencia', 'sintoma'].includes(ord.origem)) return { destino: 'consulta', aceitos: ['consulta', 'referencia'], porque: 'há sintomas, valores alterados ou retorno que precisam de avaliação médica' };
  if (ord.meta && ord.meta.queixa === 'consulta') return { destino: 'enfermagem', aceitos: ['enfermagem', 'consulta'], porque: 'queixa leve: pode ser resolvida na consulta de enfermagem por protocolo (ou com o médico)' };
  const risco = p.idade >= 18 && (p.conhecido.risco.length || p.habitos.atividade < 40 || p.habitos.alimentacao < 40 || p.tabagismo);
  return risco ? { destino: 'enfermagem', aceitos: ['enfermagem', 'consulta'], porque: 'fatores de risco: vale a consulta de enfermagem com orientação' } : { destino: 'liberar', aceitos: ['liberar', 'enfermagem'], porque: 'sem sinais de risco: orientar e liberar' };
}
const SEVERIDADE = { liberar: 0, enfermagem: 1, consulta: 2, referencia: 3 };

/** Decisão automática dos profissionais não controlados. */
function rotearAuto(W, S, cfg, a, t) {
  const p = achaPessoa(S, t.ord.pid);
  if (t.tipo === 'triagem') return t.alerta ? 'acolhimento_urgente' : 'acolhimento'; // o técnico não classifica risco: entrega à enfermeira
  if (t.tipo === 'acolhimento') {
    const ref = criterioReferencia(S, p);
    if (ref) { encaminharReferencia(S, cfg, p.id); return 'liberar'; } // a enfermeira encaminha direto à UPA/hospital
    return esperadoNoAcolhimento(S, cfg, p, t.ord).destino === 'liberar' ? 'liberar' : esperadoNoAcolhimento(S, cfg, p, t.ord).destino;
  }
  if (t.tipo === 'enfermagem') return (p.conhecido.suspeitas.length || t.precisaMedico) ? 'consulta' : 'liberar';
  for (const id of CONDS) if (p.cond[id].diag && !p.cond[id].trat) acaoTratamento(S, cfg, p.id, id, true);
  const ref = criterioReferencia(S, p);
  if (ref && (a.papel === 'medico' || a.papel === 'enfermeiro')) encaminharReferencia(S, cfg, p.id); // médico e enfermeiro encaminham direto à referência
  return 'liberar';
}

function passoEquipe(W, S, cfg, a, dt) {
  const abertoGeral = ubsAberta(W, S, cfg);
  const deveEstar = abertoGeral; // o médico também está na unidade nos dias sem consultório (visitas, receitas, reuniões)
  if (!a.vis) {
    if (!deveEstar) return;
    a.vis = true;
    const q = W.ubs.porta.fora;
    a.x = q.x; a.y = q.y; a.path = []; a.tarefa = null;
  }
  if (!deveEstar && !a.tarefa && !a.path.length) {
    a.vis = false; a.fila = []; soltaAfazer(W, a);
    if (a.papel !== 'acs') for (const o of W.ordens) if (o.estado === 'espera' && servicosDe(a.papel).includes(o.tipo)) { const pac = W.agentes.find((x) => x.pid === o.pid); o.estado = 'pendente'; o.rolou = true; if (pac) pac.espera = null; }
    return;
  }
  if (a.pausaEquipe > 0) a.pausaEquipe -= dt;
  if (a.path.length) { mover(a, dt, W.vel); return; }
  garanteAgenda(W, S, cfg, a);
  if (a.papel === 'enfermeiro' && !a.jogador) processaPedidosNPC(W, S, cfg); // coordenação
  if (a.pausaEquipe > 0 && !a.tarefa && !a.afz && !a.jogador) return; // conversando com um colega
  if (a.afz && !a.tarefa) { passoAfazer(W, S, cfg, a, dt); return; }
  if (a.papel === 'acs') return passoACS(W, S, cfg, a, dt);

  const posto = postoDe(W, a.papel, a.ind);
  const naPos = posto.find((q) => q.x === a.x && q.y === a.y);

  if (!a.tarefa) {
    if (a.jogador && a.fila.length) {
      const cmd = a.fila.shift();
      if (cmd.k === 'ir') { const alvo = caminhavel(W, cmd.x, cmd.y) ? [{ x: cmd.x, y: cmd.y }] : vizinhosDe(W, cmd.x, cmd.y); irPara(W, a, alvo); return; }
      if (cmd.k === 'chamar') { const ord = W.ordens.find((o) => o.pid === cmd.pid && o.estado === 'espera' && servicosDe(a.papel).includes(o.tipo)); if (ord) chamarPaciente(W, S, cfg, a, ord); return; }
      if (cmd.k === 'afazer') { const it = cmd.item || itemDaAgenda(W, a, cmd.uid); if (it && !it.feito) iniciarAfazer(W, S, cfg, a, it); return; }
    }
    if (a.jogador) return; // o jogador decide quem chamar e o que fazer
    const prox = proximaDaFila(W, a.papel);
    if (prox) {
      if (!naPos && posto.length) { irPara(W, a, [posto[0]]); return; }
      chamarPaciente(W, S, cfg, a, prox);
      return;
    }
    if (iniciarProximoAfazer(W, S, cfg, a)) return;
    if (!naPos && posto.length) irPara(W, a, [posto[0]]);
    return;
  }

  const t = a.tarefa;
  const pac = W.agentes.find((x) => x.id === t.pac);
  if (!pac || !pac.atend) { a.tarefa = null; return; }
  if (t.fase === 'chamando') {
    if (!naPos && posto.length) { if (!a.path.length) irPara(W, a, [posto[0]]); return; }
    if (!pac.atend.pronto) return;
    t.fase = 'pronto';
    if (!a.jogador) { t.fase = 'atendendo'; t.restante = duracaoServico(W, S, cfg, a, t.tipo); }
    return;
  }
  if (t.fase === 'atendendo') {
    t.restante -= dt;
    if (t.restante > 0) return;
    aplicarServico(W, S, cfg, a, t);
    if (a.jogador) { t.fase = 'resultado'; W.sinal++; return; }
    concluirAtendimento(W, S, cfg, a, rotearAuto(W, S, cfg, a, t));
  }
  // fases 'pronto' e 'resultado' do jogador esperam a decisão pela interface
}

/* ---------- Vínculo entre profissionais ("ninguém faz nada sozinho") ---------- */
const chaveEq = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PARES_EQUIPE = [];
for (let i = 0; i < PAPEIS.length; i++) for (let j = i + 1; j < PAPEIS.length; j++) PARES_EQUIPE.push(chaveEq(PAPEIS[i], PAPEIS[j]));

function estadoEquipe(S, cfg) {
  const M = S.mundo;
  if (!M.equipe) {
    const ini = cfg.cenario.mundo.equipeVinculo === undefined ? 50 : cfg.cenario.mundo.equipeVinculo;
    M.equipe = {};
    for (const k of PARES_EQUIPE) M.equipe[k] = ini;
  }
  return M.equipe;
}
export function vinculoEquipe(S, cfg, a, b) { return a === b ? 100 : estadoEquipe(S, cfg)[chaveEq(a, b)]; }
function mudaEquipe(S, cfg, a, b, delta) {
  if (a === b) return;
  const e = estadoEquipe(S, cfg), k = chaveEq(a, b);
  e[k] = clamp(e[k] + delta, 5, 100);
}
/** Média do vínculo de um papel com os demais (0–100). */
export function coesaoDe(S, cfg, papel) {
  const outros = PAPEIS.filter((p) => p !== papel);
  return outros.reduce((t, p) => t + vinculoEquipe(S, cfg, papel, p), 0) / outros.length;
}
export function vinculosEquipe(S, cfg) {
  return PARES_EQUIPE.map((k) => { const [a, b] = k.split('|'); return { a, b, v: Math.round(estadoEquipe(S, cfg)[k]) }; });
}
/** Equipe afinada trabalha mais rápido; equipe desencontrada, mais devagar. */
function fatorEquipe(W, S, cfg, a) {
  let f = 1.3 - 0.5 * coesaoDe(S, cfg, a.papel) / 100;
  if ((W.apoio[a.id] || 0) > S.mundo.min) f *= 0.85;
  return f;
}
const nomePapel = (cfg, papel) => cfg.papeis[papel].nome;

/* ---------- Afazeres do dia (trabalho de bastidor e de campo) ---------- */
// local: D consultório · Y farmácia · U triagem · H sala de espera · Z arquivo · W copa · seat (sala de reunião) · ubs (recepção) · campo (casa) · colega
/* ---------- Competências (PNAB): o jogo mostra e registra o que cada profissional pratica ---------- */
export const COMPETENCIAS = {
  acs: [
    { id: 'cadastro', rot: 'Cadastrar e atualizar as famílias da microárea', tip: 'O ACS trabalha com adscrição de famílias em base geográfica definida e cadastra todas as pessoas da microárea.' },
    { id: 'visita', rot: 'Acompanhar as famílias por visita domiciliar', tip: 'A visita domiciliar é a principal ferramenta do ACS para acompanhar as famílias.' },
    { id: 'busca', rot: 'Fazer busca ativa de quem precisa de acompanhamento', tip: 'Conforme orientações do Ministério da Saúde, na busca ativa o ACS verifica o comparecimento de hipertensos e diabéticos às consultas e pergunta sobre o uso regular dos medicamentos; na dengue, também se procuram ativamente os suspeitos em territórios de alta incidência.' },
    { id: 'orientar', rot: 'Orientar famílias sobre hábitos, prevenção e uso dos serviços', tip: 'Orientar as famílias sobre a utilização dos serviços e ações de promoção é atribuição do ACS.' },
    { id: 'aferir', rot: 'Rastrear HAS (maiores de 20 anos, ao menos 1×/ano) e aferir PA/glicemia com capacitação', tip: 'Conforme orientações do Ministério da Saúde, o ACS rastreia hipertensão em maiores de 20 anos pelo menos uma vez ao ano e encaminha os suspeitos à consulta de enfermagem; com capacitação, pode aferir PA e glicemia capilar.' },
    { id: 'visita_acam', rot: 'Acompanhar acamados e orientar cuidadores', tip: 'O ACS acompanha pessoas acamadas e orienta cuidadores, sem fazer curativos (privativo de enfermagem).' },
    { id: 'mobilizar', rot: 'Mobilizar a comunidade (mutirões, grupos)', tip: 'Ações coletivas e de mobilização comunitária fazem parte do trabalho do ACS, combinadas com a coordenação da equipe.' },
    { id: 'repasse', rot: 'Repassar os casos do território para a equipe', tip: 'O ACS é o elo entre a comunidade e a equipe: leva os casos do território para a unidade.' },
  ],
  tecnico: [
    { id: 'sinais', rot: 'Aferir sinais vitais e glicemia', tip: 'O técnico de enfermagem realiza procedimentos regulamentados, como a aferição de sinais vitais e da glicemia, sob supervisão do enfermeiro.' },
    { id: 'hidratacao', rot: 'Ofertar hidratação oral na sala de espera (arboviroses)', tip: 'Conforme orientações do Ministério da Saúde, deve-se ofertar hidratação oral desde a sala de espera para quem tem suspeita de dengue e outras arboviroses.' },
    { id: 'alerta', rot: 'Identificar sinal de alerta e comunicar a enfermeira com prioridade', tip: 'Ao notar valores de alerta, o técnico comunica a enfermeira na hora: ele não classifica o risco nem decide o destino.' },
    { id: 'procedimentos', rot: 'Curativos e procedimentos de enfermagem', tip: 'Curativos e procedimentos são do técnico, sob supervisão do enfermeiro; no domicílio, só quando indicado e agendado pela enfermeira.' },
    { id: 'insumos', rot: 'Conferir o estoque de medicamentos e entregar o relatório', tip: 'O técnico participa do gerenciamento de insumos: confere o estoque e entrega o relatório; a enfermeira analisa e solicita a reposição.' },
    { id: 'sala', rot: 'Organizar e esterilizar a sala, fazer os registros', tip: 'Preparo da sala, esterilização de material e registros fazem parte da rotina do técnico.' },
  ],
  enfermeiro: [
    { id: 'acolhimento', rot: 'Acolhimento com classificação de risco', tip: 'Conforme orientações do Ministério da Saúde, a enfermeira faz o acolhimento e a classificação de risco da demanda espontânea e decide o destino (orientar, consulta de enfermagem, consulta médica ou referência). Nos casos suspeitos de arboviroses, o acolhimento com classificação de risco é essencial.' },
    { id: 'consulta_enf', rot: 'Consulta de enfermagem (inclui prescrição e exames por protocolo)', tip: 'Conforme orientações do Ministério da Saúde, na consulta de enfermagem em hipertensão e diabetes: medir a PA, investigar fatores de risco, estratificar o risco, orientar, solicitar exames por protocolo, acompanhar quem está controlado, controlar retornos e faltosos e encaminhar ao médico pelo menos anualmente — e mais vezes se a PA não estiver controlada.' },
    { id: 'gestao', rot: 'Gerenciar insumos (analisar relatório e solicitar reposição)', tip: 'O enfermeiro participa do gerenciamento de insumos: analisa o relatório do técnico, cobra atualização e solicita a reposição.' },
    { id: 'coordenacao', rot: 'Planejar e avaliar o trabalho de ACS e técnicos', tip: 'O enfermeiro planeja, gerencia e avalia as ações dos ACS e dos técnicos em conjunto com a equipe, incluindo a agenda de visitas e mutirões.' },
    { id: 'educacao', rot: 'Educação em saúde e grupos', tip: 'Educação em saúde e atividades de grupo (como atividade física) são atribuições do enfermeiro e de toda a equipe.' },
    { id: 'visita', rot: 'Visita domiciliar', tip: 'A visita domiciliar também é atribuição do enfermeiro, em especial para acamados e para quem não consegue ir à unidade.' },
    { id: 'referencia', rot: 'Encaminhar a outros pontos da rede', tip: 'O enfermeiro encaminha usuários a outros serviços quando o caso extrapola a atenção primária, mantendo o acompanhamento.' },
    { id: 'equipe', rot: 'Reunião de equipe e educação permanente', tip: 'A reunião de equipe e a educação permanente fortalecem o trabalho em equipe, base da atenção primária.' },
  ],
  medico: [
    { id: 'consulta', rot: 'Consulta clínica, diagnóstico e prescrição', tip: 'Conforme orientações do Ministério da Saúde, na consulta médica: confirmar o diagnóstico, estratificar o risco, identificar comorbidades, solicitar exames, decidir o tratamento pela estratificação, prescrever e avaliar/encaminhar as emergências hipertensivas, mantendo a responsabilização pelo plano terapêutico.' },
    { id: 'visita', rot: 'Atenção domiciliar (visita agendada pela enfermeira)', tip: 'O médico faz visita domiciliar quando indicado ou necessário, com o agendamento organizado pela coordenação da equipe.' },
    { id: 'referencia', rot: 'Encaminhar e coordenar o cuidado (UPA/hospital)', tip: 'O médico encaminha a outros pontos de atenção, respeitando os fluxos locais, e mantém a responsabilização pelo cuidado, inclusive depois da alta.' },
    { id: 'equipe', rot: 'Reunião de equipe e discussão de casos', tip: 'Discutir casos com a equipe e participar de educação permanente fazem parte do trabalho do médico na atenção primária.' },
    { id: 'coletivo', rot: 'Propor ações coletivas (mutirão) à coordenação', tip: 'O médico também contribui com ações coletivas e de saúde da comunidade, propondo-as à coordenação.' },
  ],
};
const COMP_AFAZER = {
  acs: { cadastro_acs: 'cadastro', busca_ativa: 'busca', visita_acam: 'visita_acam', repasse: 'repasse', grupo_atividade: 'mobilizar' },
  tecnico: { sala_espera: 'sinais', hidratacao: 'hidratacao', estoque: 'insumos', esterilizar: 'sala', registros: 'sala', curativos: 'procedimentos', visita_acam: 'procedimentos' },
  enfermeiro: { educacao: 'educacao', gestao_estoque: 'gestao', supervisao: 'coordenacao', cadastro: 'coordenacao', visita_enf: 'visita', visita_acam: 'visita', grupo_atividade: 'educacao', caso: 'equipe', reuniao: 'equipe' },
  medico: { prontuarios: 'consulta', receitas: 'consulta', visita_med: 'visita', visita_acam: 'visita', propor_mutirao: 'coletivo', caso: 'equipe', reuniao: 'equipe' },
};
/** Registra (só para o personagem do jogador) que uma competência foi praticada; na primeira vez, explica a regra. */
function praticaCompetencia(W, S, cfg, a, id) {
  if (!a || !a.jogador || !id || !COMPETENCIAS[a.papel]) return;
  const c = COMPETENCIAS[a.papel].find((x) => x.id === id);
  if (!c) return;
  const m = (S.metricas.comp = S.metricas.comp || {});
  const k = (m[a.papel] = m[a.papel] || {});
  k[id] = (k[id] || 0) + 1;
  if (k[id] === 1) { avisar(W, S, `📘 Competência (conforme orientações do Ministério da Saúde): ${c.rot}. ${c.tip}`, 'aprendizado', { curto: `📘 Você praticou: ${c.rot}` }); ganhaPontos(W, S, cfg, 2); }
}
/** Para a interface: quanto cada competência foi praticada pelo personagem controlado. */
export function competenciasDe(S, papel) {
  const k = (S.metricas.comp && S.metricas.comp[papel]) || {};
  return COMPETENCIAS[papel].map((c) => ({ ...c, vezes: k[c.id] || 0 }));
}

// Competências conforme a Política Nacional de Atenção Básica (PNAB 2017) e a Lei 13.595/2018 (ACS). `pedido`: só o que a coordenação (enfermeira) precisa agendar/autorizar.
export const AFAZERES = {
  medico: [
    { id: 'prontuarios', rot: 'Revisar prontuários e exames', ic: '🗂️', local: 'Z', dur: 30 },
    { id: 'receitas', rot: 'Renovar receitas de quem está em tratamento', ic: '📝', local: 'D', dur: 25 },
    { id: 'caso', rot: 'Discutir casos com a enfermagem', ic: '🗣️', local: 'seat', dur: 25, equipe: ['medico', 'enfermeiro'] },
    { id: 'visita_med', rot: 'Visita domiciliar (agendada pela enfermeira)', ic: '🏠', local: 'campo', dur: 45, campo: true, pedido: true },
    { id: 'visita_acam', rot: 'Visita ao acamado e ao cuidador (agendada pela enfermeira)', ic: '🛏️', local: 'campo', dur: 40, campo: true, pedido: true, acamado: true },
    { id: 'propor_mutirao', rot: 'Propor mutirão contra focos à coordenação', ic: '🧹', local: 'U', dur: 15, pedido: true, mutirao: true },
  ],
  enfermeiro: [
    { id: 'educacao', rot: 'Roda de conversa na sala de espera', ic: '🗣️', local: 'H', dur: 30 },
    { id: 'gestao_estoque', rot: 'Analisar o relatório de estoque do técnico e solicitar reposição', ic: '📦', local: 'Y', dur: 25 },
    { id: 'supervisao', rot: 'Supervisionar o técnico e os registros', ic: '📋', local: 'U', dur: 25 },
    { id: 'cadastro', rot: 'Supervisionar cadastros e microáreas dos ACS', ic: '🗂️', local: 'Z', dur: 30 },
    { id: 'visita_enf', rot: 'Visita domiciliar (acompanhar tratamento)', ic: '🏠', local: 'campo', dur: 40, campo: true },
    { id: 'visita_acam', rot: 'Visita ao acamado e ao cuidador', ic: '🛏️', local: 'campo', dur: 40, campo: true, acamado: true },
    { id: 'grupo_atividade', rot: 'Grupo de atividade física na praça', ic: '🧘', local: 'P', dur: 40 },
  ],
  tecnico: [
    { id: 'sala_espera', rot: 'Aferir a pressão de quem aguarda', ic: '📏', local: 'H', dur: 20 },
    { id: 'hidratacao', rot: 'Ofertar hidratação oral na sala de espera (suspeitas de dengue)', ic: '🥤', local: 'H', dur: 15 },
    { id: 'estoque', rot: 'Conferir o estoque de medicamentos e entregar o relatório à enfermeira', ic: '📦', local: 'Y', dur: 25 },
    { id: 'esterilizar', rot: 'Esterilizar e organizar a sala', ic: '🧼', local: 'D', dur: 25 },
    { id: 'registros', rot: 'Digitar registros e fichas', ic: '⌨️', local: 'Z', dur: 25 },
    { id: 'curativos', rot: 'Curativos e procedimentos simples', ic: '🩹', local: 'D', dur: 25 },
    { id: 'visita_acam', rot: 'Curativo domiciliar no acamado (agendado pela enfermeira)', ic: '🛏️', local: 'campo', dur: 35, campo: true, pedido: true, acamado: true },
  ],
  acs: [
    { id: 'cadastro_acs', rot: 'Atualizar o cadastro de uma família', ic: '📇', local: 'campo', dur: 40, campo: true },
    { id: 'busca_ativa', rot: 'Busca ativa de quem precisa de acompanhamento', ic: '🔎', local: 'campo', dur: 45, campo: true },
    { id: 'visita_acam', rot: 'Visita ao acamado e orientação do cuidador', ic: '🛏️', local: 'campo', dur: 40, campo: true, acamado: true },
    { id: 'repasse', rot: 'Repassar os casos do território para a equipe', ic: '📞', local: 'U', dur: 20 },
    { id: 'grupo_atividade', rot: 'Grupo de caminhada na praça', ic: '🚶', local: 'P', dur: 40 },
  ],
};
const CAFE = { id: 'cafe', rot: 'Pausa para o café e conversa com a equipe', ic: '☕', local: 'W', dur: 15 };
export const REUNIAO = { id: 'reuniao', rot: 'Reunião de equipe', ic: '👥', local: 'seat', dur: 25, equipe: true };
const CONVERSA_COLEGA = { id: 'colega_conversar', rot: 'Conversar com colega', ic: '💬', local: 'colega', dur: 12, ganho: 3 };
const CASO_COLEGA = { id: 'colega_caso', rot: 'Discutir um caso com colega', ic: '🗂️', local: 'colega', dur: 20, ganho: 4, apoio: true };
const DIAS_REUNIAO = [0, 3]; // reunião de equipe fixa: segunda e quinta

const riscoFamilia = (f) => f.pessoas.reduce((n, p) => n + (p.conhecido.suspeitas.length ? 2 : 0) + (CONDS.some((id) => p.cond[id].diag && !p.cond[id].trat) ? 2 : 0) + (CONDS.some((id) => p.cond[id].diag && p.cond[id].trat) ? 1 : 0) + (p.dengue.ativa ? 3 : 0), 0);

function gerarAgenda(W, S, cfg, a) {
  const M = S.mundo, mundo = cfg.cenario.mundo, dow = diaSemana(S);
  const semConsultorio = a.papel === 'medico' && !mundo.medicoDias.includes(dow);
  let n = (mundo.afazeres && mundo.afazeres[a.papel]) || 4;
  if (semConsultorio) n = Math.max(n, 6);
  const nvJ = a.jogador ? nivelDe(S) : 9; // o jogador só recebe afazeres já liberados (e menos deles no começo)
  const lib = (d) => d === CAFE ? nvJ >= nvBloco('cafe') : nvAfazer(a.papel, d.id) <= nvJ;
  if (nvJ < 9) n = Math.min(n, nvJ === 1 ? 3 : nvJ === 2 ? 4 : n);
  const campoBase = (mundo.campo || {})[a.papel];
  const campoW = (campoBase === undefined ? 0.3 : campoBase) * (semConsultorio ? 2.5 : 1);
  const acamados = todasPessoas(S).filter((q) => q.acamado && !q.internado);
  const pool = [...AFAZERES[a.papel], CAFE].filter((d) => (!d.acamado || acamados.length) && lib(d));
  const lista = [];
  const poe = (def) => lista.push({ uid: String(lista.length), def, feito: false, falhas: 0 });
  if (DIAS_REUNIAO.includes(dow) && nvJ >= nvBloco('reuniao')) poe(REUNIAO);
  const precisaCuidado = acamados.some((q) => !q.cuidador || q.cuidador.qualidade < 60 || q.acamado.lesao >= 0.5);
  const dAc = AFAZERES[a.papel].find((d) => d.acamado);
  if (a.papel === 'tecnico' && lib({ id: 'estoque' }) && (!S.mundo.estoqueRel || diaDoJogo(S) - S.mundo.estoqueRel.dia >= 2) && dow < 5) { const e = AFAZERES.tecnico.find((d) => d.id === 'estoque'); poe(e); } // relatório de estoque velho entra na agenda
  if (dAc && lib(dAc) && precisaCuidado && lista.length < n && dow < 5 && (a.papel !== 'tecnico' || acamados.some((q) => q.acamado.lesao >= 0.5))) poe(dAc); // acamado com cuidado frágil entra na agenda
  for (let guard = 0; lista.length < n && guard < 80; guard++) {
    const def = escolhe(M, pool.map((d) => [d, d.campo ? campoW : 1]));
    if (!def.campo && lista.some((x) => x.def.id === def.id)) continue;
    poe(def);
  }
  W.agenda[a.id] = { dia: diaDoJogo(S), lista, visitadas: [] };
}
function garanteAgenda(W, S, cfg, a) {
  const ag = W.agenda[a.id];
  if (!ag || ag.dia !== diaDoJogo(S)) gerarAgenda(W, S, cfg, a);
  return W.agenda[a.id];
}
const itemDaAgenda = (W, a, uid) => (W.agenda[a.id] ? W.agenda[a.id].lista.find((i) => i.uid === uid) : null);
const itemPorDef = (W, b, def) => { const ag = W.agenda[b.id]; return ag ? ag.lista.find((i) => i.def.id === def.id && !i.feito) || null : null; };

/** Lista para a interface: o que o profissional controlado tem para fazer hoje. */
export function afazeresDoDia(W, S, cfg) {
  const a = agenteJogador(W);
  if (!a || a.k !== 'staff' || !a.vis) return { lista: [], feitos: 0, total: 0, aberto: false };
  const ag = garanteAgenda(W, S, cfg, a);
  const emCurso = a.afz ? a.afz.item : null;
  const estado = (i) => (i.feito ? (i.negado ? 'negado' : 'feito') : i === emCurso ? 'andamento' : i.aprovado ? 'aprovado' : i.pedidoRef && i.pedidoRef.estado === 'pendente' ? 'aguardando' : i.def.pedido && a.papel !== 'enfermeiro' ? 'precisa' : 'livre');
  const lista = ag.lista.map((i) => ({ uid: i.uid, defId: i.def.id, rot: i.def.rot, ic: i.def.ic, campo: !!i.def.campo, equipe: !!i.def.equipe, pedido: !!i.def.pedido && a.papel !== 'enfermeiro', feito: i.feito, andamento: i === emCurso, estado: estado(i) }));
  return { lista, feitos: lista.filter((i) => i.feito).length, total: lista.length, aberto: true };
}

function escolheFamiliaCampo(W, S, a, ag) {
  const M = S.mundo;
  const cand = S.familias.filter((f) => !ag.visitadas.includes(f.id) && (a.papel !== 'acs' || f.visTurno !== S.turno))
    .sort((x, y) => riscoFamilia(y) - riscoFamilia(x));
  const pool = cand.length ? cand : S.familias;
  const topo = pool.slice(0, Math.min(3, pool.length));
  return topo[Math.floor(rnd(M) * topo.length)];
}

/** Larga o que está fazendo (e sai da reunião, se estiver nela). */
function soltaAfazer(W, a) {
  if (a.afz && a.afz.reuniao) sairDaReuniao(W, a);
  a.afz = null;
}

/* --- Reuniões de equipe: convocação, presença e quem não pôde comparecer --- */
function motivoIndisponivel(W, S, cfg, b, org) {
  if (!b.vis) return 'fora do expediente';
  if (b.tarefa) return b.papel === 'acs' ? 'em campo (visita ou mutirão)' : 'em atendimento';
  if (b.afz && b.afz.reuniao) return null;
  if (b.afz && b.afz.def.campo) return 'em visita no território';
  if (b.jogador && !org.jogador) return 'é você: participe pelos Afazeres do dia';
  if (rnd(S.mundo) < 0.2 * (1 - vinculoEquipe(S, cfg, org.papel, b.papel) / 100)) return 'agenda cheia (pouco alinhamento com a equipe)';
  return null;
}

function entrarNaReuniao(W, S, cfg, b, item, r) {
  if (b.afz && !b.afz.reuniao) b.afz = null;
  const usadas = Object.values(r.seat);
  const seat = (W.porTipo.Q || []).find((c) => !usadas.includes(c)) || null;
  r.seat[b.id] = seat;
  const pontos = seat ? pontosDeUso(W, seat) : pontosDeUso(W, W.porTipo.M[0]);
  b.afz = { item: item || { uid: 'x', def: r.def, feito: false, falhas: 0 }, def: r.def, fase: 'indo', restante: r.def.dur, fam: null, reuniao: true, seat };
  b.path = caminhoAte(W, b.x, b.y, pontos) || [];
  r.part[b.id] = 'indo';
}

function convocarReuniao(W, S, cfg, a, item) {
  const def = item.def;
  const alvo = def.equipe === true ? PAPEIS : def.equipe;
  if (!(W.porTipo.Q || []).length || !(W.porTipo.M || []).length) { item.feito = true; return false; }
  let r = W.reuniao;
  if (r) {
    if (r.papeis.includes(a.papel) && !r.part[a.id]) {
      entrarNaReuniao(W, S, cfg, a, item, r);
      if (a.jogador) avisar(W, S, `👥 Você foi para a ${r.def.rot.toLowerCase()} que já está acontecendo.`, 'info');
      return true;
    }
    if (a.jogador) avisar(W, S, 'Já há uma reunião acontecendo na sala da equipe. Aguarde terminar.', 'alerta');
    return false;
  }
  r = { org: a.id, def, papeis: alvo, part: {}, seat: {}, restante: def.dur, espera: 0, faltas: [] };
  const vao = [];
  for (const b of W.agentes) {
    if (b.k !== 'staff' || b === a || !alvo.includes(b.papel)) continue;
    const motivo = motivoIndisponivel(W, S, cfg, b, a);
    if (motivo) { r.faltas.push({ papel: b.papel, motivo, jogador: b.jogador }); continue; }
    vao.push(b);
  }
  if (!vao.length) {
    if (a.jogador) avisar(W, S, `👥 Ninguém pôde participar agora: ${r.faltas.map((f) => `${nomePapel(cfg, f.papel)} (${f.motivo})`).join('; ') || 'não há outros profissionais convocados'}. Tente mais tarde.`, 'alerta');
    return false;
  }
  W.reuniao = r;
  entrarNaReuniao(W, S, cfg, a, item, r);
  for (const b of vao) entrarNaReuniao(W, S, cfg, b, itemPorDef(W, b, def), r);
  const lista = (xs) => [...new Set(xs)].join(', ');
  const faltas = r.faltas.filter((f) => !f.jogador);
  if (a.jogador) {
    avisar(W, S, `👥 ${def.rot} convocada. A caminho: ${lista(vao.map((b) => nomePapel(cfg, b.papel)))}.${faltas.length ? ` Não puderam: ${faltas.map((f) => `${nomePapel(cfg, f.papel)} (${f.motivo})`).join('; ')}.` : ''}`, faltas.length ? 'alerta' : 'info');
  } else {
    const eu = r.faltas.find((f) => f.jogador);
    if (eu) avisar(W, S, `👥 ${nomePapel(cfg, a.papel)} convocou a ${def.rot.toLowerCase()}. Vá em Afazeres do dia para participar.`, 'alerta');
  }
  return true;
}

function sairDaReuniao(W, a) {
  const r = W.reuniao;
  if (!r || !r.part[a.id]) return;
  if (a.id === r.org) {
    for (const b of W.agentes) if (b !== a && r.part[b.id] && b.afz && b.afz.reuniao) b.afz = null;
    W.reuniao = null;
  } else {
    delete r.part[a.id]; delete r.seat[a.id];
    if (Object.keys(r.part).length < 2) { for (const b of W.agentes) if (r.part[b.id] && b.afz && b.afz.reuniao) b.afz = null; W.reuniao = null; }
  }
}

function passoReuniao(W, S, cfg, a, dt) {
  const z = a.afz, r = W.reuniao;
  if (!r || !r.part[a.id]) { a.afz = null; return; }
  if (z.fase === 'indo') { z.fase = 'presente'; r.part[a.id] = 'presente'; return; }
  if (a.id !== r.org) return;
  const presentes = Object.values(r.part).filter((v) => v === 'presente').length;
  if (presentes >= Object.keys(r.part).length) r.restante -= dt;
  else { r.espera += dt; if (r.espera >= 20 && presentes >= 2) r.restante -= dt; }
  if (r.restante <= 0) encerrarReuniao(W, S, cfg);
}

function encerrarReuniao(W, S, cfg) {
  const r = W.reuniao;
  if (!r) return;
  const presentes = W.agentes.filter((b) => r.part[b.id] === 'presente');
  const papeis = [...new Set(presentes.map((b) => b.papel))];
  const dia = diaDoJogo(S);
  const repetida = W.ultReuniao && W.ultReuniao.dia === dia;
  const ganho = (r.def.id === 'caso' ? 6 : 4) * (repetida ? 0.25 : 1);
  for (let i = 0; i < papeis.length; i++) for (let j = i + 1; j < papeis.length; j++) mudaEquipe(S, cfg, papeis[i], papeis[j], ganho);
  W.ultReuniao = { dia };
  const jogou = presentes.some((b) => b.jogador);
  for (const b of presentes) if (b.jogador) praticaCompetencia(W, S, cfg, b, (COMP_AFAZER[b.papel] || {})[r.def.id]);
  for (const b of W.agentes) if (r.part[b.id] && b.afz && b.afz.reuniao) { if (r.part[b.id] === 'presente') { b.afz.item.feito = true; S.metricas.afazeres = (S.metricas.afazeres || 0) + 1; } b.afz = null; }
  S.metricas.reunioes = (S.metricas.reunioes || 0) + 1;
  if (jogou) {
    const faltas = r.faltas.filter((f) => !f.jogador);
    avisar(W, S, `👥 ${r.def.rot} concluída com ${papeis.map((p) => nomePapel(cfg, p)).join(', ')}: vínculo da equipe +${ganho % 1 ? ganho.toFixed(1) : ganho}${repetida ? ' (já houve reunião hoje: ganho menor)' : ''}.${faltas.length ? ` Não participaram: ${faltas.map((f) => `${nomePapel(cfg, f.papel)} (${f.motivo})`).join('; ')}.` : ''}`, 'bom');
  }
  W.reuniao = null;
  W.sinal++;
}

/* --- Coordenação: a enfermeira é a coordenadora da unidade e regula o que sai para o território --- */
function criarPedido(W, S, cfg, a, dados) {
  const dia = diaDoJogo(S);
  const ped = { id: ++W.pedSeq, agente: a.id, papel: a.papel, dia, t0: S.mundo.min, estado: 'pendente', ...dados };
  W.pedidos.push(ped);
  const enf = W.agentes.find((x) => x.k === 'staff' && x.papel === 'enfermeiro');
  if (a.jogador) avisar(W, S, `📤 Pedido enviado à enfermeira coordenadora: ${dados.rot}. Aguarde a resposta (ela decide conforme a necessidade e a cobertura da unidade).`, 'info');
  else if (enf && enf.jogador) avisar(W, S, `📥 Novo pedido de ${nomePapel(cfg, a.papel).toLowerCase()}: ${dados.rot}. Abra 🎬 Ações → Pedidos da equipe para aprovar ou negar.`, 'alerta');
  return ped;
}

export function pedidosPendentes(W) { return W.pedidos.filter((p) => p.estado === 'pendente'); }

function decidirPedido(W, S, cfg, ped, sim, motivo) {
  if (ped.estado !== 'pendente') return;
  ped.estado = sim ? 'aprovado' : 'negado';
  ped.t1 = S.mundo.min;
  const req = W.agentes.find((x) => x.id === ped.agente);
  mudaEquipe(S, cfg, ped.papel, 'enfermeiro', sim ? 0.6 : -0.6);
  if (sim) {
    if (ped.item) ped.item.aprovado = true;
    if (ped.tipo === 'referencia') {
      const p = achaPessoa(S, ped.pid);
      const r = encaminharReferencia(S, cfg, ped.pid);
      avisar(W, S, `🚑 ${r.ok ? r.msg : `Referência de ${p.nome} não realizada: ${r.msg}`}`, r.ok ? 'alerta' : 'info', { pessoaId: ped.pid });
    }
    if (ped.tipo === 'mutirao') W.tarefasACS.push({ tipo: 'mutirao' });
  } else if (ped.item) { ped.item.negado = true; ped.item.feito = true; }
  if (req && req.jogador) avisar(W, S, sim ? `✅ A enfermeira aprovou: ${ped.rot}.` : `❌ A enfermeira negou: ${ped.rot}${motivo ? ` (${motivo})` : ''}.`, sim ? 'bom' : 'alerta');
}

/** A enfermeira controlada pelo computador responde aos pedidos da equipe. */
function processaPedidosNPC(W, S, cfg) {
  const dia = diaDoJogo(S);
  for (const ped of W.pedidos) {
    if (ped.estado !== 'pendente') continue;
    const idade = S.mundo.min - ped.t0;
    if (idade < 8) continue;
    const aprovadosHoje = W.pedidos.filter((x) => x.estado === 'aprovado' && x.dia === dia && x.papel === ped.papel && x.tipo !== 'referencia').length;
    const p = ped.tipo === 'referencia' ? 0.97 : 0.6 + 0.38 * vinculoEquipe(S, cfg, ped.papel, 'enfermeiro') / 100;
    const sim = (ped.tipo === 'referencia' || aprovadosHoje < 3) && rnd(S.mundo) < p;
    decidirPedido(W, S, cfg, ped, sim, aprovadosHoje >= 3 ? 'limite de saídas do dia atingido' : 'precisamos de você na unidade agora');
  }
}

/** Pedido sem resposta por 3 horas expira (e esfria o vínculo com a coordenação). */
function expiraPedidos(W, S, cfg) {
  for (const ped of W.pedidos) {
    if (ped.estado !== 'pendente' || S.mundo.min - ped.t0 < 180) continue;
    ped.estado = 'expirado';
    mudaEquipe(S, cfg, ped.papel, 'enfermeiro', -1);
    const req = W.agentes.find((x) => x.id === ped.agente);
    if (req && req.jogador) avisar(W, S, `⌛ Seu pedido ficou sem resposta da enfermeira: ${ped.rot}. Você pode pedir de novo.`, 'alerta');
  }
  if (W.pedidos.length > 80) W.pedidos = W.pedidos.filter((p) => p.estado === 'pendente' || diaDoJogo(S) - p.dia < 2);
}

/* --- Execução dos afazeres --- */
function iniciarAfazer(W, S, cfg, a, item) {
  const def = item.def, ag = garanteAgenda(W, S, cfg, a);
  if (def.equipe) return convocarReuniao(W, S, cfg, a, item);
  if (def.pedido && a.papel !== 'enfermeiro' && !item.aprovado) { // agendamento de visita domiciliar e mutirão passam pela enfermeira coordenadora
    if (item.negado || (item.pedidoRef && item.pedidoRef.estado === 'pendente')) return false;
    if (def.mutirao && (S.mutiraoTurno === S.turno || W.tarefasACS.some((t) => t.tipo === 'mutirao'))) { item.feito = true; return false; }
    item.pedidoRef = criarPedido(W, S, cfg, a, { tipo: def.mutirao ? 'mutirao' : 'afazer', item, rot: def.rot });
    return false;
  }
  if (def.mutirao) { item.feito = true; a.afz = null; return false; } // aprovado: o ACS executa

  let pontos, fam = null, alvo = null;
  if (def.local === 'campo' && def.acamado) {
    const q = todasPessoas(S).filter((x) => x.acamado && !x.internado).sort((x, y) => ((x.cuidador ? x.cuidador.qualidade : -1) - (y.cuidador ? y.cuidador.qualidade : -1)))[0];
    if (!q || !W.casas[q.familiaId]) { item.feito = true; return false; }
    fam = q.familiaId; pontos = [W.casas[q.familiaId].porta.dentro];
  } else if (def.local === 'campo') {
    const f = escolheFamiliaCampo(W, S, a, ag);
    if (!f || !W.casas[f.id]) { item.feito = true; return false; }
    fam = f.id; pontos = [W.casas[f.id].porta.dentro];
  } else if (def.local === 'colega') {
    const b = W.agentes.find((x) => x.id === item.alvo);
    if (!b || !b.vis || b.tarefa || (b.afz && (b.afz.reuniao || b.afz.def.campo))) {
      if (a.jogador) avisar(W, S, `${b ? nomePapel(cfg, b.papel) : 'O colega'} não está disponível agora (${!b || !b.vis ? 'fora do expediente' : b.tarefa ? 'em atendimento' : 'em outra atividade'}).`, 'alerta');
      return false;
    }
    alvo = b.id; pontos = vizinhosDe(W, b.x, b.y);
    if (!pontos.length) return false;
  } else if (def.local === 'ubs' || !(W.porTipo[def.local] || []).length) {
    pontos = [W.ubs.porta.dentro];
  } else {
    const objs = W.porTipo[def.local];
    pontos = objs.flatMap((o) => pontosDeUso(W, o));
    if (!pontos.length) pontos = [W.ubs.porta.dentro];
  }
  const rota = caminhoAte(W, a.x, a.y, pontos);
  if (!rota) { item.falhas++; if (item.falhas >= 2) item.feito = true; return false; }
  a.path = rota;
  a.afz = { item, def, fase: 'indo', restante: def.dur, fam, alvo, tent: 0 };
  return true;
}

function iniciarProximoAfazer(W, S, cfg, a) {
  if (a.afz || a.tarefa || a.pausaEquipe > 0) return false;
  const [ini, fim] = cfg.cenario.mundo.expediente;
  const m = minutoDoDia(S);
  if (m >= fim * 60 - 40 || m < ini * 60 + 15) return false; // dá tempo de todos chegarem antes de começar
  if (a.papel === 'acs' && W.tarefasACS.length) return false;
  const ag = garanteAgenda(W, S, cfg, a);
  const livre = (i) => !i.feito && !i.negado && !(i.pedidoRef && i.pedidoRef.estado === 'pendente');
  const item = (W.cobrancaEstoque && a.papel === 'tecnico' && ag.lista.find((i) => i.def.id === 'estoque' && livre(i))) || ag.lista.find(livre);
  return item ? iniciarAfazer(W, S, cfg, a, item) : false;
}

function passoAfazer(W, S, cfg, a, dt) {
  const z = a.afz;
  if (z.reuniao) return passoReuniao(W, S, cfg, a, dt);
  if (z.fase === 'indo') {
    if (z.def.local === 'colega') {
      const b = W.agentes.find((x) => x.id === z.alvo);
      if (!b || !b.vis) { if (a.jogador) avisar(W, S, 'O colega saiu da unidade antes da conversa.', 'alerta'); a.afz = null; return; }
      if (b.tarefa) { // colega ocupado: espera um pouco por perto
        z.espera = (z.espera || 0) + dt;
        if (z.espera > 20) { if (a.jogador) avisar(W, S, `${nomePapel(cfg, b.papel)} continua ocupado(a): a conversa fica para depois.`, 'alerta'); a.afz = null; }
        return;
      }
      if (Math.hypot(b.x - a.x, b.y - a.y) > 2.3) {
        if (++z.tent > 4) { a.afz = null; return; }
        const rota = caminhoAte(W, a.x, a.y, vizinhosDe(W, b.x, b.y));
        if (rota && rota.length) { a.path = rota; return; }
      }
      b.pausaEquipe = z.def.dur + 6;
    }
    z.fase = 'fazendo'; z.restante = z.def.dur;
    return;
  }
  z.restante -= dt;
  if (z.restante > 0) return;
  const msg = efeitoAfazer(W, S, cfg, a, z);
  z.item.feito = true;
  S.metricas.afazeres = (S.metricas.afazeres || 0) + 1;
  if (z.fam && W.agenda[a.id]) W.agenda[a.id].visitadas.push(z.fam);
  if (a.jogador) { avisar(W, S, `${z.def.ic} ${msg}`, 'bom'); praticaCompetencia(W, S, cfg, a, (COMP_AFAZER[a.papel] || {})[z.def.id]); ganhaPontos(W, S, cfg, 2); }
  a.afz = null;
  W.sinal++;
}

function adultosDaFamilia(f) { return f.pessoas.filter((p) => p.idade >= 18 && !p.internado); }
const colegaLivre = (W, papel) => W.agentes.find((b) => b.k === 'staff' && b.papel === papel && b.vis && !b.tarefa);

function efeitoAfazer(W, S, cfg, a, z) {
  const id = z.def.id;
  const espera = W.agentes.filter((x) => x.k === 'res' && x.espera && !x.atend).map((x) => achaPessoa(S, x.pid));
  if (id === 'colega_conversar' || id === 'colega_caso') {
    const b = W.agentes.find((x) => x.id === z.alvo);
    if (!b) return 'O colega saiu.';
    if (b.papel === a.papel) return `Conversa com ${nomePapel(cfg, b.papel)} (mesma função: boa troca, sem efeito no vínculo).`;
    mudaEquipe(S, cfg, a.papel, b.papel, z.def.ganho);
    if (z.def.apoio) { W.apoio[a.id] = S.mundo.min + 90; W.apoio[b.id] = S.mundo.min + 90; }
    return `${id === 'colega_caso' ? 'Caso discutido' : 'Conversa'} com ${nomePapel(cfg, b.papel)}: vínculo +${z.def.ganho} (agora ${Math.round(vinculoEquipe(S, cfg, a.papel, b.papel))}%).${z.def.apoio ? ' Os dois trabalham mais rápido por 90 min.' : ''}`;
  }
  if (id === 'visita_acam') {
    const q = todasPessoas(S).find((x) => x.familiaId === z.fam && x.acamado);
    if (!q) return 'Ninguém acamado nesta casa agora.';
    const r = acaoCuidador(S, cfg, q.id, a.papel);
    S.metricas.visitasAcamado = (S.metricas.visitasAcamado || 0) + 1;
    const ref = (a.papel === 'medico' || a.papel === 'enfermeiro') ? criterioReferencia(S, q) : null;
    let enc = '';
    if (ref) { const e = encaminharReferencia(S, cfg, q.id); enc = e.ok ? ` Encaminhado(a) à UPA/hospital (${ref}).` : ''; }
    return `${q.nome}: ${r.msg}${enc}`;
  }
  if (id === 'grupo_atividade') {
    let n = 0;
    for (const p of todasPessoas(S)) {
      if (p.idade < 12 || p.internado || p.acamado || p.habitos.atividade >= 70) continue;
      const it = S.mundo.intencao[p.id]; it.atividade = clamp(it.atividade + 0.45, 0, 1); S.mundo.dia[p.id].exMin += 12; n++;
    }
    S.metricas.orientacoes += n;
    return n ? `Grupo de atividade física: ${n} morador(es) sedentário(s) se animaram a se mexer (+atividade).` : 'Grupo na praça: quase todos já são ativos.';
  }
  if (id === 'insumos') {
    const antes = S.insumos;
    S.insumos = Math.min(cfg.game.economia.insumosCap, S.insumos + 3);
    return `Reposição solicitada e aprovada pela coordenação: +${S.insumos - antes} insumos.`;
  }
  if (id === 'cafe') {
    let n = 0;
    for (const b of W.agentes) {
      if (b === a || b.k !== 'staff' || !b.vis || b.papel === a.papel) continue;
      const perto = (b.afz && b.afz.def.id === 'cafe') || Math.hypot(b.x - a.x, b.y - a.y) <= 4;
      if (perto) { mudaEquipe(S, cfg, a.papel, b.papel, 1.5); n++; }
    }
    if (!n) { const out = PAPEIS.filter((p) => p !== a.papel); mudaEquipe(S, cfg, a.papel, out[Math.floor(rnd(S.mundo) * out.length)], 0.5); }
    return n ? `Pausa na copa: conversa leve com ${n} colega(s) (vínculo +1.5).` : 'Pausa na copa sozinho(a): quase ninguém por perto (vínculo +0.5).';
  }
  if (id === 'supervisao') {
    const t = colegaLivre(W, 'tecnico');
    if (!t) return 'Registros conferidos, mas o técnico não estava na unidade para o alinhamento.';
    mudaEquipe(S, cfg, 'enfermeiro', 'tecnico', 2.5);
    return 'Supervisão feita junto com o técnico: vínculo +2.5.';
  }
  if (id === 'repasse') {
    const e = colegaLivre(W, 'enfermeiro'), t = colegaLivre(W, 'tecnico');
    if (e) mudaEquipe(S, cfg, 'acs', 'enfermeiro', 3);
    if (t) mudaEquipe(S, cfg, 'acs', 'tecnico', 1.5);
    if (S.metricas) S.metricas.repasses = (S.metricas.repasses || 0) + 1;
    return e || t ? `Casos do território repassados para ${[e && 'o enfermeiro', t && 'o técnico'].filter(Boolean).join(' e ')}: vínculo da equipe aumentou.` : 'Repasse anotado, mas ninguém da equipe estava livre para ouvir (pouco vínculo).';
  }
  if (id === 'estoque') { // o técnico confere o estoque e entrega o relatório (não repõe)
    S.mundo.estoqueRel = { min: S.mundo.min, dia: diaDoJogo(S), valor: S.insumos };
    W.cobrancaEstoque = false;
    return `Estoque conferido: ${S.insumos} dose(s)/insumo(s) de medicamento. Relatório entregue à enfermeira.`;
  }
  if (id === 'gestao_estoque') { // a enfermeira analisa o relatório do técnico, cobra atualização se estiver velho e solicita reposição
    const rel = S.mundo.estoqueRel;
    const idade = rel ? diaDoJogo(S) - rel.dia : 99;
    if (idade > 2) {
      W.cobrancaEstoque = true; mudaEquipe(S, cfg, 'enfermeiro', 'tecnico', -0.5);
      return 'Sem relatório de estoque atualizado: a enfermeira cobrou do técnico a conferência e a entrega do relatório (reposição adiada).';
    }
    const falta = rel.valor < 20;
    if (!falta) return `Relatório do técnico lido (${rel.valor} insumos): estoque adequado, sem necessidade de reposição agora.`;
    const antes = S.insumos;
    S.insumos = Math.min(cfg.game.economia.insumosCap, S.insumos + 4);
    mudaEquipe(S, cfg, 'enfermeiro', 'tecnico', 0.5);
    return `Pelo relatório do técnico (${rel.valor} insumos), a enfermeira solicitou reposição à gestão: +${S.insumos - antes} insumos.`;
  }
  if (id === 'receitas') {
    let n = 0;
    for (const f of S.familias) for (const p of f.pessoas) if (CONDS.some((c) => p.cond[c].diag && p.cond[c].trat)) { n++; f.vinculo = clamp(f.vinculo + 1, 0, 100); }
    return n ? `${n} receita(s) renovada(s): quem está em tratamento sente a equipe por perto (vínculo +1).` : 'Nenhuma receita a renovar hoje: ninguém está em tratamento ainda.';
  }
  if (id === 'educacao') {
    let n = 0;
    for (const p of espera) { const foco = piorHabito(p); const r = acaoOrientar(S, cfg, p.id, foco); if (r.ok) { n++; if (foco !== 'fumo' && foco in S.mundo.intencao[p.id]) S.mundo.intencao[p.id][foco] = clamp(S.mundo.intencao[p.id][foco] + 0.4, 0, 1); } }
    S.metricas.orientacoes += n;
    return n ? `Roda de conversa: ${n} pessoa(s) orientada(s) sobre hábitos.` : 'Sala de espera vazia: material educativo preparado para os próximos.';
  }
  if (id === 'hidratacao') {
    let n = 0;
    for (const p of espera) if (p.dengue.ativa && !p.dengue.hidratado) { p.dengue.hidratado = true; n++; }
    return n ? `Hidratação oral oferecida a ${n} pessoa(s) com suspeita de dengue: menor risco de agravamento.` : 'Nenhuma pessoa com suspeita de dengue na sala de espera agora: soro de hidratação oral deixado à disposição.';
  }
  if (id === 'sala_espera') {
    let n = 0;
    for (const p of espera) if (p.idade >= 18 && p.conhecido.medidasTurno !== S.turno && acaoMedir(S, cfg, p.id).ok) n++;
    S.metricas.triagens += n;
    return n ? `Pressão e glicemia aferidas em ${n} pessoa(s) que aguardavam.` : 'Ninguém para aferir na sala de espera agora.';
  }
  if (id === 'visita_med' || id === 'visita_enf') {
    const f = achaFamilia(S, z.fam);
    const medidos = [];
    for (const p of adultosDaFamilia(f)) if (p.conhecido.medidasTurno !== S.turno) { const m = acaoMedir(S, cfg, p.id); if (m.ok) medidos.push(p.nome.split(' ')[0]); }
    const prio = f.pessoas.filter((p) => !p.internado).sort((x, y) => (y.conhecido.suspeitas.length + (y.dengue.ativa ? 3 : 0)) - (x.conhecido.suspeitas.length + (x.dengue.ativa ? 3 : 0)))[0];
    let r = { msg: '' };
    if (prio) {
      if (id === 'visita_med') { r = acaoConsulta(S, cfg, prio.id); S.metricas.atendidos++; prio.retornoTurno = S.turno; for (const c of CONDS) if (prio.cond[c].diag && !prio.cond[c].trat) acaoTratamento(S, cfg, prio.id, c, true); }
      else { const foco = piorHabito(prio); r = acaoOrientar(S, cfg, prio.id, foco); S.metricas.orientacoes++; }
    }
    return `${f.nome}: ${id === 'visita_med' ? 'consulta em casa' : 'visita de enfermagem'}${medidos.length ? `, medidas em ${medidos.join(', ')}` : ''}. ${r.msg || ''}`.trim();
  }
  if (id === 'cadastro_acs') {
    const f = achaFamilia(S, z.fam);
    f.vinculo = clamp(f.vinculo + 2, 0, 100);
    return `${f.nome}: cadastro atualizado e conversa com a família (vínculo +2).`;
  }
  if (id === 'busca_ativa') {
    const f = achaFamilia(S, z.fam);
    const chamados = [];
    for (const p of f.pessoas) {
      if (p.internado || p.acamado || W.ordens.some((o) => o.pid === p.id)) continue;
      const precisaMed = p.posAlta || p.conhecido.suspeitas.length || CONDS.some((c) => p.cond[c].diag && p.cond[c].trat) || p.dengue.ativa;
      const r = precisaMed ? ordenarUnidade(W, S, cfg, p.id, 'consulta', { origem: 'acs', permiteCrianca: true }) : (p.idade >= 20 && (p.conhecido.medidasTurno === null || S.turno - p.conhecido.medidasTurno >= 12) ? ordenarUnidade(W, S, cfg, p.id, 'enfermagem', { origem: 'acs', meta: { rastreio: true, motivo: 'rastreamento indicado pelo ACS' } }) : { ok: false });
      if (r.ok) chamados.push(p.nome.split(' ')[0]);
    }
    return chamados.length ? `${f.nome}: ${chamados.join(', ')} convidado(s) para a unidade.` : `${f.nome}: ninguém precisa ser chamado agora.`;
  }
  return `${z.def.rot}: concluído.`;
}

/* ---------- Agentes comunitários ---------- */
function passoACS(W, S, cfg, a, dt) {
  if (!a.tarefa) {
    if (a.jogador && a.fila.length) {
      const cmd = a.fila.shift();
      if (cmd.k === 'ir') { const alvo = caminhavel(W, cmd.x, cmd.y) ? [{ x: cmd.x, y: cmd.y }] : vizinhosDe(W, cmd.x, cmd.y); irPara(W, a, alvo); return; }
      if (cmd.k === 'afazer') { const it = cmd.item || itemDaAgenda(W, a, cmd.uid); if (it && !it.feito) iniciarAfazer(W, S, cfg, a, it); return; }
      const t = { ...cmd, fase: 'indo', rep: 0 };
      a.tarefa = t;
      if (t.tipo === 'mutirao') { t.pontos = []; for (let i = 0; i < 3; i++) t.pontos.push(pontoAleatorio(W, S.mundo, { x: a.x, y: a.y }) || W.ubs.porta.fora); t.i = 0; irPara(W, a, [t.pontos[0]]); }
      else if (t.tipo === 'visita') { if (!irPara(W, a, [W.casas[t.fam].porta.dentro])) a.tarefa = null; }
      return;
    }
    if (!a.jogador && W.tarefasACS.length && ubsAberta(W, S, cfg)) {
      const t = W.tarefasACS.shift();
      a.tarefa = t; t.fase = 'indo';
      if (t.tipo === 'mutirao') { t.pontos = []; for (let i = 0; i < 3; i++) t.pontos.push(pontoAleatorio(W, S.mundo, { x: W.ubs.porta.fora.x, y: W.ubs.porta.fora.y }) || W.ubs.porta.fora); t.i = 0; irPara(W, a, [t.pontos[0]]); }
      else { t.fam = t.tipo === 'visita' ? t.fam : achaPessoa(S, t.pid).familiaId; if (!irPara(W, a, [W.casas[t.fam].porta.dentro])) a.tarefa = null; }
      return;
    }
    if (a.jogador) return;
    if (iniciarProximoAfazer(W, S, cfg, a)) return;
    const posto = postoDe(W, 'acs', a.ind)[0];
    if (posto && (a.x !== posto.x || a.y !== posto.y)) irPara(W, a, [posto]);
    return;
  }
  const t = a.tarefa;
  if (t.tipo === 'pessoa') {
    const alvo = W.agentes.find((x) => x.k === 'res' && x.pid === t.pid && x.vis);
    if (!alvo) { avisar(W, S, 'A pessoa não está mais por perto.', 'info'); a.tarefa = null; return; }
    if (t.fase === 'indo') {
      if (Math.hypot(alvo.x - a.x, alvo.y - a.y) <= 1.6) { t.fase = 'fazendo'; t.restante = t.acao === 'convidar' ? 10 : 20; alvo.pausa = t.restante + 2; alvo.path = []; return; }
      if (!a.path.length || (t.rep = (t.rep || 0) - 1) <= 0) { irPara(W, a, vizinhosDe(W, alvo.x, alvo.y)); t.rep = 12; }
      return;
    }
    t.restante -= dt;
    if (t.restante > 0) return;
    const p = achaPessoa(S, t.pid);
    let r;
    if (t.acao === 'medir') { r = p.idade >= 18 ? acaoMedir(S, cfg, p.id) : { ok: false, msg: 'A aferição de rotina é para adultos.' }; }
    else if (t.acao === 'orientar') { r = acaoOrientar(S, cfg, p.id, t.foco); if (r.ok && t.foco !== 'fumo') { const it = S.mundo.intencao[p.id]; if (t.foco in it) it[t.foco] = clamp(it[t.foco] + 0.5, 0, 1); S.metricas.orientacoes++; } }
    else if (t.acao === 'convidar') { r = ordenarUnidade(W, S, cfg, p.id, 'enfermagem', { origem: 'acs', meta: { rastreio: true, motivo: 'rastreamento indicado pelo ACS' } }); }
    else { const f = achaFamilia(S, p.familiaId); f.vinculo = clamp(f.vinculo + 3, 0, 100); r = { ok: true, msg: 'Conversa amigável (vínculo +3).' }; }
    avisar(W, S, `${t.acao === 'medir' ? '📏' : t.acao === 'orientar' ? '💬' : t.acao === 'convidar' ? '📣' : '🙂'} ${p.nome}: ${r.msg}`, 'info', { pessoaId: p.id });
    if (a.jogador) praticaCompetencia(W, S, cfg, a, { medir: 'aferir', orientar: 'orientar', convidar: 'repasse', conversar: 'orientar' }[t.acao]);
    alvo.pausa = 0;
    a.tarefa = null; W.sinal++;
    return;
  }
  if (t.fase === 'indo') {
    if (a.path.length) return;
    t.fase = 'fazendo';
    t.restante = t.tipo === 'visita' ? 40 : t.tipo === 'orientar' ? 30 : 45;
  }
  t.restante -= dt;
  if (t.restante > 0) return;
  if (t.tipo === 'mutirao' && t.i < 2) { t.i++; t.restante = 45; irPara(W, a, [t.pontos[t.i]]); t.fase = 'indo'; return; }
  if (t.tipo === 'visita') {
    const r = acaoVisita(S, cfg, t.fam);
    const fam = achaFamilia(S, t.fam);
    const extras = [];
    if (r.ok) {
      S.metricas.visitas++;
      for (const p of fam.pessoas) { // busca ativa: afere os adultos e convida quem estiver com valores alterados
        if (p.idade >= 18 && !p.internado && (p.conhecido.medidasTurno === null || S.turno - p.conhecido.medidasTurno >= 3)) {
          const m = acaoMedir(S, cfg, p.id);
          if (m.ok && p.conhecido.suspeitas.length) { ordenarUnidade(W, S, cfg, p.id, 'consulta', { origem: 'acs' }); extras.push(`${p.nome} está com valores alterados e foi convidado(a) para consulta`); }
        }
      }
    }
    avisar(W, S, `🏠 ${fam.nome}: ${r.msg}${extras.length ? ' ' + extras.join('. ') + '.' : ''}`, 'info', { familiaId: t.fam });
    if (a.jogador) praticaCompetencia(W, S, cfg, a, 'visita');
  } else if (t.tipo === 'orientar') {
    const r = acaoOrientar(S, cfg, t.pid, t.foco);
    if (r.ok && t.foco !== 'fumo') { const it = S.mundo.intencao[t.pid]; if (t.foco in it) it[t.foco] = clamp(it[t.foco] + 0.5, 0, 1); }
    avisar(W, S, `💬 ${achaPessoa(S, t.pid).nome}: ${r.msg}`, 'info', { pessoaId: t.pid });
  } else {
    const r = acaoMutirao(S, cfg);
    avisar(W, S, `🧹 ${r.msg}`, r.ok ? 'bom' : 'info');
    if (a.jogador) praticaCompetencia(W, S, cfg, a, 'mobilizar');
  }
  a.tarefa = null;
  W.sinal++;
}

/* ---------- Pedidos (usados pelos profissionais autônomos e pelos testes) ---------- */
const jaNaFilaACS = (W, tipo, chave) => W.tarefasACS.some((t) => t.tipo === tipo && (t.fam === chave || t.pid === chave)) || W.agentes.some((a) => a.tarefa && a.tarefa.tipo === tipo && (a.tarefa.fam === chave || a.tarefa.pid === chave));

/** Texto de aviso quando o agente comunitário está fora do expediente (a tarefa só começa no próximo expediente). */
function avisoForaExpediente(W, cfg) {
  const acs = W.agentes.find((a) => a.k === 'staff' && a.papel === 'acs');
  return acs && !acs.vis ? ` Agora é fora do expediente: o agente só sai a campo a partir das ${cfg.cenario.mundo.expediente[0]}h do próximo dia útil.` : '';
}
export function ordenarVisita(W, S, cfg, famId) {
  const f = achaFamilia(S, famId);
  if (f.visTurno === S.turno) return { ok: false, msg: 'Esta família já foi visitada neste mês.' };
  if (jaNaFilaACS(W, 'visita', famId)) return { ok: false, msg: 'O agente comunitário já vai até lá.' };
  W.tarefasACS.push({ tipo: 'visita', fam: famId });
  return { ok: true, msg: `Visita à ${f.nome} agendada com o agente comunitário.${avisoForaExpediente(W, cfg)}` };
}
export function ordenarOrientar(W, S, cfg, pid, foco) {
  const p = achaPessoa(S, pid);
  if (p.internado) return { ok: false, msg: `${p.nome} está internado(a).` };
  if (foco === 'fumo' && !p.tabagismo) return { ok: false, msg: 'Esta pessoa não fuma.' };
  if (jaNaFilaACS(W, 'orientar', pid)) return { ok: false, msg: 'Já há uma orientação pedida para esta pessoa.' };
  W.tarefasACS.push({ tipo: 'orientar', pid, foco });
  return { ok: true, msg: `Orientação para ${p.nome} agendada.${avisoForaExpediente(W, cfg)}` };
}
export function ordenarMutirao(W, S) {
  if (S.mutiraoTurno === S.turno) return { ok: false, msg: 'O mutirão já foi realizado neste mês.' };
  if (W.tarefasACS.some((t) => t.tipo === 'mutirao') || W.agentes.some((a) => a.tarefa && a.tarefa.tipo === 'mutirao')) return { ok: false, msg: 'O mutirão já está a caminho.' };
  W.tarefasACS.push({ tipo: 'mutirao' });
  return { ok: true, msg: 'Mutirão contra focos na fila da equipe.' };
}
export function ordenarUnidade(W, S, cfg, pid, tipo, opts = {}) {
  const p = achaPessoa(S, pid);
  if (p.internado) return { ok: false, msg: `${p.nome} está internado(a).` };
  if (tipo === 'triagem' && p.idade < 18 && !opts.permiteCrianca) return { ok: false, msg: 'A triagem de PA e glicemia é para adultos.' };
  if (W.ordens.some((o) => o.pid === pid)) return { ok: false, msg: `${p.nome} já foi chamado(a) à unidade.` };
  W.ordens.push({ pid, tipo, estado: 'pendente', rolou: !!opts.espontaneo, espontaneo: !!opts.espontaneo, origem: opts.origem || 'ordem', meta: opts.meta || (tipo === 'triagem' && opts.origem === 'acs' ? { consulta: true } : null), t0: S.mundo.min });
  const med = tipo === 'consulta' && cfg.cenario.mundo.medicoDias.length < 5 ? ' O médico atende só em alguns dias da semana.' : '';
  return { ok: true, msg: `${p.nome} foi chamado(a) para ${tipo === 'triagem' ? 'a aferição de PA e glicemia' : tipo === 'acolhimento' ? 'o acolhimento' : 'a consulta'}.${med}` };
}

/* ---------- Demanda e rotinas diárias dos profissionais autônomos ---------- */
const MOTIVOS_LEVES = {
  consulta: ['dor de garganta', 'dor nas costas', 'gripe', 'dor de cabeça', 'tosse', 'renovar um remédio', 'dor no estômago'],
  enfermagem: ['curativo', 'dúvida sobre alimentação', 'orientação sobre sono', 'conversa sobre atividade física', 'retirar pontos'],
  triagem: ['medir a pressão', 'medir a glicemia'],
};
/** Procura espontânea do dia: quanto maior a localidade, mais gente na unidade (parâmetro `procura` do cenário). */
function demandaDeRotina(W, S, cfg) {
  const M = S.mundo, mundo = cfg.cenario.mundo;
  const dow = diaSemana(S);
  if (dow > 4) return;
  const diaMedico = mundo.medicoDias.includes(dow);
  for (const f of S.familias) for (const p of f.pessoas) {
    if (p.internado || W.ordens.some((o) => o.pid === p.id)) continue;
    if (S.jogador && S.jogador.modo === 'paciente' && S.jogador.pid === p.id) continue; // o paciente controlado decide sozinho
    if (p.acamado) continue; // quem está acamado não vai à unidade: recebe visita
    const fator = (p.idade >= 60 || p.idade < 6 ? 1.4 : 1) * (0.55 + 0.9 * (f.vinculo / 100)) * ({ baixa: 1.25, media: 1, alta: 0.55 }[f.classe] || 1); // renda alta usa mais o serviço privado
    if (rnd(M) >= (mundo.procura || 0.3) * fator) continue;
    const adulto = p.idade >= 18;
    let queixa = escolhe(M, adulto ? [['consulta', 45], ['triagem', 40], ['enfermagem', 15]] : [['consulta', 72], ['enfermagem', 28]]);
    if (queixa === 'consulta' && !diaMedico && false) queixa = 'enfermagem';
    const lista = MOTIVOS_LEVES[queixa];
    const motivo = lista[Math.floor(rnd(M) * lista.length)];
    // demanda espontânea: o adulto é aferido pelo técnico e todos passam pelo acolhimento da enfermeira (que classifica o risco e decide o destino)
    const tipo = queixa === 'enfermagem' ? 'enfermagem' : adulto ? 'triagem' : 'acolhimento';
    ordenarUnidade(W, S, cfg, p.id, tipo, { espontaneo: true, origem: 'rotina', permiteCrianca: true, meta: { leve: true, motivo, queixa } });
  }
}

function gerarDemanda(W, S, cfg) {
  const M = S.mundo;
  for (const f of S.familias) for (const p of f.pessoas) {
    if (p.internado || W.ordens.some((o) => o.pid === p.id)) continue;
    const eu = S.jogador && S.jogador.modo === 'paciente' && S.jogador.pid === p.id;
    if (!eu && p.posAlta && !p.posAlta.orientado && !p.acamado) { // contrarreferência: a UPA/hospital devolve o paciente à atenção primária
      const medico = cfg.cenario.mundo.medicoDias.includes(diaSemana(S));
      ordenarUnidade(W, S, cfg, p.id, medico ? 'consulta' : 'enfermagem', { espontaneo: true, origem: 'contrarreferencia', permiteCrianca: true, meta: { motivo: 'retorno depois da alta da UPA/hospital (orientação pós-procedimento)' } });
      continue;
    }
    // retorno de quem está em tratamento
    const emTrat = CONDS.some((id) => p.cond[id].diag && p.cond[id].trat);
    if (emTrat && S.turno - (p.retornoTurno === undefined ? -99 : p.retornoTurno) >= 1) {
      if (eu) { if (M.lembreteRetorno !== S.turno) { M.lembreteRetorno = S.turno; avisar(W, S, '🗓️ Já faz um mês da sua última consulta: o médico pediu retorno. Vá à unidade em dia de médico.', 'alerta', { pessoaId: p.id }); } continue; }
      if (rnd(M) < 0.12 * (0.4 + adesao(f))) ordenarUnidade(W, S, cfg, p.id, 'consulta', { espontaneo: true, origem: 'retorno', permiteCrianca: true });
      continue;
    }
    if (eu) continue; // o paciente decide por conta própria
    // sintomas que levam a procurar a unidade
    const doente = ['dm', 'dep'].some((id) => p.cond[id].estagio >= 2 && !p.cond[id].diag);
    if (doente && rnd(M) < 0.035 * (0.5 + f.vinculo / 50)) ordenarUnidade(W, S, cfg, p.id, 'triagem', { espontaneo: true, origem: 'sintoma', meta: { consulta: true } });
  }
  demandaDeRotina(W, S, cfg); // a procura espontânea vem depois dos chamados programados (retorno, pós-alta)
}

function planejarACS(W, S, cfg) {
  if (diaSemana(S) > 4) return;
  const npc = W.agentes.filter((a) => a.k === 'staff' && a.papel === 'acs' && !a.jogador).length;
  if (!npc) return;
  if (W.tarefasACS.filter((t) => t.tipo === 'visita').length >= 2 * npc) return;
  const risco = (f) => f.pessoas.reduce((n, p) => n + (p.conhecido.suspeitas.length ? 2 : 0) + (CONDS.some((id) => p.cond[id].diag && !p.cond[id].trat) ? 2 : 0) + (p.dengue.ativa ? 3 : 0), 0);
  const cand = S.familias.filter((f) => f.visTurno !== S.turno && !jaNaFilaACS(W, 'visita', f.id)).sort((x, y) => (risco(y) - risco(x)) || (x.visTurno - y.visTurno));
  for (const f of cand.slice(0, npc)) W.tarefasACS.push({ tipo: 'visita', fam: f.id });
  const emTemporada = cfg.game.dengue.estacao.includes(S.mes);
  if (emTemporada && S.infestacao >= 40 && S.mutiraoTurno !== S.turno && !W.tarefasACS.some((t) => t.tipo === 'mutirao') && diaDoMes(S) >= 3) W.tarefasACS.push({ tipo: 'mutirao' });
}

/* ---------- Interações do jogador ---------- */
const FOCOS_ORIENTAR = [['atividade', 'Atividade física'], ['alimentacao', 'Alimentação'], ['sono', 'Sono'], ['estresse', 'Manejo do estresse'], ['fumo', 'Parar de fumar']];

/** Opções que o jogador tem ao tocar em `alvo`: { tipo:'obj'|'agente'|'chao', ... }. */
export function opcoesPara(W, S, cfg, alvo) {
  const j = S.jogador, ag = agenteJogador(W);
  if (!j || !ag) return [];
  const ops = [];
  const op = (id, rot, ic, desab) => ops.push({ id, rot, ic, desab: desab || null });
  if (alvo.tipo === 'chao') { op('ir', 'Ir até aqui', '📍'); if (j.modo === 'paciente') op('caminhar', 'Caminhar por aqui', '🚶'); if (j.modo === 'profissional' && j.papel === 'acs' && alvo.rua) op('mutirao', 'Mutirão contra focos aqui', '🧹', S.mutiraoTurno === S.turno ? 'Já feito neste mês' : null); return ops; }

  if (j.modo === 'paciente') {
    const p = achaPessoa(S, ag.pid);
    if (alvo.tipo === 'agente') {
      const o = W.agentes.find((x) => x.id === alvo.id);
      if (o && o.k === 'staff') op('colega', 'Ver o que está fazendo', '👀');
      else if (o && o.id !== ag.id) op('conversar', 'Conversar', '💬');
      return ops;
    }
    const o = alvo.obj;
    if (o.casa && o.casa !== p.familiaId) { op('nada', 'Casa de outra família', '🚪', 'Você não pode usar'); return ops; }
    const idade = p.idade;
    switch (o.t) {
      case 'B': op('dormir', 'Dormir', '💤'); op('descansar', 'Descansar um pouco', '🛏️'); break;
      case 'S': case 'V': op('tv', 'Assistir TV', '📺'); break;
      case 'G': case 'm': op('cozinhar_saudavel', 'Cozinhar uma refeição saudável', '🥗'); op('cozinhar_rapido', 'Fazer algo rápido (frito/pronto)', '🍟'); { const emTrat = CONDS.some((id) => p.cond[id].diag && p.cond[id].trat); if (emTrat) op('remedio', 'Tomar o remédio', '💊', S.mundo.remedios[p.id].hoje ? 'Já tomou hoje' : null); } break;
      case 'C': op('banho', 'Tomar banho', '🚿'); break;
      case 'P': op('praca', 'Sentar na praça', '🌳'); break;
      case 'A': op('academia', 'Exercitar-se', '🏋️', idade < 14 ? 'Só a partir de 14 anos' : null); break;
      case 'y': op('spinning', 'Aula de spinning', '🚴', idade < 14 ? 'Só a partir de 14 anos' : null); break;
      case 'd': op('danca', 'Aula de dança', '💃', idade < 8 ? 'Só a partir de 8 anos' : null); break;
      case 'b': op('pedalar', 'Passear de bicicleta', '🚲', idade < 7 ? 'Só a partir de 7 anos' : null); break;
      case 'c': op('doces', 'Comer doces e salgadinhos', '🍩', idade < 8 ? 'Só a partir de 8 anos' : null); break;
      case 'L': op('lanche', 'Comer um lanche', '🍔'); break;
      case 'f': op('pescar', 'Pescar no lago (alivia o estresse)', '🎣', idade < 10 ? 'Só a partir de 10 anos' : null); break;
      case 'I': op('comprar_remedio', 'Comprar remédio na Farmácia Popular', '💊', p.semRemedio.length ? null : 'Você não precisa comprar remédio agora'); break;
      case 'O': op('trabalho', 'Trabalhar (2h)', '💼', p.ocupacao !== 'trabalho' ? 'Você não trabalha aqui' : null); break;
      case 'R': op('roca', 'Trabalhar na roça (2h)', '🌽', p.ocupacao !== 'trabalho' ? 'Você não trabalha aqui' : null); break;
      case 'E': op('escola', 'Estudar (2h)', '📚', p.ocupacao !== 'escola' ? 'Você não estuda aqui' : null); break;
      case 'casa': op('ir_casa', 'Ir para casa', '🏠'); break;
      case 'H': case 'U': case 'D': case 'Y': {
        const aberta = ubsAberta(W, S, cfg), med = ubsAberta(W, S, cfg, true);
        op('ubs_triagem', 'Pedir triagem (medir pressão/glicemia)', '📏', aberta && idade >= 18 ? null : idade < 18 ? 'Triagem é para adultos' : 'Unidade fechada agora');
        op('ubs_consulta', 'Pedir consulta médica', '🩺', med ? null : aberta ? 'Sem médico hoje' : 'Unidade fechada agora');
        break;
      }
      default: break;
    }
    return ops;
  }

  // profissional
  if (alvo.tipo === 'agente') {
    const o = W.agentes.find((x) => x.id === alvo.id);
    if (o && o.k === 'staff' && o.id !== ag.id) {
      const nome = nomePapel(cfg, o.papel).toLowerCase();
      const indisp = !o.vis ? 'Fora do expediente' : o.tarefa ? (o.papel === 'acs' ? 'Em campo agora' : 'Em atendimento agora') : ag.tarefa ? 'Termine seu atendimento' : null;
      op('colega', 'Ver o que está fazendo', '👀');
      op('colega_conversar', `Conversar com ${nome} (vínculo)`, '💬', indisp);
      op('colega_caso', `Discutir um caso com ${nome}`, '🗂️', indisp);
      op('equipe_reuniao', 'Convocar reunião de equipe', '👥', ag.tarefa ? 'Termine seu atendimento' : null);
      return ops;
    }
    if (!o || o.k !== 'res') return ops;
    const p = achaPessoa(S, o.pid);
    if (j.papel === 'acs') {
      op('acs_medir', 'Aferir PA e glicemia', '📏', p.idade < 18 ? 'Só adultos' : null);
      for (const [k, nome] of FOCOS_ORIENTAR) { if (k === 'fumo' && !p.tabagismo) continue; if (p.idade < 12 && !['atividade', 'alimentacao', 'sono'].includes(k)) continue; op(`acs_orientar:${k}`, `Orientar: ${nome}`, '💬'); }
      op('acs_convidar', 'Convidar para a unidade', '📣', W.ordens.some((x) => x.pid === p.id) ? 'Já foi chamado(a)' : null);
      op('acs_conversar', 'Conversar (criar vínculo)', '🙂');
    } else {
      const ord = W.ordens.find((x) => x.pid === o.pid && x.estado === 'espera' && servicosDe(j.papel).includes(x.tipo));
      op('chamar', 'Chamar para atendimento', '📣', ord ? (ag.tarefa ? 'Você está atendendo' : null) : 'Não está na sua fila');
    }
    return ops;
  }
  const o = alvo.obj;
  if (j.papel === 'acs' && o && o.casa) op('acs_visita', `Visitar a família ${achaFamilia(S, o.casa).nome.replace('Família ', '').replace('Casal ', '')}`, '🏠', achaFamilia(S, o.casa).visTurno === S.turno ? 'Já visitada neste mês' : null);
  return ops;
}

/** Menu de ações do paciente (por indicação: o jogo escolhe o móvel e o caminho). */
export function acoesPaciente(W, S, cfg) {
  const ag = agenteJogador(W);
  if (!ag || ag.k !== 'res') return [];
  const p = achaPessoa(S, ag.pid), casa = p.familiaId;
  const tem = (t, c) => objetosDe(W, t, c).length > 0;
  const emTrat = CONDS.some((id) => p.cond[id].diag && p.cond[id].trat);
  const aberta = ubsAberta(W, S, cfg), med = ubsAberta(W, S, cfg, true);
  const falta = (ok, motivo) => (ok ? null : motivo);
  const grupos = [];
  const g = (nome, itens) => grupos.push({ nome, itens });
  const it = (id, rot, ic, desab) => ({ id, rot, ic, desab: desab || null });
  const fam = achaFamilia(S, p.familiaId);
  const semRem = p.semRemedio && p.semRemedio.length > 0;
  const custoRem = (p.semRemedio || []).reduce((t, id) => t + copagamento(cfg, id), 0);
  const itensCuidador = [it('pedir_cuidador', 'Pedir um cuidador', '🤲', p.cuidador ? 'Você já conta com um cuidador' : null)];
  if (p.acamado) { // acamado: só depende do cuidador, do remédio e de pedir apoio
    g('Você está acamado(a)', [
      ...(emTrat ? [it('remedio', 'Tomar o remédio (o cuidador ajuda)', '💊', semRem ? 'Sem remédio neste mês' : S.mundo.remedios[p.id].hoje ? 'Já tomou hoje' : p.cuidador ? null : 'Sem cuidador para trazer o remédio')] : []),
      ...itensCuidador,
    ]);
    return grupos;
  }
  g('Necessidades', [
    it('dormir', 'Dormir', '💤', falta(tem('B', casa), 'Sem cama em casa')),
    it('descansar', 'Descansar um pouco', '🛏️', falta(tem('B', casa), 'Sem cama em casa')),
    it('banho', 'Tomar banho', '🚿', falta(tem('C', casa), 'Sem chuveiro em casa')),
    it('cozinhar_saudavel', 'Cozinhar e comer (saudável)', '🥗', falta(tem('G', casa), 'Sem cozinha em casa')),
    it('cozinhar_rapido', 'Comer algo rápido (frito/pronto)', '🍟', falta(tem('G', casa), 'Sem cozinha em casa')),
    ...(emTrat ? [it('remedio', 'Tomar o remédio', '💊', semRem ? 'Sem remédio neste mês: compre na farmácia' : S.mundo.remedios[p.id].hoje ? 'Já tomou hoje' : null)] : []),
  ]);
  g('Lazer', [
    it('tv', 'Assistir TV', '📺', falta(tem('S', casa), 'Sem sofá em casa')),
    it('ler', 'Sentar para ler', '📖', falta(tem('N', casa), 'Sem poltrona em casa')),
    it('caminhar', 'Fazer uma caminhada', '🚶'),
    it('praca', 'Sentar na praça', '🌳', falta(tem('P', null), 'Não há praça aqui')),
    it('academia', 'Exercitar-se na academia', '🏋️', p.idade < 14 ? 'Só a partir de 14 anos' : falta(tem('A', null), 'Não há academia aqui')),
    it('lanche', 'Comer um lanche na lanchonete', '🍔', p.idade < 10 ? 'Só a partir de 10 anos' : falta(tem('L', null), 'Não há lanchonete aqui')),
    it('spinning', 'Aula de spinning', '🚴', p.idade < 14 ? 'Só a partir de 14 anos' : falta(tem('y', null), 'Não há spinning aqui')),
    it('danca', 'Aula de dança', '💃', p.idade < 8 ? 'Só a partir de 8 anos' : falta(tem('d', null), 'Não há aula de dança aqui')),
    it('pedalar', 'Passear de bicicleta', '🚲', p.idade < 7 ? 'Só a partir de 7 anos' : falta(tem('b', null), 'Não há bicicletário/ciclovia aqui')),
    it('doces', 'Comer doces e salgadinhos', '🍩', p.idade < 8 ? 'Só a partir de 8 anos' : falta(tem('c', null), 'Não há padaria/doceria aqui')),
    it('pescar', 'Pescar no lago (alivia o estresse)', '🎣', p.idade < 10 ? 'Só a partir de 10 anos' : falta(tem('f', null), 'Não há lago com píer aqui')),
    ...(p.tabagismo ? [it('fumar', 'Fumar um cigarro', '🚬')] : []),
  ]);
  const ob = [];
  if (p.ocupacao === 'trabalho') ob.push(cfg.cenario.mundo.trabalho === 'R' ? it('roca', 'Trabalhar na roça (2h)', '🌽', falta(tem('R', null), 'Sem roça aqui')) : it('trabalho', 'Trabalhar (2h)', '💼', falta(tem('O', null), 'Sem local de trabalho')));
  if (p.ocupacao === 'escola') ob.push(it('escola', 'Estudar na escola (2h)', '📚', falta(tem('E', null), 'Sem escola')));
  if (ob.length) g('Obrigações', ob);
  g('Saúde', [
    it('ubs_triagem', 'Pedir triagem (pressão e glicemia)', '📏', p.idade < 18 ? 'Triagem é para adultos' : aberta ? null : 'Unidade fechada agora'),
    it('ubs_consulta', 'Pedir consulta médica', '🩺', med ? null : aberta ? 'Sem médico hoje' : 'Unidade fechada agora'),
    ...(semRem ? [it('comprar_remedio', `Comprar remédio na Farmácia Popular (R$ ${custoRem})`, '💊', falta(tem('I', null), 'Não há farmácia aqui') || (fam.saldo < custoRem ? `Saldo da família insuficiente (R$ ${fam.saldo})` : null))] : []),
    ...itensCuidador,
  ]);
  g('Ir para', [it('ir_casa', 'Voltar para casa', '🏠'), it('ir_ubs', 'Ir até a unidade de saúde', '🏥'), ...(tem('P', null) ? [it('ir_praca', 'Ir até a praça', '🌳')] : [])]);
  return filtraPorNivel(S, grupos);
}

/** Esconde o que ainda não foi liberado; `bloqueadas` diz quantas ações esperam por um nível maior. */
function filtraPorNivel(S, grupos) {
  const nv = nivelDe(S); let bloq = 0;
  const out = grupos.map((gr) => ({ nome: gr.nome, itens: gr.itens.filter((i) => { if (nvPaciente(i.id) > nv) { bloq++; return false; } return true; }) })).filter((gr) => gr.itens.length);
  out.bloqueadas = bloq; out.nivel = nv;
  return out;
}

/** Aplica a opção escolhida. Devolve { ok, msg }. */
export function comandar(W, S, cfg, opId, alvo) {
  const r = comandarBase(W, S, cfg, opId, alvo);
  if (r && r.ok) { const id = String(opId).split(':')[0]; if (id !== 'ir' && id !== 'colega') ganhaPontos(W, S, cfg, 1); }
  return r;
}
function comandarBase(W, S, cfg, opId, alvo) {
  const j = S.jogador, ag = agenteJogador(W);
  if (!j || !ag) return { ok: false, msg: 'Nenhum personagem.' };
  if (ag.fila.length >= 6) return { ok: false, msg: 'Fila de ordens cheia.' };
  const [id, arg] = opId.split(':');
  if (id === 'colega') {
    const o = W.agentes.find((x) => x.id === alvo.id);
    if (!o || o.k !== 'staff') return { ok: false, msg: 'A pessoa saiu.' };
    return { ok: true, msg: `${cfg.papeis[o.papel].icone} ${cfg.papeis[o.papel].nome}: ${acaoAtual(W, S, o)}` };
  }
  if (id === 'ir') { ag.fila.push({ k: 'ir', x: alvo.x, y: alvo.y }); return { ok: true, msg: 'Indo até lá.' }; }
  if (id === 'ir_casa') { const q = W.casas[achaPessoa(S, ag.pid).familiaId].porta.dentro; ag.fila.push({ k: 'ir', x: q.x, y: q.y }); return { ok: true, msg: 'Indo para casa.' }; }
  if (j.modo === 'paciente') {
    const p = achaPessoa(S, ag.pid);
    const obj = alvo && alvo.obj;
    const objDaCasa = (t) => objetosDe(W, t, p.familiaId)[0];
    const empilha = (cmd) => { ag.fila.push(cmd); return { ok: true, msg: 'Ordem na fila.' }; };
    switch (id) {
      case 'caminhar': return empilha({ k: 'acao', acao: 'caminhar' });
      case 'pedalar': return empilha({ k: 'acao', acao: 'pedalar' });
      case 'ler': return empilha({ k: 'acao', acao: 'ler', obj: objDaCasa('N') });
      case 'fumar': return empilha({ k: 'acao', acao: 'fumar' });
      case 'ir_ubs': { const q = W.ubs.porta.fora; return empilha({ k: 'ir', x: q.x, y: q.y }); }
      case 'ir_praca': { const r = (W.porTipo.K || W.porTipo.P || [])[0] || (W.porTipo.P || [])[0]; if (!r) return { ok: false, msg: 'Não há praça aqui.' }; return empilha({ k: 'ir', x: r.x, y: r.y + 1 }); }
      case 'dormir': return empilha({ k: 'acao', acao: 'dormir', obj: obj && obj.t === 'B' ? obj : undefined });
      case 'descansar': return empilha({ k: 'acao', acao: 'descansar', obj: obj && obj.t === 'B' ? obj : undefined });
      case 'tv': return empilha({ k: 'acao', acao: 'tv', obj: objDaCasa('S') });
      case 'cozinhar_saudavel': return empilha({ k: 'acao', acao: 'cozinhar', saudavel: true });
      case 'cozinhar_rapido': return empilha({ k: 'acao', acao: 'cozinhar', saudavel: false, dur: 6 });
      case 'remedio':
        if (p.semRemedio.length) return { ok: false, msg: 'Você está sem remédio neste mês: compre na Farmácia Popular ou procure a unidade.' };
        return empilha({ k: 'acao', acao: 'remedio' });
      case 'pescar': return empilha({ k: 'acao', acao: 'pescar', obj: obj && obj.t === 'f' ? obj : undefined });
      case 'comprar_remedio': { if (!p.semRemedio.length) return { ok: false, msg: 'Você não precisa comprar remédio agora.' }; return empilha({ k: 'acao', acao: 'farmacia', obj: obj && obj.t === 'I' ? obj : undefined }); }
      case 'pedir_cuidador': { const r = pedirCuidador(S, cfg, p.id); sincronizarCuidadores(W, S); if (r.ok) avisar(W, S, `🤲 ${r.msg}`, 'bom', { pessoaId: p.id }); return r; }
      case 'banho': return empilha({ k: 'acao', acao: 'banho', obj: objDaCasa('C') });
      case 'praca': case 'academia': case 'spinning': case 'danca': case 'doces': case 'lanche': case 'trabalho': case 'roca': case 'escola': return empilha({ k: 'acao', acao: id, obj });
      case 'ubs_triagem': return empilha({ k: 'ubs', tipo: 'triagem' });
      case 'ubs_consulta': return empilha({ k: 'ubs', tipo: 'consulta' });
      case 'conversar': {
        const o = W.agentes.find((x) => x.id === alvo.id);
        if (!o) return { ok: false, msg: 'A pessoa saiu.' };
        o.pausa = 22; o.path = [];
        ag.fila.push({ k: 'ir', x: Math.round(o.x), y: Math.round(o.y) });
        ag.fila.push({ k: 'acao', acao: 'conversar' });
        return { ok: true, msg: 'Indo conversar.' };
      }
      default: return { ok: false, msg: 'Opção indisponível.' };
    }
  }
  // profissional
  if (id === 'mutirao') {
    if (S.mutiraoTurno === S.turno) return { ok: false, msg: 'Já feito neste mês.' };
    if (ag.papel === 'acs' && !W.pedidos.some((x) => x.tipo === 'mutirao' && x.estado === 'aprovado' && x.dia === diaDoJogo(S))) { // mutirão também passa pela coordenação
      if (W.pedidos.some((x) => x.tipo === 'mutirao' && x.estado === 'pendente')) return { ok: false, msg: 'O pedido de mutirão já aguarda a enfermeira.' };
      criarPedido(W, S, cfg, ag, { tipo: 'mutirao', rot: 'Mutirão contra focos do mosquito' });
      return { ok: true, msg: '📤 Pedido de mutirão enviado à enfermeira coordenadora.' };
    }
    ag.fila.push({ k: 'x', tipo: 'mutirao' }); return { ok: true, msg: 'Mutirão na fila.' };
  }
  if (id === 'pedido_sim' || id === 'pedido_nao') {
    if (ag.papel !== 'enfermeiro') return { ok: false, msg: 'Só a enfermeira coordenadora decide os pedidos.' };
    const ped = W.pedidos.find((x) => String(x.id) === arg);
    if (!ped || ped.estado !== 'pendente') return { ok: false, msg: 'Pedido não está mais pendente.' };
    decidirPedido(W, S, cfg, ped, id === 'pedido_sim', id === 'pedido_nao' ? 'decisão da coordenação' : '');
    praticaCompetencia(W, S, cfg, ag, 'coordenacao');
    return { ok: true, msg: id === 'pedido_sim' ? `✅ Aprovado: ${ped.rot}.` : `❌ Negado: ${ped.rot}.` };
  }
  if (id === 'cobrar_estoque') {
    if (ag.papel !== 'enfermeiro') return { ok: false, msg: 'Quem cobra o relatório de estoque é a enfermeira.' };
    const rel = S.mundo.estoqueRel;
    if (rel && diaDoJogo(S) - rel.dia <= 1) return { ok: false, msg: `O relatório do técnico é recente (${rel.valor} insumos): sem necessidade de cobrar.` };
    W.cobrancaEstoque = true;
    const t = W.agentes.find((x) => x.k === 'staff' && x.papel === 'tecnico');
    if (t && t.jogador) avisar(W, S, '📣 A enfermeira cobrou a atualização do relatório de estoque de medicamentos.', 'alerta');
    return { ok: true, msg: '📣 Você cobrou o técnico: conferência do estoque e relatório atualizado.' };
  }
  if (id === 'equipe_reuniao') {
    if (ag.tarefa) return { ok: false, msg: 'Termine o atendimento antes.' };
    if (!ag.vis) return { ok: false, msg: 'Fora do expediente.' };
    const it = (W.agenda[ag.id] && W.agenda[ag.id].lista.find((i) => i.def.id === 'reuniao' && !i.feito)) || { uid: 'r', def: REUNIAO, feito: false, falhas: 0 };
    ag.fila.push({ k: 'afazer', item: it });
    return { ok: true, msg: '👥 Convocando a reunião de equipe…' };
  }
  if (id === 'colega_conversar' || id === 'colega_caso') {
    const b = alvo && alvo.id ? W.agentes.find((x) => x.id === alvo.id) : null;
    if (!b || b.k !== 'staff' || b === ag) return { ok: false, msg: 'Colega não encontrado.' };
    if (ag.tarefa) return { ok: false, msg: 'Termine o atendimento antes.' };
    if (!b.vis) return { ok: false, msg: `${nomePapel(cfg, b.papel)} está fora do expediente.` };
    if (b.tarefa) return { ok: false, msg: `${nomePapel(cfg, b.papel)} está ${b.papel === 'acs' ? 'em campo' : 'em atendimento'} agora. Tente depois.` };
    ag.fila.push({ k: 'afazer', item: { uid: `c${S.mundo.min | 0}`, def: id === 'colega_caso' ? CASO_COLEGA : CONVERSA_COLEGA, feito: false, falhas: 0, alvo: b.id } });
    return { ok: true, msg: `Indo falar com ${nomePapel(cfg, b.papel).toLowerCase()}…` };
  }
  if (id === 'afazer') {
    const it = itemDaAgenda(W, ag, arg);
    if (!it) return { ok: false, msg: 'Afazer não encontrado.' };
    if (it.feito) return { ok: false, msg: 'Este afazer já foi concluído hoje.' };
    if (ag.tarefa) return { ok: false, msg: 'Termine o atendimento antes.' };
    if (it.def.pedido && ag.papel !== 'enfermeiro' && !it.aprovado) { // sai do território só com a aprovação da coordenação
      if (it.negado) return { ok: false, msg: 'A enfermeira já negou este pedido hoje.' };
      if (it.pedidoRef && it.pedidoRef.estado === 'pendente') return { ok: false, msg: 'Seu pedido ainda aguarda a resposta da enfermeira.' };
      it.pedidoRef = criarPedido(W, S, cfg, ag, { tipo: 'afazer', item: it, rot: it.def.rot });
      return { ok: true, msg: '📤 Pedido enviado à enfermeira coordenadora.' };
    }
    ag.fila.push({ k: 'afazer', uid: arg });
    return { ok: true, msg: `${it.def.ic} ${it.def.rot}: na sua fila.` };
  }
  if (id === 'chamar') { if (ag.afz) { soltaAfazer(W, ag); ag.path = []; } ag.fila.push({ k: 'chamar', pid: W.agentes.find((x) => x.id === alvo.id).pid }); return { ok: true, msg: 'Chamando…' }; }
  if (id === 'chamar_proximo') {
    const prox = proximaDaFila(W, j.papel);
    if (!prox) return { ok: false, msg: j.papel === 'medico' && !cfg.cenario.mundo.medicoDias.includes(diaSemana(S)) ? 'Hoje não é dia de consultório neste cenário: faça os afazeres do dia (visitas, receitas, reuniões).' : 'Ninguém na sua fila agora. Que tal um afazer do dia?' };
    if (ag.afz) { soltaAfazer(W, ag); ag.path = []; }
    ag.fila.push({ k: 'chamar', pid: prox.pid });
    return { ok: true, msg: 'Chamando o próximo da fila…' };
  }
  const o = alvo && alvo.id ? W.agentes.find((x) => x.id === alvo.id) : null;
  if (id === 'acs_visita') { ag.fila.push({ k: 'x', tipo: 'visita', fam: alvo.obj.casa }); return { ok: true, msg: 'Indo visitar a família.' }; }
  if (id.startsWith('acs_') && o) {
    const acao = id.replace('acs_', '');
    ag.fila.push({ k: 'x', tipo: 'pessoa', pid: o.pid, acao, foco: arg });
    return { ok: true, msg: 'Indo até a pessoa.' };
  }
  return { ok: false, msg: 'Opção indisponível.' };
}

// "k:'x'" = tarefa de campo do ACS (a fila usa a mesma estrutura de tarefa)
export function cancelarFila(W, S) {
  const ag = agenteJogador(W);
  if (!ag) return;
  ag.fila = []; ag.proximos = [];
  if (ag.k === 'staff' && ag.afz) { soltaAfazer(W, ag); ag.path = []; }
  if (ag.k === 'res' && ag.acao && ag.acao.k !== 'dormir') ag.acao = null;
  if (ag.k === 'res') { ag.path = []; ag.pend = null; }
}
export function alternaVontade(S) { S.jogador.vontade = !S.jogador.vontade; return S.jogador.vontade; }

/** O profissional começa o atendimento (quando o paciente já chegou). */
export function iniciarAtendimento(W, S, cfg, opts = {}) {
  const a = agenteJogador(W);
  if (!a || !a.tarefa || a.tarefa.fase !== 'pronto') return { ok: false, msg: 'Nenhum paciente pronto.' };
  a.tarefa.opts = opts;
  a.tarefa.fase = 'atendendo';
  a.tarefa.restante = duracaoServico(W, S, cfg, a, a.tarefa.tipo);
  return { ok: true, msg: 'Atendimento iniciado.' };
}
export function finalizarAtendimento(W, S, cfg, destino) {
  const r = finalizarAtendimentoBase(W, S, cfg, destino);
  if (r && r.ok) ganhaPontos(W, S, cfg, 3);
  return r;
}
function finalizarAtendimentoBase(W, S, cfg, destino) {
  const a = agenteJogador(W);
  if (!a || !a.tarefa || a.tarefa.fase !== 'resultado') return { ok: false, msg: 'Nada a concluir.' };
  const t = a.tarefa, p = achaPessoa(S, t.ord.pid);
  // PNAB: o técnico afere e registra; quem classifica o risco e decide o destino é a enfermeira (acolhimento)
  if (t.tipo === 'triagem' && !destino.startsWith('acolhimento')) return { ok: false, msg: 'A classificação de risco e o encaminhamento são atribuições da enfermeira (conforme orientações do Ministério da Saúde): entregue a pessoa ao acolhimento.' };
  if (t.tipo === 'triagem') {
    if (t.alerta && destino !== 'acolhimento_urgente') { // deixou de sinalizar
      S.metricas.alertasPerdidos = (S.metricas.alertasPerdidos || 0) + 1;
      avisar(W, S, `⚠️ ${p.nome} estava com ${t.alerta}, mas você não sinalizou à enfermeira: o atraso pode ser perigoso. Sempre comunique sinal de alerta com prioridade.`, 'alerta', { pessoaId: p.id });
    } else if (t.alerta) { S.metricas.alertasSinalizados = (S.metricas.alertasSinalizados || 0) + 1; praticaCompetencia(W, S, cfg, a, 'alerta'); avisar(W, S, `✅ Sinal de alerta (${t.alerta}) comunicado com prioridade à enfermeira.`, 'bom', { pessoaId: p.id }); }
    else if (destino === 'acolhimento_urgente') avisar(W, S, 'Você sinalizou prioridade sem sinal de alerta nas medidas: reserve a prioridade para quem realmente precisa.', 'info');
  }
  if (t.tipo === 'acolhimento') {
    const esp = esperadoNoAcolhimento(S, cfg, p, t.ord);
    const bom = esp.aceitos.includes(destino);
    const nomes = { liberar: 'liberar com orientações', enfermagem: 'consulta de enfermagem', consulta: 'consulta médica', referencia: 'referência à UPA/hospital' };
    S.metricas.acolhCertos = (S.metricas.acolhCertos || 0) + (bom ? 1 : 0);
    S.metricas.acolhErrados = (S.metricas.acolhErrados || 0) + (bom ? 0 : 1);
    if (bom) avisar(W, S, `✅ Classificação de risco adequada para ${p.nome}: ${nomes[destino]}. (${esp.porque})`, 'bom', { pessoaId: p.id });
    else if ((SEVERIDADE[destino] || 0) < SEVERIDADE[esp.destino]) avisar(W, S, `⚠️ Risco subestimado em ${p.nome}: o ideal era ${nomes[esp.destino]} — ${esp.porque}.`, 'alerta', { pessoaId: p.id });
    else avisar(W, S, `ℹ️ Encaminhamento além do necessário para ${p.nome} (o ideal era ${nomes[esp.destino]}): sobrecarrega a fila do médico/UPA.`, 'info', { pessoaId: p.id });
  }
  if (destino === 'referencia') {
    const motivo = criterioReferencia(S, p);
    if (!motivo) return { ok: false, msg: 'Este caso pode ser resolvido na atenção primária: a UPA/hospital é só para o que extrapola a sua competência.' };
    if (a.papel !== 'medico' && a.papel !== 'enfermeiro') return { ok: false, msg: 'O encaminhamento à referência é feito pelo médico ou pela enfermeira.' };
    const r = encaminharReferencia(S, cfg, p.id);
    praticaCompetencia(W, S, cfg, a, 'referencia');
    concluirAtendimento(W, S, cfg, a, 'liberar');
    return { ok: r.ok, msg: r.ok ? `🚑 ${p.nome} foi encaminhado(a) à UPA/hospital (${motivo}). Na alta, volta para o acompanhamento pós-procedimento.` : r.msg };
  }
  concluirAtendimento(W, S, cfg, a, destino);
  return { ok: true, msg: destino === 'liberar' ? 'Atendimento concluído.' : 'Encaminhado.' };
}
export function atendimentoAtual(W, S) {
  const a = agenteJogador(W);
  if (!a || a.k !== 'staff' || !a.tarefa || !a.tarefa.ord) return null;
  const t = a.tarefa;
  return { tipo: t.tipo, fase: t.fase, pid: t.ord.pid, restante: t.restante, resultado: t.resultado || null };
}

/* ---------- Simulação ---------- */
function fimDoDia(W, S, cfg) {
  const M = S.mundo;
  M.cuidadosDia = M.cuidadosDia || {}; M.cuidou = M.cuidou || {};
  for (const q of todasPessoas(S)) if (q.acamado) q.acamado.cuidadosHoje = M.cuidadosDia[q.id] || 0;
  cuidadoDiario(S, cfg, (tipo, texto, pessoa) => avisar(W, S, texto, tipo, { pessoaId: pessoa.id }));
  M.cuidadosDia = {};
  for (const p of todasPessoas(S)) {
    const c = M.dia[p.id], int = M.intencao[p.id];
    if (p.idade >= 12 && !p.internado) {
      const humorMedio = c.humorN ? c.humorSoma / c.humorN : 70;
      const refeicoes = c.saudavel + c.fast;
      const alvo = {
        atividade: clamp(8 + c.exMin * 1.3, 0, 100),
        alimentacao: refeicoes ? (100 * c.saudavel) / refeicoes : 20,
        sono: clamp((c.sonoMin / 480) * 100, 0, 100),
        estresse: clamp(100 - humorMedio + (c.trabMin > 300 ? 8 : 0) + (cfg.cenario.mundo.estresse || 0), 0, 100),
      };
      for (const k of Object.keys(alvo)) p.habitos[k] = clamp(p.habitos[k] * 0.96 + alvo[k] * 0.04, 0, 100);
    }
    for (const k of Object.keys(int)) int[k] *= 0.96;
    M.remedios[p.id].hoje = false;
    M.dia[p.id] = contadoresNovos();
  }
}

function passoCurto(W, S, cfg, dt) {
  const M = S.mundo;
  const diaAntes = Math.floor(M.min / MIN_DIA);
  M.min += dt;
  CTX = { W, S, cfg };
  if (W.pedidos.length) expiraPedidos(W, S, cfg);
  for (const a of W.agentes) {
    if (a.k === 'res') passoMorador(W, S, cfg, a, dt);
    else if (a.k === 'cuid') passoCuidador(W, S, cfg, a, dt);
    else passoEquipe(W, S, cfg, a, dt);
  }
  if (Math.floor(M.min / MIN_DIA) > diaAntes) {
    fimDoDia(W, S, cfg);
    { const cd = climaDoDia(S.mes, diaDoJogo(S) - 1, cfg.cenario.id); if (cd.tipo === 'chuva' || cd.tipo === 'tempestade') S.mundo.diasChuva = (S.mundo.diasChuva || 0) + 1; }
    if (diaSemana(S) < 5) { const e = estadoEquipe(S, cfg); for (const k of PARES_EQUIPE) e[k] = clamp(e[k] - 1, 5, 100); } // sem convivência, o vínculo esfria
    for (const a of W.agentes) if (a.k === 'res') a.procurou = false;
    if (diaDoJogo(S) % DIAS_MES === 0) {
      // adesão do paciente controlado = dias em que tomou o remédio
      if (S.jogador && S.jogador.modo === 'paciente') {
        const r = M.remedios[S.jogador.pid], p = achaPessoa(S, S.jogador.pid);
        if (CONDS.some((id) => p.cond[id].diag && p.cond[id].trat)) p.adesaoOverride = clamp(r.dias / (DIAS_MES * 0.85), 0, 1); else delete p.adesaoOverride;
        r.dias = 0;
      }
      W.relatorio = avancarMes(S, cfg);
      sincronizarEquipe(W, S); sincronizarCuidadores(W, S);
      W.sinal++;
      gerarDemanda(W, S, cfg); planejarACS(W, S, cfg);
      return true;
    }
    gerarDemanda(W, S, cfg); planejarACS(W, S, cfg);
  }
  return false;
}

/** Avança o mundo `dtMin` minutos de jogo. Devolve true se um mês terminou (W.relatorio traz o resumo). */
export function passoMundo(W, S, cfg, dtMin) {
  let mes = false;
  let resto = dtMin;
  while (resto > 0) {
    const dt = Math.min(2, resto);
    if (passoCurto(W, S, cfg, dt)) mes = true;
    resto -= dt;
  }
  return mes;
}

export function pularDia(W, S, cfg) {
  const m = minutoDoDia(S);
  let faltam = (7 * 60 - m + MIN_DIA) % MIN_DIA;
  if (faltam < 5) faltam += MIN_DIA;
  let mes = false;
  for (let r = faltam; r > 0; r -= 5) if (passoMundo(W, S, cfg, Math.min(5, r))) mes = true;
  return mes;
}

export function pularMes(W, S, cfg) {
  const alvo = (Math.floor(diaDoJogo(S) / DIAS_MES) + 1) * DIAS_MES * MIN_DIA;
  const faltam = alvo - S.mundo.min;
  let mes = false;
  for (let r = faltam; r > 0; r -= 5) if (passoMundo(W, S, cfg, Math.min(5, r))) mes = true;
  return mes;
}

/* ---------- Consultas para a interface ---------- */
export function acaoAtual(W, S, a) {
  if (a.k === 'cuid') return a.vis ? (a.acao ? `${ACOES[a.acao.k].ic} ${ACOES[a.acao.k].rot}` : a.path.length ? '🚶 Andando' : '🤲 Atento ao paciente') : 'Fora do horário';
  if (a.k === 'staff') {
    if (!a.vis) return 'Fora do expediente';
    if (a.afz && a.afz.reuniao && !a.tarefa) return a.afz.fase === 'indo' ? '🚶 Indo para a reunião de equipe' : '👥 Em reunião de equipe';
    if (a.afz && !a.tarefa) return a.afz.fase === 'indo' ? `🚶 Indo: ${a.afz.def.rot}` : `${a.afz.def.ic} ${a.afz.def.rot}`;
    if (a.tarefa) {
      const t = a.tarefa;
      if (t.ord) return { chamando: '📣 Chamando o paciente', pronto: '🧑 Paciente pronto', atendendo: '🩺 Atendendo', resultado: '📝 Atendimento concluído' }[t.fase];
      return { visita: '🏠 Em visita domiciliar', orientar: '💬 Orientando', mutirao: '🧹 Mutirão contra focos', pessoa: t.fase === 'indo' ? '🚶 Indo até a pessoa' : '🙂 Atendendo a pessoa' }[t.tipo] || 'Trabalhando';
    }
    return a.path.length ? '🚶 Andando' : 'Aguardando';
  }
  const p = achaPessoa(S, a.pid);
  if (!a.vis) return p.internado ? '🏥 Internado(a)' : '—';
  if (a.pausa > 0) return '🙂 Conversando';
  if (a.atend) return a.atend.pronto ? '🩺 Em atendimento' : '🚶 Indo ao atendimento';
  if (a.espera) return '🪑 Aguardando atendimento na unidade';
  if (a.pend && a.pend.k === 'ubs') return '🚶 A caminho da unidade';
  if (a.acao) return `${ACOES[a.acao.k].ic} ${ACOES[a.acao.k].rot}`;
  if (a.path.length) return '🚶 Andando';
  return a.jogador ? '🧍 Aguardando suas ordens' : '…';
}

export function bolhaDe(W, S, a) {
  if (a.k === 'cuid') return a.acao && ACOES[a.acao.k] ? ACOES[a.acao.k].ic : null;
  if (a.k === 'staff' && a.afz && !a.tarefa && a.afz.fase === 'fazendo') return a.afz.def.ic;
  if (a.k === 'staff') return a.tarefa ? (a.tarefa.tipo === 'mutirao' ? '🧹' : a.tarefa.tipo === 'visita' ? '🏠' : a.tarefa.fase === 'atendendo' ? '🩺' : null) : null;
  const p = achaPessoa(S, a.pid);
  if (a.jogador) { if (p.dengue.ativa) return '🤒'; }
  else if (sintomasDengueVisiveis(S, p)) return '🤒';
  if (a.atend && a.atend.pronto) return '🩺';
  if (a.espera) return '⏳';
  if (a.acao && ACOES[a.acao.k]) return ACOES[a.acao.k].ic;
  const n = S.mundo.needs[a.pid];
  if (n.humor < 25) return '😞';
  return null;
}

export function resumoEquipe(W) {
  return { acs: W.tarefasACS.length, acolhimento: filaEspera(W, 'acolhimento').length, triagem: filaEspera(W, 'triagem').length, enfermagem: filaEspera(W, 'enfermagem').length, consulta: filaEspera(W, 'consulta').length, chamados: W.ordens.length };
}
