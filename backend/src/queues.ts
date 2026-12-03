import * as Sentry from "@sentry/node";
import BullQueue from "bull";
import { addSeconds, differenceInSeconds } from "date-fns";
import { isArray, isEmpty, isNil } from "lodash";
import moment from "moment";
import path from "path";
import { Op, QueryTypes } from "sequelize";
import sequelize from "./database";
import {
  createEmptyCampaignStats,
  recordAttempt,
  shouldCircuitBreak
} from "./helpers/CampaignCircuitBreaker";
import {
  getDayOffsetForContact,
  secondsUntilNextMidnight
} from "./helpers/CampaignDailyLimit";
import { applyJitter, getBaseIntervalSeconds } from "./helpers/CampaignInterval";
import { applyCampaignSafety } from "./helpers/CampaignSafety";
import { resolveSpintax } from "./helpers/Spintax";
import {
  getConnectionAgeDays,
  getEffectiveDailyLimit
} from "./helpers/CampaignWarmup";
import GetWhatsappWbot from "./helpers/GetWhatsappWbot";
import formatBody from "./helpers/Mustache";
import { MessageData, SendMessage } from "./helpers/SendMessage";
import { getIO } from "./libs/socket";
import { getWbot } from "./libs/wbot";
import Campaign from "./models/Campaign";
import CampaignSetting from "./models/CampaignSetting";
import CampaignShipping from "./models/CampaignShipping";
import Company from "./models/Company";
import Contact from "./models/Contact";
import Ticket from "./models/Ticket";
import ContactList from "./models/ContactList";
import ContactListItem from "./models/ContactListItem";
import Plan from "./models/Plan";
import Schedule from "./models/Schedule";
import User from "./models/User";
import Whatsapp from "./models/Whatsapp";
import ShowFileService from "./services/FileServices/ShowService";
import { getMessageOptions } from "./services/WbotServices/SendWhatsAppMedia";
import { contactJid } from "./helpers/ContactJid";
import { resolveScheduleWhatsapp } from "./services/ScheduleServices/ResolveScheduleWhatsapp";
import { ClosedAllOpenTickets } from "./services/WbotServices/wbotClosedTickets";
import { logger } from "./utils/logger";
import { isMetaProvider } from "./services/Channels/MetaSocketAdapter";
import {
  buildCampaignTemplateContent,
  decodeShippingTemplateParams,
  encodeShippingTemplateParams,
  parseTemplateVariables
} from "./services/CampaignService/MetaCampaignTemplate";


const nodemailer = require('nodemailer');
const CronJob = require('cron').CronJob;

const connection = process.env.REDIS_URI || "";
const limiterMax = process.env.REDIS_OPT_LIMITER_MAX || 1;
const limiterDuration = process.env.REDIS_OPT_LIMITER_DURATION || 3000;

interface ProcessCampaignData {
  id: number;
  delay: number;
}

interface PrepareContactData {
  contactId: number;
  campaignId: number;
  delay: number;
  variables: any[];
}

interface DispatchCampaignData {
  campaignId: number;
  campaignShippingId: number;
  contactListItemId: number;
}

export const userMonitor = new BullQueue("UserMonitor", connection);

export const queueMonitor = new BullQueue("QueueMonitor", connection);

export const messageQueue = new BullQueue("MessageQueue", connection, {
  limiter: {
    max: limiterMax as number,
    duration: limiterDuration as number
  }
});

export const scheduleMonitor = new BullQueue("ScheduleMonitor", connection);
export const sendScheduledMessages = new BullQueue(
  "SendSacheduledMessages",
  connection
);

export const campaignQueue = new BullQueue("CampaignQueue", connection);

async function handleSendMessage(job) {
  try {
    const { data } = job;

    const whatsapp = await Whatsapp.findByPk(data.whatsappId);

    if (whatsapp == null) {
      throw Error("Whatsapp não identificado");
    }

    const messageData: MessageData = data.data;

    await SendMessage(whatsapp, messageData);
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("MessageQueue -> SendMessage: error", e.message);
    throw e;
  }
}

{/*async function handleVerifyQueue(job) {
  logger.info("Buscando atendimentos perdidos nas filas");
  try {
    const companies = await Company.findAll({
      attributes: ['id', 'name'],
      where: {
        status: true,
        dueDate: {
          [Op.gt]: Sequelize.literal('CURRENT_DATE')
        }
      },
      include: [
        {
          model: Whatsapp, attributes: ["id", "name", "status", "timeSendQueue", "sendIdQueue"], where: {
            timeSendQueue: {
              [Op.gt]: 0
            }
          }
        },
      ]
    }); */}

