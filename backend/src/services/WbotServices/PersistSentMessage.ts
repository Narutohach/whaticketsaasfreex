import * as Sentry from "@sentry/node";
import Ticket from "../../models/Ticket";
import { logger } from "../../utils/logger";

/**
 * Grava no banco a mensagem que o painel acabou de enviar pelo Baileys.
 *
 * Antes isso dependia só do eco (`messages.upsert` com fromMe) que o Baileys
 * emite depois do envio. Esse eco passa pela fila interna do Baileys e, em
 * produção, ficava preso (atrás de mensagens que não descriptografam, ou no
 * buffer de eventos): a mensagem chegava no celular do cliente mas não
 * aparecia no chat do atendente.
 *
 * A gravação é idempotente (CreateMessageService faz upsert pelo id), e o
 * listener ignora o eco quando a mensagem já existe — então não duplica.
 * A ponte da Cloud API (socket `type: "meta"`) continua gravando pelo eco dela.
 */
const PersistSentMessage = async (
  wbot: any,
  sentMessage: any,
  ticket: Ticket,
  isMedia: boolean
): Promise<void> => {
  if (!sentMessage?.key?.id || wbot?.type === "meta") return;

  try {
    // Import tardio: o listener importa SendWhatsAppMessage (ciclo).
    const listener = await import("./wbotMessageListener");
    if (isMedia) {
      await listener.verifyMediaMessage(sentMessage, ticket, ticket.contact);
    } else {
      await listener.verifyMessage(sentMessage, ticket, ticket.contact);
    }
  } catch (err: any) {
    // A mensagem já foi entregue; se gravar falhar, o eco ainda pode gravar.
    Sentry.captureException(err);
    logger.warn(
      `Mensagem enviada no ticket ${ticket.id} não pôde ser gravada na hora: ${err?.message || err}`
    );
  }
};

export default PersistSentMessage;
