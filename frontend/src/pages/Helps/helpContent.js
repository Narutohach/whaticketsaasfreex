/**
 * Conteúdo da Central de Ajuda. Cada artigo tem:
 *  - id: âncora única (permite link direto: /helps#id)
 *  - title / summary: o que aparece na lista
 *  - keywords: termos extras para a busca
 *  - path: tela do sistema relacionada (botão "Abrir tela")
 *  - steps: passo a passo (opcional)
 *  - tips: observações / problemas comuns (opcional)
 *
 * Variáveis aceitas nas mensagens automáticas (saudação, conclusão,
 * fora de expediente, campanhas, respostas rápidas):
 * {{firstName}} {{name}} {{ms}} {{gretting}} {{protocol}} {{hora}}
 */

export const MESSAGE_VARIABLES = [
  { tag: "{{firstName}}", desc: "Primeiro nome do contato" },
  { tag: "{{name}}", desc: "Nome completo do contato" },
  { tag: "{{ms}}", desc: "Bom dia / Boa tarde / Boa noite / Boa madrugada" },
  { tag: "{{protocol}}", desc: "Número de protocolo gerado na hora" },
  { tag: "{{hora}}", desc: "Hora atual (hh:mm:ss)" },
];

const categories = [
  {
    id: "primeiros-passos",
    title: "Primeiros passos",
    icon: "rocket",
    articles: [
      {
        id: "visao-geral",
        title: "Como o HACTO Desk funciona",
        summary:
          "Visão geral do fluxo: conexão → fila → atendimento → encerramento.",
        keywords: "inicio começo tutorial fluxo geral",
        steps: [
          "Conecte um número de WhatsApp em Administração › Conexões (QR Code ou API oficial da Meta).",
          "Crie as Filas (setores, ex.: Comercial, Suporte) e vincule à conexão.",
          "Cadastre os Usuários (atendentes) e diga em quais filas cada um atende.",
          "Configure as mensagens automáticas da conexão: saudação, conclusão, fora de expediente.",
          "Quando um cliente manda mensagem, nasce um atendimento (ticket) em Aguardando; o atendente aceita e ele vai para Atendendo.",
          "Ao terminar, o atendente Finaliza: o cliente recebe a mensagem de conclusão (e a avaliação, se ativada).",
        ],
      },
      {
        id: "checklist-configuracao",
        title: "Checklist de configuração inicial",
        summary: "O mínimo para a empresa começar a atender bem.",
        keywords: "configurar implantação setup começo",
        steps: [
          "Conexão criada e com status CONECTADO (verde).",
          "Pelo menos uma Fila criada e marcada na conexão.",
          "Mensagem de saudação preenchida (na conexão e/ou na fila).",
          "Usuários criados e vinculados às filas.",
          "Horário de expediente definido (Configurações › Gerenciamento de expediente).",
          "Respostas rápidas para as perguntas mais comuns.",
        ],
      },
    ],
  },
  {
    id: "atendimento",
    title: "Atendimento",
    icon: "chat",
    articles: [
      {
        id: "atendimentos",
        title: "Tela de Atendimentos (tickets)",
        summary:
          "Abas Atendendo / Aguardando / Resolvidos, busca e filtros por fila e tag.",
        keywords: "ticket conversa chat inbox aguardando aceitar",
        path: "/tickets",
        steps: [
          "Aguardando: conversas novas que ainda ninguém aceitou. Clique em Aceitar para assumir.",
          "Atendendo: conversas que estão com você (ou com a equipe, se você for admin).",
          "Resolvidos: conversas finalizadas. Ao chegar mensagem nova o ticket reabre.",
          "Use a lupa para buscar por nome, número ou conteúdo, e o filtro para ver só algumas filas/tags.",
          "Atalho Ctrl + K abre a busca rápida em qualquer tela.",
        ],
      },
      {
        id: "enviar-midia-legenda",
        title: "Enviar imagem, arquivo ou áudio",
        summary:
          "Anexe pelo clipe ou cole com Ctrl+V; escreva uma legenda antes de enviar.",
        keywords: "anexo foto imagem pdf documento legenda colar áudio gravar",
        steps: [
          "Clique no clipe (ou cole uma imagem com Ctrl+V na caixa de mensagem).",
          "Na pré-visualização, escreva a legenda no campo \"Adicione uma legenda...\".",
          "Enter envia, Shift+Enter quebra a linha e Esc cancela.",
          "Com vários arquivos, a legenda vai junto do primeiro (igual ao WhatsApp). Use o x da miniatura para tirar um arquivo.",
          "Para áudio, clique no microfone, fale e confirme no ✓.",
        ],
        tips: [
          "Se você já tinha digitado um texto antes de anexar, ele vira a legenda automaticamente.",
        ],
      },
      {
        id: "nota-interna",
        title: "Nota interna (privada)",
        summary:
          "Recados para a equipe dentro da conversa, que o cliente não vê.",
        keywords: "nota privada observação equipe interno",
        steps: [
          "Na conversa, troque a aba de WhatsApp para Nota Interna (Privada).",
          "Escreva e envie: a nota fica registrada só para a equipe.",
        ],
      },
      {
        id: "transferir",
        title: "Transferir atendimento",
        summary: "Passe a conversa para outra fila ou outro atendente.",
        keywords: "transferência passar mover fila atendente",
        steps: [
          "Na conversa, clique em Transferir.",
          "Escolha a fila e/ou o atendente de destino e confirme.",
          "Se a opção \"Enviar mensagem de transferência\" estiver ativa em Configurações, o cliente é avisado.",
        ],
      },
      {
        id: "finalizar",
        title: "Finalizar atendimento e avaliação",
        summary:
          "Encerrar o ticket envia a mensagem de conclusão e, opcionalmente, a pesquisa de avaliação.",
        keywords: "encerrar fechar resolver concluir avaliação nota",
        steps: [
          "Clique em Finalizar na conversa.",
          "O cliente recebe a Mensagem de conclusão cadastrada na conexão.",
          "Avaliação (nota de 1 a 5): sai quando Configurações › Avaliações está Habilitado E a conexão tem a \"Mensagem de avaliação\" preenchida. Assim dá para ter avaliação só no RH, por exemplo. Depois que o cliente responde a nota, ele recebe a Mensagem de conclusão.",
        ],
      },
      {
        id: "respostas-rapidas",
        title: "Respostas rápidas",
        summary:
          "Mensagens prontas que você chama digitando / na caixa de mensagem.",
        keywords: "atalho mensagem pronta template barra",
        path: "/quick-messages",
        steps: [
          "Em Respostas Rápidas, clique em Adicionar e defina um atalho (ex.: pix) e a mensagem.",
          "Pode anexar um arquivo (ex.: tabela de preços em PDF).",
          "Na conversa, digite / e o começo do atalho (ex.: /pix) e escolha a resposta.",
        ],
      },
      {
        id: "kanban",
        title: "Kanban",
        summary:
          "Veja os atendimentos em colunas (por tag) e arraste para mudar de etapa.",
        keywords: "funil etapas colunas pipeline crm",
        path: "/kanban",
        steps: [
          "Crie tags marcadas como Kanban em Tags — cada uma vira uma coluna.",
          "Arraste os cartões entre colunas para mudar a etapa do cliente.",
        ],
      },
      {
        id: "tarefas",
        title: "Tarefas",
        summary: "Lista de afazeres pessoal do atendente.",
        keywords: "todo lembrete afazeres",
        path: "/todolist",
        steps: [
          "Digite sua anotação ou lembrete no campo superior e clique em Adicionar.",
          "Use o botão de edição para atualizar uma tarefa ou a lixeira para concluir/remover.",
          "As tarefas ficam salvas rapidamente para o seu dia a dia de atendimento.",
        ],
      },
      {
        id: "agendamentos",
        title: "Agendamentos de mensagens",
        summary: "Programe uma mensagem para ser enviada a um contato numa data e hora.",
        keywords: "agendar programar lembrete data hora",
        path: "/schedules",
        steps: [
          "Em Agendamentos, clique em Novo Agendamento.",
          "Escolha o contato, a conexão de envio, escreva a mensagem (pode usar variáveis) e escolha data e hora no calendário.",
          "A mensagem sai sozinha no horário marcado e o agendamento passa para o status Cumprido ✓ permanente.",
        ],
      },
      {
        id: "tags",
        title: "Tags (etiquetas)",
        summary: "Classifique contatos e conversas por cor e use nos filtros e no Kanban.",
        keywords: "etiqueta marcador cor classificar",
        path: "/tags",
        steps: [
          "Clique em Nova Tag, escolha um nome e uma cor de destaque.",
          "Marque a opção Kanban se quiser que essa tag também vire uma coluna no quadro Kanban.",
          "Aplique quantas tags quiser dentro do atendimento para filtrar clientes facilmente.",
        ],
      },
      {
        id: "chat-interno",
        title: "Chat interno",
        summary: "Conversa entre os membros da equipe, sem passar pelo WhatsApp.",
        keywords: "equipe interno mensagem colegas",
        path: "/chats",
        steps: [
          "Clique em Nova Conversa, dê um título para a sala e selecione os colegas participantes.",
          "Troque mensagens instantâneas com a equipe com aviso sonoro e contador de não lidas.",
        ],
      },
    ],
  },
  {
    id: "contatos",
    title: "Contatos",
    icon: "contacts",
    articles: [
      {
        id: "adicionar-contato",
        title: "Adicionar ou editar contato",
        summary:
          "Cadastre com DDI + DDD + número; o sistema confere se o número tem WhatsApp.",
        keywords: "cadastrar novo editar número verificar",
        path: "/contacts",
        steps: [
          "Em Contatos, clique em Adicionar contato.",
          "Informe o nome e o número com código do país e DDD, só números (ex.: 5549999999999).",
          "Ao salvar, o sistema verifica o número usando uma conexão WhatsApp (QR Code) ativa.",
          "Editar só o nome, e-mail ou campos extras não precisa de verificação.",
        ],
        tips: [
          "Erro \"Não foi possível verificar o contato\": confira se há uma conexão WhatsApp (QR Code) com status CONECTADO.",
          "Erro \"Número inválido\": o número não tem WhatsApp ou está sem DDI/DDD.",
          "\"Desabilitar chatbot\" faz esse contato não receber menus nem mensagens automáticas.",
        ],
      },
      {
        id: "importar-exportar-contatos",
        title: "Importar e exportar contatos",
        summary:
          "Importe da agenda do WhatsApp ou de uma planilha; exporte em CSV.",
        keywords: "importar planilha excel csv exportar agenda",
        path: "/contacts",
        steps: [
          "Importar Contatos: traz os contatos sincronizados do celular conectado por QR Code.",
          "Import. Excel: envie uma planilha com as colunas nome, numero e email (a primeira linha é o cabeçalho).",
          "Exportar Excel: baixa a lista atual em CSV (separado por ponto e vírgula).",
        ],
      },
    ],
  },
  {
    id: "mensagens-automaticas",
    title: "Mensagens automáticas",
    icon: "bot",
    articles: [
      {
        id: "saudacao",
        title: "Mensagem de boas-vindas (saudação)",
        summary:
          "Quando a saudação é enviada e por que às vezes ela não sai.",
        keywords: "boas vindas boas-vindas saudação greeting primeira mensagem não envia",
        path: "/connections",
        steps: [
          "Edite a conexão em Conexões e preencha Mensagem de saudação.",
          "Conexão SEM fila: a saudação é enviada na primeira mensagem do cliente.",
          "Conexão com 2 ou mais filas: a saudação vai junto do menu de opções ([1] Comercial, [2] Suporte...).",
          "Conexão com exatamente 1 fila: a saudação da FILA (Filas › editar › Mensagem de saudação) é enviada sempre que o cliente entra. A saudação da CONEXÃO só sai se Configurações › \"Enviar saudação quando houver somente 1 fila\" estiver Habilitado.",
          "Recomendado: com 1 fila, deixe a saudação só na fila e a da conexão vazia, para o cliente não receber duas mensagens.",
        ],
        tips: [
          "A saudação NÃO é enviada quando: o contato está com \"Desabilitar chatbot\"; a conversa já tem atendente; é um grupo; ou está fora do expediente (aí vai a mensagem de fora de expediente).",
          "Se a conversa já estava aberta (ticket não finalizado), o cliente não recebe saudação de novo. Finalize o ticket para testar outra vez.",
          "Use variáveis como {{firstName}} e {{ms}} para personalizar.",
        ],
      },
      {
        id: "conclusao",
        title: "Mensagem de conclusão",
        summary: "Enviada ao cliente quando o atendente finaliza o ticket.",
        keywords: "encerramento despedida finalizar conclusão",
        path: "/connections",
        steps: [
          "Vá em Administração › Conexões, edite a conexão e preencha o campo Mensagem de Conclusão.",
          "Use variáveis como {{firstName}} e {{protocol}} para enviar o número de protocolo ao encerrar.",
          "Sempre que o atendente clicar em Finalizar no ticket, essa mensagem será enviada automaticamente.",
        ],
      },
      {
        id: "fora-expediente",
        title: "Horário de expediente e mensagem de ausência",
        summary:
          "Defina os horários por empresa ou por fila e a mensagem enviada fora deles.",
        keywords: "horário expediente ausência fora feriado fim de semana",
        path: "/settings",
        steps: [
          "Em Configurações, escolha o Gerenciamento de expediente: Desabilitado, Empresa ou Fila.",
          "Empresa: horários valem para todos; a mensagem é a \"Mensagem de fora de expediente\" da conexão.",
          "Fila: cada fila tem seus horários e sua própria mensagem de fora de expediente.",
        ],
      },
      {
        id: "encerramento-automatico",
        title: "Encerramento automático por inatividade",
        summary:
          "Feche sozinho os atendimentos parados há X minutos e avise o cliente.",
        keywords: "encerrar automático inatividade expirar fechar sozinho tempo",
        path: "/connections",
        steps: [
          "Edite a conexão e preencha \"Encerrar chats abertos após x minutos\" (0 = desligado).",
          "Opcional: escreva a \"Mensagem de encerramento por inatividade\".",
          "O sistema confere periodicamente e finaliza os tickets em Atendendo cuja última mensagem foi do atendente e o cliente não respondeu nesse período.",
        ],
        tips: [
          "Se a última mensagem foi do cliente (ele está esperando resposta), o ticket NÃO é encerrado.",
          "Tickets em Aguardando e grupos não são encerrados automaticamente.",
        ],
      },
      {
        id: "chatbot-filas",
        title: "Menu de opções (chatbot de filas)",
        summary:
          "Cliente escolhe o setor digitando o número; filas podem ter sub-opções.",
        keywords: "menu opções chatbot fila setor url",
        path: "/queues",
        steps: [
          "Crie 2 ou mais filas e marque-as na conexão: o cliente recebe a saudação + lista numerada.",
          "Dentro de cada fila é possível cadastrar opções (sub-menus) com mensagens próprias.",
          "Opção inválida: o sistema avisa e repete o menu.",
        ],
      },
      {
        id: "grupos",
        title: "Grupos de WhatsApp",
        summary: "Como o sistema trata mensagens de grupos.",
        keywords: "grupo grupos group ignorar",
        path: "/settings",
        steps: [
          "Configurações › Ignorar mensagens de grupos: quando habilitado, mensagens de grupos não criam atendimento.",
          "Configurações › Operador visualiza grupos: define se atendentes (não admin) veem os grupos.",
          "Grupos nunca recebem saudação, menu de filas ou robô.",
        ],
      },
    ],
  },
  {
    id: "automacao-ia",
    title: "Automação e IA",
    icon: "ai",
    articles: [
      {
        id: "fluxos",
        title: "Fluxos (HactoFlow)",
        summary:
          "Monte conversas automáticas arrastando blocos: mensagem, pergunta, condição, transferência.",
        keywords: "fluxo flow builder robô automação blocos typebot",
        path: "/flows",
        steps: [
          "Em Fluxos, crie um fluxo e monte os blocos no editor visual.",
          "Vincule o fluxo a uma Fila: quando o cliente cair nela, o fluxo começa.",
          "Teste no Simulador antes de colocar em produção.",
        ],
      },
      {
        id: "simulador",
        title: "Simulador",
        summary: "Teste saudação, filas e fluxos sem usar um WhatsApp real.",
        keywords: "testar simular teste",
        path: "/simulador",
        steps: [
          "Abra o Simulador para conversar como se fosse um cliente entrando pelo WhatsApp.",
          "Valide menus de filas, horários de expediente e fluxos do HactoFlow antes de ativar para os clientes.",
        ],
      },
      {
        id: "ia-prompts",
        title: "IA (OpenAI / Gemini)",
        summary:
          "Crie um assistente com instruções (prompt) e ligue na fila ou na conexão.",
        keywords: "ia inteligência artificial gpt gemini openai prompt robô assistente",
        path: "/prompts",
        steps: [
          "Em IA, cadastre um prompt: provedor, chave da API, modelo e as instruções do assistente.",
          "Vincule o prompt a uma Fila (ou à conexão): o assistente responde enquanto ninguém assumir.",
          "Para o humano assumir, basta aceitar o ticket.",
        ],
      },
      {
        id: "integracoes",
        title: "Integrações (Typebot, n8n, webhook)",
        summary: "Conecte robôs e automações externas às filas.",
        keywords: "typebot n8n webhook dialogflow integração",
        path: "/queue-integration",
        steps: [
          "Em Integrações, clique em Adicionar projeto e escolha o tipo (Typebot, n8n, Dialogflow ou Webhook).",
          "Informe a URL e credenciais do fluxo externo e salve.",
          "Vincule a integração criada dentro da Fila ou Conexão desejada.",
        ],
      },
    ],
  },
  {
    id: "campanhas",
    title: "Campanhas",
    icon: "campaign",
    articles: [
      {
        id: "campanhas",
        title: "Enviar campanha (disparo em massa)",
        summary:
          "Crie listas de contatos, escreva até 5 variações de mensagem e agende o envio.",
        keywords: "disparo massa campanha lista envio marketing",
        path: "/campaigns",
        steps: [
          "Em Listas de Contatos, crie uma lista e adicione contatos (manual ou planilha).",
          "Em Campanhas › Listagem, crie a campanha: escolha lista, conexão, mensagens e data.",
          "Use variações de mensagem e intervalos maiores (Campanhas › Configurações) para reduzir o risco de bloqueio.",
          "Acompanhe entregas e respostas no relatório da campanha.",
        ],
        tips: [
          "Evite disparar para números que nunca falaram com você: o WhatsApp pode bloquear o número.",
        ],
      },
    ],
  },
  {
    id: "administracao",
    title: "Administração",
    icon: "admin",
    articles: [
      {
        id: "conexoes",
        title: "Conexões (WhatsApp)",
        summary:
          "Conecte por QR Code (WhatsApp Web) ou pela API oficial da Meta.",
        keywords: "conexão qr code whatsapp conectar desconectado meta api oficial",
        path: "/connections",
        steps: [
          "Clique em Adicionar WhatsApp, dê um nome e escolha o canal.",
          "QR Code: clique em QR CODE e leia com o WhatsApp do celular (Aparelhos conectados).",
          "API oficial: preencha Phone Number ID, WABA ID e Token da Meta (veja o Guia de conexão).",
          "Marque \"Padrão\" na conexão principal da empresa.",
        ],
        tips: [
          "Status DESCONECTADO ou QR expirado: clique em Tentar novamente / Novo QR.",
          "A conexão padrão é usada para verificar contatos e enviar quando o ticket não tem conexão.",
        ],
      },
      {
        id: "filas",
        title: "Filas & Chatbot",
        summary: "Setores de atendimento, com cor, saudação, horários e opções.",
        keywords: "fila setor departamento",
        path: "/queues",
        steps: [
          "Clique em Adicionar Fila e defina nome (ex.: Financeiro), cor de identificação e mensagem de saudação do setor.",
          "Adicione opções de autoatendimento (chatbot) caso queira submenus dentro do setor.",
          "Não esqueça de vincular a fila criada em Administração › Conexões e nos Usuários que atendem nela.",
        ],
      },
      {
        id: "usuarios",
        title: "Usuários",
        summary: "Crie atendentes e escolha o perfil: Admin, Supervisor ou User.",
        keywords: "usuário atendente operador senha perfil supervisor permissão",
        path: "/users",
        steps: [
          "User (atendente): atende o que é dele e o que está aguardando nas filas dele.",
          "Supervisor: além disso, vê os atendimentos de TODOS os colegas das filas dele (em andamento, finalizados e grupos), espia conversas, filtra por atendente, acessa Relatórios e edita tags.",
          "Admin: tudo da empresa — todas as filas, conexões, usuários, configurações e financeiro.",
        ],
        tips: [
          "Colega faltou com atendimentos abertos? O supervisor abre a conversa (aba Atendendo, com \"ver todos\" ligado) e usa Transferir para passar a outro atendente.",
          "O supervisor só enxerga as filas marcadas no cadastro dele. Coloque-o em todas as filas que ele deve acompanhar.",
        ],
      },
      {
        id: "configuracoes",
        title: "Configurações gerais",
        summary:
          "Avaliações, expediente, grupos, chamadas, saudação com 1 fila, transferência.",
        keywords: "configuração opções avaliação chamadas ligação",
        path: "/settings",
        steps: [
          "Avaliações: liga a pesquisa de satisfação ao finalizar — ela sai só nas conexões que têm a \"Mensagem de avaliação\" preenchida.",
          "Aceitar chamada: define se o sistema recusa ligações de voz com aviso.",
          "Enviar saudação ao aceitar o ticket: manda a saudação do atendente quando ele aceita.",
          "Enviar mensagem de transferência: avisa o cliente quando muda de fila/atendente.",
        ],
      },
      {
        id: "dashboard-relatorios",
        title: "Dashboard e Relatórios",
        summary: "Indicadores de atendimento, tempo de espera e produtividade.",
        keywords: "relatório indicadores métricas gráfico dashboard",
        path: "/relatorios",
        steps: [
          "No Dashboard, acompanhe em tempo real atendimentos em andamento, aguardando, finalizados e tempo médio por atendente.",
          "Em Relatórios, filtre conversas por período, fila, atendente ou contato para auditar o histórico.",
        ],
      },
      {
        id: "api-mensagens",
        title: "API de mensagens",
        summary: "Envie mensagens por outros sistemas usando o token da conexão.",
        keywords: "api token integração externa enviar",
        path: "/messages-api",
        steps: [
          "Cadastre um Token dentro da sua conexão em Administração › Conexões.",
          "Na tela de API, consulte os endpoints para envio de texto e mídia e use o formulário de teste ao lado para disparar na hora.",
        ],
      },
      {
        id: "financeiro",
        title: "Financeiro",
        summary: "Faturas e situação da assinatura da empresa.",
        keywords: "fatura pagamento assinatura plano",
        path: "/financeiro",
        steps: [
          "Consulte o histórico de faturas, data de vencimento e status (Em Aberto ou Pago).",
          "Clique em Pagar nas faturas em aberto para gerar o QR Code PIX ou boleto de renovação.",
        ],
      },
    ],
  },
];

export default categories;
