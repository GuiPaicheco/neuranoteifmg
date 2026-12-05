# NeuraNote

NeuraNote é um projeto interdisciplinar do IFMG — Campus Ibirité. O aplicativo reúne notas, tarefas e anexos em espaços pessoais e corporativos. No espaço pessoal, as notas também são a memória da IA que você conectar. Ela pode recuperar preferências, decisões e contexto de projetos e, com a sua autorização, organizar notas e atualizar tarefas. Você pode editar esse mesmo acervo pela interface e explorar os vínculos entre notas no grafo.

Para conectar uma IA com suporte a chamadas HTTP, acesse **Conta → IA pessoal**, escolha o acesso na barra deslizante e clique em **Gerar Prompt**. O prompt explica como a IA deve se identificar e usar a API. Veja o [guia da integração](docs/backend.md#integração-com-a-ia-pessoal).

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

As fotos ficam em [public/desenvolvedores](public/desenvolvedores). Use imagens **quadradas, com pelo menos 512 × 512 px**. Os arquivos da aba Equipe são `integrante-1.webp` (Arthur), `guilherme.webp` (Guilherme) e `integrante-3.webp` (Guyllian).

Preencha nome e e-mail de contato de cada integrante em [src/data/desenvolvedores.ts](src/data/desenvolvedores.ts). Combine com o grupo quais e-mails serão publicados na aba Equipe.

## Material de estudo

O [guia do backend](docs/backend.md) divide a explicação e a demonstração entre banco e notas, cadastro e organizações, e notificações. O relatório da etapa anterior continua disponível no [histórico do repositório](https://github.com/GuiPaicheco/neuranoteifmg/blob/425b6d2387474e0839a28cc140d5ae144279aacc/README.md).
