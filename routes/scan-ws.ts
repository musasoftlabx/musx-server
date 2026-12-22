import { dateTime, DB } from "..";
import { Glob } from "bun";
import { execSync } from "child_process";
import { existsSync } from "fs";
import { unlink } from "node:fs/promises";
import { paths } from "../utils/getStoredPaths";
import dayjs from "dayjs";

type ScanSocket = {
  send(message: string): unknown;
};

export async function runScan(ws: ScanSocket) {
  let count = 0;
  const newTracks: string[] = [];
  const musicDirectory = "./Music";
  const glob = new Glob("**/*.{mp3,flac,aac,m4a}");

  const pathTracks = DB.query(`SELECT path FROM tracks`)
    .values()
    .map(([path]) => path);

  try {
    const scannedPaths = await Array.fromAsync(
      glob.scan({ cwd: musicDirectory }),
    );

    ws.send(
      `[${dayjs().format("HH:mm:ss")}] Counting scanned paths completed: ${scannedPaths.length}\n`,
    );

    for (let index = 0; index < scannedPaths.length; index++) {
      const path = scannedPaths[index];

      ws.send(
        `[${dayjs().format("HH:mm:ss")}] ${index}/${scannedPaths.length}.${path}\n`,
      );

      if (!pathTracks.includes(path)) {
        try {
          newTracks.push(path);
          // const stdout = execSync(
          //   `ffprobe -v error -hide_banner -show_format -show_streams -output_format json "${musicDirectory}/${path}"`,
          // );
          // const buffer: Buffer = Buffer.from(stdout);
          // const base64Data = buffer.toString("base64");
          // const jsonString = atob(base64Data);
          // JSON.parse(jsonString);
        } catch (error) {
          if (error instanceof Error) {
            ws.send(`Error. ${path}: ${error.message}`);

            DB.run(
              `INSERT INTO scanErrors (track, operation, error, scannedOn) VALUES (?,?,?,DateTime('now'))`,
              [path, "METADATA_EXTRACTION", error.message],
            );
          }
        }
      }

      if (index === scannedPaths.length - 1) {
        ws.send(`Finished scanning. ${newTracks.length} new tracks found!\n\n`);
        ws.send(`${newTracks.join("\n")}\n\n`);
        ws.send(`Cleaning up missing files...\n`);

        for await (const {
          id,
          path,
          artwork,
          waveform,
          title,
          artists,
        } of paths) {
          if (!existsSync(`${musicDirectory}/${path}`)) {
            ws.send(`[${dayjs().format("HH:mm:ss")}] ${path} deleted!\n`);

            // DB.run(`DELETE FROM tracks WHERE id = ${id}`);
            // DB.run(`INSERT INTO deletedTracks VALUES (NULL, ?, ?, ?, ?)`, [
            //   path,
            //   title,
            //   artists,
            //   dateTime,
            // ]);
            // await unlink(`./Artwork/${artwork}`);
            // await unlink(`./Waveform/${waveform}`);
          }
        }

        ws.send(`Cleanup complete!\n`);
        ws.send(`Processing artwork...\n`);
      }
    }
  } catch (error) {
    ws.send(
      `Error. ${musicDirectory}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// export const scanWebSocket = {
//   open(ws: ScanSocket) {
//     void runScan(ws);
//   },
// };
