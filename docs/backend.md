# NeuraNote no IFMG — guia do backend

A interface em React faz requisições HTTP ao FastAPI. O Supabase confirma a identidade, fornece o PostgreSQL e guarda os anexos. O Brevo recebe os pedidos de envio dos e-mails. A apresentação usa contas e notas fictícias em um banco novo.

```mermaid
flowchart LR
    R[React na Vercel] -->|Login| A[Supabase Auth]
    A -->|OAuth| G[Google]
    R -->|HTTP com token| F[FastAPI no Render]
    I[IA pessoal do usuário] -->|HTTP com chave revogável| F
    F -->|Valida sessão| A
    F -->|Consultas com Psycopg| P[PostgreSQL]
    P -->|Avisos de mudanças nas notas| T[Supabase Realtime]
    T -->|Canal privado do espaço| R
    F -->|Anexos autorizados| S[Supabase Storage]
    C[Supabase Cron] -->|Aciona trabalhos pendentes| F
    F -->|API de envio| B[Brevo]
    A -->|SMTP| B
```

## Integrante 1 — PostgreSQL, notas e anexos

A [migração](../supabase/migrations/20261205154539_neuranote.sql) cria o esquema privado `neuranote`. O navegador chama o FastAPI. O servidor abre uma conexão Psycopg com um papel próprio, autorizado a manipular as tabelas da aplicação. A API de dados do Supabase não expõe esse esquema.

As [rotas de notas](../backend/routes/workspace_notes.py) validam o corpo da requisição e escolhem o espaço. O [repositório](../backend/repositories/workspace_notes.py) lê e grava só as notas desse espaço. O [serviço](../backend/services/workspace_notes.py) aplica regras da nota, como registrar o histórico e resolver os links do Markdown. Ele cria uma nota vazia quando um título entre colchetes ainda não existe. O grafo consulta a relação de ambos os lados. Links manuais são mantidos à parte para que editar o Markdown preserve as conexões feitas pelo usuário.

Cada tarefa, anexo e ligação pertence a uma nota. Excluir uma nota remove esses registros pelas chaves estrangeiras. Para anexar um arquivo, o servidor verifica acesso de escrita, aceita as extensões do formulário e limita o tamanho a 10 MB. O bucket é privado, e baixar um anexo exige autorização para acessar a nota correspondente. A remoção do registro enfileira a limpeza do arquivo no Storage.

Quando uma nota é criada, alterada ou excluída, o PostgreSQL envia um aviso sem conteúdo pelo Supabase Realtime. O navegador recarrega o espaço aberto pela API, o que atualiza a lista, as tarefas e o grafo em segundo plano. Para o espaço pessoal, o canal é restrito ao titular. Para uma organização, podem entrar o administrador e os membros. Ao reconectar, o navegador busca a versão mais recente. Enquanto o canal está indisponível, o site consulta a API periodicamente com a aba visível.

**Demonstração.** Crie a nota “Apresentação” com o texto `Veja [[Referências]]`. Abra o grafo, siga a ligação, volte à nota, anexe um TXT e baixe o arquivo. Mostre a diferença entre o registro no PostgreSQL e o objeto no Storage.

## Integração com a IA pessoal

O NeuraNote usa as próprias notas pessoais como memória. Uma nota de **Preferências** pode registrar que o usuário prefere resumos em tópicos. Uma de **Projetos** pode guardar decisões, responsáveis e próximos passos. A IA pode relacionar essas notas com `[[Título]]` ou por ID. Quando houver uma data ou ação a acompanhar, ela pode criar uma tarefa na nota correspondente. As alterações aparecem automaticamente na interface e o histórico identifica a conexão que as fez.

1. Aplique as migrações do Supabase e inicie o backend. As conexões ficam no esquema privado.
2. Em **Conta → IA pessoal**, escolha **Visualizar**, **Editar**, **Criar** ou **Editar/Criar/Visualizar** e clique em **Gerar Prompt**. As três primeiras opções concedem apenas a operação indicada. Se precisar entregar à IA os IDs e campos de uma nota ou tarefa específica, use **Copiar referência** no item.
3. Copie o prompt para a ferramenta de IA. Ele inclui a URL, os exemplos para o nível escolhido e uma chave privada transmitida à API como `Authorization: Bearer <chave>`. Cada chave expira em 30 dias e pode ser revogada na tela Conta. O banco guarda somente seu hash.
4. A IA usa `PUT /identity` com `{"name":"Nome da IA"}` antes de trabalhar com o acervo. O nome aparece na tela Conta e no histórico. Gere um prompt para cada IA que quiser distinguir. Cada conexão tem um ID próprio, que permanece registrado como a origem das notas criadas e no histórico das operações, inclusive após revogar a chave.
5. Nos modos com leitura, procure por termos específicos e abra a nota pelo ID retornado. Exemplo local em PowerShell, com a chave na variável `NEURANOTE_AGENT_TOKEN`:

   ```powershell
   $cabecalho = @{ Authorization = "Bearer $env:NEURANOTE_AGENT_TOKEN" }
   Invoke-RestMethod 'http://localhost:8000/api/v1/agents/notes?q=neuranote&limit=5' -Headers $cabecalho
   ```

