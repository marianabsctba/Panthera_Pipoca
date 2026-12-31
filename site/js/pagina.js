import { abrirCatalogo, filtrar, ofertasVisiveis, sortear, enderecoPara } from './filtros.js';

const $ = id => document.getElementById(id);
const POR_VEZ = 60;
const SERVICOS_A_VISTA = 12;
const DURACOES = ['', 'até 1h30', 'de 1h30 a 2h', 'mais de 2h'];

function ler(nome, padrao) {
  try { return JSON.parse(localStorage.getItem(`pipoca:${nome}`)) ?? padrao; } catch { return padrao; }
}
function gravar(nome, valor) {
  try { localStorage.setItem(`pipoca:${nome}`, JSON.stringify(valor)); } catch { /* navegação privada: vale até fechar */ }
}
function el(tipo, props = {}, ...filhos) {
  const no = Object.assign(document.createElement(tipo), props);
  no.append(...filhos);
  return no;
}

let filmes = [];
let porId = new Map();
let servicos = [];
let generos = {};
let atuais = [];
let mostrados = POR_VEZ;
let aba = 'catalogo';
let tipo = ler('tipo', '');
let aberto = null;
let todosServicos = false;
const marcados = new Set(ler('servicos', []));
// As listas guardam nome, ano e cartaz: o filme continua nelas mesmo depois de sair do catálogo.
const listas = { quero: new Map(ler('quero', [])), visto: new Map(ler('visto', [])) };

const imagem = (caminho, tamanho) => /^\/[\w-]+\.(jpg|png|svg|webp)$/.test(caminho) ? `https://image.tmdb.org/t/p/${tamanho}${caminho}` : null;
const nomeServico = id => servicos.find(s => s.id === id)?.nome ?? id;

// Se o servidor de imagens falhar, tenta mais uma vez e depois usa o que houver no lugar.
function comReserva(img, reserva) {
  let tentou = false;
  img.onerror = () => {
    if (tentou) return img.replaceWith(reserva());
    tentou = true;
    setTimeout(() => { img.src = `${img.src}?2`; }, 2000);
  };
  return img;
}
function logo(id) {
  const servico = servicos.find(s => s.id === id);
  const src = servico && imagem(servico.logo, 'w92');
  return src ? comReserva(el('img', { src, alt: '', width: 24, height: 24, loading: 'lazy' }), () => '') : '';
}
function cartaz(filme, tamanho) {
  const src = imagem(filme.cartaz, tamanho);
  const semCartaz = () => el('span', { className: 'cartaz sem-cartaz' }, filme.titulo);
  return src ? comReserva(el('img', { className: 'cartaz', src, alt: '', loading: 'lazy', width: 342, height: 513 }), semCartaz) : semCartaz();
}

const quantos = s => tipo === 'series' ? s.series : tipo === 'filmes' ? s.total : s.total + s.series;
function contar(n) {
  const [um, varios] = aba !== 'catalogo' || !tipo ? ['título', 'títulos'] : tipo === 'series' ? ['série', 'séries'] : ['filme', 'filmes'];
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
}

function mostrarServicos() {
  const visiveis = servicos.filter((s, i) => todosServicos || i < SERVICOS_A_VISTA || marcados.has(s.id));
  $('servicos').replaceChildren(...visiveis.map(s => {
    const botao = el('button', { type: 'button', className: 'servico' }, logo(s.id), s.nome, el('small', {}, s.gratis ? 'grátis' : quantos(s).toLocaleString('pt-BR')));
    botao.setAttribute('aria-pressed', marcados.has(s.id));
    botao.onclick = () => {
      marcados.has(s.id) ? marcados.delete(s.id) : marcados.add(s.id);
      gravar('servicos', [...marcados]);
      botao.setAttribute('aria-pressed', marcados.has(s.id));
      $('limpar-servicos').hidden = !marcados.size;
      atualizar();
    };
    return botao;
  }));
  $('limpar-servicos').hidden = !marcados.size;
  $('mais-servicos').hidden = servicos.length <= SERVICOS_A_VISTA;
  $('mais-servicos').textContent = todosServicos ? 'Mostrar menos' : `Ver todos os ${servicos.length} serviços`;
  $('mais-servicos').setAttribute('aria-expanded', todosServicos);
}

