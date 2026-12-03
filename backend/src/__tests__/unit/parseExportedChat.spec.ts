import { parseExportedChat } from "../../services/ImportServices/ParseExportedChat";

describe("parseExportedChat", () => {
  it("lê o formato do Android em pt-BR, com várias linhas e anexo", () => {
    const txt = [
      "16/11/2026 16:20 - As mensagens e as ligações são protegidas com a criptografia de ponta a ponta.",
      "16/11/2026 16:27 - Daniel Hach: Boa tarde",
      "16/11/2026 16:27 - Daniel Hach: Mercado livre",
      "segunda linha da mesma mensagem",
      "16/11/2026 16:28 - Hacker RH: Olá! Como posso ajudar?",
      "16/11/2026 16:29 - Daniel Hach: IMG-20261116-WA0001.jpg (arquivo anexado)",
      "legenda da foto",
      "16/11/2026 16:30 - Daniel Hach: <Mídia oculta>"
    ].join("\r\n");

    const { messages, authors } = parseExportedChat(txt);

    expect(messages).toHaveLength(5);
    expect(messages[1].text).toBe("Mercado livre\nsegunda linha da mesma mensagem");
    expect(messages[0].date).toEqual(new Date(2026, 10, 16, 16, 27, 0));
    expect(messages[3]).toMatchObject({
      author: "Daniel Hach",
      attachment: "IMG-20261116-WA0001.jpg",
      text: "legenda da foto"
    });
    expect(messages[4].mediaOmitted).toBe(true);
    expect(authors).toEqual([
      { name: "Daniel Hach", count: 4 },
      { name: "Hacker RH", count: 1 }
    ]);
  });

  it("lê o formato do iPhone, com segundos, caracteres invisíveis e anexo", () => {
    const txt = [
      "[16/11/2026, 16:27:05] Daniel Hach: Boa tarde",
      "‎[16/11/2026, 16:27:40] Daniel Hach: ‎<anexado: 00000012-PHOTO-2026-11-16-16-27-40.jpg>",
      "[16/11/2026, 16:28:00] Hacker RH: Recebido"
    ].join("\n");

    const { messages } = parseExportedChat(txt);

    expect(messages).toHaveLength(3);
    expect(messages[0].date).toEqual(new Date(2026, 10, 16, 16, 27, 5));
    expect(messages[1].attachment).toBe("00000012-PHOTO-2026-11-16-16-27-40.jpg");
  });

  it("entende horário AM/PM e ano com dois dígitos", () => {
    const { messages } = parseExportedChat("1/2/26, 4:05 PM - Ana: oi\n1/2/26, 12:10 AM - Ana: tarde da noite");
    expect(messages[0].date).toEqual(new Date(2026, 1, 1, 16, 5, 0));
    expect(messages[1].date).toEqual(new Date(2026, 1, 1, 0, 10, 0));
  });
});
