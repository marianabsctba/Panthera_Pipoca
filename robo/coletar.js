import { mkdir, writeFile } from 'node:fs/promises';
import { criarCliente, espera, montarCatalogo, conferir } from './catalogo.js';

const SITE = process.env.SITE ?? 'https://marianabsctba.github.io/Panthera_Pipoca/';
const chave = process.env.TMDB_CHAVE?.trim();
const pasta = new URL('../site/dados/', import.meta.url);

async function lerAnterior() {
  for (let tentativa = 1; ; tentativa++) {
    try {
      const resposta = await fetch(new URL('dados/catalogo.json', SITE), { signal: AbortSignal.timeout(30000), cache: 'no-store' });
      if (resposta.status === 404) return null;
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      return await resposta.json();
    } catch (erro) {
      if (tentativa === 4) throw new Error(`Catálogo publicado: ${erro.message}`);
      await espera(tentativa * 3000);
    }
  }
}

const anterior = await lerAnterior();
if (!chave) {
  // Sem chave, só publica a página se ainda não houver catálogo no ar para perder.
  if (anterior) throw new Error('Falta o segredo TMDB_CHAVE');
  console.log('::warning::Falta o segredo TMDB_CHAVE: a página vai ao ar sem filmes');
} else {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const pedir = criarCliente({ chave, base: process.env.TMDB_BASE, porSegundo: Number(process.env.POR_SEGUNDO) || 30 });
  const { catalogo, sinopses } = await montarCatalogo(pedir, { hoje, anterior, avisar: m => console.log(`::warning::${m}`), informar: m => console.log(m) });
  conferir(catalogo, anterior);
  await mkdir(new URL('sinopses/', pasta), { recursive: true });
  await writeFile(new URL('catalogo.json', pasta), JSON.stringify(catalogo));
  await Promise.all(sinopses.map((s, i) => writeFile(new URL(`sinopses/${i}.json`, pasta), JSON.stringify(s))));
  console.log(`${catalogo.filmes.filter(f => f[0] > 0).length} filmes e ${catalogo.filmes.filter(f => f[0] < 0).length} séries em ${catalogo.servicos.length} serviços`);
}
