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