A busca lexical aceita `q`, `limit` (1 a 30) e `offset`. Em `q`, os termos são buscados como palavras. Título, palavras-chave e categoria têm mais peso que o corpo da nota e as descrições das tarefas. Empates favorecem as notas atualizadas mais recentemente. Sem `q`, o retorno é por ordem de atualização. A resposta traz ID, título, categoria, palavras-chave, prévia do início da nota e pontuação relativa à consulta. Leia a nota completa antes de usar a memória para decidir ou fazer uma alteração. O app atualiza as memórias à medida que notas e tarefas são salvas.

| Ação | Rota após `/api/v1/agents` | Permissão |
| --- | --- | --- |
| Informar o nome da própria IA | `PUT /identity` com `name` | Todos os níveis |
| Buscar memórias e listar notas recentes | `GET /notes` | Visualizar ou acesso completo |
| Ler uma nota com suas tarefas e conexões | `GET /notes/{note_id}` | Visualizar ou acesso completo |
| Criar uma nota | `POST /notes` | Criar ou acesso completo |
| Editar uma nota | `PUT /notes/{note_id}` | Editar ou acesso completo |
| Conectar duas notas pessoais | `POST /notes/{note_id}/links` com `target_id` | Editar ou acesso completo |
| Criar uma tarefa | `POST /notes/{note_id}/tasks` | Criar ou acesso completo |
| Editar uma tarefa | `PUT /notes/{note_id}/tasks/{task_id}` | Editar ou acesso completo |

Os esquemas de entrada e saída estão no OpenAPI do backend em `/docs`. Para atualizar uma nota ou tarefa, envie todos os campos editáveis no `PUT`, incluindo `due_date: null` quando a tarefa não tiver prazo. As operações dos modos **Editar** e **Criar** devolvem somente os IDs dos itens afetados. Ao editar uma nota no modo **Editar**, referências `[[Título]]` geram vínculos apenas com notas de destino existentes. A chave opera dentro do espaço pessoal. A sessão humana é exigida para gerenciar conexões, acessar organizações e anexos ou excluir notas e tarefas.

## Integrante 2 — cadastro, OAuth e organizações

O [Supabase Auth](../src/lib/supabase.ts) recebe as credenciais no cadastro e no login. O aplicativo usa confirmação de e-mail e recuperação de senha. Com Google, o navegador passa pelo consentimento do provedor e volta ao endereço `/auth/callback`. O SDK mantém a sessão. O [FastAPI](../backend/middleware/auth.py) confere o token com o Supabase, identifica a conta e aplica as permissões pelo banco.

| Ação | Onde acontece |
| --- | --- |
| Criar conta | Supabase Auth. A confirmação cria o perfil no PostgreSQL. |
| Consultar perfil | `GET /api/v1/users/me` |
| Editar nome e biografia | `PATCH /api/v1/users/me` |
| Excluir conta | `DELETE /api/v1/users/me`. Primeiro transfira ou encerre organizações administradas pela conta. |

A organização tem um administrador e pode ter gerentes, editores e leitores. O gerente gerencia editores e leitores. O editor grava notas e tarefas, e o leitor consulta. Somente o autor com acesso de escrita ou o administrador pode excluir uma nota compartilhada. O [convite](../backend/routes/workspaces.py) é válido por sete dias, funciona com o e-mail confirmado e só pode ser aceito uma vez. O banco guarda um hash do token. O administrador pode transferir a administração a outro membro ou encerrar a organização.

**Demonstração.** Cadastre uma conta, confirme o e-mail e edite o perfil. Entre com Google em uma conta de teste. Crie uma organização e copie um convite para outra conta. Confirme que o leitor consegue abrir a nota sem editá-la, promova-o a editor e teste o acesso usando uma conta de outra organização.

## Integrante 3 — e-mails e lembretes

A confirmação da conta cria uma linha em `deliveries` para o e-mail de boas-vindas, inclusive quando o cadastro é feito pelo Google. O identificador da conta impede que atualizações posteriores gerem o mesmo envio.

A tarefa pode ter prazo com data e hora no horário de Brasília. O PostgreSQL mantém o instante em `timestamptz`. A cada minuto o Cron verifica se há trabalho pendente e chama `POST /api/v1/internal/notifications` com um segredo guardado no Vault. O [serviço Python](../backend/services/notifications.py) registra um envio para o dono da nota pessoal ou para cada membro ativo da organização, em mensagens individuais. O serviço verifica novamente a tarefa e o acesso do destinatário antes de enviar. Conclusão, exclusão ou mudança de prazo cancelam o envio pendente anterior. Reagendar cria uma nova ocorrência.