{/*    companies.map(async c => {
      c.whatsapps.map(async w => {

        if (w.status === "CONNECTED") {

          var companyId = c.id;

          const moveQueue = w.timeSendQueue ? w.timeSendQueue : 0;
          const moveQueueId = w.sendIdQueue;
          const moveQueueTime = moveQueue;
          const idQueue = moveQueueId;
          const timeQueue = moveQueueTime;

          if (moveQueue > 0) {

            if (!isNaN(idQueue) && Number.isInteger(idQueue) && !isNaN(timeQueue) && Number.isInteger(timeQueue)) {

              const tempoPassado = moment().subtract(timeQueue, "minutes").utc().format();
              // const tempoAgora = moment().utc().format();

              const { count, rows: tickets } = await Ticket.findAndCountAll({
                where: {
                  status: "pending",
                  queueId: null,
                  companyId: companyId,
                  whatsappId: w.id,
                  updatedAt: {
                    [Op.lt]: tempoPassado
                  }
                },
                include: [
                  {
                    model: Contact,
                    as: "contact",
                    attributes: ["id", "name", "number", "email", "profilePicUrl", "isLid", "lid"],
                    include: ["extraInfo"]
                  }
                ]
              });

              if (count > 0) {
                tickets.map(async ticket => {
                  await ticket.update({
                    queueId: idQueue
                  });

                  await ticket.reload();

                  const io = getIO();
                  io.to(ticket.status)
                    .to("notification")
                    .to(ticket.id.toString())
                    .emit(`company-${companyId}-ticket`, {
                      action: "update",
                      ticket,
                      ticketId: ticket.id
                    });

                  // io.to("pending").emit(`company-${companyId}-ticket`, {
                  //   action: "update",
                  //   ticket,
                  // });

                  logger.info(`Atendimento Perdido: ${ticket.id} - Empresa: ${companyId}`);
                });
              } else {
                logger.info(`Nenhum atendimento perdido encontrado - Empresa: ${companyId}`);
              }
            } else {
              logger.info(`Condição não respeitada - Empresa: ${companyId}`);
            }
          }
        }
      });
    });
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SearchForQueue -> VerifyQueue: error", e.message);
    throw e;
  }
}; */}

async function handleCloseTicketsAutomatic() {
  const job = new CronJob('*/1 * * * *', async () => {
    const companies = await Company.findAll();
    companies.map(async c => {

      try {
        const companyId = c.id;
        await ClosedAllOpenTickets(companyId);
      } catch (e: any) {
        Sentry.captureException(e);
        logger.error("ClosedAllOpenTickets -> Verify: error", e.message);
        throw e;
      }

    });
  });
  job.start()
}

let isVerifyingSchedules = false;

async function handleVerifySchedules(job?: any) {
  if (isVerifyingSchedules) return;
  isVerifyingSchedules = true;
  try {
    const now = new Date();
    const stuckThreshold = moment().subtract(2, "minutes").toDate();

    const { count, rows: schedules } = await Schedule.findAndCountAll({
      where: {
        sentAt: null,
        [Op.or]: [
          {
            status: "PENDENTE",
            sendAt: {
              [Op.lte]: now
            }
          },
          {
            status: "AGENDADA",
            sendAt: {
              [Op.lte]: stuckThreshold
            }
          }
        ]
      },
      include: [
        { model: Contact, as: "contact" },
        { model: User, as: "user", attributes: ["id", "name"] }
      ]
    });

    if (count > 0) {
      for (const schedule of schedules) {
        await schedule.update({
          status: "AGENDADA"
        });
        logger.info(`Disparo agendado iniciado para: ${schedule.contact?.name}`);
        await handleSendScheduledMessage({ data: { schedule } });
      }
    }
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SendScheduledMessage -> Verify: error", e.message);
  } finally {
    isVerifyingSchedules = false;
  }
}

