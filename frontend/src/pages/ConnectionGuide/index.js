import React, { useState } from "react";
import { useHistory } from "react-router-dom";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import QrCode2Icon from "@mui/icons-material/QrCode2";
import FacebookIcon from "@mui/icons-material/Facebook";
import BuildOutlinedIcon from "@mui/icons-material/BuildOutlined";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import CompareArrowsIcon from "@mui/icons-material/CompareArrows";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";

/**
 * Guia de conexão: passo a passo de cada forma de ligar um número ao
 * HactoWhats (QR Code, Conectar com Facebook e app próprio na Meta), boas
 * práticas contra bloqueio e erros comuns. Texto pensado para o cliente final.
 */

const BACKEND_URL = import.meta.env.REACT_APP_BACKEND_URL || "https://sua-api.com";
const WEBHOOK_URL = `${BACKEND_URL}/webhooks/meta/whatsapp`;

const Steps = ({ items }) => (
  <ol style={{ margin: "4px 0 0", paddingLeft: 22, lineHeight: 1.7 }}>
    {items.map((item, index) => (
      <li key={index} style={{ marginBottom: 6 }}>
        {item}
      </li>
    ))}
  </ol>
);

const Code = ({ children }) => (
  <code
    style={{
      userSelect: "all",
      padding: "1px 6px",
      borderRadius: 4,
      background: "rgba(127,127,127,0.15)",
      fontSize: "0.92em",
      wordBreak: "break-all"
    }}
  >
    {children}
  </code>
);

const Section = ({ id, icon, title, chip, expanded, onToggle, children }) => (
  <Accordion expanded={expanded === id} onChange={() => onToggle(id)} disableGutters style={{ marginBottom: 8 }}>
    <AccordionSummary expandIcon={<ExpandMoreIcon />}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {icon}
        <Typography variant="subtitle1" style={{ fontWeight: 700 }}>
          {title}
        </Typography>
        {chip && <Chip size="small" label={chip.label} color={chip.color} variant="outlined" />}
      </div>
    </AccordionSummary>
    <AccordionDetails>
      <Typography component="div" variant="body2" style={{ lineHeight: 1.7 }}>
        {children}
      </Typography>
    </AccordionDetails>
  </Accordion>
);

