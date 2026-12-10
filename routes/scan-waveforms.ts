import { DB } from "..";

// * Import necessary modules for database operations and file system checks
import { execSync } from "child_process";
import { existsSync } from "fs";

// * Import necessary modules for artwork extraction and color analysis
import dayjs from "dayjs";

// * Import necessary modules for database operations and file system checks
import { paths } from "../utils/getStoredPaths";

export default async function* () {
  let count = 0;
  const musicDirectory = "./Music";

  // ? Loop through library to extract or update waveforms
  for await (const { path, waveform } of paths) {
    const trackPath = `${musicDirectory}/${path
      .replaceAll("$", "\\$")
      .replaceAll("`", "\\`")}`;
    const waveformPath = `./Waveform/${waveform}`;

    // ? Execute ffmpeg to construct waveform
    if (!existsSync(waveformPath)) {
      count++;
      yield `[${dayjs().format("HH:mm:ss")}] ${count}.${waveformPath}\n`; // ? Send an output to client to show file being probed.

      try {
        console.log(`Constructing waveform for ${trackPath}`);
        // execSync(
        //   `ffmpeg -v error -hide_banner -nostdin -y -i "${trackPath}" -filter_complex showwavespic -frames:v 1 "${waveformPath}"`,
        // );
      } catch (err) {
        if (err instanceof Error) {
          DB.run(`INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`, [
            path,
            "WAVEFORM_EXTRACTION",
            err.message,
          ]);
        }
      }
    }
  }
}