async function handleSendScheduledMessage(job: any) {
  const {
    data: { schedule }
  } = job;
  let scheduleRecord: Schedule | null = null;

  try {
    scheduleRecord = await Schedule.findByPk(schedule.id, {
      include: [
        { model: Contact, as: "contact" },
        { model: User, as: "user", attributes: ["id", "name"] }
      ]
    });
  } catch (e) {
    Sentry.captureException(e);
    logger.info(`Erro ao tentar consultar agendamento: ${schedule.id}`);
  }

  if (!scheduleRecord || scheduleRecord.status === "ENVIADA" || scheduleRecord.sentAt != null) {
    return;
  }

  try {
    // Antes usava GetDefaultWhatsApp: com a conexão de simulação como padrão,
    // o agendamento era "enviado" para dentro do sistema e nunca chegava.
    const whatsapp = await resolveScheduleWhatsapp(scheduleRecord);

    let filePath = null;
    if (scheduleRecord.mediaPath) {
      filePath = path.resolve(
        "public",
        `company${scheduleRecord.companyId}`,
        scheduleRecord.mediaPath
      );
      if (!require("fs").existsSync(filePath)) {
        const fallbackPath = path.resolve("public", scheduleRecord.mediaPath);
        if (require("fs").existsSync(fallbackPath)) {
          filePath = fallbackPath;
        }
      }
    }

    const contact = scheduleRecord.contact || schedule.contact;

    const sentScheduled = await SendMessage(whatsapp, {
      number: contact.number,
      // Contato por LID: <lid>@s.whatsapp.net não existe e a mensagem some
      // sem erro (ficava "Cumprido" sem chegar). Ver helpers/ContactJid.ts.
      jid: contactJid(contact),
      body: formatBody(scheduleRecord.body, contact),
      mediaPath: filePath,
      fileName: scheduleRecord.mediaName
    });

    await scheduleRecord.update({
      sentAt: moment().toDate(),
      status: "ENVIADA"
    });

    // A mensagem sai com a marca de mensagem automática (‎), cujo eco o
    // listener ignora — quem envia é que grava. Sem isto o cliente recebia,
    // mas a mensagem não aparecia na conversa do atendimento.
    try {
      const openTicket = await Ticket.findOne({
        where: {
          contactId: contact.id,
          companyId: scheduleRecord.companyId,
          whatsappId: whatsapp.id,
          status: { [Op.in]: ["open", "pending"] }
        },
        include: [{ model: Contact, as: "contact" }],
        order: [["updatedAt", "DESC"]]
      });
      if (sentScheduled && openTicket) {
        const { verifyMessage } = await import(
          "./services/WbotServices/wbotMessageListener"
        );
        await verifyMessage(sentScheduled, openTicket, openTicket.contact);
      }
    } catch (err: any) {
      logger.warn(
        `Agendamento ${scheduleRecord.id}: enviado, mas não gravado na conversa: ${err?.message}`
      );
    }

    await scheduleRecord.reload({
      include: [
        { model: Contact, as: "contact", attributes: ["id", "name", "number"] },
        { model: User, as: "user", attributes: ["id", "name"] }
      ]
    });

    const io = getIO();
    io.to(`company-${scheduleRecord.companyId}-mainchannel`).emit("schedule", {
      action: "update",
      schedule: scheduleRecord
    });
    io.to(`company-${scheduleRecord.companyId}-mainchannel`).emit(
      `company${scheduleRecord.companyId}-schedule`,
      {
        action: "update",
        schedule: scheduleRecord
      }
    );

    logger.info(`Mensagem agendada enviada para: ${contact?.name}`);
  } catch (e: any) {
    Sentry.captureException(e);
    await scheduleRecord?.update({
      status: "ERRO"
    });
    const io = getIO();
    io.to(`company-${scheduleRecord.companyId}-mainchannel`).emit("schedule", {
      action: "update",
      schedule: scheduleRecord
    });
    io.to(`company-${scheduleRecord.companyId}-mainchannel`).emit(
      `company${scheduleRecord.companyId}-schedule`,
      {
        action: "update",
        schedule: scheduleRecord
      }
    );
    logger.error(
      `SendScheduledMessage -> SendMessage: error (agendamento ${scheduleRecord?.id}): ${e?.message}`
    );
  }
}

async function handleVerifyCampaigns(job) {
  /**
   * @todo
   * Implementar filtro de campanhas
   */
  const campaigns: { id: number; scheduledAt: string }[] =
    await sequelize.query(
      `select id, "scheduledAt" from "Campaigns" c
    where "scheduledAt" between now() and now() + '1 hour'::interval and status = 'PROGRAMADA'`,
      { type: QueryTypes.SELECT }
    );

  if (campaigns.length > 0)
    logger.info(`Campanhas encontradas: ${campaigns.length}`);
  
  for (let campaign of campaigns) {
    try {
      const now = moment();
      const scheduledAt = moment(campaign.scheduledAt);
      const delay = scheduledAt.diff(now, "milliseconds");
      logger.info(
        `Campanha enviada para a fila de processamento: Campanha=${campaign.id}, Delay Inicial=${delay}`
      );
      campaignQueue.add(
        "ProcessCampaign",
        {
          id: campaign.id,
          delay
        },
        {
          removeOnComplete: true
        }
      );
    } catch (err: any) {
      Sentry.captureException(err);
    }
  }
}

async function getCampaign(id) {
  return await Campaign.findByPk(id, {
    include: [
      {
        model: ContactList,
        as: "contactList",
        attributes: ["id", "name"],
        include: [
          {
            model: ContactListItem,
            as: "contacts",
            attributes: ["id", "name", "number", "email", "isWhatsappValid"],
            where: { isWhatsappValid: true }
          }
        ]
      },
      {
        model: Whatsapp,
        as: "whatsapp",
        attributes: ["id", "name", "createdAt", "provider"]
      },
      {
        model: CampaignShipping,
        as: "shipping",
        include: [{ model: ContactListItem, as: "contact" }]
      }
    ]
  });
}

async function getContact(id) {
  return await ContactListItem.findByPk(id, {
    attributes: ["id", "name", "number", "email"]
  });
}

