import { ratingHasOwnScale } from "../../helpers/RatingScale";

describe("ratingHasOwnScale", () => {
  it("reconhece a escala com emoji de tecla do manual do RH", () => {
    const msg =
      "Estamos finalizando nosso atendimento.\n" +
      "1⃣ Péssimo\n2⃣ Ruim\n3⃣ Regular\n4⃣ Bom\n5⃣ Excelente";
    expect(ratingHasOwnScale(msg)).toBe(true);
    expect(ratingHasOwnScale(msg.replace(/⃣/g, "️⃣"))).toBe(true);
  });

  it("reconhece escala numerada simples", () => {
    expect(ratingHasOwnScale("Avalie:\n1 - Péssimo\n2 - Ruim\n5 - Ótimo")).toBe(true);
  });

  it("texto só de introdução recebe a escala padrão", () => {
    expect(ratingHasOwnScale("Como foi o seu atendimento?")).toBe(false);
    expect(ratingHasOwnScale("")).toBe(false);
    expect(ratingHasOwnScale(null)).toBe(false);
  });
});

import { parseRating } from "../../helpers/RatingScale";

describe("parseRating", () => {
  it("aceita as formas comuns de responder a nota", () => {
    expect(parseRating("5")).toBe(5);
    expect(parseRating(" 4 ")).toBe(4);
    expect(parseRating("5️⃣")).toBe(5);
    expect(parseRating("3⃣")).toBe(3);
    expect(parseRating("1 - Péssimo")).toBe(1);
    expect(parseRating("*2*")).toBe(2);
  });

  it("não confunde outras mensagens com nota", () => {
    expect(parseRating("obrigado")).toBeNull();
    expect(parseRating("10")).toBeNull();
    expect(parseRating("0")).toBeNull();
    expect(parseRating("5 currículos enviados")).toBeNull();
    expect(parseRating("5 - Excelente")).toBe(5);
    expect(parseRating("")).toBeNull();
  });
});
