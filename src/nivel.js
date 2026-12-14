// Progressão do jogador: começa só com o básico e libera novas ações conforme ele pratica (níveis).
// Puro (sem DOM). `S.jogador.progressivo` liga a regra; sem ele (testes, saves antigos) tudo fica liberado.

export const NIVEIS = [
  { n: 1, pontos: 0, nome: 'Primeiros passos' },
  { n: 2, pontos: 12, nome: 'Rotina' },
  { n: 3, pontos: 32, nome: 'Autonomia' },
  { n: 4, pontos: 64, nome: 'Domínio' },
];

// Nível mínimo de cada ação do paciente (o que não está aqui é do nível 1).
export const NV_PACIENTE = {
  cozinhar_rapido: 2, ler: 2, praca: 2, lanche: 2, fumar: 2, ir_praca: 2,
  academia: 3, pescar: 3, spinning: 3, danca: 2, pedalar: 3, doces: 2, pedir_cuidador: 3,
};
// Nível mínimo dos afazeres de cada profissão (o resto é do nível 1).
export const NV_AFAZER = {
  acs: { busca_ativa: 2, grupo_atividade: 2, visita_acam: 3 },
  tecnico: { hidratacao: 2, curativos: 2, estoque: 3, visita_acam: 4 },
  enfermeiro: { supervisao: 2, cadastro: 2, grupo_atividade: 2, gestao_estoque: 3, visita_enf: 3, visita_acam: 4 },
  medico: { caso: 2, visita_med: 3, visita_acam: 4, propor_mutirao: 4 },
};
// Blocos da interface do profissional.
export const NV_BLOCO = { equipe: 2, pedidos: 3, mutirao: 3, cafe: 2, reuniao: 2 };

export function pontosDe(S) { return (S.jogador && S.jogador.pontos) || 0; }

export function nivelDe(S) {
  if (!S.jogador || !S.jogador.progressivo) return NIVEIS.length;
  const p = pontosDe(S);
  let n = 1;
  for (const v of NIVEIS) if (p >= v.pontos) n = v.n;
  return n;
}

export function infoNivel(S) {
  const n = nivelDe(S), atual = NIVEIS[n - 1], prox = NIVEIS[n] || null, p = pontosDe(S);
  return { n, nome: atual.nome, pontos: p, prox: prox ? { n: prox.n, nome: prox.nome, faltam: Math.max(0, prox.pontos - p), de: prox.pontos - atual.pontos, feito: p - atual.pontos } : null, progressivo: !!(S.jogador && S.jogador.progressivo) };
}

export const nvPaciente = (id) => NV_PACIENTE[id] || 1;
export const nvAfazer = (papel, id) => (NV_AFAZER[papel] && NV_AFAZER[papel][id]) || 1;
export const nvBloco = (id) => NV_BLOCO[id] || 1;

/** Soma pontos; devolve o novo nível se subiu (senão 0). Só vale para quem está no modo progressivo. */
export function somaPontos(S, n) {
  if (!S.jogador || !S.jogador.progressivo) return 0;
  const antes = nivelDe(S);
  S.jogador.pontos = pontosDe(S) + n;
  const depois = nivelDe(S);
  return depois > antes ? depois : 0;
}
