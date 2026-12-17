import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin } from "./helpers/fixtures";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import Setting from "../../models/Setting";
import Whatsapp from "../../models/Whatsapp";
import { COMPANY_API_KEY_SETTING } from "../../helpers/CompanyApiKey";

/**
 * API v1 por chave de empresa: um sistema externo (Aquaflow) cria e gerencia
 * as conexões de WhatsApp dos próprios clientes (uma por franquia), mostra o
 * QR para eles e envia mensagens, sem acesso ao painel.
 */
let server: http.Server;
let superToken: string;
let plan: Plan;
let aquaflow: Company;
let aquaflowAdminToken: string;
let other: Company;

const stamp = Date.now();
const auth = (key: string) => ({ Authorization: `Bearer ${key}` });

const generateKey = async (companyId: number): Promise<string> => {
  const res = await request(server)
    .post(`/companies/${companyId}/api-key`)
    .set("Authorization", `Bearer ${superToken}`);
  expect(res.status).toBe(201);
  return res.body.key;
};

beforeAll(async () => {
  server = await createTestServer();
  plan = await Plan.create({
    name: `API ${stamp}`, users: 1, connections: 2, queues: 1, value: 0,
    useExternalApi: true
  } as Plan);

  const sup = await createCompanyWithAdmin({ super: true });
  superToken = sup.token;

  const aq = await createCompanyWithAdmin();
  aquaflow = aq.company;
  aquaflowAdminToken = aq.token;
  await aquaflow.update({ planId: plan.id });

  other = (await createCompanyWithAdmin()).company;
  await other.update({ planId: plan.id });
});

afterAll(async () => {
  await closeTestServer();
});

describe("chave de API da empresa", () => {
  it("só o super gera; a chave volta uma vez e só o hash fica no banco", async () => {
    const denied = await request(server)
      .post(`/companies/${aquaflow.id}/api-key`)
      .set("Authorization", `Bearer ${aquaflowAdminToken}`);
    expect(denied.status).toBe(401); // isSuper responde 401 para quem não é super

    const key = await generateKey(aquaflow.id);
    expect(key).toMatch(new RegExp(`^hwk_${aquaflow.id}_`));

    const stored = await Setting.findOne({
      where: { companyId: aquaflow.id, key: COMPANY_API_KEY_SETTING }
    });
    expect(stored?.value).toMatch(/^[0-9a-f]{64}$/);
    expect(stored?.value).not.toContain(key);
  });

  it("recusa sem chave, com chave inventada ou com token de conexão", async () => {
    expect((await request(server).get("/api/v1/connections")).status).toBe(401);
    const fake = `hwk_${aquaflow.id}_${"x".repeat(43)}`;
    expect((await request(server).get("/api/v1/connections").set(auth(fake))).status).toBe(401);
    expect(
      (await request(server).get("/api/v1/connections").set(auth("token-de-conexao-1234567890"))).status
    ).toBe(401);
  });

  it("trocar a chave invalida a anterior", async () => {
    const old = await generateKey(aquaflow.id);
    const current = await generateKey(aquaflow.id);
    expect((await request(server).get("/api/v1/connections").set(auth(old))).status).toBe(401);
    expect((await request(server).get("/api/v1/connections").set(auth(current))).status).toBe(200);
  });

  it("plano sem API externa é barrado", async () => {
    const noApiPlan = await Plan.create({
      name: `Sem API ${stamp}`, users: 1, connections: 1, queues: 1, value: 0,
      useExternalApi: false
    } as Plan);
    const c = (await createCompanyWithAdmin()).company;
    await c.update({ planId: noApiPlan.id });
    const key = await generateKey(c.id);
    expect((await request(server).get("/api/v1/connections").set(auth(key))).status).toBe(403);
  });

  it("empresa suspensa é barrada", async () => {
    const c = (await createCompanyWithAdmin()).company;
    await c.update({ planId: plan.id });
    const key = await generateKey(c.id);
    await c.update({ status: false });
    expect((await request(server).get("/api/v1/connections").set(auth(key))).status).toBe(402);
  });
});

