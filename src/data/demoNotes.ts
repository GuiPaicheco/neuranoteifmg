import type { Note } from "./notes";

const today = new Date();
function when(day: number) {
  const date = new Date(today);
  date.setDate(date.getDate() + day);
  return date.toISOString();
}

const updatedAt = when(-1);
const common = { createdAt: when(-5), location: "", updatedAt, attachments: [], tasks: [] };
const history = [{ id: "start", timestamp: updatedAt, action: "created", summary: "Nota criada para a demonstração" }];

export const demoNotes: Note[] = [
  {
    ...common, id: "atlas", title: "Atlas de pesquisa", category: "Projetos",
    keywords: ["pesquisa", "projeto", "método"], connections: ["referencias", "grafo", "roteiro", "cronograma"], history,
    content: "## Pergunta de partida\nComo transformar as referências da disciplina em um acervo que ajude o grupo a escrever e apresentar o projeto?\n\nComece pela [[Bibliografia comentada]] e relacione as leituras no [[Mapa de conceitos]]. O [[Roteiro da apresentação]] reúne os próximos passos.\n\n**Critério do grupo:** cada conexão precisa ajudar a encontrar uma ideia quando ela fizer falta.",
    tasks: [
      { id: "resumo", description: "Escrever o resumo da pesquisa", priority: "high", completed: false, due_date: when(-1) },
      { id: "hipotese", description: "Definir a pergunta de partida", priority: "medium", completed: true },
    ],
  },
  {
    ...common, id: "referencias", title: "Bibliografia comentada", category: "Pesquisa",
    keywords: ["referências", "leitura"], connections: ["atlas", "leituras", "fichamento"], history,
    content: "## Como registrar uma fonte\nAnote a referência, a ideia central e uma pergunta que ficou aberta. Use a [[Fila de leituras]] para guardar materiais que ainda vai revisar.\n\nDevolva ao [[Atlas de pesquisa]] o que ajuda a responder à pergunta do grupo.",
    tasks: [{ id: "fontes", description: "Revisar as referências do trabalho", priority: "medium", completed: false, due_date: when(2) }],
  },
  {
    ...common, id: "grafo", title: "Mapa de conceitos", category: "Aulas",
    keywords: ["grafo", "conexões"], connections: ["atlas", "ideias", "diario"], history,
    content: "## Conceitos e relações\nCada nó representa uma nota. A relação entre dois conceitos aparece quando você escreve um link como [[Atlas de pesquisa]].\n\nVisite o [[Laboratório de ideias]] para ver como uma pergunta pode dar origem a outra nota.",
  },
  {
    ...common, id: "roteiro", title: "Roteiro da apresentação", category: "Trabalhos",
    keywords: ["seminário", "equipe"], connections: ["atlas", "ideias", "perguntas", "cronograma"], history,
    content: "## Ordem da apresentação\n1. Mostre a pergunta do [[Atlas de pesquisa]].\n2. Explique uma conexão que ajudou a equipe.\n3. Termine com um exemplo e as dúvidas que restaram.\n\nReserve cinco minutos para o ensaio.",
    tasks: [{ id: "ensaio", description: "Combinar o horário do ensaio", priority: "low", completed: false, due_date: when(5) }],
  },
  {
    ...common, id: "ideias", title: "Laboratório de ideias", category: "Ideias",
    keywords: ["rascunho", "brainstorm"], connections: ["grafo", "roteiro", "perguntas", "diario"], history,
    content: "## Ideias em aberto\nOrganizar uma roda de leitura. Fazer uma versão compacta do [[Roteiro da apresentação]]. Trazer um exemplo visual para o [[Mapa de conceitos]].",
    tasks: [{ id: "exemplo", description: "Selecionar um exemplo para o grafo", priority: "medium", completed: false }],
  },
  {
    ...common, id: "leituras", title: "Fila de leituras", category: "Pesquisa",
    keywords: ["leitura"], connections: ["referencias", "fichamento"], history,
    content: "Liste os materiais pendentes aqui. Quando uma leitura render uma contribuição, registre-a na [[Bibliografia comentada]].",
  },
  {
    ...common, id: "cronograma", title: "Cronograma do projeto", category: "Projetos",
    keywords: ["planejamento", "prazos"], connections: ["atlas", "roteiro"], history,
    content: "## Prazos do grupo\nReserve tempo para ler, escrever e revisar. Antes do ensaio, confira o [[Roteiro da apresentação]] e retome as decisões do [[Atlas de pesquisa]].",
  },
  {
    ...common, id: "perguntas", title: "Perguntas para a banca", category: "Trabalhos",
    keywords: ["seminário", "perguntas"], connections: ["roteiro", "ideias"], history,
    content: "Que problema o trabalho resolve? Qual foi a decisão mais difícil? A equipe pode testar essas perguntas durante o ensaio do [[Roteiro da apresentação]].",
  },
  {
    ...common, id: "diario", title: "Diário de pesquisa", category: "Pesquisa",
    keywords: ["observações", "pesquisa"], connections: ["grafo", "ideias"], history,
    content: "Registre o que funcionou e o que ainda precisa de revisão. Leve observações recorrentes ao [[Laboratório de ideias]] e conecte-as no [[Mapa de conceitos]].",
  },
  {
    ...common, id: "fichamento", title: "Modelo de fichamento", category: "Aulas",
    keywords: ["método", "referências"], connections: ["referencias", "leituras"], history,
    content: "## Campos do fichamento\nInclua autor, título, ano, uma síntese e sua pergunta. Relacione o resultado à [[Bibliografia comentada]] e confira a [[Fila de leituras]].",
  },
];
