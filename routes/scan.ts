import { dateTime, DB } from "..";
import { Glob } from "bun";
import { execSync } from "child_process";
import { existsSync } from "fs";
import { unlink } from "node:fs/promises";
import dayjs from "dayjs";
import { SQLQueryBindings } from "bun:sqlite";

import { paths, Track } from "../utils/getStoredPaths";
import missingArtworks from "../temp/missing-artworks.json";
import missingWaveforms from "../temp/missing-waveforms.json";

type ScanSocket = {
  send(message: string): unknown;
  close(): unknown;
};

export default async function scan(ws: ScanSocket) {
  let artworkCount = 0;
  let waveformCount = 0;
  const newTracks: string[] = [];
  const musicDirectory = "./Music";
  const glob = new Glob("**/*.{mp3,flac,aac,m4a}");

  // ? Notify the client that the process of retrieving existing tracks is starting
  ws.send(`[${dayjs().format("HH:mm:ss")}] Retrieving existing tracks...\n`);

  // ? Get all existing track paths from the database to avoid reprocessing them
  const pathTracks = DB.query(`SELECT path FROM tracks`)
    .values()
    .map(([path]) => path);

  // ? Notify the client that the scanning process is starting and count the scanned paths
  ws.send(
    `[${dayjs().format("HH:mm:ss")}] Tracks retrieved! Scanning audio files...\n`,
  );

  // ? Scan the music directory for all supported audio files
  const scannedPaths = await Array.fromAsync(
    glob.scan({ cwd: musicDirectory }),
  );

  // ? Notify the client that the scanning process has completed and display the total number of scanned paths
  ws.send(
    `[${dayjs().format("HH:mm:ss")}] File scan completed! Found ${scannedPaths.length} files.\n`,
  );

  // ? Iterate through each scanned path and process new tracks
  for (let index = 1; index < scannedPaths.length; index++) {
    const path = scannedPaths[index];

    // ? Check if the current path is already in the database, if not, process it as a new track
    if (!pathTracks.includes(path)) {
      // ? Notify the client about the current probing progress
      ws.send(`[${dayjs().format("HH:mm:ss")}] Probing ${index}: ${path}\n`);

      newTracks.push(`💿 ${path}`);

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

        // ? Insert the new track record into the database
        try {
          DB.query<SQLQueryBindings, {}>(
            `INSERT INTO tracks VALUES (NULL,?,DateTime('now'),?,?,?,?,?,?,?,0,0,?,?,?,?,?,?,?,?,?,?,?,NULL)`,
          ).run([
            path,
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
        } catch (err) {
          if (err instanceof Error)
            DB.query<SQLQueryBindings, {}>(
              `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
            ).run([path, "DB_INSERTION", err.message]);
        }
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

    // ? If this is the last probed file, finalize the probing process
    if (index === scannedPaths.length - 1) {
      ws.send(
        `Finished probing. ${newTracks.length} new tracks found!\n\n${newTracks.slice(0, 20).join("\n")}`,
      );

      ws.send(`[${dayjs().format("HH:mm:ss")}] Cleaning up missing files...`);

      for await (const {
        id,
        path,
        artwork,
        waveform,
        title,
        artists,
      } of paths) {
        if (!existsSync(`${musicDirectory}/${path}`)) {
          try {
            DB.run(`DELETE FROM tracks WHERE id = ${id}`);
            DB.run(`INSERT INTO deletedTracks VALUES (NULL, ?, ?, ?, ?)`, [
              path,
              title,
              artists,
              dateTime,
            ]);
            await unlink(`./Artwork/${artwork}`);
            await unlink(`./Waveform/${waveform}`);
            ws.send(`[${dayjs().format("HH:mm:ss")}] ${path} deleted!\n`);
          } catch (err) {
            if (err instanceof Error)
              ws.send(
                `[${dayjs().format("HH:mm:ss")}] Error deleting ${path}: ${err.message}\n`,
              );
          }
        }
      }

      ws.send(`[${dayjs().format("HH:mm:ss")}] Cleanup complete!`);

      ws.send(`[${dayjs().format("HH:mm:ss")}] Processing artworks...`);

      const newPaths = DB.query<Track, SQLQueryBindings[]>(
        `SELECT  path, artwork, waveform FROM tracks`,
      ).all();

      // ? Loop through library to extract or update artworks
      for await (const { path, artwork } of newPaths) {
        artworkCount++; // ? Increment artwork count for display purposes
        const trackPath = `${musicDirectory}/${path}`;
        const artworkPath = `./Artwork/${artwork}`;

        // ? Skip processing if artwork is marked as missing
        if (missingArtworks.includes(artworkPath)) continue;

        // ? Check if artwork already exists before attempting extraction
        if (!existsSync(artworkPath)) {
          // ? Notify client about the artwork being processed
          ws.send(
            `[${dayjs().format("HH:mm:ss")}] ${artworkCount}: ${artworkPath}\n`,
          );

          try {
            execSync(
              `ffmpeg -v error -hide_banner -nostdin -y -i "${trackPath}" -an -vcodec copy -map 0:v? "${artworkPath}"`,
            );
          } catch (err) {
            if (err instanceof Error)
              DB.run(
                `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
                [path, "ARTWORK_EXTRACTION", err.message],
              );
          }
        }
      }

      ws.send(`[${dayjs().format("HH:mm:ss")}] Finished processing artworks!`);

      ws.send(`[${dayjs().format("HH:mm:ss")}] Processing waveforms...`);

      // ? Loop through library to extract or update artworks
      for await (const { path, waveform } of newPaths) {
        waveformCount++; // ? Increment waveform count for display purposes
        const trackPath = `${musicDirectory}/${path}`;
        const waveformPath = `./Waveform/${waveform}`;

        // ? Skip processing if waveform is marked as missing
        if (missingWaveforms.includes(waveformPath)) continue;

        // ? Check if waveform already exists before attempting extraction
        if (!existsSync(waveformPath)) {
          // ? Notify client about the waveform being processed
          ws.send(
            `[${dayjs().format("HH:mm:ss")}] ${waveformCount}: ${waveformPath}\n`,
          );

          try {
            execSync(
              `ffmpeg -v error -hide_banner -nostdin -y -i "${trackPath}" -filter_complex showwavespic -frames:v 1 "${waveformPath}"`,
            );
          } catch (err) {
            if (err instanceof Error)
              DB.run(
                `INSERT INTO scanErrors VALUES (NULL,?,?,?,DateTime('now'))`,
                [path, "WAVEFORM_EXTRACTION", err.message],
              );
          }
        }
      }

      ws.send(`[${dayjs().format("HH:mm:ss")}] Finished processing waveforms!`);

      ws.send(
        `[${dayjs().format("HH:mm:ss")}] Scanning completed successfully!`,
      );

      ws.close();
    }
  }
}