describe("conexões por franquia", () => {
  let key: string;
  let otherKey: string;
  let connectionId: number;

  beforeAll(async () => {
    key = await generateKey(aquaflow.id);
    otherKey = await generateKey(other.id);
  });

  it("cria a conexão da franquia e ela aparece na lista", async () => {
    const res = await request(server)
      .post("/api/v1/connections")
      .set(auth(key))
      .send({ name: `Franquia Centro ${stamp}` });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: `Franquia Centro ${stamp}`, connected: false, qrcode: null });
    connectionId = res.body.id;

    const saved = await Whatsapp.findByPk(connectionId);
    expect(saved?.companyId).toBe(aquaflow.id);

    const list = await request(server).get("/api/v1/connections").set(auth(key));
    expect(list.body.map((c: any) => c.id)).toContain(connectionId);
  });

  it("recusa nome vazio", async () => {
    const res = await request(server).post("/api/v1/connections").set(auth(key)).send({ name: " " });
    expect(res.status).toBe(400);
  });

  it("devolve o QR enquanto aguarda leitura", async () => {
    await Whatsapp.update({ status: "qrcode", qrcode: "2@abc,def" }, { where: { id: connectionId } });
    const res = await request(server).get(`/api/v1/connections/${connectionId}`).set(auth(key));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "qrcode", qrcode: "2@abc,def", connected: false });
  });

  it("outra empresa não vê, não mexe e não envia pela conexão", async () => {
    for (const call of [
      request(server).get(`/api/v1/connections/${connectionId}`),
      request(server).post(`/api/v1/connections/${connectionId}/restart`),
      request(server).post(`/api/v1/connections/${connectionId}/new-qr`),
      request(server).post(`/api/v1/connections/${connectionId}/disconnect`),
      request(server).post(`/api/v1/connections/${connectionId}/messages`).send({ number: "5511999999999", body: "oi" }),
      request(server).delete(`/api/v1/connections/${connectionId}`)
    ]) {
      expect((await call.set(auth(otherKey))).status).toBe(404);
    }
    const list = await request(server).get("/api/v1/connections").set(auth(otherKey));
    expect(list.body.map((c: any) => c.id)).not.toContain(connectionId);
  });

  it("não envia por conexão desconectada", async () => {
    const res = await request(server)
      .post(`/api/v1/connections/${connectionId}/messages`)
      .set(auth(key))
      .send({ number: "5511999999999", body: "oi" });
    expect(res.status).toBe(409);
  });

  it("não gera QR novo com a conexão ativa; desconectar libera", async () => {
    await Whatsapp.update({ status: "CONNECTED", session: "x" }, { where: { id: connectionId } });
    const blocked = await request(server).post(`/api/v1/connections/${connectionId}/new-qr`).set(auth(key));
    expect(blocked.status).toBe(409);

    const disc = await request(server).post(`/api/v1/connections/${connectionId}/disconnect`).set(auth(key));
    expect(disc.status).toBe(200);
    expect(disc.body.status).toBe("DISCONNECTED");

    const qr = await request(server).post(`/api/v1/connections/${connectionId}/new-qr`).set(auth(key));
    expect(qr.status).toBe(202);
  });

  it("respeita o limite de conexões do plano", async () => {
    const second = await request(server).post("/api/v1/connections").set(auth(key)).send({ name: `Franquia Norte ${stamp}` });
    expect(second.status).toBe(201);
    const third = await request(server).post("/api/v1/connections").set(auth(key)).send({ name: `Franquia Sul ${stamp}` });
    expect(third.status).toBe(400);
  });

  it("remove a conexão", async () => {
    const res = await request(server).delete(`/api/v1/connections/${connectionId}`).set(auth(key));
    expect(res.status).toBe(204);
    expect(await Whatsapp.findByPk(connectionId)).toBeNull();
    expect((await request(server).get(`/api/v1/connections/${connectionId}`).set(auth(key))).status).toBe(404);
  });
});

describe("edição de empresa sem fatura em aberto", () => {
  it("super troca plano e vencimento de empresa criada sem fatura", async () => {
    const c = (await createCompanyWithAdmin()).company;
    await c.update({ planId: plan.id });
    const res = await request(server)
      .put(`/companies/${c.id}`)
      .set("Authorization", `Bearer ${superToken}`)
      .send({ id: c.id, name: c.name, status: true, planId: plan.id, dueDate: "2093-03-14", recurrence: "MENSAL" });
    expect(res.status).toBe(200);
    await c.reload();
    expect(String(c.dueDate)).toContain("2093");
  });
});
