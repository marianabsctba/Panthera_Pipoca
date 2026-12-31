// TMDB de mentira: respeita os filtros que o robô usa e tem filmes inventados.
import { createServer } from 'node:http';

export const provedores = [
  { provider_id: 8, provider_name: 'Netflix', logo_path: '/n.jpg', display_priority: 1 },
  { provider_id: 1796, provider_name: 'Netflix Standard with Ads', logo_path: '/n.jpg', display_priority: 9 },
  { provider_id: 119, provider_name: 'Amazon Prime Video', logo_path: '/p.jpg', display_priority: 2 },
  { provider_id: 300, provider_name: 'Pluto TV', logo_path: '/t.jpg', display_priority: 5 },
  { provider_id: 3, provider_name: 'Loja de Aluguel', logo_path: '/l.jpg', display_priority: 6 },
  { provider_id: 47, provider_name: 'Misto', logo_path: '/x.jpg', display_priority: 8 },
  { provider_id: 600, provider_name: 'MGM Plus Amazon Channel', logo_path: '/m.jpg', display_priority: 7 },
];
export function inventar(total) {
  return Array.from({ length: total }, (_, i) => {
    const id = i + 1;
    return {
      id, title: `Filme Inventado ${id}`, original_title: id % 3 ? `Filme Inventado ${id}` : `Made Up ${id}`, overview: id % 7 ? `Sinopse ${id}` : '',
      release_date: id % 11 ? `${1950 + id % 77}-05-01` : '', vote_average: (id % 100) / 10, vote_count: id % 500, poster_path: null,
      genre_ids: [id % 2 ? 28 : 35], popularity: total - i, adult: false, _minutos: [0, 80, 90, 91, 120, 121, 150][id % 7],
      _em: [[8, 'flatrate'], ...(id % 2 ? [[1796, 'ads']] : []), ...(id % 4 ? [] : [[119, 'flatrate']]), ...(id % 5 ? [] : [[300, 'free']]), [47, id % 3 ? 'rent' : 'flatrate'], [3, 'rent'], [600, 'flatrate']],
    };
  });
}
export const inventarSeries = total => inventar(total).map(({ title, original_title, release_date, _minutos, ...s }) =>
  ({ ...s, name: `Série Inventada ${s.id}`, original_name: `Série Inventada ${s.id}`, first_air_date: release_date, genre_ids: [10759], _minutos: 0 }));
export function subirTmdb(filmes, { falhas = 0, porta = 0, series = inventarSeries(30) } = {}) {
  const pedidos = [];
  const servidor = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const q = Object.fromEntries(url.searchParams);
    pedidos.push({ caminho: url.pathname, q, autorizacao: req.headers.authorization });
    if (falhas-- > 0) return res.writeHead(429, { 'Retry-After': '0.05' }).end();
    const responder = corpo => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(corpo));
    if (/\/watch\/providers\/(movie|tv)$/.test(url.pathname)) return responder({ results: provedores });
    if (url.pathname.endsWith('/genre/movie/list')) return responder({ genres: [{ id: 28, name: 'Ação' }, { id: 35, name: 'Comédia' }] });
    const titulos = /\/tv(\/|$)/.test(url.pathname) ? series : filmes;
    const ficha = url.pathname.match(/\/(?:movie|tv)\/(\d+)\/watch\/providers$/);
    if (ficha) {
      const BR = {};
      for (const [p, t] of titulos.find(f => f.id === Number(ficha[1]))._em) (BR[t] ??= []).push({ provider_id: p });
      return responder({ results: { BR } });
    }
    const ids = q.with_watch_providers.split('|').map(Number);
    const tipos = q.with_watch_monetization_types.split('|');
    const achados = titulos.filter(f => f._em.some(([p]) => ids.includes(p)) && f._em.some(([, t]) => tipos.includes(t)) // o TMDB real também não cruza os dois
      && f._minutos >= (q['with_runtime.gte'] ?? 0) && f._minutos <= (q['with_runtime.lte'] ?? Infinity));
    const inicio = (q.page - 1) * 20;
    responder({ page: Number(q.page), total_pages: Math.ceil(achados.length / 20), results: achados.slice(inicio, inicio + 20) });
  });
  return new Promise(pronto => servidor.listen(porta, '127.0.0.1', () => pronto({
    base: `http://127.0.0.1:${servidor.address().port}/3`, pedidos, fechar: () => servidor.close(),
  })));
}