async function getSettings(campaign) {
  const settings = await CampaignSetting.findAll({
    where: { companyId: campaign.companyId },
    attributes: ["key", "value"]
  });

  let messageInterval: number = 20;
  let longerIntervalAfter: number = 20;
  let greaterInterval: number = 60;
  // Disabled (0) by default so existing installs keep their current
  // behavior; admins opt in by adding a "maxMessagesPerDay" CampaignSetting.
  let maxMessagesPerDay: number = 0;
  // Ramp-up for freshly connected numbers is on by default; admins can turn
  // it off for a number they know is already established elsewhere.
  let warmupEnabled = true;
  let variables: any[] = [];

  settings.forEach(setting => {
    if (setting.key === "messageInterval") {
      messageInterval = JSON.parse(setting.value);
    }
    if (setting.key === "longerIntervalAfter") {
      longerIntervalAfter = JSON.parse(setting.value);
    }
    if (setting.key === "greaterInterval") {
      greaterInterval = JSON.parse(setting.value);
    }
    if (setting.key === "maxMessagesPerDay") {
      maxMessagesPerDay = JSON.parse(setting.value);
    }
    if (setting.key === "warmupEnabled") {
      warmupEnabled = JSON.parse(setting.value);
    }
    if (setting.key === "variables") {
      variables = JSON.parse(setting.value);
    }
  });

  return {
    messageInterval,
    longerIntervalAfter,
    greaterInterval,
    maxMessagesPerDay,
    warmupEnabled,
    variables
  };
}

async function countMessagesDeliveredTodayForWhatsapp(
  whatsappId: number
): Promise<number> {
  const startOfDay = moment().startOf("day").toDate();
  return CampaignShipping.count({
    where: {
      deliveredAt: { [Op.gte]: startOfDay }
    },
    include: [
      {
        model: Campaign,
        as: "campaign",
        attributes: [],
        where: { whatsappId }
      }
    ]
  });
}

export function parseToMilliseconds(seconds) {
  return seconds * 1000;
}

async function sleep(seconds) {
  logger.info(
    `Sleep de ${seconds} segundos iniciado: ${moment().format("HH:mm:ss")}`
  );
  return new Promise(resolve => {
    setTimeout(() => {
      logger.info(
        `Sleep de ${seconds} segundos finalizado: ${moment().format(
          "HH:mm:ss"
        )}`
      );
      resolve(true);
    }, parseToMilliseconds(seconds));
  });
}

function getCampaignValidMessages(campaign) {
  const messages = [];

  if (!isEmpty(campaign.message1) && !isNil(campaign.message1)) {
    messages.push(campaign.message1);
  }

  if (!isEmpty(campaign.message2) && !isNil(campaign.message2)) {
    messages.push(campaign.message2);
  }

  if (!isEmpty(campaign.message3) && !isNil(campaign.message3)) {
    messages.push(campaign.message3);
  }

  if (!isEmpty(campaign.message4) && !isNil(campaign.message4)) {
    messages.push(campaign.message4);
  }

  if (!isEmpty(campaign.message5) && !isNil(campaign.message5)) {
    messages.push(campaign.message5);
  }

  return messages;
}

function getCampaignValidConfirmationMessages(campaign) {
  const messages = [];

  if (
    !isEmpty(campaign.confirmationMessage1) &&
    !isNil(campaign.confirmationMessage1)
  ) {
    messages.push(campaign.confirmationMessage1);
  }

  if (
    !isEmpty(campaign.confirmationMessage2) &&
    !isNil(campaign.confirmationMessage2)
  ) {
    messages.push(campaign.confirmationMessage2);
  }

  if (
    !isEmpty(campaign.confirmationMessage3) &&
    !isNil(campaign.confirmationMessage3)
  ) {
    messages.push(campaign.confirmationMessage3);
  }

  if (
    !isEmpty(campaign.confirmationMessage4) &&
    !isNil(campaign.confirmationMessage4)
  ) {
    messages.push(campaign.confirmationMessage4);
  }

  if (
    !isEmpty(campaign.confirmationMessage5) &&
    !isNil(campaign.confirmationMessage5)
  ) {
    messages.push(campaign.confirmationMessage5);
  }

  return messages;
}

function getProcessedMessage(msg: string, variables: any[], contact: any) {
  // Variação de texto ({Olá|Oi|Bom dia}) sorteada por contato, antes das
  // variáveis — grupos sem "|" ({nome}, {email}...) não são afetados.
  let finalMessage = resolveSpintax(msg);

  if (finalMessage.includes("{nome}")) {
    finalMessage = finalMessage.replace(/{nome}/g, contact.name);
  }

  if (finalMessage.includes("{email}")) {
    finalMessage = finalMessage.replace(/{email}/g, contact.email);
  }

  if (finalMessage.includes("{numero}")) {
    finalMessage = finalMessage.replace(/{numero}/g, contact.number);
  }

  variables.forEach(variable => {
    if (finalMessage.includes(`{${variable.key}}`)) {
      const regex = new RegExp(`{${variable.key}}`, "g");
      finalMessage = finalMessage.replace(regex, variable.value);
    }
  });

  return finalMessage;
}

