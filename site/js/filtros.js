// Regras do catálogo, sem tocar na página.
export const simplificar = texto => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function abrirCatalogo(bruto) {
  return bruto.filmes.map(([id, titulo, original, ano, nota, votos, cartaz, generos, duracao, ofertas, novidades]) => ({
    id, serie: id < 0, titulo, original: original || '', ano, nota, votos, cartaz, generos, duracao,
    ofertas: ofertas.map(o => ({ servico: bruto.servicos[o >> 1].id, gratis: Boolean(o & 1) })),
    novidades: novidades || {},
    busca: simplificar(`${titulo} ${original || ''}`),
    // Poucos votos puxam a nota para a média, para um filme com 2 votos não liderar a lista.
    peso: (votos * nota + 200 * 63) / (votos + 200),
  }));
}

export const ofertasVisiveis = (filme, servicos) => servicos.size ? filme.ofertas.filter(o => servicos.has(o.servico)) : filme.ofertas;

const ordens = {
  popular: null, // o robô já entrega nesta ordem
  nota: (a, b) => b.peso - a.peso,
  recente: (a, b) => b.ano - a.ano,
  titulo: (a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'),
};

export function filtrar(filmes, f) {
  const termos = simplificar(f.busca ?? '').split(/\s+/).filter(Boolean);
  const saida = filmes.filter(filme => {
    const ofertas = ofertasVisiveis(filme, f.servicos);
    return ofertas.length
      && (!f.tipo || filme.serie === (f.tipo === 'series'))
      && termos.every(t => filme.busca.includes(t))
      && (!f.genero || filme.generos.includes(Number(f.genero)))
      && (!f.epoca || (filme.ano >= f.epoca && filme.ano < Number(f.epoca) + 10))
      && (!f.duracao || f.tipo === 'series' || filme.duracao === Number(f.duracao))
      && (!f.nota || (filme.nota >= f.nota && filme.votos >= 10))
      && (!f.novidades || ofertas.some(o => filme.novidades[o.servico]));
  });
  const ordem = ordens[f.ordem];
  return ordem ? saida.sort(ordem) : saida;
}

export function sortear(filmes, { vistos, anterior, acaso = Math.random }) {
  const possiveis = filmes.filter(f => !vistos.has(f.id) && f.id !== anterior);
  return possiveis[Math.floor(acaso() * possiveis.length)] ?? null;
}

// Só entram endereços de busca que existem de fato; nos demais, a página do TMDB leva ao filme.
const buscas = {
  netflix: 'https://www.netflix.com/search?q=',
  'amazon-prime-video': 'https://www.primevideo.com/search?phrase=',
  globoplay: 'https://globoplay.globo.com/busca/?q=',
  'apple-tv': 'https://tv.apple.com/br/search?term=',
  'apple-tv-plus': 'https://tv.apple.com/br/search?term=',
};
export const enderecoPara = (servico, filme) => buscas[servico]
  ? buscas[servico] + encodeURIComponent(filme.titulo)
  : `https://www.themoviedb.org/${filme.id < 0 ? 'tv' : 'movie'}/${Math.abs(filme.id)}/watch?locale=BR`;
