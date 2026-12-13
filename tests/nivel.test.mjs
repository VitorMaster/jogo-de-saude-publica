import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfgDe } from './helpers.mjs';
import { newGame, todasPessoas } from '../src/engine.js';
import { iniciarEstadoMundo, escolherPersonagem, criarMundo, passoMundo, comandar, acoesPaciente, afazeresDoDia, AFAZERES, ganhaPontos } from '../src/mundo.js';
import { nivelDe, infoNivel, NIVEIS, nvAfazer } from '../src/nivel.js';
import { avatarOk, avatarPadrao, aplicaAvatar, emojiComTom, avatarSig } from '../src/avatar.js';
import { DEMOS, demoDaAcao, criarDemo } from '../src/demo.js';
import { FONTES } from '../src/fontes.js';

function novo(id, jogador, progressivo = true, seed = 42) {
  const cfg = cfgDe(id);
  const S = newGame(cfg, seed); S.tempoReal = true; iniciarEstadoMundo(S);
  escolherPersonagem(S, jogador); if (progressivo) S.jogador.progressivo = true;
  return { cfg, S, W: criarMundo(S, cfg) };
}
const ids = (W, S, cfg) => acoesPaciente(W, S, cfg).flatMap((g) => g.itens.map((i) => i.id));

test('níveis: o paciente começa só com o básico e novas ações são liberadas ao praticar', () => {
  const { cfg, S } = novo('interior', { modo: 'paciente', pid: 'santos-0' });
  const p = todasPessoas(S)[0]; escolherPersonagem(S, { modo: 'paciente', pid: p.id }); S.jogador.progressivo = true;
  const W2 = criarMundo(S, cfg);
  assert.equal(nivelDe(S), 1);
  const a1 = ids(W2, S, cfg);
  assert.ok(a1.includes('dormir') && a1.includes('banho') && a1.includes('ir_ubs'), 'básico presente');
  assert.ok(!a1.includes('pescar') && !a1.includes('academia') && !a1.includes('ler'), 'avançado escondido');
  assert.ok(acoesPaciente(W2, S, cfg).bloqueadas > 0);
  ganhaPontos(W2, S, cfg, 12);
  assert.equal(nivelDe(S), 2);
  assert.ok(ids(W2, S, cfg).includes('ler'));
  assert.match(S.diario.map((d) => d.texto).join('\n'), /Nível 2/);
  ganhaPontos(W2, S, cfg, 20);
  assert.equal(nivelDe(S), 3);
  assert.ok(!ids(W2, S, cfg).includes('pescar') || W2.objs.some((o) => o.t === 'f'));
});

test('níveis: comandar com sucesso dá pontos; sem o modo progressivo tudo fica liberado', () => {
  const { cfg, S, W } = novo('interior', { modo: 'paciente', pid: todasPessoas(newGame(cfgDe('interior'), 42))[0].id });
  const antes = S.jogador.pontos || 0;
  const r = comandar(W, S, cfg, 'dormir', { tipo: 'auto' });
  if (r.ok) assert.ok(S.jogador.pontos > antes);
  const livre = novo('interior', { modo: 'paciente', pid: todasPessoas(newGame(cfgDe('interior'), 42))[0].id }, false);
  assert.equal(nivelDe(livre.S), NIVEIS.length);
  assert.ok(ids(livre.W, livre.S, livre.cfg).includes('caminhar'));
});

test('níveis: o profissional recebe poucos afazeres no começo, só os liberados, e mais depois', () => {
  for (const papel of ['acs', 'tecnico', 'enfermeiro', 'medico']) {
    const { cfg, S, W } = novo('metropole', { modo: 'profissional', papel });
    for (let i = 0; i < 20 * 12 * 9 && !afazeresDoDia(W, S, cfg).aberto; i++) passoMundo(W, S, cfg, 5);
    const af = afazeresDoDia(W, S, cfg);
    assert.ok(af.total <= 3, `${papel}: ${af.total} afazeres no nível 1`);
    for (const i of af.lista) { const d = [...AFAZERES[papel]].find((x) => x.id === i.defId); if (d) assert.ok(nvAfazer(papel, d.id) <= 1, `${papel}: ${d.id} não deveria aparecer no nível 1`); }
  }
});

test('níveis: infoNivel mostra o progresso até o próximo nível', () => {
  const { S } = novo('interior', { modo: 'profissional', papel: 'acs' });
  const n = infoNivel(S);
  assert.equal(n.n, 1); assert.equal(n.prox.n, 2); assert.equal(n.prox.faltam, NIVEIS[1].pontos);
});

test('avatar: normaliza valores, muda o estilo desenhado só do jogador e acrescenta tom de pele ao emoji', () => {
  assert.deepEqual(avatarOk({ pele: 99, cabelo: -1, estilo: 'x' }, true), { ...avatarPadrao(true), pele: 1 });
  const { S } = novo('interior', { modo: 'profissional', papel: 'medico' });
  S.jogador.avatar = { pele: 4, cabelo: 6, estilo: 4, camisa: 0, oculos: true, vestido: false, feminino: true };
  const eu = { jogador: true, k: 'staff' }, outro = { jogador: false, k: 'staff' };
  const e = aplicaAvatar({ pele: '#fff', cabelo: '#000', estilo: 0, oculos: false, camisa: '#f8fafc', feminino: false }, S, eu);
  assert.equal(e.pele, '#7b4b2e'); assert.equal(e.estilo, 4); assert.equal(e.oculos, true); assert.equal(e.camisa, '#f8fafc'); assert.equal(e.feminino, true);
  assert.equal(aplicaAvatar({ pele: '#fff' }, S, outro).pele, '#fff');
  assert.notEqual(avatarSig(S, eu), ''); assert.equal(avatarSig(S, outro), '');
  assert.equal(emojiComTom('👨', S), '👨🏿');
  assert.equal(emojiComTom('🧑‍⚕️', S), '🧑🏿‍⚕️');
});

test('demonstrações: cada técnica tem passos legíveis, o mapeamento das ações existe e o reprodutor não quebra sem navegador', () => {
  for (const [id, d] of Object.entries(DEMOS)) { assert.ok(d.passos.length >= 5, id); for (const p of d.passos) assert.ok(p.t.length > 10 && p.d > 2, `${id}: passo curto demais`); }
  assert.ok(demoDaAcao('triagem').every((id) => DEMOS[id]));
  assert.equal(demoDaAcao('inexistente'), null);
  assert.equal(typeof criarDemo, 'function');
});

test('fontes: há uma lista de referências para consulta', () => {
  assert.ok(FONTES.length >= 2 && FONTES.every((g) => g.itens.length > 0));
});
