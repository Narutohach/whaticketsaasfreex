import express from "express";
import helmet from "helmet";
import request from "supertest";
import fs from "fs/promises";
import os from "os";
import path from "path";

jest.mock("../../config/upload", () => ({ __esModule: true, default: { directory: "" } }));
import uploadConfig from "../../config/upload";
import companyMediaRoutes from "../../routes/companyMediaRoutes";
import { createSignedCompanyMediaUrl } from "../../helpers/SignedCompanyMedia";

describe("signed media HTTP delivery behind Helmet", () => {
  const app = express();
  const bytes = Buffer.from("OggS-test-audio-payload");
  let directory: string;
  let url: string;
  beforeAll(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "signed-media-"));
    uploadConfig.directory = directory;
    await fs.mkdir(path.join(directory, "company7"));
    await fs.writeFile(path.join(directory, "company7", "audio.ogg"), bytes);
    app.use(helmet({ contentSecurityPolicy: false }));
    app.use(companyMediaRoutes);
    app.get("/api-check", (_req, res) => res.json({ ok: true }));
    const signed = new URL(createSignedCompanyMediaUrl(7, "audio.ogg")!);
    url = signed.pathname + signed.search;
  });
  afterAll(async () => { await fs.rm(directory, { recursive: true, force: true }); });

  it("allows signed audio across origins and keeps byte ranges", async () => {
    const response = await request(app).get(url).expect(200);
    expect(response.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(response.headers["content-type"]).toMatch(/audio\/ogg/);
    expect(Number(response.headers["content-length"])).toBe(bytes.length);
    const partial = await request(app).get(url).set("Range", "bytes=0-3").expect(206);
    expect(partial.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(partial.headers["content-range"]).toBe(`bytes 0-3/${bytes.length}`);
    expect(Number(partial.headers["content-length"])).toBe(4);
    await request(app).head(url).expect(200).expect("Cross-Origin-Resource-Policy", "cross-origin");
  });

  it("rejects missing, tampered, expired and wrong-company signatures", async () => {
    await request(app).get("/public/company7/audio.ogg").expect(403);
    await request(app).get(url.replace("signature=", "signature=bad")).expect(403);
    await request(app).get(url.replace(/expires=\d+/, "expires=1")).expect(403);
    await request(app).get(url.replace("company7", "company8")).expect(403);
  });

  it("retains the API's same-origin policy", async () => {
    await request(app).get("/api-check").expect(200).expect("Cross-Origin-Resource-Policy", "same-origin");
  });
});