export function randomValue(min, max) {
  return Math.floor(Math.random() * max) + min;
}

const campaignFailureStats = new Map<number, ReturnType<typeof createEmptyCampaignStats>>();

async function circuitBreakCampaign(campaign, reason: string): Promise<void> {
  logger.error(`Campanha ${campaign.id} pausada automaticamente: ${reason}`);

  await campaign.update({ status: "CANCELADA" });

  const recordsToCancel = await CampaignShipping.findAll({
    where: {
      campaignId: campaign.id,
      jobId: { [Op.not]: null },
      deliveredAt: null
    }
  });

  await Promise.all(
    recordsToCancel.map(async record => {
      const pendingJob = await campaignQueue.getJob(+record.jobId);
      if (pendingJob) {
        await pendingJob.remove();
      }
    })
  );

  const io = getIO();
  io.to(`company-${campaign.companyId}-mainchannel`).emit(`company-${campaign.companyId}-campaign`, {
    action: "update",
    record: campaign
  });
}

async function verifyAndFinalizeCampaign(campaign) {
  const { contacts } = campaign.contactList;

  const count1 = contacts.length;
  const count2 = await CampaignShipping.count({
    where: {
      campaignId: campaign.id,
      deliveredAt: {
        [Op.not]: null
      }
    }
  });

  if (count1 === count2) {
    await campaign.update({ status: "FINALIZADA", completedAt: moment() });
    campaignFailureStats.delete(campaign.id);
  }

  const io = getIO();
  io.to(`company-${campaign.companyId}-mainchannel`).emit(`company-${campaign.companyId}-campaign`, {
    action: "update",
    record: campaign
  });
}

export function calculateDelay(baseDelay: Date): number {
  const diffSeconds = differenceInSeconds(baseDelay, new Date());
  return Math.max(diffSeconds * 1000, 0);
}

async function handleProcessCampaign(job) {
  try {
    const { id }: ProcessCampaignData = job.data;
    const campaign = await getCampaign(id);
    const settings = await getSettings(campaign);
    if (campaign) {
      const { contacts } = campaign.contactList;
      if (isArray(contacts)) {
        const contactData = contacts.map(contact => ({
          contactId: contact.id,
          campaignId: campaign.id,
          variables: settings.variables,
        }));

        // const baseDelay = job.data.delay || 0;
        const { longerIntervalAfter, warmupEnabled } = settings;
        // WhatsApp Web (Baileys): piso de intervalo, mais variação aleatória e
        // limite diário padrão, mesmo que a configuração esteja agressiva.
        const pacing = applyCampaignSafety(campaign.whatsapp?.provider, settings);
        const { greaterInterval, messageInterval, maxMessagesPerDay, jitterRatio } = pacing;
        if (pacing.adjustments.length > 0) {
          logger.info(
            `Campanha ${campaign.id}: proteções de WhatsApp Web aplicadas — ${pacing.adjustments.join("; ")}.`
          );
        }

        const connectionAgeDays = warmupEnabled
          ? getConnectionAgeDays(campaign.whatsapp.createdAt)
          : Infinity;
        const effectiveMaxPerDay = getEffectiveDailyLimit(connectionAgeDays, maxMessagesPerDay);

        if (effectiveMaxPerDay > 0 && effectiveMaxPerDay !== maxMessagesPerDay) {
          logger.info(
            `Campanha ${campaign.id}: número em aquecimento (${connectionAgeDays.toFixed(1)} dia(s) desde a conexão) — limite efetivo de ${effectiveMaxPerDay} msgs/dia aplicado.`
          );
        }

        const alreadySentToday = effectiveMaxPerDay > 0
          ? await countMessagesDeliveredTodayForWhatsapp(campaign.whatsapp.id)
          : 0;

        let baseDelay = campaign.scheduledAt;
        let previousDayOffset = 0;
        let deferredCount = 0;

        const queuePromises = [];
        for (let i = 0; i < contactData.length; i++) {
          const intervalSeconds = getBaseIntervalSeconds(
            i,
            longerIntervalAfter,
            messageInterval,
            greaterInterval
          );
          baseDelay = addSeconds(baseDelay, applyJitter(intervalSeconds, jitterRatio));

          const dayOffset = getDayOffsetForContact(i, alreadySentToday, effectiveMaxPerDay);
          if (dayOffset > previousDayOffset) {
            const daysJumped = dayOffset - previousDayOffset;
            const pushSeconds =
              secondsUntilNextMidnight(new Date()) + (daysJumped - 1) * 86400;
            baseDelay = addSeconds(baseDelay, pushSeconds);
            previousDayOffset = dayOffset;
          }
          if (dayOffset > 0) {
            deferredCount++;
          }

          const { contactId, campaignId, variables } = contactData[i];
          const delay = calculateDelay(baseDelay);
          const queuePromise = campaignQueue.add(
            "PrepareContact",
            { contactId, campaignId, variables, delay },
            { removeOnComplete: true }
          );
          queuePromises.push(queuePromise);
          logger.info(`Registro enviado pra fila de disparo: Campanha=${campaign.id};Contato=${contacts[i].name};delay=${delay}`);
        }

        if (effectiveMaxPerDay > 0 && deferredCount > 0) {
          logger.info(
            `Campanha ${campaign.id}: ${deferredCount} contato(s) empurrados para os próximos dias por causa do limite de ${effectiveMaxPerDay} mensagens/dia no número.`
          );
        }

        await Promise.all(queuePromises);
        await campaign.update({ status: "EM_ANDAMENTO" });
      }
    }
  } catch (err: any) {
    Sentry.captureException(err);
  }
}

