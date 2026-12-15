![NeuraNote: seu segundo cérebro digital, projeto interdisciplinar do IFMG Campus Ibirité](docs/assets/banner.svg)

[**Abrir NeuraNote ↗**](https://neuranoteifmg.vercel.app/) · [Rodar localmente](#rodar-localmente) · [Guia do back-end](docs/backend.md)

# NeuraNote

O NeuraNote é um projeto interdisciplinar do IFMG Campus Ibirité. Reúne notas, tarefas e anexos em espaços pessoais e de equipe. No espaço pessoal, as mesmas notas podem servir de memória para uma IA conectada por você.

- **Notas conectadas:** relacione ideias e veja os vínculos entre as notas em um grafo interativo.
- **Tarefas e anexos:** mantenha o que precisa fazer e os materiais de referência junto da nota.
- **Memória para IA:** autorize uma IA compatível com chamadas HTTP a consultar suas notas e, conforme o acesso escolhido, organizar notas e atualizar tarefas.

Para conectar uma IA, abra **Conta → IA pessoal**, escolha o nível de acesso e clique em **Gerar Prompt**. Veja o [guia da integração](docs/backend.md#integração-com-a-ia-pessoal).

## Mapa do projeto

| Pasta | O que tem aqui |
| --- | --- |
| [`src/`](src) | Interface web em React e TypeScript, incluindo as telas e o grafo. |
| [`backend/`](backend) | API em Python com FastAPI: recebe as requisições e aplica as regras do aplicativo. |
| [`supabase/migrations/`](supabase/migrations) | Migrações que definem a estrutura do banco e suas permissões. |
| [`docs/`](docs) | Guias técnicos e imagens usadas na documentação. |

## Rodar localmente

Use Node.js compatível com o Vite deste projeto, npm e Python 3.11 ou superior. Para usar autenticação e anexos, configure um projeto Supabase conforme o [guia do backend](docs/backend.md).

1. Copie `.env.example` para `.env.local` e configure as variáveis públicas do frontend.
2. Copie `backend/.env.example` para `backend/.env` e preencha os valores do servidor. O arquivo fica fora do Git.
3. Em um terminal na raiz, instale e inicie o backend.

   ```powershell
   py -m venv .venv
   .venv\Scripts\python.exe -m pip install -r backend/requirements.txt
   .venv\Scripts\python.exe -m uvicorn backend.main:app --reload
   ```

4. Em outro terminal, execute `npm ci` e `npm run dev`. Acesse [localhost:5173](http://localhost:5173). As rotas do backend são documentadas em [localhost:8000/docs](http://localhost:8000/docs).

`npm run build` gera o frontend. `npm test` roda os testes do frontend. O guia descreve como executar a suíte de integração com PostgreSQL local.

## Desenvolvedores do Sistema

As fotos ficam em [public/desenvolvedores](public/desenvolvedores). Use imagens **quadradas, com pelo menos 512 × 512 px**. Os arquivos da aba Equipe são `Heringe.jpg` (Arthur), `Paicheco.jpg` (Guilherme) e `Guyllian.jpg` (Guyllian).

Preencha nome e e-mail de contato de cada integrante em [src/data/desenvolvedores.ts](src/data/desenvolvedores.ts). Combine com o grupo quais e-mails serão publicados na aba Equipe.

## Material de estudo

O [guia do backend](docs/backend.md) divide a explicação e a demonstração entre banco e notas, cadastro e organizações, e notificações. O relatório da etapa anterior continua disponível no [histórico do repositório](https://github.com/GuiPaicheco/neuranoteifmg/blob/425b6d2387474e0839a28cc140d5ae144279aacc/README.md).
