import fs from "fs/promises";
import os from "os";
import path from "path";
import convertAudioToOgg from "../../helpers/ConvertAudioToOgg";

describe("audio conversion with real ffmpeg", () => {
  let directory: string;
  beforeAll(async () => { directory = await fs.mkdtemp(path.join(os.tmpdir(), "audio test ")); });
  afterAll(async () => { await fs.rm(directory, { recursive: true, force: true }); });

  it("converts paths with spaces and shell characters to Opus and preserves the upload", async () => {
    const input = path.join(directory, "voice & recording.wav");
    const wav = Buffer.alloc(44 + 16000);
    wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write("data", 36); wav.writeUInt32LE(16000, 40);
    await fs.writeFile(input, wav);
    const outputs = await Promise.all([convertAudioToOgg(input), convertAudioToOgg(input)]);
    for (const output of outputs) {
      expect(output.subarray(0, 4).toString()).toBe("OggS");
      expect(output.includes(Buffer.from("OpusHead"))).toBe(true);
    }
    expect(await fs.readFile(input)).toEqual(wav);
  });

  it("reports invalid audio and preserves it for retries", async () => {
    const input = path.join(directory, "invalid.mp3");
    await fs.writeFile(input, "invalid audio");
    await expect(convertAudioToOgg(input)).rejects.toThrow();
    expect(await fs.readFile(input, "utf8")).toBe("invalid audio");
  });
});