let ultima_msg = 0;
async function handlePrepareContact(job) {
  try {
    const { contactId, campaignId, delay, variables }: PrepareContactData =
      job.data;
    const campaign = await getCampaign(campaignId);
    const contact = await getContact(contactId);

    const campaignShipping: any = {};
    campaignShipping.number = contact.number;
    campaignShipping.contactId = contactId;
    campaignShipping.campaignId = campaignId;

    const messages = getCampaignValidMessages(campaign);
    if (campaign.templateName && isMetaProvider(campaign.whatsapp?.provider)) {
      // API oficial: a mensagem enviada é o template; aqui só resolvemos as
      // variáveis dele para este contato ({nome}, {numero}, variáveis da campanha).
      const params = parseTemplateVariables(campaign.templateVariables).map(v =>
        getProcessedMessage(v, variables, contact)
      );
      campaignShipping.message = encodeShippingTemplateParams(params);
    } else if (messages.length) {
      const radomIndex = ultima_msg;
      ultima_msg++;
      if (ultima_msg >= messages.length) {
        ultima_msg = 0;
      }
      const message = getProcessedMessage(
        messages[radomIndex],
        variables,
        contact
      );
      campaignShipping.message = `\u200c ${message}`;
    }

    if (campaign.confirmation) {
      const confirmationMessages =
        getCampaignValidConfirmationMessages(campaign);
      if (confirmationMessages.length) {
        const radomIndex = randomValue(0, confirmationMessages.length);
        const message = getProcessedMessage(
          confirmationMessages[radomIndex],
          variables,
          contact
        );
        campaignShipping.confirmationMessage = `\u200c ${message}`;
      }
    }

    const [record, created] = await CampaignShipping.findOrCreate({
      where: {
        campaignId: campaignShipping.campaignId,
        contactId: campaignShipping.contactId
      },
      defaults: campaignShipping
    });

    if (
      !created &&
      record.deliveredAt === null &&
      record.confirmationRequestedAt === null
    ) {
      record.set(campaignShipping);
      await record.save();
    }

    if (
      record.deliveredAt === null &&
      record.confirmationRequestedAt === null
    ) {
      const nextJob = await campaignQueue.add(
        "DispatchCampaign",
        {
          campaignId: campaign.id,
          campaignShippingId: record.id,
          contactListItemId: contactId
        },
        {
          delay
        }
      );

      await record.update({ jobId: String(nextJob.id) });
    }

    await verifyAndFinalizeCampaign(campaign);
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(`campaignQueue -> PrepareContact -> error: ${err.message}`);
  }
}

const ATTACHMENT_GAP_SECONDS = 4;

