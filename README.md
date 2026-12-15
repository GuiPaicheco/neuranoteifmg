<div align="center">
  <a href="https://neuranoteifmg.vercel.app/">
    <img src="./docs/assets/neuranote-banner.svg" width="100%" alt="NeuraNote: seu segundo cérebro digital. Projeto interdisciplinar do IFMG Campus Ibirité." />
  </a>
  <br /><br />
  <a href="https://neuranoteifmg.vercel.app/">
    <img alt="Abrir NeuraNote" src="https://img.shields.io/badge/Abrir%20NeuraNote-0E7490?style=for-the-badge" />
  </a>
  <a href="./docs/backend.md">
    <img alt="Guia do back-end" src="https://img.shields.io/badge/Guia%20do%20back--end-6D28D9?style=for-the-badge" />
  </a>
  <a href="https://neuranoteifmg.vercel.app/equipe">
    <img alt="Conhecer a equipe" src="https://img.shields.io/badge/Conhecer%20a%20equipe-252942?style=for-the-badge" />
  </a>
</div>

<p align="center">Conecte notas num grafo, organize tarefas e use seu acervo como memória para uma IA autorizada.</p>

---

<details>
<summary><strong>Desenvolvimento: mapa e instalação</strong></summary>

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

</details>

<details>
<summary><strong>Integração com IA e material de estudo</strong></summary>

Para conectar uma IA, abra **Conta → IA pessoal**, escolha o nível de acesso e clique em **Gerar Prompt**. Veja o [guia da integração](docs/backend.md#integração-com-a-ia-pessoal).

O [guia do backend](docs/backend.md) divide a explicação e a demonstração entre banco e notas, cadastro e organizações, e notificações. O relatório da etapa anterior continua disponível no [histórico do repositório](https://github.com/GuiPaicheco/neuranoteifmg/blob/425b6d2387474e0839a28cc140d5ae144279aacc/README.md).

</details>

<details>
<summary><strong>Equipe: manutenção dos perfis</strong></summary>

As fotos ficam em [public/desenvolvedores](public/desenvolvedores). Use imagens **quadradas, com pelo menos 512 × 512 px**. Os arquivos da aba Equipe são `Heringe.jpg` (Arthur), `Paicheco.jpg` (Guilherme) e `Guyllian.jpg` (Guyllian).

Preencha nome e e-mail de contato de cada integrante em [src/data/desenvolvedores.ts](src/data/desenvolvedores.ts). Combine com o grupo quais e-mails serão publicados na aba Equipe.

</details>
