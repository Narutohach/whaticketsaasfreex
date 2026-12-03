jest.mock("../../models/User", () => ({ findByPk: jest.fn() }));
jest.mock("../../models/Queue", () => ({}));

import User from "../../models/User";
import {
  restrictQueueIds,
  isSupervisor,
  USER_PROFILES
} from "../../helpers/UserProfiles";

const mockFindByPk = (User as any).findByPk as jest.Mock;

describe("UserProfiles", () => {
  it("conhece os três perfis", () => {
    expect(USER_PROFILES).toEqual(["admin", "supervisor", "user"]);
    expect(isSupervisor("supervisor")).toBe(true);
    expect(isSupervisor("user")).toBe(false);
  });

  it("admin consulta as filas que pedir", async () => {
    expect(await restrictQueueIds([1, 2, 9], 1, "admin")).toEqual([1, 2, 9]);
    expect(mockFindByPk).not.toHaveBeenCalled();
  });

  it("supervisor e user ficam só com as próprias filas", async () => {
    mockFindByPk.mockResolvedValue({ queues: [{ id: 1 }, { id: 2 }] });

    expect(await restrictQueueIds([1, 2, 9], 5, "supervisor")).toEqual([1, 2]);
    expect(await restrictQueueIds([9], 5, "user")).toEqual([]);
  });

  it("usuário sem fila não consulta fila nenhuma", async () => {
    mockFindByPk.mockResolvedValue({ queues: [] });
    expect(await restrictQueueIds([1], 5, "user")).toEqual([]);
  });
});