function cartao(filme) {
  const ofertas = ofertasVisiveis(filme, marcados);
  const novo = ofertas.some(o => filme.novidades[o.servico]);
  const botao = el('button', { type: 'button', className: 'filme' },
    cartaz(filme, 'w342'),
    el('span', { className: 'nome' }, filme.titulo),
    el('span', { className: 'fraco' }, [filme.serie && 'Série', filme.ano || '', filme.votos >= 10 ? `★ ${(filme.nota / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1 })}` : ''].filter(Boolean).join(' · ')),
    el('span', { className: 'logos' }, ...ofertas.slice(0, 5).map(o => logo(o.servico)),
      el('span', { className: 'so-leitor' }, ofertas.length ? `Em ${ofertas.map(o => nomeServico(o.servico)).join(', ')}` : 'Fora dos streamings escolhidos')));
  if (novo) botao.append(el('span', { className: 'selo' }, 'Chegou agora'));
  if (!ofertas.length) botao.append(el('span', { className: 'selo apagado' }, filme.ofertas.length ? 'Fora do que você assina' : 'Saiu do catálogo'));
  botao.onclick = () => abrir(filme);
  return botao;
}

function lerFiltros() {
  return {
    servicos: marcados, tipo, busca: $('busca').value, genero: $('genero').value, epoca: $('epoca').value,
    duracao: $('duracao').value, nota: $('nota').value, ordem: $('ordem').value, novidades: $('novidades').checked,
  };
}
function daLista(nome) {
  return [...listas[nome]].reverse().map(([id, d]) => porId.get(id)
    ?? { id, serie: id < 0, titulo: d.titulo, ano: d.ano, cartaz: d.cartaz, original: '', nota: 0, votos: 0, generos: [], duracao: 0, ofertas: [], novidades: {} });
}

function atualizar() {
  atuais = aba === 'catalogo' ? filtrar(filmes, lerFiltros()) : daLista(aba);
  mostrados = POR_VEZ;
  $('filtros').hidden = aba !== 'catalogo';
  $('grade').replaceChildren(...atuais.slice(0, mostrados).map(cartao));
  rodape();
}
function rodape() {
  $('contagem').textContent = contar(atuais.length);
  $('mais').hidden = atuais.length <= mostrados;
  $('sortear').hidden = aba === 'visto' || !atuais.length;
  $('vazio').hidden = atuais.length > 0;
  $('vazio').textContent = {
    catalogo: filmes.length ? 'Nada com esses filtros. Tente tirar um deles.' : 'O catálogo ainda não foi carregado. Volte daqui a pouco.',
    quero: 'Abra um título e toque em "Quero ver" para guardar aqui.',
    visto: 'Abra um título e toque em "Já vi" para ele não sair mais no sorteio.',
  }[aba];
  for (const nome of ['quero', 'visto']) $(`total-${nome}`).textContent = listas[nome].size || '';
}

function botoesDaFicha() {
  for (const [nome, texto] of [['quero', 'Quero ver'], ['visto', 'Já vi']]) {
    const dentro = listas[nome].has(aberto.id);
    $(`ficha-${nome}`).textContent = dentro ? `✓ ${texto}` : texto;
    $(`ficha-${nome}`).setAttribute('aria-pressed', dentro);
  }
}
function alternar(nome) {
  const lista = listas[nome];
  if (lista.has(aberto.id)) lista.delete(aberto.id);
  else {
    lista.set(aberto.id, { titulo: aberto.titulo, ano: aberto.ano, cartaz: aberto.cartaz });
    if (nome === 'visto' && listas.quero.delete(aberto.id)) gravar('quero', [...listas.quero]);
  }
  gravar(nome, [...lista]);
  botoesDaFicha();
  if (aba === 'catalogo') rodape(); else atualizar();
}

