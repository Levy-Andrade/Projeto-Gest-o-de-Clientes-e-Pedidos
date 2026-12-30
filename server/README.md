# API da Gestão e da loja Núcleo

Node 22, TypeScript, Hono e Postgres. Atende dois públicos: a loja (`/api/loja/*`) e o painel (todo o resto). Os dois sites também funcionam sem ela, em modo demonstração.

## Rodar

```bash
npm install
npm run api:dev        # http://localhost:5103/api, com banco embutido e dados de exemplo
npm run api:teste      # testes no banco embutido
npm run api:tipos      # confere os tipos
```

Sem `DATABASE_URL`, os dados ficam em memória e somem ao encerrar. Para guardar, use `PGLITE_PASTA=.dados`.

Com Postgres de verdade (versão 15 ou mais nova):

```bash
# .env com DATABASE_URL
npm run api:migrar     # cria ou atualiza as tabelas
npm run api:exemplos   # opcional: catálogo, clientes, pedidos e contas de demonstração
npm run api:iniciar
TESTE_DATABASE_URL=postgres://... npm run api:teste   # a mesma suíte, em esquemas temporários
```

Ou tudo junto: `docker compose up --build` na raiz (painel em http://localhost:5102).

Contas de demonstração, senha `nucleo123`: `demo@nucleo.com` (administrador), `operador@nucleo.com` (operador) e `cliente@exemplo.com` (loja). Só existem depois de `api:exemplos` ou no banco embutido. Como a senha é pública, não misture com dados reais.

## Publicar na Vercel

1. Crie um Postgres (por exemplo, Neon) e rode `npm run api:migrar` do seu computador apontando para ele.
2. No projeto da Vercel, defina `DATABASE_URL`, `JWT_SEGREDO` e `ORIGENS_PERMITIDAS` (o endereço da loja; o do painel só se ele ficar em outro domínio).
3. Para o painel usar a API, defina também `VITE_API_URL=/api` e publique de novo. Na loja, `VITE_API_URL=https://SEU-PAINEL.vercel.app/api`.

Sem essas variáveis o site continua no ar em modo demonstração e `/api` responde 503 com uma mensagem clara. As variáveis estão explicadas em `.env.example`.

## Rotas

Resposta: `{ "sucesso": true, "dados": ... }` ou `{ "sucesso": false, "mensagem": "...", "erros": [{ "campo", "mensagem" }] }`. Os formatos estão em `compartilhado/tipos.ts`.

| Rota (depois de `/api`) | Quem | O que faz |
|---|---|---|
| `GET /saude` | todos | Confere API e banco |
| `GET /loja/produtos`, `GET /loja/produtos/:slug` | todos | Vitrine |
| `POST /loja/calcular` | todos | Total da sacola, com avisos |
| `POST /loja/conta/cadastro`, `POST /loja/conta/entrar` | todos | Conta do cliente |
| `GET, PUT /loja/conta` | cliente | Dados e endereço |
| `GET, POST /loja/pedidos`, `GET /loja/pedidos/:codigo` | cliente | Só os próprios. `POST` exige `Idempotency-Key` |
| `POST /loja/pedidos/:codigo/simular-pagamento` | cliente | Só com o provedor de demonstração |
| `POST /auth/entrar`, `POST /auth/cadastro` | todos | Conta do painel; cada cadastro abre uma empresa vazia |
| `GET /auth/eu`, `GET /equipe` | equipe | Quem está conectado e a equipe |
| `PUT /empresa` | administrador | Dados da empresa |
| `GET, POST /clientes`, `GET, PUT /clientes/:id` | equipe | Filtros: `busca`, `ativo` |
| `DELETE /clientes/:id` | administrador | Desativa se já tiver pedidos |
| `GET, POST /produtos`, `GET, PUT /produtos/:id` | equipe | Filtros: `busca`, `categoria`, `estoque=baixo`, `ativo` |
| `PATCH /produtos/estoque` | equipe | Acerta o estoque de um SKU |
| `DELETE /produtos/:id` | administrador | Desativa se já tiver sido vendido |
| `GET, POST /pedidos`, `GET /pedidos/:id` | equipe | Filtros: `busca`, `status` (vários, com vírgula), `origem`, `clienteId`, `de`, `ate` |
| `PATCH /pedidos/:id/status` | equipe | Um passo por vez, ou cancelar até a separação |
| `GET /painel/resumo?dias=7\|30\|90` | equipe | Números do painel |
| `POST /pagamentos/aviso` | Mercado Pago | Aviso assinado; 404 na demonstração |

Listas aceitam `pagina`, `porPagina` (até 200) e `ordem` (nome do campo, com `-` para inverter).

## Organização

`rotas/` lê a requisição, `servicos/` decide, `repositorios/` tem o SQL, `pagamentos/` fala com o provedor. `app.ts` junta tudo; `local.ts` e `../api/index.ts` são as entradas (servidor comum e Vercel). As regras de preço, frete e status ficam em `../compartilhado/`, as mesmas dos sites.

## Decisões

- **Hono**, porque o mesmo código roda na Vercel e em um servidor comum, sem adaptador.
- **SQL direto, sem ORM.** Todo valor entra como parâmetro. Ordenação e filtros vêm de listas fixas no código.
- **Dinheiro em centavos inteiros** no banco. O próprio banco confere se a conta do pedido fecha.
- **Isolamento por empresa.** A empresa vem do usuário lido no banco, nunca da requisição, e as chaves estrangeiras incluem `empresa_id`. A empresa 1 é a Núcleo, reservada na migração.
- **Pedido em uma transação.** A linha do cliente é travada (a mesma chave duas vezes gera um pedido só) e as linhas de estoque também (a última peça só é vendida uma vez).
- **Senhas** com scrypt e sal próprio. **Sessões** em JWT HS256, 8 horas no painel e 7 dias na loja, com públicos separados. A conta é conferida no banco a cada chamada, então desativar tem efeito imediato.
- **Limite de tentativas no banco**, porque funções na nuvem não dividem memória: 8 entradas por e-mail e rede, 40 por rede e 10 cadastros por rede, a cada 15 minutos.
- **E-mail já cadastrado pela equipe** não pode criar senha pela loja: sem confirmar o e-mail, qualquer pessoa veria os pedidos antigos.
- **Mercado Pago pelo Checkout Pro**, no site deles. Nenhum dado de cartão passa por aqui. O aviso só serve de sinal: a situação e o valor vêm de uma consulta à API deles. O painel não faz estorno; quando ele é feito no Mercado Pago, o pedido é cancelado e o estoque volta.

## O que foi testado e o que não foi

Testado: a suíte inteira no banco embutido (PGlite) e em um Postgres 16 de verdade, incluindo compras simultâneas; as migrações e os dados de exemplo no Postgres 16; o pacote gerado por `vercel build`, chamado diretamente com e sem configuração.

**Não testado, por falta de conta e chave:**

- Mercado Pago real. O adaptador segue a documentação e foi testado com respostas simuladas. Antes de cobrar alguém, faça uma compra completa com credenciais de teste. Confirme em especial se o aviso enviado para `notification_url` traz assinatura (cadastre a mesma URL em "Suas integrações") e se os meios excluídos funcionam como esperado. O saldo em conta do Mercado Pago não pode ser excluído, então um pedido Pix pode ser pago com saldo.
- Publicação na Vercel, inclusive o redirecionamento de `/api/*` para a função única.
- As imagens Docker: o `docker-compose.yml` foi validado, mas não construído.

Fora do escopo: confirmação de e-mail, recuperação de senha, convite de usuários e expiração de pedidos que nunca são pagos (o estoque deles volta quando a equipe cancela).
