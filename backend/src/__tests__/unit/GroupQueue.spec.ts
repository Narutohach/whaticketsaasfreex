import { pickGroupQueueId } from "../../helpers/GroupQueue";

describe("pickGroupQueueId", () => {
  it("usa a única fila da conexão", () => {
    expect(pickGroupQueueId([{ id: 2 }])).toBe(2);
  });

  it("respeita a ordem configurada das filas", () => {
    expect(
      pickGroupQueueId([
        { id: 1, orderQueue: 2 },
        { id: 5, orderQueue: 1 }
      ])
    ).toBe(5);
  });

  it("sem ordem definida, fica com a fila mais antiga", () => {
    expect(pickGroupQueueId([{ id: 9 }, { id: 3 }])).toBe(3);
  });
});
