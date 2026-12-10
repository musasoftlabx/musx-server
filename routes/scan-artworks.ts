import { DB } from "..";

// * Import necessary modules for database operations and file system checks
import { SQLQueryBindings } from "bun:sqlite";
import { execSync } from "child_process";
import { existsSync } from "node:fs";

// * Import necessary modules for artwork extraction and color analysis
import dayjs from "dayjs";
import rgbHex from "rgb-hex";

// * Import necessary modules for database operations and file system checks
import { paths } from "../utils/getStoredPaths";

const ColorThief = require("colorthief");

const colorsFromImage = async (path: string) => {
  const rgbArray = await ColorThief.getColor(path);
  const rgbPalette = await ColorThief.getPalette(path);
  return JSON.stringify([
    `#${rgbHex(rgbArray.join())}`,
    ...rgbPalette.map((rgbArray: []) => `#${rgbHex(rgbArray.join())}`),
  ]);
};

export default async function* () {
  let count = 0;
  const musicDirectory = "./Music";

  // ? Loop through library to extract or update artworks
  for await (const { id, path, artwork } of paths) {
    const trackPath = `${musicDirectory}/${path
      .replaceAll("$", "\\$")
      .replaceAll("`", "\\`")}`;
    const artworkPath = `./Artwork/${artwork}`;

    // ? Execute ffmpeg to extract artwork
    if (!existsSync(artworkPath)) {
      count++;
      yield `[${dayjs().format("HH:mm:ss")}] ${count}.${artworkPath}\n`; // ? Send an output to client to show file being probed.

      try {
        console.log(`Extracting artwork for ${artworkPath}`);
        // execSync(
        //   `ffmpeg -v error -hide_banner -nostdin -y -i "${trackPath}" -an -vcodec copy "${artworkPath}"`,
        // );

        // DB.query<SQLQueryBindings, {}>(
        //   `UPDATE tracks SET palette = ? WHERE id = ${id}`,
        // ).run([await colorsFromImage(artworkPath)]);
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
