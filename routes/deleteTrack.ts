import { DB } from "..";
import { readdirSync } from "fs-extra";
import { rm, unlink } from "node:fs/promises";

type TParams = { params: { id: string }; error: any };

export default async function deleteTrack(params: TParams) {
  const {
    params: { id },
    error,
  } = params;

  const { path, title, artists, artwork, waveform }: any = DB.query(
    `SELECT path, title, artists, artwork, waveform FROM tracks WHERE id = ${id}`,
  ).get();

  const directory = path.replace(new RegExp(`/${path.split("/").pop()}$`), "");
  const audioExtensions = /\.(mp3|wav|flac|aac|ogg|m4a|wma|opus)$/i;
  const audioFileCount = readdirSync(`./Music/${directory}`, {
    withFileTypes: true,
  }).filter(
    (dirent) => dirent.isFile() && audioExtensions.test(dirent.name),
  ).length;

  try {
    if (audioFileCount === 1)
      await rm(`./Music/${directory}`, { recursive: true, force: true });

    if (audioFileCount > 1)
      await unlink(`./Music/${path}`).catch((err) => {
        if (err.code !== "ENOENT") throw err;
      });

    await unlink(`./Artwork/${artwork}`).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
    await unlink(`./Waveform/${waveform}`).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
    DB.exec(`DELETE FROM tracks WHERE id = ${id}`);
    DB.exec(
      `INSERT INTO deletedTracks VALUES (NULL, ?, ?, ?, DateTime('now'))`,
      [path, title, artists],
    );
    return true;
  } catch (err: any) {
    return error(500, `${err.message}: ${path}`);
  }
}
