// Personalização do avatar do jogador. Puro (sem DOM): as opções, o padrão e a aplicação sobre o estilo desenhado.
export const AV_PELES = ['#f6d3b3', '#eab98e', '#cf966a', '#a8714a', '#7b4b2e'];
export const AV_CABELOS = ['#2a1b12', '#47301c', '#8a5a2b', '#161616', '#c9a227', '#6b3a1e', '#d4d4d8', '#b5413a'];
export const AV_CAMISAS = ['#e06c75', '#e5a54b', '#4f9be8', '#7fc47a', '#b57be0', '#4cc3c9', '#e08f5a', '#ee86a8', '#6c7ae0'];
export const AV_ESTILOS = ['Curto', 'Longo', 'Rabo de cavalo', 'Topete', 'Cacheado'];
export const AV_TONS_EMOJI = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];

export function avatarPadrao(feminino) { return { pele: 1, cabelo: 0, estilo: feminino ? 1 : 0, camisa: 2, oculos: false, vestido: false, feminino: !!feminino }; }

/** Normaliza (saves antigos/valores fora da faixa). */
export function avatarOk(av, feminino) {
  const b = avatarPadrao(feminino), n = (v, tam, d) => (Number.isInteger(v) && v >= 0 && v < tam ? v : d);
  av = av || {};
  return { pele: n(av.pele, AV_PELES.length, b.pele), cabelo: n(av.cabelo, AV_CABELOS.length, b.cabelo), estilo: n(av.estilo, AV_ESTILOS.length, b.estilo), camisa: n(av.camisa, AV_CAMISAS.length, b.camisa), oculos: !!av.oculos, vestido: !!av.vestido, feminino: av.feminino === undefined ? b.feminino : !!av.feminino };
}

/** Assinatura curta: muda quando o avatar muda (o desenho recria o boneco). */
export function avatarSig(S, a) { return a && a.jogador && S.jogador && S.jogador.avatar ? JSON.stringify(S.jogador.avatar) : ''; }

/** Aplica o avatar do jogador sobre o estilo `e` do agente `a` (só para o personagem controlado). */
export function aplicaAvatar(e, S, a) {
  if (!a || !a.jogador || !S.jogador || !S.jogador.avatar) return e;
  const av = avatarOk(S.jogador.avatar, e.feminino);
  e.pele = AV_PELES[av.pele]; e.cabelo = AV_CABELOS[av.cabelo]; e.estilo = av.estilo; e.oculos = av.oculos; e.idoso = e.idoso && av.cabelo === 6;
  if (a.k === 'res') { e.camisa = AV_CAMISAS[av.camisa]; e.vestido = av.vestido && e.feminino && (e.idade || 30) >= 12; }
  else { e.feminino = av.feminino; } // profissionais mantêm o uniforme do papel
  return e;
}

/** Emoji de pessoa com o tom de pele escolhido (ex.: 👨🏽). */
export function emojiComTom(emoji, S) {
  const av = S && S.jogador && S.jogador.avatar;
  if (!av || !emoji) return emoji;
  const cp = Array.from(emoji);
  if (cp[0] === '\u{1F476}') return emoji; // bebê não tem tom
  return cp[0] + AV_TONS_EMOJI[Math.max(0, Math.min(4, av.pele | 0))] + cp.slice(1).join('');
}
