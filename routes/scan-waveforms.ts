import { DB } from "..";
import { execSync } from "child_process";
import { existsSync } from "fs";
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
      yield `${count}. ${path} \n`; // ? Send an output to client to show file being probed.
      console.log(`${count}. ${path}`);

      // try {
      //   execSync(
      //     `ffmpeg -v error -hide_banner -nostdin -y -i "${trackPath}" -filter_complex showwavespic -frames:v 1 "${waveformPath}"`,
      //   );
      // } catch (err) {
      //   if (err instanceof Error) {
      //     DB.run(`INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`, [
      //       path,
      //       "WAVEFORM_EXTRACTION",
      //       null,
      //     ]);
      //   }
      // }
    }
  }
}
