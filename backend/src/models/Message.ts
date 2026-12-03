import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  DataType,
  PrimaryKey,
  Default,
  BelongsTo,
  ForeignKey
} from "sequelize-typescript";
import Contact from "./Contact";
import Ticket from "./Ticket";
import Company from "./Company";
import Queue from "./Queue";
import { createSignedCompanyMediaUrl } from "../helpers/SignedCompanyMedia";

@Table
class Message extends Model<Message> {
  @PrimaryKey
  @Column
  id: string;

  @Column(DataType.STRING)
  remoteJid: string;

  @Column(DataType.STRING)
  participant: string;

  @Column(DataType.STRING)
  dataJson: string;

  @Default(0)
  @Column
  ack: number;

  // Preenchido quando ack = -1 (falha de entrega informada pelo canal).
  @Column(DataType.STRING(500))
  deliveryError: string;

  @Default(false)
  @Column
  read: boolean;

  @Default(false)
  @Column
  fromMe: boolean;

  @Column(DataType.TEXT)
  body: string;
  
  @Column(DataType.JSON)
  reactions: { type: string; userId: number; }[];
  
  @Column(DataType.STRING)
  get mediaUrl(): string | null {
    if (this.getDataValue("mediaUrl")) {
      return createSignedCompanyMediaUrl(this.companyId, this.getDataValue("mediaUrl"));

    }
    return null;
  }

  // Áudio recebido é gravado em OGG e copiado em MP3 (o iPhone não toca
  // OGG). O player do iPhone precisa do link ASSINADO do MP3: trocar
  // ".ogg" por ".mp3" no link do OGG invalidava a assinatura.
  @Column(DataType.VIRTUAL)
  get mediaUrlMp3(): string | null {
    const raw = this.getDataValue("mediaUrl") as string | null;
    if (!raw || !/\.ogg$/i.test(raw)) return null;
    return createSignedCompanyMediaUrl(this.companyId, raw.replace(/\.ogg$/i, ".mp3"));
  }

  @Column
  mediaType: string;

  @Default(false)
  @Column
  isDeleted: boolean;

  @CreatedAt
  @Column(DataType.DATE(6))
  createdAt: Date;

  @UpdatedAt
  @Column(DataType.DATE(6))
  updatedAt: Date;

  @ForeignKey(() => Message)
  @Column
  quotedMsgId: string;

  @BelongsTo(() => Message, "quotedMsgId")
  quotedMsg: Message;

  @ForeignKey(() => Ticket)
  @Column
  ticketId: number;

  @BelongsTo(() => Ticket)
  ticket: Ticket;

  @ForeignKey(() => Contact)
  @Column
  contactId: number;

  @BelongsTo(() => Contact, "contactId")
  contact: Contact;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Queue)
  @Column
  queueId: number;

  @BelongsTo(() => Queue)
  queue: Queue;
  
  @Default(false)
  @Column
  isEdited: boolean;
  
  @Default(false)
  @Column
  isForwarded: boolean;
  
}

export default Message;
