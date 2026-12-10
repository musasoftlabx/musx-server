import { readdirSync } from "fs-extra";
import { DB } from "..";

import { unlink } from "node:fs/promises";
import { chdir, cwd } from "node:process";

type TParams = { params: { id: string }; error: any };

export default async function deleteTrack(params: TParams) {
  const {
    params: { id },
    error,
  } = params;

  const { path, title, artists, artwork, waveform }: any = DB.query(
    `SELECT path, title, artists, artwork, waveform FROM tracks WHERE id = ${id}`,
  ).get();

  // const files = readdirSync("/path/to/folder", { withFileTypes: true });
  // const fileCount = files.filter((dirent) => dirent.isFile()).length;
  // console.log(fileCount);
  //chdir(`/Music/${path}`);

  const pathWithoutFile = path.replace(
    new RegExp(`/${path.split("/").pop()}$`),
    "",
  );

  const audioExtensions = /\.(mp3|wav|flac|aac|ogg|m4a|wma|opus)$/i;
  const audioFileCount = readdirSync(`./Music/${pathWithoutFile}`, {
    withFileTypes: true,
  }).filter((dirent) => dirent.isFile() && audioExtensions.test(dirent.name))
    .length;

  return { pathWithoutFile, audioFileCount };

  try {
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
