# Panthera Pipoca

Os filmes dos seus streamings em um lugar só: https://marianabsctba.github.io/Panthera_Pipoca/

Marque o que você assina, filtre por gênero, época, duração e nota, guarde o que quer ver ou deixe a página sortear um filme. As listas ficam só no seu navegador.

## Como funciona

Uma vez por dia, o GitHub Actions lê no TMDB os filmes incluídos em cada streaming no Brasil, junta tudo sem repetir e publica no GitHub Pages. O catálogo vai direto para a página e não fica gravado no repositório.

- Entram filmes de assinatura e grátis. Aluguel, compra e canais vendidos à parte dentro do Prime Video ou da Apple ficam de fora.
- O filtro do TMDB deixa passar filme que só está para alugar. Por isso o robô confere uma amostra de cada serviço e, nos que misturam assinatura e aluguel, confere filme por filme.
- "Chegou agora" compara a leitura do dia com a que está no ar e vale por 14 dias.
- Se a leitura vier vazia ou com menos de 60% dos filmes da anterior, a publicação é cancelada e o catálogo antigo continua no ar.
- O botão de cada streaming abre a busca do serviço com o nome do filme. Onde não há endereço de busca conhecido, abre a página do filme no TMDB.

## Configuração

O robô precisa de uma chave gratuita do [TMDB](https://www.themoviedb.org/settings/api) no segredo `TMDB_CHAVE`. Serve a chave de API ou o token de leitura.

```sh
gh secret set TMDB_CHAVE --repo marianabsctba/Panthera_Pipoca
gh workflow run publicar.yml --repo marianabsctba/Panthera_Pipoca
```

## Desenvolvimento

Requer Node 22 ou mais novo, sem dependências.

```sh
npm run teste    # testes com um TMDB de mentira
npm run coletar  # lê o catálogo, com TMDB_CHAVE no ambiente
npm run servir   # http://localhost:8351
```

## Créditos

This product uses the TMDB API but is not endorsed or certified by TMDB. Os dados de onde assistir são do [JustWatch](https://www.justwatch.com/br). Uso não comercial.

O código está sob a licença MIT. Dados, cartazes e logotipos pertencem aos seus donos.
