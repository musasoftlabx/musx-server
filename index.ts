import { Elysia } from "elysia";
import { Database } from "bun:sqlite";
import { html, Html } from "@elysiajs/html";
export const DB = new Database("muzix.db", { create: true });
import ip from "ip";

import dashboard from "./routes/dashboard";
import album from "./routes/album";
import artist from "./routes/artist";
import artists from "./routes/artists";
import rateTrack, { RateTrack } from "./routes/rateTrack";
import updatePlayCount from "./routes/updatePlayCount";
import deleteTrack from "./routes/deleteTrack";
import addPlaylistTrack, { AddPlaylistTrack } from "./routes/addPlaylistTrack";
import playlists from "./routes/playlists";
import createPlaylistWithTrack from "./routes/createPlaylistWithTrack";
import createPlaylist, { CreatePlaylist } from "./routes/createPlaylist";
import scan from "./routes/scan";
import { scanWebSocket } from "./routes/scan-ws";
import scanWaveforms from "./routes/scan-waveforms";
import scanArtworks from "./routes/scan-artworks";
import rescan from "./routes/rescan";
import reset from "./routes/reset";
import init from "./routes/init";
import updateLyrics from "./routes/updateLyrics";
import updatePalette from "./routes/updatePalette";
import frameExtraction from "./routes/frameExtraction";
import playlist from "./routes/playlist";
import plays from "./routes/plays";
import libraryCount from "./routes/libraryCount";
import list from "./routes/list";
import refreshMetadata from "./routes/refreshMetadata";
import castError from "./routes/castError";
import rearrangePlaylist, {
  RearrangePlaylist,
} from "./routes/rearrangePlaylist";
import search, { Search } from "./routes/search";
import searchHistory from "./routes/searchHistory";
import trackMetadata from "./routes/trackMetadata";
import recentlyAdded, { RecentlyAdded } from "./routes/recentlyAdded";
import recentlyPlayed, { RecentlyPlayed } from "./routes/recentlyPlayed";
import mostPlayed, { MostPlayed } from "./routes/mostPlayed";

import { Lyrics, Palette, PlayCount } from "./types";
import deletePlaylistTrack, {
  DeletePlaylistTrack,
} from "./routes/deletePlaylistTrack";
import transcode, { Transcode } from "./routes/transcode";
import lastModifiedPlaylist from "./routes/lastModifiedPlaylist";
import updateTrackGain, { TrackGain } from "./routes/updateTrackGain";
import generateImageAI, { Prompt } from "./routes/generateImageAI";
import dayjs from "dayjs";
import editPlaylist, { PlaylistProps } from "./routes/editPlaylist";
import deletePlaylist, { DeletePlaylist } from "./routes/deletePlaylist";
import scanDirectory from "./routes/scanDirectory";

init();

export const IP = "musasoftlabs.com"; //ip.address();
export const URL = `https://${IP}`;
export const AUDIO_URL = `${URL}/Music/`;
export const ARTWORK_URL = `${URL}/Artwork/`;
export const WAVEFORM_URL = `${URL}/Waveform/`;
export const tracksTableColumns = `path, syncDate, title, album, albumArtist, artists, genre, year, track, rating, plays, bitrate, size, duration, format, channels, channelLayout, sampleRate, encoder, artwork, waveform, palette`;
export const playlistTableColumns = `${tracksTableColumns}, startsAt, endsAt, addedOn`;
export const dateTime = dayjs().format("YYYY-MM-DD HH:mm:ss");

const scanner = () =>
  `<html lang='en'>
    <head>
      <title>Hello World</title>
    </head>
    <body>
      <h1>Hello World</h1>
    </body>
  </html>`;

// const updatePalette = async () => {
//   const palettes: any = DB.query(`SELECT palette FROM tracks`).run();
//   for await (const palette of palettes) {
//     const _palette = palette.map((color:string)=>({
//       primary: color[5],
//       secondary: color[1],
//       tertiary: color[0],
//       waveform: color[3],
//       icons: color[0],
//     }))

