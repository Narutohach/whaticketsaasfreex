import { proto, WASocket } from "@whiskeysockets/baileys";
import {
  ChannelProvider,
  ChannelStatus,
  SendMediaInput,
  SendTemplateInput,
  SendTextInput,
  SentMessage
} from "./ChannelProvider";
import { getWbot } from "../../libs/wbot";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";

export class BaileysChannelProvider implements ChannelProvider {
  private whatsappId: number;

  constructor(whatsappId: number) {
    this.whatsappId = whatsappId;
  }

  /**
   * Envio simplificado, usado hoje só por quem chama o ChannelProvider
   * genericamente (ex.: checagem de status/testes). O fluxo real de resposta
   * de ticket (SendWhatsAppMessage/SendWhatsAppMedia) mantém a lógica própria
   * do Baileys — jid de grupo/lid, citação de mensagem, encaminhamento — que
   * não cabe na interface genérica de ChannelProvider sem perder informação.
   */
  async sendText(input: SendTextInput): Promise<SentMessage> {
    const wbot = getWbot(this.whatsappId);
    const jid = `${input.to.replace(/\D/g, "")}@s.whatsapp.net`;

    const sent = await wbot.sendMessage(jid, {
      text: input.body
    });

    return {
      id: sent.key.id || "",
      status: "SENT",
      timestamp: Date.now(),
      channelMessageId: sent.key.id
    };
  }

  async sendMedia(input: SendMediaInput): Promise<SentMessage> {
    const wbot = getWbot(this.whatsappId);
    const jid = `${input.to.replace(/\D/g, "")}@s.whatsapp.net`;

    // input.mediaType antes só distinguia "image"/tudo-mais-vira-"document" —
    // isso mandava áudio e vídeo pro WhatsApp como arquivo baixável em vez de
    // tocar inline. Envio de mídia usando o socket Baileys diretamente.
    const kind = input.mediaType.startsWith("image")
      ? "image"
      : input.mediaType.startsWith("video")
      ? "video"
      : input.mediaType.startsWith("audio")
      ? "audio"
      : "document";

    const content: Record<string, any> = {
      [kind]: { url: input.mediaPath }
    };
    if (kind === "audio") {
      // input.mediaType aqui é só o discriminador genérico ("audio"), não um
      // mimetype de verdade — usar como está produziria "audio" em vez de
      // "audio/mpeg", quebrando a detecção de extensão no download da mídia.
      content.mimetype = "audio/mpeg";
    } else {
      content.caption = input.caption;
      content.fileName = input.filename;
    }

    const sent = await wbot.sendMessage(jid, content as any);

    return {
      id: sent?.key?.id || "",
      status: "SENT",
      timestamp: Date.now(),
      channelMessageId: sent?.key?.id
    };
  }

  async sendTemplate(input: SendTemplateInput): Promise<SentMessage> {
    // Baileys doesn't have native official templates, fall back to plain text
    return this.sendText({
      to: input.to,
      body: `Template: ${input.templateName}`
    });
  }

  /**
   * `messageId` é o id da própria mensagem (Message.id é o wamid, não um
   * autoincrement — ver models/Message.ts), então dá pra recarregar a
   * mensagem local e montar o `lastMessages` que o Baileys espera para o
   * `chatModify`. Antes este método não fazia nada.
   */
  /**
   * Confirmação de leitura quando o atendente lê a conversa no painel.
   *
   * `readMessages` envia o recibo de leitura de cada mensagem: o cliente vê os
   * tiques azuis e o WhatsApp repassa a leitura aos outros aparelhos da conta
   * (o celular da empresa para de mostrar a conversa como não lida). Antes só
   * havia `chatModify({ markRead })`, que apenas sincroniza o estado da
   * conversa entre aparelhos, depende das chaves de app-state ("App state key
   * not present") e montava o jid pelo número — inválido para contato @lid.
   */
  async markAsRead(messageId: string): Promise<void> {
    const message = await Message.findByPk(messageId, {
      include: [{ model: Ticket, as: "ticket", include: ["contact"] }]
    });

    if (!message?.dataJson || !message.ticket) {
      return;
    }

    const lastMessage: proto.IWebMessageInfo = JSON.parse(message.dataJson);
    if (!lastMessage.key || lastMessage.key.fromMe) {
      return;
    }

    const wbot = getWbot(this.whatsappId) as WASocket;

    // Todas as recebidas ainda não lidas do atendimento (não só a última).
    const unread = await Message.findAll({
      where: { ticketId: message.ticketId, fromMe: false, read: false },
      attributes: ["id", "dataJson"],
      order: [["createdAt", "DESC"]],
      limit: 100
    });

    const keys = new Map<string, proto.IMessageKey>();
    [message, ...unread].forEach(m => {
      try {
        const key = JSON.parse(m.dataJson || "null")?.key;
        if (key?.id && key.remoteJid && !key.fromMe) keys.set(key.id, key);
      } catch {
        // dataJson inválido: ignora esta mensagem
      }
    });

    if (keys.size) {
      await wbot.readMessages(Array.from(keys.values()));
    }

    // Complemento opcional: marca a conversa como lida na lista de conversas
    // dos aparelhos. Falha sem app-state key — não pode derrubar o recibo.
    const jid =
      lastMessage.key.remoteJid ||
      (message.ticket.contact
        ? `${message.ticket.contact.number}@${message.ticket.isGroup ? "g.us" : "s.whatsapp.net"}`
        : null);
    if (jid) {
      try {
        await wbot.chatModify({ markRead: true, lastMessages: [lastMessage] }, jid);
      } catch {
        // sem chaves de app-state: o recibo acima já foi enviado
      }
    }
  }


  async getStatus(): Promise<ChannelStatus> {
    try {
      const wbot = getWbot(this.whatsappId);
      if (wbot && wbot.user) {
        return "CONNECTED";
      }
      return "DISCONNECTED";
    } catch (err) {
      return "DISCONNECTED";
    }
  }
}
