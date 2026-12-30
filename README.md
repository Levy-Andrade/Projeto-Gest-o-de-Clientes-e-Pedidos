# Gestão de Clientes e Pedidos

Painel que administra a **Núcleo**, uma loja virtual de camisetas fictícia. Mostra o que separar, enviar e repor, e guarda clientes, produtos e estoque. Também serve para outros ramos: quem cria a própria empresa escolhe moda, alimentação, beleza ou outro, e o sistema troca os nomes (cor e tamanho viram sabor e porção, por exemplo).

O front-end está em `src/`. O back-end, em `server/`, tem documentação própria: [server/README.md](server/README.md).

> Projeto de portfólio. Marca, clientes, pedidos e valores são fictícios, e nenhum pagamento é cobrado.

## Ver funcionando

```bash
npm install
npm run dev        # http://localhost:5102
```

Na tela de entrada, clique em **Ver com a loja Núcleo**. Não precisa de cadastro nem de servidor.

| Conta de exemplo | Senha | O que pode |
|---|---|---|
| `demo@nucleo.com` | `nucleo123` | Tudo |
| `operador@nucleo.com` | `nucleo123` | Pedidos, clientes e estoque. Não exclui nem muda os dados da empresa |

## Os dois modos

| | Demonstração | API |
|---|---|---|
| Como ligar | Não defina `VITE_API_URL` | `VITE_API_URL=http://localhost:5103/api` |
| Onde ficam os dados | No navegador (`localStorage`) | No Postgres, pelo servidor |
| Para que serve | Publicar o site sem servidor | Uso com back-end de verdade |

O modo é escolhido no build. Se a API falhar, a tela mostra o erro. Ela nunca passa a usar dados do navegador no lugar.

Para rodar com a API, em dois terminais:

```bash
npm run api:dev                                          # porta 5103, com banco embutido
VITE_API_URL=http://localhost:5103/api npm run dev       # porta 5102
```

No Windows, crie um arquivo `.env` a partir de `.env.example` em vez de escrever a variável antes do comando. `VITE_LOJA_URL` é o endereço da loja usado no botão "Abrir a loja". Sem ela, vale o endereço publicado da Núcleo.

## Como se liga à loja

Com servidor, a loja e o painel usam a mesma API, e o pedido aparece aqui assim que a compra é feita.

Na demonstração os dois sites ficam em domínios diferentes e não há servidor entre eles. Por isso a loja abre o painel com o pedido no fim do endereço (`/#pedido=...`), parte que o navegador não envia a servidor nenhum. O painel:

1. limpa o endereço e confere o formato de cada campo;
2. calcula os valores de novo pelo próprio catálogo, sem usar preço vindo do link;
3. importa uma vez só, baixa o estoque e abre o pedido.

E-mail, telefone e endereço não vão no link. O botão **Simular pedido da loja** faz chegar um pedido sem abrir a outra página.

## Telas

- **Painel:** faturamento por dia com comparação ao período anterior, etapas dos pedidos, mais vendidos, categorias, estoque baixo com reposição na hora e a lista do que fazer agora.
- **Pedidos:** quadro por etapa (arrastando ou pelo botão) e tabela com busca, filtros no endereço, ordenação e planilha para o Excel em português.
- **Pedido:** itens, valores passo a passo, linha do tempo, cancelamento com devolução ao estoque, etiqueta e romaneio para imprimir. O código de barras é Code 39 e pode ser lido por leitor comum.
- **Novo pedido:** cliente existente ou criado ali, quantidade limitada ao estoque, cupom e total ao vivo.
- **Clientes:** lista, histórico, total gasto e observações.
- **Produtos:** estoque editável por cor e tamanho, com desfazer, e combinações geradas com SKU sugerido.
- **Configurações:** empresa, loja conectada, equipe e dados de exemplo.

`Ctrl+K` (ou `⌘K`) busca em tudo. O tema segue o aparelho e pode ser fixado em claro ou escuro.

## Tecnologias

React 19, TypeScript, React Router 7, Vite e CSS próprio com variáveis. Ícones Lucide e fontes Sora e Onest, servidas pelo próprio site. Os gráficos são SVG escritos no projeto. Testes com Vitest e Testing Library, revisão de código com Oxlint. O servidor usa Hono, Zod e Postgres.