//     ['Primary', 'Secondary', 'Tertiary', 'Waveform', 'Icons'];
//   }
// };

const app = new Elysia()
  .use(html({ contentType: "text/html" }))
  // The Cast receiver is served from a different origin (port 443) and fetches this API
  .onAfterHandle({ as: "global" }, ({ set }) => {
    set.headers["Access-Control-Allow-Origin"] = "*";
  })
  // WebSocket endpoint for scanning
  .ws("/scan", {
    // message: (ws, message) => {
    //   console.log("Hey Muusa:");
    //   ws.send(message);
    // },
    open(ws) {
      console.log("Client connected");
    },
  })
  .get("/html", () => scanner())
  .get("/scanner", () => Bun.file("scanner.tsx"))
  //.get("/scan", scan)
  //.ws("/scan-ws", scanWebSocket)

  .get("/scan-artworks", scanArtworks)
  .get("/scan-waveforms", scanWaveforms)
  .post("/scanDirectory", scanDirectory)
  .get("/rescan", () => rescan())
  .get("/reset", () => reset())
  .get("/dashboard", () => dashboard())
  .get("/artists", artists)
  .get("/artist/:artist", (params) => artist(params))
  .get("/artist/:artist/album/:album", (params) => album(params))
  .get("/playlists", () => playlists)
  .get("/lastModifiedPlaylist", () => lastModifiedPlaylist)
  .get("/trackMetadata/:id", (params) => trackMetadata(params))
  .get("/playlist/:id", (params) => playlist(params))
  .get("/plays", (params) => plays(params))
  .get("/libraryCount", libraryCount)
  .post("/castError", (params) => castError(params))
  .post("/refreshMetadata", (params) => refreshMetadata(params))
  .post("/generateImageAI", (params: Prompt) => generateImageAI(params))
  .post("/createPlaylistWithTrack", (params) => createPlaylistWithTrack(params))
  .post("/createPlaylist", (params: CreatePlaylist) => createPlaylist(params))
  .post("/addPlaylistTrack", (params: AddPlaylistTrack) =>
    addPlaylistTrack(params),
  )
  .patch("/rateTrack", (params: RateTrack) => rateTrack(params))
  .patch("/updatePlayCount", (params: PlayCount) => updatePlayCount(params))
  .delete("/deleteTrack/:id", (params) => deleteTrack(params))
  .put("/rearrangePlaylist", (params: RearrangePlaylist) =>
    rearrangePlaylist(params),
  )
  .patch("/extract", (params) => frameExtraction())
  .patch("/updatePalette", (params: Palette) => updatePalette(params))
  .put("/updateLyrics", (params: Lyrics) => updateLyrics(params))
  .put("/updateTrackGain", (params: TrackGain) => updateTrackGain(params))
  .put("/editPlaylist", (params: PlaylistProps) => editPlaylist(params))
  .get("/searchHistory", searchHistory)
  .get("/search*", (params: Search) => search(params))
  .get("/recentlyAdded*", (params: RecentlyAdded) => recentlyAdded(params))
  .get("/recentlyPlayed*", (params: RecentlyPlayed) => recentlyPlayed(params))
  .delete("/deletePlaylist*", (params: DeletePlaylist) =>
    deletePlaylist(params),
  )
  .delete("/deletePlaylistTrack*", (params: DeletePlaylistTrack) =>
    deletePlaylistTrack(params),
  )
  .get("/mostPlayed*", (params: MostPlayed) => mostPlayed(params))
  .get("/transcode*", (params: Transcode) => transcode(params))
  .get("/*", (params) => list(params))
  // .onError(({ code, error, path }) => {
  //   return `${path} ${error} ${code}`;
  // })
  .listen({ port: 3030, idleTimeout: 60 });

console.log(
  `🦊 Elysia is running at http://${app.server?.hostname}:${app.server?.port}`,
);
