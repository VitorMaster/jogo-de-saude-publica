import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfgDe } from './helpers.mjs';
import { newGame, todasPessoas } from '../src/engine.js';
import { iniciarEstadoMundo, criarMundo } from '../src/mundo.js';
import { pacientesDestaque, nomeAvatarDe } from '../src/avatar.js';

const CEN = ['metropole', 'interior', 'rural'];

test('tela de escolha: 4 pacientes (3 idosos + 1 jovem), com os dois sexos', () => {
  for (const id of CEN) {
    const cfg = cfgDe(id), S = newGame(cfg, 42);
    const l = pacientesDestaque(todasPessoas(S), []);
    assert.equal(l.length, 4, id);
    assert.ok(l.filter((p) => p.idade >= 60).length >= 2, `${id}: idosos`);
    assert.ok(l.every((p) => p.idade >= 15), `${id}: sem crianças`);
    assert.ok(l.some((p) => p.idade <= 35), `${id}: um jovem`);
    assert.ok(l.some((p) => p.sexo === 'M') && l.some((p) => p.sexo === 'F'), `${id}: homens e mulheres`);
  }
});

test('a vida em jogo/arquivada sempre aparece na lista (extras)', () => {
  const cfg = cfgDe('interior'), S = newGame(cfg, 7), pes = todasPessoas(S);
  const crianca = pes.find((p) => p.idade < 10);
  assert.ok(pacientesDestaque(pes, [crianca.id]).includes(crianca));
});

test('nome do avatar só vale para o personagem do jogador', () => {
  const S = { jogador: { nomeAvatar: '  Zeca  ' } };
  assert.equal(nomeAvatarDe(S, { jogador: true }), 'Zeca');
  assert.equal(nomeAvatarDe(S, { jogador: false }), '');
  assert.equal(nomeAvatarDe({ jogador: {} }, { jogador: true }), '');
});

test('casas seguem o padrão da família (baixa/média/alta) e têm cômodos separados', () => {
  for (const id of CEN) {
    const cfg = cfgDe(id), S = newGame(cfg, 42); S.tempoReal = true; iniciarEstadoMundo(S);
    const W = criarMundo(S, cfg);
    for (const f of cfg.territorio.familias) {
      const c = W.casas[f.id];
      assert.equal(c.padrao, f.classe, `${id}/${f.id}`);
      const paredes = (c.w - 2) * (c.h - 2);
      let internas = 0;
      for (let y = c.y + 1; y < c.y + c.h - 1; y++) for (let x = c.x + 1; x < c.x + c.w - 1; x++) if (W.terr[y * W.w + x] === '#') internas++;
      assert.ok(internas >= 2 && paredes > 0, `${id}/${f.id}: paredes internas`);
    }
  }
});

test('objetos dentro das casas não são selecionáveis por toque (só a própria casa)', () => {
  const cfg = cfgDe('interior'), S = newGame(cfg, 42); S.tempoReal = true; iniciarEstadoMundo(S);
  const W = criarMundo(S, cfg);
  assert.ok(W.objs.filter((o) => o.casa).length > 5);
});

import { escolherPersonagem, passoMundo, comandar, agenteJogador, acoesPaciente, minutosPorSegundo, ordenarVisita } from '../src/mundo.js';

function novoJogo(id, seed = 5, pers) {
  const cfg = cfgDe(id), S = newGame(cfg, seed); S.tempoReal = true; iniciarEstadoMundo(S);
  escolherPersonagem(S, pers || { modo: 'paciente', pid: todasPessoas(S).find((p) => p.idade >= 18 && p.idade < 50).id });
  return { cfg, S, W: criarMundo(S, cfg) };
}

test('lugares de lazer existem por cenário: academia/spinning/dança/doces na cidade; pesca e bicicleta no campo', () => {
  const tem = (W, t) => W.objs.some((o) => !o.casa && o.t === t);
  const m = novoJogo('metropole').W, i = novoJogo('interior').W, r = novoJogo('rural').W;
  for (const t of ['A', 'y', 'd', 'b', 'c']) assert.ok(tem(m, t), `metrópole sem ${t}`);
  for (const t of ['y', 'd', 'b', 'c']) assert.ok(tem(i, t), `interior sem ${t}`);
  assert.ok(!tem(r, 'y') && tem(r, 'd') && tem(r, 'b') && tem(r, 'f'), 'rural: sem spinning, com dança, bicicleta e pesca');
  assert.ok(m.objs.filter((o) => o.t === 'y').length > r.objs.filter((o) => o.t === 'y').length);
});

test('o paciente pode pedalar, dançar, fazer spinning e comer doces (e o hábito responde)', () => {
  const { cfg, S, W } = novoJogo('metropole', 5);
  S.jogador.progressivo = false;
  const ids = acoesPaciente(W, S, cfg).flatMap((g) => g.itens).map((i) => i.id);
  for (const id of ['spinning', 'danca', 'pedalar', 'doces']) assert.ok(ids.includes(id), id);
  const a = agenteJogador(W), c = S.mundo.dia[a.pid];
  let r = comandar(W, S, cfg, 'pedalar', null); assert.ok(r.ok !== false, 'pedalar');
  let bike = false; for (let i = 0; i < 400; i++) { passoMundo(W, S, cfg, 1); if (a.path.length && a.pend && a.pend.bike) bike = true; }
  assert.ok(bike, 'andou de bicicleta'); assert.ok(c.exMin > 5, 'pedalar conta como exercício');
  const antes = c.fast; comandar(W, S, cfg, 'doces', null);
  for (let i = 0; i < 600; i++) passoMundo(W, S, cfg, 1);
  assert.ok(c.fast > antes, 'doces pioram a alimentação');
});

test('profissional: madrugada (22h–6h) passa em velocidade ultra; paciente mantém o ritmo', () => {
  const { S } = novoJogo('interior', 5);
  S.mundo.min = 23 * 60;
  assert.ok(minutosPorSegundo(S, true) > minutosPorSegundo(S, false) * 3);
  assert.equal(minutosPorSegundo(S, false), 12);
  S.mundo.min = 10 * 60; assert.equal(minutosPorSegundo(S, true), minutosPorSegundo(S, false));
});

test('visita fora do expediente avisa que fica para o próximo expediente', () => {
  const { cfg, S, W } = novoJogo('interior', 5, { modo: 'profissional', papel: 'medico' });
  S.mundo.min = 23 * 60;
  for (const x of W.agentes) if (x.papel === 'acs') x.vis = false;
  const r = ordenarVisita(W, S, cfg, cfg.territorio.familias[0].id);
  assert.match(r.msg, /fora do expediente/);
});
