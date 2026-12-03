import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin } from "./helpers/fixtures";
import Whatsapp from "../../models/Whatsapp";

let server: http.Server;

beforeAll(async () => {
  server = await createTestServer();
});

afterAll(async () => {
  await closeTestServer();
});

// API de mensagens externa (POST /api/messages/send): autentica pelo token
// da conexão. Conexões sem token ficam com token "" no banco — um Bearer
// vazio não pode casar com elas.
describe("POST /api/messages/send — token da conexão", () => {
  const send = (auth?: string) => {
    const req = request(server).post("/api/messages/send");
    if (auth !== undefined) req.set("Authorization", auth);
    return req.send({ number: "5549999999999", body: "teste" });
  };

  beforeAll(async () => {
    const { company } = await createCompanyWithAdmin();
    await Whatsapp.create({
      name: `SemToken-${Date.now()}`,
      companyId: company.id,
      token: "",
      status: "CONNECTED"
    } as unknown as Whatsapp);
  });

  it("recusa sem cabeçalho", async () => {
    await send().expect(401);
  });

  it("recusa Bearer vazio (não casa com conexão sem token)", async () => {
    await send("Bearer ").expect(401);
    await send("Bearer").expect(401);
  });

  it("recusa token curto e token inexistente", async () => {
    await send("Bearer abc").expect(401);
    await send(`Bearer ${"x".repeat(40)}`).expect(401);
  });

  it("aceita token válido da conexão (passa da autenticação)", async () => {
    const { company } = await createCompanyWithAdmin();
    const token = `tok${Date.now()}abcdef0123456789`;
    await Whatsapp.create({
      name: `ComToken-${Date.now()}`,
      companyId: company.id,
      token,
      status: "CONNECTED"
    } as unknown as Whatsapp);

    const res = await send(`Bearer ${token}`);
    expect(res.status).not.toBe(401);
  });
});
