// Lê no TMDB os filmes incluídos em cada streaming no Brasil e monta o catálogo único.
const FAIXAS = [
  { 'with_runtime.lte': 0 },                          // 0: duração desconhecida
  { 'with_runtime.gte': 1, 'with_runtime.lte': 90 },  // 1: até 1h30
  { 'with_runtime.gte': 91, 'with_runtime.lte': 120 }, // 2: de 1h30 a 2h
  { 'with_runtime.gte': 121 },                        // 3: mais de 2h
];
const TIPOS = ['flatrate', 'free|ads']; // assinatura e grátis
const MAX_PAGINAS = 500; // limite do TMDB
const DIAS_NOVO = 14;

export const espera = ms => new Promise(r => setTimeout(r, ms));

export function criarCliente({ base = 'https://api.themoviedb.org/3', chave, porSegundo = 20 }) {
  const v3 = /^[0-9a-f]{32}$/i.test(chave);
  let proxima = 0;
  return async function pedir(caminho, parametros = {}) {
    const url = new URL(base + caminho);
    for (const [nome, valor] of Object.entries(parametros)) url.searchParams.set(nome, valor);
    if (v3) url.searchParams.set('api_key', chave);
    const headers = v3 ? {} : { Authorization: `Bearer ${chave}` };
    for (let tentativa = 1; ; tentativa++) {
      const vez = Math.max(Date.now(), proxima);
      proxima = vez + 1000 / porSegundo;
      await espera(vez - Date.now());
      let resposta, falha;
      try {
        resposta = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
        if (resposta.ok) return await resposta.json();
        falha = `HTTP ${resposta.status}`;
      } catch (erro) { falha = erro.name; }
      // A URL pode conter a chave: a mensagem leva só o caminho.
      const definitiva = resposta && !resposta.ok && resposta.status !== 429 && resposta.status < 500;
      if (definitiva || tentativa === 5) throw new Error(`TMDB ${caminho}: ${falha}`);
      const pausa = (Number(resposta?.headers.get('retry-after')) || 2 ** tentativa) * 1000;
      proxima = Math.max(proxima, Date.now() + pausa);
    }
  };
}

// Planos do mesmo serviço viram um só. Canais vendidos dentro do Prime ou da Apple são outra assinatura e ficam de fora.
export function nomeDoServico(nome) {
  if (/\bchannel\b/i.test(nome)) return null;
  return nome
    .replace(/\s+(standard|basic)?\s*with ads$/i, '')
    .replace(/^(paramount(?: plus|\+)).*/i, '$1')
    .trim();
}
export const apelido = nome => nome.toLowerCase().replace(/\+/g, ' plus').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function agruparServicos(provedores) {
  const servicos = new Map();
  for (const p of [...provedores].sort((a, b) => a.display_priority - b.display_priority)) {
    const nome = nomeDoServico(p.provider_name);
    if (!nome) continue;
    const id = apelido(nome);
    if (!servicos.has(id)) servicos.set(id, { id, nome, logo: p.logo_path, provedores: [] });
    servicos.get(id).provedores.push(p.provider_id);
  }
  return [...servicos.values()];
}

const chegouAgora = (dia, hoje) => Math.round((Date.parse(hoje) - Date.parse(dia)) / 864e5) < DIAS_NOVO;

export async function montarCatalogo(pedir, { hoje, anterior = null, avisar = () => {} }) {
  const [{ results: provedores }, { genres }] = await Promise.all([
    pedir('/watch/providers/movie', { watch_region: 'BR', language: 'pt-BR' }),
    pedir('/genre/movie/list', { language: 'pt-BR' }),
  ]);
  const servicos = agruparServicos(provedores);
  const filmes = new Map();

  await Promise.all(servicos.flatMap(servico => TIPOS.flatMap((tipo, gratis) => FAIXAS.map(async (faixa, duracao) => {
    const consulta = {
      language: 'pt-BR', watch_region: 'BR', include_adult: 'false', sort_by: 'primary_release_date.desc',
      with_watch_providers: servico.provedores.join('|'), with_watch_monetization_types: tipo, ...faixa,
    };
    const guardar = ({ results }) => {
      for (const f of results) {
        if (f.adult) continue;
        let filme = filmes.get(f.id);
        if (!filme) filmes.set(f.id, filme = { ...f, duracao, ofertas: new Map() });
        // Se está na assinatura e também grátis no mesmo serviço, vale o grátis.
        filme.ofertas.set(servico.id, Math.max(gratis, filme.ofertas.get(servico.id) ?? 0));
      }
    };
    const primeira = await pedir('/discover/movie', { ...consulta, page: 1 });
    guardar(primeira);
    if (primeira.total_pages > MAX_PAGINAS) avisar(`${servico.nome}: a faixa ${duracao} passa do limite do TMDB e foi lida só em parte`);
    const paginas = Math.min(primeira.total_pages, MAX_PAGINAS);
    await Promise.all(Array.from({ length: Math.max(0, paginas - 1) }, async (_, i) =>
      guardar(await pedir('/discover/movie', { ...consulta, page: i + 2 }))));
  }))));

  const usados = servicos.filter(s => [...filmes.values()].some(f => f.ofertas.has(s.id)));
  const posicao = new Map(usados.map((s, i) => [s.id, i]));
  const antes = new Map((anterior?.filmes ?? []).map(f => [f[0], f]));
  const servicosAntes = new Set((anterior?.servicos ?? []).map(s => s.id));
  const totais = usados.map(() => 0);
  const gratuitos = usados.map(() => 0);
  const sinopses = Array.from({ length: 100 }, () => ({}));

  const linhas = [...filmes.values()].sort((a, b) => b.popularity - a.popularity || a.id - b.id).map(f => {
    const velho = antes.get(f.id);
    const ondeEstava = new Set((velho?.[9] ?? []).map(o => anterior.servicos[o >> 1].id));
    const novidades = {};
    const ofertas = [...f.ofertas].map(([id, gratis]) => {
      const i = posicao.get(id);
      totais[i]++;
      gratuitos[i] += gratis;
      if (ondeEstava.has(id)) {
        const dia = velho[10]?.[id];
        if (dia && chegouAgora(dia, hoje)) novidades[id] = dia;
      } else if (servicosAntes.has(id)) novidades[id] = hoje;
      return i * 2 + gratis;
    }).sort((a, b) => a - b);
    if (f.overview) sinopses[f.id % 100][f.id] = f.overview;
    return [
      f.id, f.title, f.original_title === f.title ? 0 : f.original_title, Number(f.release_date?.slice(0, 4)) || 0,
      Math.round((f.vote_average || 0) * 10), f.vote_count || 0, f.poster_path || 0, f.genre_ids ?? [], f.duracao,
      ofertas, Object.keys(novidades).length ? novidades : 0,
    ];
  });

  return {
    catalogo: {
      geradoEm: hoje,
      servicos: usados.map((s, i) => ({ id: s.id, nome: s.nome, logo: s.logo, total: totais[i], gratis: gratuitos[i] === totais[i] })),
      generos: Object.fromEntries(genres.map(g => [g.id, g.name])),
      filmes: linhas,
    },
    sinopses,
  };
}

// Leitura muito menor que a anterior é falha da fonte, não filme que saiu.
export function conferir(novo, anterior) {
  const total = novo.filmes.length;
  const antes = anterior?.filmes.length ?? 0;
  if (!total) throw new Error('A leitura não trouxe nenhum filme');
  if (total < antes * 0.6) throw new Error(`A leitura trouxe ${total} filmes e a anterior tinha ${antes}: publicação cancelada`);
}