async function abrir(filme, sorteado = false) {
  aberto = filme;
  $('ficha-cartaz').replaceChildren(cartaz(filme, 'w342'));
  $('ficha-titulo').textContent = filme.titulo;
  $('ficha-original').textContent = filme.original;
  $('ficha-dados').textContent = [filme.serie && 'Série', filme.ano, DURACOES[filme.duracao], filme.votos >= 10 && `nota ${(filme.nota / 10).toLocaleString('pt-BR')} (${filme.votos.toLocaleString('pt-BR')} votos)`, filme.generos.map(g => generos[g]).filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  $('ficha-onde').replaceChildren(...(filme.ofertas.length
    ? [...filme.ofertas].sort((a, b) => marcados.has(b.servico) - marcados.has(a.servico)).map(o => el('a',
      { className: marcados.size && !marcados.has(o.servico) ? 'servico apagado' : 'servico', href: enderecoPara(o.servico, filme), target: '_blank', rel: 'noopener' },
      logo(o.servico), nomeServico(o.servico), el('small', {}, o.gratis ? 'grátis' : 'incluso')))
    : [el('p', { className: 'fraco' }, 'Não está em nenhum streaming do catálogo agora.')]));
  $('outro').hidden = !sorteado;
  botoesDaFicha();
  $('ficha-sinopse').textContent = '';
  if (!$('ficha').open) $('ficha').showModal();
  if (!filme.ofertas.length) return;
  let sinopse;
  try {
    const resposta = await fetch(`dados/sinopses/${Math.abs(filme.id) % 100}.json`);
    if (!resposta.ok) throw new Error();
    sinopse = (await resposta.json())[filme.id] ?? 'Sem sinopse em português.';
  } catch { sinopse = 'Não deu para carregar a sinopse.'; }
  if (aberto === filme) $('ficha-sinopse').textContent = sinopse;
}
function sorteio() {
  const filme = sortear(atuais, { vistos: listas.visto, anterior: aberto?.id });
  if (filme) abrir(filme, true);
  else if (!$('ficha').open) $('contagem').textContent = 'Você já viu tudo desta seleção.';
  else $('outro').hidden = true;
}

let pausa;
$('filtros').addEventListener('submit', e => e.preventDefault());
$('filtros').addEventListener('input', e => {
  clearTimeout(pausa);
  pausa = setTimeout(atualizar, e.target.id === 'busca' ? 200 : 0);
});
$('mais').onclick = () => {
  const primeiro = mostrados;
  mostrados += POR_VEZ;
  $('grade').append(...atuais.slice(primeiro, mostrados).map(cartao));
  $('grade').children[primeiro]?.focus({ preventScroll: true });
  rodape();
};
$('limpar-servicos').onclick = () => { marcados.clear(); gravar('servicos', []); mostrarServicos(); atualizar(); };
$('mais-servicos').onclick = () => { todosServicos = !todosServicos; mostrarServicos(); };
$('sortear').onclick = () => { aberto = null; sorteio(); };
$('outro').onclick = sorteio;
$('ficha-quero').onclick = () => alternar('quero');
$('ficha-visto').onclick = () => alternar('visto');
$('fechar').onclick = () => $('ficha').close();
$('ficha').onclick = e => { if (e.target === $('ficha')) $('ficha').close(); };
function mostrarTipo() {
  for (const b of document.querySelectorAll('[data-tipo]')) b.setAttribute('aria-pressed', b.dataset.tipo === tipo);
  $('campo-duracao').hidden = tipo === 'series';
}
for (const botao of document.querySelectorAll('[data-tipo]')) botao.onclick = () => {
  tipo = botao.dataset.tipo;
  gravar('tipo', tipo);
  mostrarTipo();
  if (servicos.length) mostrarServicos();
  atualizar();
};
mostrarTipo();
for (const botao of document.querySelectorAll('[data-aba]')) botao.onclick = () => {
  aba = botao.dataset.aba;
  for (const b of document.querySelectorAll('[data-aba]')) b.setAttribute('aria-pressed', b === botao);
  atualizar();
};

try {
  const resposta = await fetch('dados/catalogo.json', { cache: 'no-cache' });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  const bruto = await resposta.json();
  servicos = bruto.servicos;
  generos = bruto.generos;
  filmes = abrirCatalogo(bruto);
  porId = new Map(filmes.map(f => [f.id, f]));
  // Serviço que deixou de existir não pode ficar marcado sem botão para desmarcar.
  for (const id of marcados) if (!servicos.some(s => s.id === id)) marcados.delete(id);
  $('atualizado').textContent = `Atualizado em ${bruto.geradoEm.split('-').reverse().join('/')}`;
  $('genero').append(...Object.entries(generos).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([value, textContent]) => el('option', { value, textContent })));
  const decadas = [...new Set(filmes.filter(f => f.ano).map(f => Math.floor(f.ano / 10) * 10))].sort((a, b) => b - a);
  $('epoca').append(...decadas.map(d => el('option', { value: d, textContent: `Anos ${d}` })));
  mostrarServicos();
} catch (erro) {
  console.warn('Catálogo indisponível:', erro.message);
  $('servicos').replaceChildren(el('p', { className: 'fraco' }, 'Os serviços aparecem aqui quando o catálogo carregar.'));
}
atualizar();
