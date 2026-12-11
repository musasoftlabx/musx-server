import { DB } from "..";
import { Glob } from "bun";
import { SQLQueryBindings } from "bun:sqlite";
import { execSync } from "child_process";
import rgbHex from "rgb-hex";

const ColorThief = require("colorthief");
const colorsFromImage = async (path: string) => {
  const rgbArray = await ColorThief.getColor(path);
  const rgbPalette = await ColorThief.getPalette(path);
  return JSON.stringify([
    `#${rgbHex(rgbArray.join())}`,
    ...rgbPalette.map((rgbArray: []) => `#${rgbHex(rgbArray.join())}`),
  ]);
};

export default async function scanDirectory({
  body,
}: {
  body: { path: string };
}) {
  const musicDirectory = "./Music";
  const glob = new Glob("**/*.{mp3,flac,aac,m4a}");

  // ? Get all paths
  const pathTracks = DB.query(`SELECT path FROM tracks WHERE path LIKE ?`)
    .values(`%${body.path}%`)
    .map(([path]) => path);
  // const pathTracks = DB.query(`SELECT id, path FROM tracks WHERE path LIKE ?`)
  //   .values(`%${body.path}%`)
  //   .map(([id, path]) => ({ id, path }));

  // ? Scan files from glob output
  for await (const path of glob.scan({
    cwd: `${musicDirectory}/${body.path}`,
  })) {
    // ? Remove special characters from filename
    const file = path
      .replaceAll("$", "\\$")
      .replaceAll("`", "\\`")
      .replaceAll("#", "\\#");

    const filePath = `${musicDirectory}/${body.path}${file}`;

    try {
      const stdout: any = execSync(
        `ffprobe -v error -hide_banner -show_format -show_streams -output_format json "${filePath}"`,
      );
      const buffer: Buffer = Buffer.from(stdout);
      const base64Data = buffer.toString("base64");
      const jsonString = atob(base64Data);
      const metadata = JSON.parse(jsonString);

      // ? Destructure format from metadata
      const {
        tags,
        bit_rate: bitrate,
        size,
        duration,
        format_name,
      } = metadata.format;

      // ? Create artwork filename from path
      const artwork =
        `${body.path}${file}`
          .replace(`.${format_name}`, "")
          .replace(/[^a-zA-Z0-9]/g, "_") + ".jpg"; //\W+

      // ? Create waveform filename from path
      const waveform =
        `${body.path}${file}`
          .replace(`.${format_name}`, "")
          .replace(/[^a-zA-Z0-9]/g, "_") + ".png";

      try {
        if (pathTracks.includes(`${body.path}${file}`)) {
          try {
            DB.query<SQLQueryBindings, {}>(
              `UPDATE tracks SET
                scannedOn=DateTime('now'),
                title=?,
                album=?,
                album_artist=?,
                artist=?,
                genre=?,
                date=?,
                track=?,
                bitrate=?,
                size=?,
                duration=?,
                format_name=?,
                channels=?,
                channel_layout=?,
                sample_rate=?,
                encoder=?,
                artwork=?,
                waveform=?,
                extra=?
              WHERE path=?`,
            ).run([
              tags?.title,
              tags?.album,
              tags?.album_artist,
              tags?.artist,
              tags?.genre,
              tags?.date,
              tags?.track,
              bitrate,
              size,
              duration,
              format_name,
              metadata?.streams[0].channels ?? null,
              metadata?.streams[0].channel_layout ?? null,
              metadata?.streams[0].sample_rate ?? null,
              metadata?.streams[0]?.tags?.encoder ?? null,
              artwork,
              waveform,
              null,
              `${body.path}${file}`,
            ]);
          } catch (updateErr) {
            console.error(
              `Failed to update track ${body.path}${file}:`,
              updateErr,
            );
          }
        } else {
          DB.query<SQLQueryBindings, {}>(
            `INSERT INTO tracks VALUES (NULL,?,DateTime('now'),?,?,?,?,?,?,?,0,0,?,?,?,?,?,?,?,?,?,?,?,NULL)`,
          ).run([
            `${body.path}${file}`,
            tags?.title,
            tags?.album,
            tags?.album_artist,
            tags?.artist,
            tags?.genre,
            tags?.date,
            tags?.track,
            bitrate,
            size,
            duration,
            format_name,
            metadata?.streams[0].channels ?? null,
            metadata?.streams[0].channel_layout ?? null,
            metadata?.streams[0].sample_rate ?? null,
            metadata?.streams[0]?.tags?.encoder ?? null,
            artwork,
            waveform,
            null,
          ]);
        }

        // ? Extract artwork from the track using ffmpeg and update the track's palette in the database.
        // const artworkPath = `./Artwork/${artwork}`;
        // execSync(
        //   `ffmpeg -v error -hide_banner -nostdin -y -i "${filePath}" -an -vcodec copy -map 0:v? "${artworkPath}"`,
        // );
        // DB.query<SQLQueryBindings, {}>(
        //   `UPDATE tracks SET palette = ? WHERE path = ?`,
        // ).run([await colorsFromImage(artworkPath), `${body.path}${file}`]);

        console.log(`Processing file: ${filePath}: ${waveform}`);

        // ? Generate waveform image for the track using ffmpeg.
        execSync(
          `ffmpeg -v error -hide_banner -nostdin -y -i "${filePath}" -filter_complex showwavespic -frames:v 1 "./Waveform/${waveform}"`,
        );
      } catch (err) {
        if (err instanceof Error)
          DB.query<SQLQueryBindings, {}>(
            `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
          ).run([file, "DB_INSERTION", err.message]);
      }
    } catch (err) {
      if (err instanceof Error) {
        DB.query<SQLQueryBindings, {}>(
          `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
        ).run([file, "METADATA_EXTRACTION", err.message]);
      }
    }
  }

  return pathTracks;
}
