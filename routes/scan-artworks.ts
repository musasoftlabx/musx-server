import { DB } from "..";

// * Import Elysia context for setting response headers
import { Context } from "elysia";

// * Import necessary modules for database operations and file system checks
import { SQLQueryBindings } from "bun:sqlite";
import { execSync } from "child_process";
import { existsSync } from "node:fs";

// * Import necessary modules for artwork extraction and color analysis
import dayjs from "dayjs";
import rgbHex from "rgb-hex";

// * Import necessary modules for database operations and file system checks
import { paths } from "../utils/getStoredPaths";

import missingArtworks from "../temp/missing-artworks.json";

const ColorThief = require("colorthief");

const colorsFromImage = async (path: string) => {
  const rgbArray = await ColorThief.getColor(path);
  const rgbPalette = await ColorThief.getPalette(path);
  return JSON.stringify([
    `#${rgbHex(rgbArray.join())}`,
    ...rgbPalette.map((rgbArray: []) => `#${rgbHex(rgbArray.join())}`),
  ]);
};

export default async function* ({ set }: Pick<Context, "set">) {
  set.headers["Content-Type"] = "text/event-stream; charset=utf-8";
  set.headers["Cache-Control"] = "no-cache, no-transform";
  set.headers["X-Accel-Buffering"] = "no";
  set.headers["X-Content-Type-Options"] = "nosniff";

  let count = 0;
  const musicDirectory = "./Music";

  // ? Loop through library to extract or update artworks
  for await (const { id, path, artwork } of paths) {
    const trackPath = `${musicDirectory}/${path
      .replaceAll("$", "\\$")
      .replaceAll("`", "\\`")}`;
    const artworkPath = `./Artwork/${artwork}`;

    // ? Skip processing if artwork is marked as missing
    if (missingArtworks.includes(artworkPath)) continue;

    // ? Execute ffmpeg to extract artwork
    if (!existsSync(artworkPath)) {
      count++;
      yield `[${dayjs().format("HH:mm:ss")}] ${count}.${artworkPath}\n`; // ? Send an output to client to show file being probed.

      try {
        execSync(
          `ffmpeg -v error -hide_banner -nostdin -y -i "${trackPath}" -an -vcodec copy -map 0:v? "${artworkPath}"`,
        );

        // -an >  • Disables audio recording so FFmpeg does not try to put audio into your image file.
        // -vcodec copy >  • Copies the video stream without re-encoding.
        // -map 0:v? >  • Maps the first video stream if it exists, making the command more robust for files without video streams.

        DB.query<SQLQueryBindings, {}>(
          `UPDATE tracks SET palette = ? WHERE id = ${id}`,
        ).run([await colorsFromImage(artworkPath)]);
      } catch (err) {
        if (err instanceof Error)
          DB.run(`INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`, [
            path,
            "ARTWORK_EXTRACTION",
            err.message,
          ]);
      }
    }
  }
}
