import { execFile } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import ffmpegPath from "ffmpeg-static";

// Use argument arrays so filenames with spaces or shell characters stay intact.
// Keep the upload available for retries, even if conversion or sending fails.
export default async function convertAudioToOgg(inputPath: string): Promise<Buffer> {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "whatsapp-audio-"));
  const outputPath = path.join(directory, "audio.ogg");
  try {
    await new Promise<void>((resolve, reject) => {
      execFile(ffmpegPath, [
        "-nostdin", "-i", inputPath, "-vn", "-c:a", "libopus",
        "-b:a", "128k", "-y", outputPath
      ], error => error ? reject(error) : resolve());
    });
    return await fs.readFile(outputPath);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}