## Organização

```
src/
  inicio.tsx     entrada do site
  aplicacao/     rotas, menu, sessão, avisos, busca, recebimento do pedido da loja
  telas/         uma por arquivo
  pecas/         campos, diálogo, gráfico, foto, selos
  servicos/      contrato único, com as versões demonstração e API
  uteis/         formatos, planilha, SKU e nomes de cada ramo
  estilo/        cores, peças e telas
compartilhado/   tipos, regras de preço e dados de exemplo, usados pelo site e pelo servidor
server/  api/    back-end
tests/           web (telas e serviços) e server
```

## Comandos

| Comando | Faz |
|---|---|
| `npm run dev` | Site em desenvolvimento |
| `npm run build` | Confere os tipos e gera `dist/` |
| `npm test` | Todos os testes |
| `npm run lint` | Revisão do código |
| `npm run api:dev` | Servidor em desenvolvimento |

## Decisões

- **Um contrato para os dois modos.** As telas não sabem se falam com o navegador ou com o servidor.
- **As mesmas regras nos dois lados.** Preço, cupom, frete e etapas ficam em `compartilhado/`. O servidor sempre recalcula.
- **Contas em centavos inteiros**, para não sobrar nem faltar um centavo.
- **Arrastar é atalho.** Tudo o que o quadro faz também tem botão, para teclado e celular.
- **Quem já comprou não é apagado.** Cliente com pedido e produto vendido são desativados, e o histórico continua inteiro.
- **Dados estragados não travam o site.** A demonstração guarda uma cópia do que estava salvo e recomeça com os exemplos.

## Limites

- Na demonstração os dados existem só naquele navegador. Limpar os dados do site apaga tudo, e quem sabe mexer no navegador consegue alterar esses dados.
- A senha da demonstração não é guardada, só um código derivado dela. Mesmo assim, não use uma senha sua de verdade.
- A equipe é só para leitura: ainda não há convite de pessoas.
- Não há envio de foto. Produto novo aparece com um símbolo no lugar.
- Cupom e frete são fixos, iguais aos da loja Núcleo, também para empresas novas.
- Marcar um pedido como devolvido não devolve dinheiro. Isso é feito no meio de pagamento.

## Autor

Levy Andrade: [Portfólio](https://portif-lio-levy-andrade.vercel.app/), [GitHub](https://github.com/Levy-Andrade), [LinkedIn](https://www.linkedin.com/in/levy-andrade/)

## Fotos

As fotos são do [Unsplash](https://unsplash.com/license), com licença livre inclusive para uso comercial. As marcas que apareciam nas peças foram apagadas, algumas cores foram criadas a partir da mesma foto e as estampas da Núcleo foram aplicadas por cima. As pessoas fotografadas não têm ligação com o projeto.

| Foto | Autor |
| --- | --- |
| [Camiseta branca no cabide](https://unsplash.com/photos/acn5ERAeSb4) | Haryo Setyadi |
| [Camiseta branca plana](https://unsplash.com/photos/4rUYuwJ2vGw) | mockupbee |
| Camiseta preta, [frente](https://unsplash.com/photos/6Nub980bI3I) e [costas](https://unsplash.com/photos/u6n1HrW0sdQ) | Ryan Hoffman |
| Manga longa preta, [frente](https://unsplash.com/photos/A7f7XRKgUWc) e [costas](https://unsplash.com/photos/982Nb-awyVE) | Ryan Hoffman |
| [Camiseta branca no corpo](https://unsplash.com/photos/ogmenj2NGho) e [manga longa branca](https://unsplash.com/photos/7cERndkOyDw) | Mediamodifier |
| [Camiseta preta no corpo](https://unsplash.com/photos/zneickOATGk) | Unsplash |
| [Oversized](https://unsplash.com/photos/0-xh31d5nHA) | engin akyurt |
| [Regata e shorts](https://unsplash.com/photos/f5zJ3Cr5M3M) e [regata preta](https://unsplash.com/photos/paHs1iV7_Xk) | Alexis Maxell |
| [Ecobag](https://unsplash.com/photos/smTDI-z1rlY) | Brando Makes Branding |
| [Garrafa](https://unsplash.com/photos/OUjR8lrGccs) | personalgraphic.com |
