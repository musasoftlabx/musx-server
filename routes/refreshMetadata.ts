import { DB } from "..";
import { SQLQueryBindings } from "bun:sqlite";
import { execSync } from "child_process";
import { error } from "elysia";

export default async function refreshMetadata({
  body: { path },
}: {
  body: { path: string };
}) {
  const musicDirectory = "./Music";

  try {
    const stdout: any = execSync(
      `ffprobe -v error -hide_banner -show_format -show_streams -output_format json "${musicDirectory}/${path}"`,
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
    const artwork = `${path
      .replace(`.${format_name}`, "")
      .replace(/[^a-zA-Z0-9]/g, "_")}.jpg`;

    // ? Create waveform filename from path
    const waveform = `${path
      .replace(`.${format_name}`, "")
      .replace(/[^a-zA-Z0-9]/g, "_")}.png`;

    // ? Update the track's metadata in the database.
    try {
      DB.query<SQLQueryBindings, {}>(
        `UPDATE tracks SET
          title=?,
          album=?,
          albumArtist=?,
          artists=?,
          genre=?,
          year=?,
          track=?,
          bitrate=?,
          size=?,
          duration=?,
          format=?,
          channels=?,
          channelLayout=?,
          sampleRate=?,
          encoder=?,
          artwork=?,
          waveform=?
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
        path,
      ]);
    } catch (err) {
      if (err instanceof Error)
        DB.query<SQLQueryBindings, {}>(
          `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
        ).run([path, "DB_INSERTION", err.message]);
    }

    // ? Extract artwork from the track using ffmpeg and update the track's palette in the database.
    try {
      execSync(
        `ffmpeg -v error -hide_banner -nostdin -y -i "${musicDirectory}/${path}" -an -vcodec copy -map 0:v? "./Artwork/${artwork}"`,
      );
    } catch (err) {
      if (err instanceof Error)
        DB.run(`INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`, [
          path,
          "ARTWORK_EXTRACTION",
          err.message,
        ]);
    }

    // ? Generate waveform image for the track using ffmpeg.
    try {
      execSync(
        `ffmpeg -v error -hide_banner -nostdin -y -i "${musicDirectory}/${path}" -filter_complex showwavespic -frames:v 1 "./Waveform/${waveform}"`,
      );
    } catch (err) {
      if (err instanceof Error)
        DB.run(`INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`, [
          path,
          "WAVEFORM_EXTRACTION",
          err.message,
        ]);
    }

    return {
      subject: "Track Metadata Refreshed",
      body: "Metadata for the track has been successfully refreshed.",
    };
  } catch (error) {
    if (error instanceof Error) {
      DB.run(
        `INSERT INTO scanErrors (track, operation, error, scannedOn) VALUES (?,?,?,DateTime('now'))`,
        [path, "METADATA_EXTRACTION", error.message],
      );
    }
  }
}
