import test from 'node:test';
import assert from 'node:assert/strict';
import { criarCliente, montarCatalogo, conferir, nomeDoServico, apelido } from '../robo/catalogo.js';
import { abrirCatalogo, filtrar, sortear, enderecoPara } from '../site/js/filtros.js';
import { inventar, inventarSeries, subirTmdb } from './tmdb-falso.js';

async function coletar(filmes, opcoes = {}, chave = 'token.v4') {
  const tmdb = await subirTmdb(filmes, opcoes);
  try {
    const pedir = criarCliente({ base: tmdb.base, chave, porSegundo: 5000 });
    const lido = await montarCatalogo(pedir, { hoje: '2027-01-10', ...opcoes });
    const completo = structuredClone(lido.catalogo);
    if (!opcoes.comSeries) lido.catalogo.filmes = lido.catalogo.filmes.filter(f => f[0] > 0);
    return { ...lido, completo, pedidos: tmdb.pedidos };
  } finally { tmdb.fechar(); }
}
const semFiltro = { servicos: new Set(), ordem: 'popular' };

test('lê todas as páginas sem repetir filme e junta os serviços', async () => {
  const { catalogo, sinopses } = await coletar(inventar(500));
  assert.equal(catalogo.filmes.length, 500);
  assert.equal(new Set(catalogo.filmes.map(f => f[0])).size, 500);
  assert.deepEqual(catalogo.servicos.map(s => [s.id, s.total, s.gratis]), [['netflix', 500, false], ['amazon-prime-video', 125, false], ['pluto-tv', 100, true], ['misto', 166, false]]);
  assert.equal(sinopses[1][101], 'Sinopse 101');
  assert.deepEqual(catalogo.filmes.slice(0, 7).map(f => f[8]), [1, 1, 2, 2, 3, 3, 0]);
});
test('loja de aluguel sai e selo grátis não vaza de outro serviço', async () => {
  const { catalogo } = await coletar(inventar(500));
  assert.ok(!catalogo.servicos.some(s => s.id === 'loja-de-aluguel'));
  const filme = id => catalogo.filmes.find(f => f[0] === id)[9].map(o => [catalogo.servicos[o >> 1].id, o & 1]);
  assert.deepEqual(filme(5), [['netflix', 0], ['pluto-tv', 1]]);
  assert.deepEqual(filme(3), [['netflix', 0], ['misto', 0]]);
});
test('séries entram com id próprio, gênero de filme e sem virar novidade na estreia', async () => {
  const filmes = inventar(30);
  const { completo: soFilmes } = await coletar(filmes, { series: [] });
  const { catalogo, sinopses } = await coletar(filmes, { anterior: soFilmes, comSeries: true });
  const series = catalogo.filmes.filter(f => f[0] < 0);
  assert.equal(series.length, 30);
  assert.equal(catalogo.filmes.length, 60);
  assert.ok(series.every(f => f[10] === 0 && f[1].startsWith('Série') && f[8] === 0));
  assert.deepEqual(series[0][7], [28, 12]);
  assert.equal(sinopses[5]['-5'], 'Sinopse 5');
  assert.deepEqual([catalogo.servicos[0].total, catalogo.servicos[0].series], [30, 30]);
  const { catalogo: depois } = await coletar(filmes, { anterior: catalogo, series: inventarSeries(31), comSeries: true });
  assert.deepEqual(depois.filmes.filter(f => f[10]).map(f => f[0]), [-31]);
  const abertos = abrirCatalogo(catalogo);
  assert.equal(filtrar(abertos, { ...semFiltro, tipo: 'series', duracao: '1' }).length, 30);
  assert.equal(filtrar(abertos, { ...semFiltro, tipo: 'filmes' }).length, 30);
  assert.ok(filtrar(abertos, { ...semFiltro, duracao: '1' }).every(f => !f.serie));
  assert.equal(enderecoPara('mubi', abertos.find(f => f.id === -5)), 'https://www.themoviedb.org/tv/5/watch?locale=BR');
});
test('na primeira leitura nada é novidade; depois, só o que chegou', async () => {
  const filmes = inventar(40);
  const { catalogo: antes } = await coletar(filmes.slice(0, 39));
  assert.ok(antes.filmes.every(f => f[10] === 0));
  const { catalogo: depois } = await coletar(filmes, { anterior: antes, hoje: '2027-01-11' });
  assert.deepEqual(depois.filmes.filter(f => f[10]).map(f => [f[0], f[10]]), [[40, { netflix: '2027-01-11', 'amazon-prime-video': '2027-01-11', 'pluto-tv': '2027-01-11' }]]);
  const { catalogo: noPrazo } = await coletar(filmes, { anterior: depois, hoje: '2027-01-24' });
  assert.equal(noPrazo.filmes.find(f => f[0] === 40)[10].netflix, '2027-01-11');
  const { catalogo: vencido } = await coletar(filmes, { anterior: noPrazo, hoje: '2027-01-25' });
  assert.equal(vencido.filmes.find(f => f[0] === 40)[10], 0);
});
test('insiste quando o TMDB pede calma', async () => {
  assert.equal((await coletar(inventar(30), { falhas: 3 })).catalogo.filmes.length, 30);
});
test('aceita os dois tipos de chave', async () => {
  const v3 = await coletar(inventar(1), {}, 'a'.repeat(32));
  assert.equal(v3.pedidos[0].q.api_key, 'a'.repeat(32));
  assert.equal(v3.pedidos[0].autorizacao, undefined);
  const v4 = await coletar(inventar(1));
  assert.equal(v4.pedidos[0].autorizacao, 'Bearer token.v4');
});
test('o erro não mostra a chave', async () => {
  const pedir = criarCliente({ base: 'http://127.0.0.1:1/3', chave: 'b'.repeat(32), porSegundo: 5000 });
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 401 });
  try { await assert.rejects(pedir('/x'), e => e.message === 'TMDB /x: HTTP 401'); } finally { globalThis.fetch = original; }
});
test('leitura vazia ou muito menor não é publicada', () => {
  const com = (n, s = 100) => ({ filmes: [...Array(n).fill([1]), ...Array(s).fill([-1])] });
  assert.throws(() => conferir(com(0), null));
  assert.throws(() => conferir(com(59), com(100)));
  assert.throws(() => conferir(com(100, 59), com(100)));
  conferir(com(60), com(100));
  conferir(com(100), com(100, 0));
});
test('nomes dos serviços', () => {
  assert.equal(nomeDoServico('Amazon Prime Video with Ads'), 'Amazon Prime Video');
  assert.equal(nomeDoServico('Netflix basic with Ads'), 'Netflix');
  assert.equal(nomeDoServico('Paramount Plus Premium'), 'Paramount Plus');
  assert.equal(nomeDoServico('HBO Max Amazon Channel'), null);
  assert.equal(apelido('Apple TV+'), 'apple-tv-plus');
});
test('filtros combinam e a busca ignora acento', async () => {
  const { catalogo } = await coletar(inventar(500));
  const filmes = abrirCatalogo(catalogo);
  assert.equal(filtrar(filmes, { ...semFiltro, servicos: new Set(['pluto-tv']) }).length, 100);
  assert.deepEqual(filtrar(filmes, { ...semFiltro, busca: 'MÁDE 300' }).map(f => f.id), [300]);
  const varios = filtrar(filmes, { ...semFiltro, genero: '35', epoca: '1990', duracao: '3', nota: '60' });
  assert.ok(varios.length && varios.every(f => f.generos.includes(35) && f.ano >= 1990 && f.ano < 2000 && f.duracao === 3 && f.nota >= 60));
});
test('sorteio pula os vistos e o anterior', () => {
  const filmes = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(sortear(filmes, { vistos: new Map([[1, {}]]), anterior: 2, acaso: () => 0.99 }).id, 3);
  assert.equal(sortear(filmes, { vistos: new Map([[1], [2], [3]]) }), null);
});
test('endereço do filme', () => {
  assert.equal(enderecoPara('netflix', { titulo: 'Tom & Jerry' }), 'https://www.netflix.com/search?q=Tom%20%26%20Jerry');
  assert.equal(enderecoPara('mubi', { id: 603 }), 'https://www.themoviedb.org/movie/603/watch?locale=BR');
});