const ConnectionGuide = () => {
  const history = useHistory();
  const [expanded, setExpanded] = useState("choose");
  const toggle = (id) => setExpanded((current) => (current === id ? false : id));

  return (
    <MainContainer>
      <MainHeader>
        <Title>Guia de conexão do WhatsApp</Title>
        <Button variant="contained" color="primary" onClick={() => history.push("/connections")} style={{ textTransform: "none" }}>
          Ir para Conexões
        </Button>
      </MainHeader>

      <Paper variant="outlined" style={{ padding: 16, overflowY: "auto", flex: 1 }}>
        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
          Existem três formas de ligar um número ao HactoWhats. Veja qual combina com você e siga o passo a passo.
        </Typography>

        <Section
          id="choose"
          expanded={expanded}
          onToggle={toggle}
          icon={<CompareArrowsIcon color="primary" />}
          title="Qual forma escolher?"
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell />
                <TableCell><strong>QR Code (WhatsApp Web)</strong></TableCell>
                <TableCell><strong>Conectar com Facebook</strong></TableCell>
                <TableCell><strong>App próprio na Meta</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell>Tipo</TableCell>
                <TableCell>Não oficial</TableCell>
                <TableCell>API oficial da Meta</TableCell>
                <TableCell>API oficial da Meta</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Celular continua funcionando?</TableCell>
                <TableCell>Sim</TableCell>
                <TableCell>Sim, se o número usa o app WhatsApp Business (coexistência)</TableCell>
                <TableCell>Não — o número passa a funcionar só aqui</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Dificuldade</TableCell>
                <TableCell>Muito fácil</TableCell>
                <TableCell>Fácil (login no Facebook + QR Code)</TableCell>
                <TableCell>Técnica (painel de desenvolvedor da Meta)</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Risco de bloqueio</TableCell>
                <TableCell>Existe — siga as boas práticas</TableCell>
                <TableCell>Baixo (depende da qualidade das mensagens)</TableCell>
                <TableCell>Baixo (depende da qualidade das mensagens)</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Ideal para</TableCell>
                <TableCell>Atendimento do dia a dia</TableCell>
                <TableCell>Quem quer API oficial sem largar o celular</TableCell>
                <TableCell>Número dedicado ao atendimento ou empresa com time técnico</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Section>

        <Section
          id="qr"
          expanded={expanded}
          onToggle={toggle}
          icon={<QrCode2Icon color="primary" />}
          title="1. QR Code (WhatsApp Web)"
          chip={{ label: "mais simples", color: "success" }}
        >
          <Steps
            items={[
              <>Em <strong>Conexões</strong>, clique em <strong>Adicionar WhatsApp</strong>, dê um nome e escolha o canal <strong>WhatsApp Web (Baileys / QR Code)</strong>. Salve.</>,
              <>Na lista de conexões, clique em <strong>QR Code</strong> na linha da conexão.</>,
              <>No celular, abra o WhatsApp → <strong>Dispositivos conectados</strong> → <strong>Conectar um aparelho</strong> e escaneie o código.</>,
              <>Pronto: o status muda para <strong>Conectado</strong> e o celular continua funcionando normalmente.</>
            ]}
          />
          <Alert severity="warning" style={{ marginTop: 12 }}>
            É uma integração não oficial. O WhatsApp pode bloquear números com comportamento de robô. Veja a seção
            <strong> Campanhas sem bloqueio</strong> antes de fazer disparos.
          </Alert>
        </Section>

        <Section
          id="facebook"
          expanded={expanded}
          onToggle={toggle}
          icon={<FacebookIcon style={{ color: "#1877F2" }} />}
          title="2. Conectar com Facebook (API oficial)"
          chip={{ label: "recomendado", color: "primary" }}
        >
          <Typography variant="body2" style={{ marginBottom: 8 }}>
            Você conecta o número pela janela oficial da Meta, sem mexer em painel de desenvolvedor. Se o número já usa o
            <strong> app WhatsApp Business</strong>, ele entra em <strong>coexistência</strong>: você continua usando o app no
            celular e as conversas aparecem também aqui.
          </Typography>
          <Steps
            items={[
              <>Em <strong>Conexões</strong>, clique em <strong>Conectar com Facebook</strong> (libere pop-ups do navegador se ele bloquear).</>,
              <>Entre com o seu Facebook. Se aparecer <em>“Você vinculou Hacto Desk anteriormente…”</em>, clique em <strong>Editar configurações</strong> — e <strong>não</strong> em “Continuar”, que pula as telas do WhatsApp.</>,
              <>Escolha ou crie o <strong>portfólio da sua empresa</strong> (os dados já vêm preenchidos; confira e avance).</>,
              <>Na tela do número, escolha <strong>conectar o número que já usa no app WhatsApp Business</strong> e informe o número.</>,
              <>A Meta mostra um <strong>QR Code</strong>: abra o <strong>WhatsApp Business</strong> no celular desse número e escaneie. Aceite <strong>compartilhar o histórico</strong> para trazer as conversas dos últimos meses.</>,
              <>Clique em <strong>Concluir</strong>. A conexão aparece em Conexões como <strong>Conectado</strong>.</>
            ]}
          />
          <Alert severity="info" style={{ marginTop: 12 }}>
            <div>• Contatos e histórico só podem ser importados <strong>uma vez, até 24h</strong> depois de conectar.</div>
            <div>• Mensagens que você mandar pelo celular também aparecem no ticket. Grupos, listas de transmissão e mensagens temporárias não são sincronizados.</div>
            <div>• O acesso vale por <strong>60 dias</strong>; para renovar, clique de novo em Conectar com Facebook (a conexão é atualizada, nada se perde).</div>
            <div>• Número sem o app (chip novo): na tela do número escolha cadastrar um novo e confirme pelo código SMS — ele passa a funcionar só aqui.</div>
          </Alert>
        </Section>

        <Section
          id="ownapp"
          expanded={expanded}
          onToggle={toggle}
          icon={<BuildOutlinedIcon color="action" />}
          title="3. App próprio na Meta (avançado)"
          chip={{ label: "técnico", color: "default" }}
        >
          <Typography variant="body2" style={{ marginBottom: 8 }}>
            Para empresas que preferem ter o próprio app na Meta. O número sai do app do celular e funciona só pela API.
            Se preferir, adicione a equipe que administra o HactoWhats como administradora do seu portfólio e ela faz isso por você.
          </Typography>
          <Typography variant="subtitle2" style={{ marginTop: 8 }}>Na Meta</Typography>
          <Steps
            items={[
              <>Em <Code>business.facebook.com</Code>, crie (ou use) o <strong>portfólio empresarial</strong> da sua empresa.</>,
              <>Em <Code>developers.facebook.com</Code> → <strong>Meus apps → Criar app</strong>, escolha o caso de uso <strong>Conectar-se com clientes pelo WhatsApp</strong> e o seu portfólio.</>,
              <>Em <strong>Casos de uso → WhatsApp → Etapa 2. Configuração da produção</strong>, adicione e verifique o seu número (código por SMS). O número não pode estar ativo no app WhatsApp.</>,
              <>Anote o <strong>Phone Number ID</strong> e o <strong>WABA ID</strong> (Identificação da conta do WhatsApp Business), que aparecem na Etapa 1.</>,
              <>Token permanente: em <strong>Configurações do negócio → Usuários do sistema</strong>, crie um usuário (Admin), atribua a ele o seu app e a sua conta do WhatsApp com <strong>controle total</strong> e clique em <strong>Gerar token</strong> com as permissões <Code>whatsapp_business_messaging</Code> e <Code>whatsapp_business_management</Code>, validade <strong>Nunca</strong>.</>,
              <>Copie a <strong>Chave Secreta do Aplicativo</strong> (App Secret) em <strong>Configurações do app → Básico → Mostrar</strong>.</>
            ]}
          />
          <Typography variant="subtitle2" style={{ marginTop: 12 }}>No HactoWhats</Typography>
          <Steps
            items={[
              <>Em <strong>Conexões → Adicionar WhatsApp</strong>, escolha <strong>WhatsApp Cloud API (Meta Oficial)</strong> e preencha Phone Number ID, WABA ID, o <strong>token permanente</strong> e o <strong>App Secret</strong>. Salve.</>,
              <>Abra a conexão de novo: ela mostra a <strong>URL de callback</strong> e o <strong>Verificar token</strong> desta conexão.</>
            ]}
          />
          <Typography variant="subtitle2" style={{ marginTop: 12 }}>De volta à Meta</Typography>
          <Steps
            items={[
              <>Em <strong>Etapa 2 → Configurar webhooks</strong>, cole a URL de callback <Code>{WEBHOOK_URL}</Code> e o <strong>Verificar token</strong> da conexão. Clique em <strong>Verificar e salvar</strong>.</>,
              <>Na lista de campos do webhook, <strong>assine</strong> <Code>messages</Code>.</>,
              <>Em <strong>Configurações do app → Básico</strong>, preencha a URL da política de privacidade e publique o app em <strong>Publicar</strong> — sem publicar, a Meta não entrega mensagens reais.</>,
              <>Para enviar mensagens iniciadas pela empresa (templates/campanhas), cadastre uma <strong>forma de pagamento</strong> na conta do WhatsApp.</>
            ]}
          />
          <Alert severity="info" style={{ marginTop: 12 }}>
            Ao salvar, o HactoWhats inscreve o app na sua conta do WhatsApp automaticamente. Para testar, mande uma mensagem
            de outro celular para o número: ela deve virar um ticket em <strong>Atendimentos</strong>.
          </Alert>
        </Section>

        <Section
          id="campaigns"
          expanded={expanded}
          onToggle={toggle}
          icon={<CampaignOutlinedIcon color="primary" />}
          title="Campanhas sem bloqueio"
        >
          <Typography variant="body2">
            O que mais derruba número é <strong>comportamento</strong>: ritmo de robô, volume alto e mensagens para quem não
            conhece você (gera denúncia). Boas práticas:
          </Typography>
          <Steps
            items={[
              <>Envie para quem <strong>já conversou</strong> com você ou pediu para receber. O formulário da campanha mostra quantos contatos da lista nunca mandaram mensagem.</>,
              <>Varie o texto: escreva opções entre chaves, por exemplo <Code>{"{Olá|Oi|Bom dia} {nome}, {tudo bem?|como vai?}"}</Code> — cada contato recebe uma combinação diferente. Use também as 5 mensagens alternativas da campanha.</>,
              <>Personalize com <Code>{"{nome}"}</Code> e evite o mesmo link para todo mundo logo na primeira mensagem.</>,
              <>Número novo começa devagar: o HactoWhats aplica um aquecimento automático nos primeiros dias.</>,
              <>No QR Code (WhatsApp Web) o sistema força intervalo mínimo de 15s com variação aleatória e no máximo 250 mensagens por dia por número (o restante continua no dia seguinte). Para volume maior, use a API oficial.</>
            ]}
          />
        </Section>

        <Section
          id="problems"
          expanded={expanded}
          onToggle={toggle}
          icon={<ReportProblemOutlinedIcon color="warning" />}
          title="Problemas comuns"
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell><strong>O que aparece</strong></TableCell>
                <TableCell><strong>O que fazer</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell>ERR_META_EMBEDDED_SIGNUP_NO_WABA</TableCell>
                <TableCell>A janela da Meta pulou as telas do WhatsApp. Refaça e clique em <strong>Editar configurações</strong> em vez de “Continuar”.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Mensagem com ícone vermelho “Não entregue”</TableCell>
                <TableCell>Passe o mouse no ícone para ver o motivo que a Meta informou.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>“A janela de 24h expirou”</TableCell>
                <TableCell>Na API oficial, depois de 24h sem o cliente escrever só é possível enviar um <strong>template aprovado</strong> (botão Enviar template no ticket).</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Conexão “Desconectado” na API oficial</TableCell>
                <TableCell>O token venceu ou foi revogado. Gere um novo (ou refaça o Conectar com Facebook) e atualize a conexão.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Mensagens recebidas não aparecem (app próprio)</TableCell>
                <TableCell>Confira se o webhook está verificado, se o campo <Code>messages</Code> está assinado, se o app está <strong>publicado</strong> e se o App Secret da conexão está correto.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>QR Code não conecta / cai sempre</TableCell>
                <TableCell>Remova o aparelho em “Dispositivos conectados” no celular, clique em <strong>Novo QR Code</strong> e escaneie de novo com a internet do celular estável.</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Section>
      </Paper>
    </MainContainer>
  );
};

export default ConnectionGuide;