async function handleDispatchCampaign(job) {
  const { data } = job;
  const { campaignShippingId, campaignId }: DispatchCampaignData = data;
  let campaign;

  try {
    campaign = await getCampaign(campaignId);
    const wbot = await GetWhatsappWbot(campaign.whatsapp);

    if (!wbot) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: wbot not found`);
      return;
    }

    if (!campaign.whatsapp) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: whatsapp not found`);
      return;
    }

    if (!wbot?.user?.id) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: wbot user not found`);
      return;
    }

    logger.info(
      `Disparo de campanha solicitado: Campanha=${campaignId};Registro=${campaignShippingId}`
    );

    const campaignShipping = await CampaignShipping.findByPk(
      campaignShippingId,
      {
        include: [{ model: ContactListItem, as: "contact" }]
      }
    );

    const chatId = `${campaignShipping.number}@s.whatsapp.net`;

    if (isMetaProvider(campaign.whatsapp.provider)) {
      // API oficial: só template inicia conversa. Mídia/arquivos extras
      // seriam recusados fora da janela de 24h, então não são enviados.
      if (!campaign.templateName) {
        throw new Error(`Campanha ${campaignId} em conexão Meta sem template configurado`);
      }
      const whatsapp = await Whatsapp.findByPk(campaign.whatsappId);
      const content = await buildCampaignTemplateContent(
        campaign,
        whatsapp,
        decodeShippingTemplateParams(campaignShipping.message)
      );
      await wbot.sendMessage(chatId, content);
      if (campaign.mediaPath || !isNil(campaign.fileListId)) {
        logger.warn(
          `Campanha ${campaignId}: mídia/lista de arquivos ignorada na API oficial (só template inicia conversa)`
        );
      }
      await campaignShipping.update({ deliveredAt: moment() });
    } else if (campaign.confirmation && campaignShipping.confirmation === null) {
      await wbot.sendMessage(chatId, {
        text: campaignShipping.confirmationMessage
      });
      await campaignShipping.update({ confirmationRequestedAt: moment() });
    } else {
      await wbot.sendMessage(chatId, {
        text: campaignShipping.message
      });

      if (!isNil(campaign.fileListId)) {
        const publicFolder = path.resolve(__dirname, "..", "public", `company${campaign.companyId}`);
        const files = await ShowFileService(campaign.fileListId, campaign.companyId);
        const folder = path.resolve(publicFolder, "fileList", String(files.id));

        for (const [index, file] of files.options.entries()) {
          await sleep(applyJitter(ATTACHMENT_GAP_SECONDS));
          const options = await getMessageOptions(file.path, path.resolve(folder, file.path), file.name);
          await wbot.sendMessage(chatId, { ...options });
        }
      }

      if (campaign.mediaPath) {
        await sleep(applyJitter(ATTACHMENT_GAP_SECONDS));
        const filePath = path.resolve(`public/company${campaign.companyId}`, campaign.mediaPath);
        const options = await getMessageOptions(campaign.mediaName, filePath);
        if (Object.keys(options).length) {
          await wbot.sendMessage(chatId, { ...options });
        }
      }
      await campaignShipping.update({ deliveredAt: moment() });
    }

    await verifyAndFinalizeCampaign(campaign);

    const io = getIO();
    io.to(`company-${campaign.companyId}-mainchannel`).emit(`company-${campaign.companyId}-campaign`, {
      action: "update",
      record: campaign
    });

    logger.info(
      `Campanha enviada para: Campanha=${campaignId};Contato=${campaignShipping.contact.name}`
    );

    campaignFailureStats.set(
      campaignId,
      recordAttempt(campaignFailureStats.get(campaignId) ?? createEmptyCampaignStats(), true)
    );
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(err.message);
    console.log(err.stack);

    if (campaign) {
      const stats = recordAttempt(
        campaignFailureStats.get(campaignId) ?? createEmptyCampaignStats(),
        false
      );
      campaignFailureStats.set(campaignId, stats);

      if (shouldCircuitBreak(stats)) {
        campaignFailureStats.delete(campaignId);
        await circuitBreakCampaign(
          campaign,
          `taxa de falhas elevada (consecutivas=${stats.consecutiveFailures}, total=${stats.totalFailures}/${stats.totalAttempts})`
        );
      }
    }
  }
}

async function handleLoginStatus(job) {
  const users: { id: number }[] = await sequelize.query(
    `select id from "Users" where "updatedAt" < now() - '5 minutes'::interval and online = true`,
    { type: QueryTypes.SELECT }
  );
  for (let item of users) {
    try {
      const user = await User.findByPk(item.id);
      await user.update({ online: false });
      logger.info(`Usuário passado para offline: ${item.id}`);
    } catch (e: any) {
      Sentry.captureException(e);
    }
  }
}


let invoiceJobRunning = false;

async function handleInvoiceCreate() {
  logger.info("GERENDO RECEITA...");
  const job = new CronJob('0 5 0 * * *', async () => {
    if (invoiceJobRunning) {
      logger.warn("Geração de faturas já está em execução; ignorando disparo sobreposto.");
      return;
    }

    invoiceJobRunning = true;
    try {
    const companies = await Company.findAll();
    for (const c of companies) {
    
      const status = c.status;
      const dueDate = c.dueDate; 
      const date = moment(dueDate).format();
      const timestamp = moment().format();
      const hoje = moment().format("DD/MM/yyyy");
      const vencimento = moment(dueDate).format("DD/MM/yyyy");
      const diff = moment(vencimento, "DD/MM/yyyy").diff(moment(hoje, "DD/MM/yyyy"));
      const dias = moment.duration(diff).asDays();
    
      if(status === true){

      	//logger.info(`EMPRESA: ${c.id} está ATIVA com vencimento em: ${vencimento} | ${dias}`);
      
      	//Verifico se a empresa está a mais de 10 dias sem pagamento
        
        if(dias <= -3){
       
          logger.info(`EMPRESA: ${c.id} está VENCIDA A MAIS DE 3 DIAS... INATIVANDO... ${dias}`);
          c.status = false;
          await c.save(); // Save the updated company record
          logger.info(`EMPRESA: ${c.id} foi INATIVADA.`);
          logger.info(`EMPRESA: ${c.id} Desativando conexões com o WhatsApp...`);
          
          try {
    		const whatsapps = await Whatsapp.findAll({
      		where: {
        		companyId: c.id,
      		},
      			attributes: ['id','status','session'],
    		});

    		for (const whatsapp of whatsapps) {

            	if (whatsapp.session) {
    				await whatsapp.update({ status: "DISCONNECTED", session: "" });
    				const wbot = getWbot(whatsapp.id);
    				await wbot.logout();
                	logger.info(`EMPRESA: ${c.id} teve o WhatsApp ${whatsapp.id} desconectado...`);
  				}
    		}
          
  		  } catch (error) {
    		// Lidar com erros, se houver
    		console.error('Erro ao buscar os IDs de WhatsApp:', error);
    		throw error;
  		  }

        
        }else{ // ELSE if(dias <= -3){
        
          const plan = await Plan.findByPk(c.planId);
          if (!plan) {
            logger.warn(`Empresa ${c.id} não possui plano válido para faturamento.`);
            continue;
          }
        
          const sql = `SELECT * FROM "Invoices" WHERE "companyId" = :companyId AND "status" = 'open';`
          const openInvoices = await sequelize.query(sql, {
            replacements: { companyId: c.id },
            type: QueryTypes.SELECT
          }) as { id: number, dueDate: Date }[];

          const existingInvoice = openInvoices.find(invoice => moment(invoice.dueDate).format("DD/MM/yyyy") === vencimento);
        
          if (existingInvoice) {
            // Due date already exists, no action needed
            //logger.info(`Fatura Existente`);
        
          } else if (openInvoices.length > 0) {
            const updateSql = `UPDATE "Invoices" SET "dueDate" = :dueDate, "updatedAt" = :updatedAt WHERE "id" = :id;`;

            await sequelize.query(updateSql, {
              replacements: { dueDate: date, updatedAt: timestamp, id: openInvoices[0].id },
              type: QueryTypes.UPDATE
            });
        
            logger.info(`Fatura Atualizada ID: ${openInvoices[0].id}`);
        
          } else {
          
            const sql = `INSERT INTO "Invoices" (detail, status, value, "updatedAt", "createdAt", "dueDate", "companyId")
            VALUES (:detail, 'open', :value, :updatedAt, :createdAt, :dueDate, :companyId);`

            await sequelize.query(sql, {
              replacements: {
                detail: plan.name,
                value: plan.value,
                updatedAt: timestamp,
                createdAt: timestamp,
                dueDate: date,
                companyId: c.id
              },
              type: QueryTypes.INSERT
            });
        
            logger.info(`Fatura Gerada para o cliente: ${c.id}`);

            // Rest of the code for sending email
          }
        
          
        
        
        } // if(dias <= -6){
        

      }else{ // ELSE if(status === true){
      
      	//logger.info(`EMPRESA: ${c.id} está INATIVA`);
      
      }
    
    

    }
    } catch (error) {
      logger.error(error, "Erro na geração diária de faturas");
    } finally {
      invoiceJobRunning = false;
    }
  });

  job.start();
}



export async function startQueueProcess() {
  logger.info("Iniciando processamento de filas");

  // Antes estes dois crons começavam na simples importação deste arquivo —
  // inclusive nos testes, onde o de 1 em 1 minuto consultava o banco depois de
  // fechado e derrubava suítes aleatoriamente. Agora só com o servidor no ar.
  handleCloseTicketsAutomatic();
  handleInvoiceCreate();

  messageQueue.process("SendMessage", handleSendMessage);

  scheduleMonitor.process("Verify", handleVerifySchedules);

  sendScheduledMessages.process("SendMessage", handleSendScheduledMessage);

  campaignQueue.process("VerifyCampaigns", handleVerifyCampaigns);

  campaignQueue.process("ProcessCampaign", handleProcessCampaign);

  campaignQueue.process("PrepareContact", handlePrepareContact);

  campaignQueue.process("DispatchCampaign", handleDispatchCampaign);

  userMonitor.process("VerifyLoginStatus", handleLoginStatus);

  //queueMonitor.process("VerifyQueueStatus", handleVerifyQueue);



  const scheduleCron = new CronJob("*/5 * * * * *", () => {
    handleVerifySchedules();
  });
  scheduleCron.start();

  scheduleMonitor.add(
    "Verify",
    {},
    {
      repeat: { cron: "*/5 * * * * *", key: "verify" },
      removeOnComplete: true
    }
  );

  campaignQueue.add(
    "VerifyCampaigns",
    {},
    {
      repeat: { cron: "*/20 * * * * *", key: "verify-campaing" },
      removeOnComplete: true
    }
  );

  userMonitor.add(
    "VerifyLoginStatus",
    {},
    {
      repeat: { cron: "* * * * *", key: "verify-login" },
      removeOnComplete: true
    }
  );

  queueMonitor.add(
    "VerifyQueueStatus",
    {},
    {
      repeat: { cron: "*/20 * * * * *" },
      removeOnComplete: true
    }
  );
}
