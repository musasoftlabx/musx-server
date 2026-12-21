import { dateTime, DB } from "..";
import { Context } from "elysia";
import { Glob } from "bun";
import { SQLQueryBindings } from "bun:sqlite";
import { execSync } from "child_process";
import { existsSync } from "fs";
import { unlink } from "node:fs/promises";
import { paths } from "../utils/getStoredPaths";
import dayjs from "dayjs";

export default async function* ({ set }: Pick<Context, "set">) {
  set.headers["Content-Type"] = "text/event-stream; charset=utf-8";
  set.headers["Cache-Control"] = "no-cache, no-transform";
  set.headers["X-Accel-Buffering"] = "no";
  set.headers["X-Content-Type-Options"] = "nosniff";

  let count = 0;
  const musicDirectory = "./Music";
  const glob = new Glob("**/*.{mp3,flac,aac,m4a}");

  // ? Get all paths
  const pathTracks = DB.query(`SELECT path FROM tracks`)
    .values()
    .map(([path]) => path);

  try {
    // ? Scan files from glob output
    const scannedPaths = await Array.fromAsync(
      glob.scan({ cwd: musicDirectory }),
    );

    for (let index = 0; index < scannedPaths.length; index++) {
      const path = scannedPaths[index];
      // // ? Replace '#' with '' in filenames within the music directory
      // if (path.includes("#"))
      //   execSync(
      //     `for f in *\\#*; do [ -e "$f" ] || continue; mv -n -- "$f" "$(printf '%s' "$f" | sed 's/#//g')"; done;`,
      //     { cwd: musicDirectory },
      //   );

      // try {
      //   execSync(
      //     //`ffprobe -v error -hide_banner "${musicDirectory}/${file}"`,
      //     `ffmpeg -xerror -hide_banner -i "${musicDirectory}/${file}" -f null -`,
      //   );
      //   //yield `[${dayjs().format("HH:mm:ss")}] ${count}.${file}\n`;
      //   yield `\n`;
      // } catch (err) {
      //   if (err instanceof Error) {
      //     yield `[${dayjs().format("HH:mm:ss")}] ${count}.${file}\n`;
      //     //yield `Error. ${path}: ${err.message}`;
      //   }
      // }

      // ? If file has been scanned previously, ignore. Else, probe it
      if (!pathTracks.includes(path)) {
        index++;
        yield `[${dayjs().format("HH:mm:ss")}] ${index}/${pathTracks.length}.${path}\n`;
        // try {
        //   count++;
        //   yield `[${dayjs().format("HH:mm:ss")}] ${count}/${pathTracks.length}.${path}\n`; // ? Send an output to client to show file being probed.

        //   const stdout: any = execSync(
        //     `ffprobe -v error -hide_banner -show_format -show_streams -output_format json "${musicDirectory}/${path}"`,
        //   );
        //   const buffer: Buffer = Buffer.from(stdout);
        //   const base64Data = buffer.toString("base64");
        //   const jsonString = atob(base64Data);
        //   const metadata = JSON.parse(jsonString);

        //   // ? Destructure format from metadata
        //   const {
        //     tags,
        //     bit_rate: bitrate,
        //     size,
        //     duration,
        //     format_name,
        //   } = metadata.format;

        //   // ? Create artwork filename from path
        //   const artwork = `${path
        //     .replace(`.${format_name}`, "")
        //     .replace(/[^a-zA-Z0-9]/g, "_")}.jpg`; //\W+

        //   // ? Create waveform filename from path
        //   const waveform = `${path
        //     .replace(`.${format_name}`, "")
        //     .replace(/[^a-zA-Z0-9]/g, "_")}.png`;

        //   // ? Insert record to DB
        //   try {
        //     DB.query<SQLQueryBindings, {}>(
        //       `INSERT INTO tracks VALUES (NULL,?,DateTime('now'),?,?,?,?,?,?,?,0,0,?,?,?,?,?,?,?,?,?,?,?,NULL)`,
        //     ).run([
        //       path,
        //       tags?.title,
        //       tags?.album,
        //       tags?.album_artist,
        //       tags?.artist,
        //       tags?.genre,
        //       tags?.date,
        //       tags?.track,
        //       bitrate,
        //       size,
        //       duration,
        //       format_name,
        //       metadata?.streams[0].channels ?? null,
        //       metadata?.streams[0].channel_layout ?? null,
        //       metadata?.streams[0].sample_rate ?? null,
        //       metadata?.streams[0]?.tags?.encoder ?? null,
        //       artwork,
        //       waveform,
        //       null,
        //     ]);
        //   } catch (err) {
        //     if (err instanceof Error)
        //       DB.query<SQLQueryBindings, {}>(
        //         `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
        //       ).run([path, "DB_INSERTION", err.message]);
        //   }
        // } catch (err) {
        //   if (err instanceof Error) {
        //     yield `Error. ${path}: ${err.message}`;

        //     DB.run(
        //       `INSERT INTO scanErrors (track, operation, error, scannedOn) VALUES (?,?,?,DateTime('now'))`,
        //       [path, "METADATA_EXTRACTION", err.message],
        //     );
        //   }
        // }
      }

      if (index === scannedPaths.length - 1) {
        yield `Finished scanning. Cleaning up missing files...\n`;

        // ? Delete from DB if file not found
        // for await (const {
        //   id,
        //   path,
        //   artwork,
        //   waveform,
        //   title,
        //   artists,
        // } of paths) {
        //   if (!existsSync(`${musicDirectory}/${path}`)) {
        //     yield `[${dayjs().format("HH:mm:ss")}] ${path} deleted!\n`;

        //     DB.run(`DELETE FROM tracks WHERE id = ${id}`);
        //     DB.run(`INSERT INTO deletedTracks VALUES (NULL, ?, ?, ?, ?)`, [
        //       path,
        //       title,
        //       artists,
        //       dateTime,
        //     ]);
        //     await unlink(`./Artwork/${artwork}`);
        //     await unlink(`./Waveform/${waveform}`);
        //   }
        // }

        yield `Cleanup complete!\n`;

        yield `Processing artwork...\n`;
      }
    }
  } catch (error) {
    yield `Error. ${musicDirectory}: ${error instanceof Error ? error.message : String(error)}`;
  }
}