O identificador da entrega é a chave de idempotência no Brevo. O banco registra o sucesso, programa nova tentativa em caso de falha transitória e limita as retentativas à janela de idempotência. O envio que excede essa janela ou recebe um erro definitivo fica marcado como `failed` para revisão. Os e-mails de confirmação e recuperação são enviados pelo SMTP do Supabase Auth.

**Demonstração.** Confirme uma conta e mostre as boas-vindas na caixa de entrada. Crie uma tarefa corporativa com prazo curto, feche a página e mostre as mensagens individuais aos membros ativos. Teste também uma tarefa concluída antes do vencimento. O agendador processa na próxima execução disponível, e a inicialização do Render ou a disponibilidade do provedor pode atrasar o envio.

## Configurar o ambiente de demonstração

1. **Supabase.** Aplique as migrações pelo CLI em um projeto novo, ou confira o histórico no projeto NeuraNote já provisionado antes de aplicar. Elas criam o bucket `neuranote-anexos`, o papel `neuranote_backend` e o job `neuranote-notificacoes`. Defina uma senha forte para o papel de aplicação usando `\password neuranote_backend` em uma sessão administrativa do `psql`. No Render, configure `DATABASE_URL` com a conexão **Session pooler** do painel (porta 5432), trocando `postgres` por `neuranote_backend` no nome do usuário. O prefixo do usuário deve manter o sufixo com a referência do projeto. Use o modo de sessão, pois o job mantém um bloqueio de sessão enquanto processa a fila.
2. **Supabase Auth e Google Cloud.** Defina a URL da Vercel como Site URL e autorize `/auth/callback` no domínio de produção e em `http://localhost:5173/auth/callback`. Ative confirmação de e-mail e configure o tamanho mínimo da senha para 8 caracteres. Crie um cliente OAuth Web no Google Cloud. O redirect autorizado no Google é a URL `https://<projeto>.supabase.co/auth/v1/callback`, exibida no painel do Supabase. Copie o Client ID e o Client Secret para o provedor Google no Supabase. Se o app Google estiver em teste, inclua as contas que participarão da apresentação.
3. **Brevo.** Verifique o endereço de remetente. Configure no Supabase o SMTP transacional do Brevo, com o login e a chave SMTP do painel, e use a porta 587 com TLS. No Render, configure `BREVO_API_KEY` com uma chave de API e `EMAIL_FROM` com o endereço verificado. Envie para as três caixas de teste antes da apresentação e consulte o log transacional se faltarem mensagens. A porta SMTP é usada pelo Supabase, e o FastAPI chama a API HTTPS.
4. **Render e Vercel.** No Render, use o `render.yaml` e preencha as variáveis em [backend/.env.example](../backend/.env.example). Gere um segredo aleatório para `CRON_SECRET`. Na Vercel, preencha [as variáveis públicas](../.env.example), com `VITE_API_URL` apontando ao domínio HTTPS do Render. Em `ALLOWED_ORIGINS`, informe os endereços exatos do frontend, sem barra final. Verifique `/health` e o OpenAPI em `/docs` no backend.
5. **Vault.** Crie os segredos `neuranote_cron_endpoint` com a URL HTTPS completa da rota interna do Render e `neuranote_cron_secret` com o valor de `CRON_SECRET`. O job permanece sem chamadas enquanto esses valores estiverem ausentes. Confira o histórico do Cron e os status de `deliveries` após o primeiro envio.
6. **Validação.** Confira localmente e em preview antes de trocar a versão de produção. Nunca coloque a senha do banco, a chave secreta do Supabase, a chave do Brevo ou o segredo do Cron em variáveis `VITE_*`, arquivos versionados ou links compartilhados.

## Testes locais

O frontend roda com `npm test` e `npm run build`. A suíte FastAPI usa PostgreSQL real e substitui as chamadas externas de identidade, Storage e e-mail por respostas de teste.

Crie um banco **local e descartável** chamado `neuranote_test` numa instância PostgreSQL sem os papéis de aplicação. Em PowerShell, na raiz do repositório:

```powershell
.venv\Scripts\python.exe -m pip install pytest
$env:NEURANOTE_TEST_DATABASE_URL = "postgresql://postgres:SENHA@127.0.0.1:5432/neuranote_test"
.venv\Scripts\python.exe -m pytest -q backend/tests
```

A suíte monta o esquema no banco descartável. Use um banco e uma instância limpos para uma nova execução. Para conferir o OAuth e a entrega real de e-mails, use o ambiente de demonstração configurado acima.
