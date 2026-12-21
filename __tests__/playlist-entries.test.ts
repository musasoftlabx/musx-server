import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { Database } from "bun:sqlite";
import { Elysia } from "elysia";
import type { RearrangePlaylist } from "../routes/rearrangePlaylist";

const DB = new Database(":memory:");
mock.module("../index", () => ({
  DB,
  AUDIO_URL: "https://example.test/music/",
  ARTWORK_URL: "https://example.test/artwork/",
  WAVEFORM_URL: "https://example.test/waveform/",
}));

const { default: playlist } = await import("../routes/playlist");
const { default: rearrangePlaylist } =
  await import("../routes/rearrangePlaylist");
const { default: deletePlaylistTrack } =
  await import("../routes/deletePlaylistTrack");
const error = (status: number, message: string) => ({ status, message });

DB.exec(`
  CREATE TABLE tracks (
    id INTEGER PRIMARY KEY, path TEXT, syncDate TEXT, title TEXT, album TEXT,
    albumArtist TEXT, artists TEXT, genre TEXT, year TEXT, track INTEGER,
    rating INTEGER, plays INTEGER, bitrate INTEGER, size INTEGER, duration REAL,
    format TEXT, channels INTEGER, channelLayout TEXT, sampleRate INTEGER,
    encoder TEXT, artwork TEXT, waveform TEXT, palette TEXT
  );
  CREATE TABLE playlistTracks (
    id INTEGER PRIMARY KEY, playlistId INTEGER, trackId INTEGER, position INTEGER
  );
`);

beforeEach(() => {
  DB.exec(`
    DELETE FROM playlistTracks;
    DELETE FROM tracks;
    INSERT INTO tracks (id, title) VALUES (1, 'Repeated'), (2, 'Other');
    INSERT INTO playlistTracks VALUES (10, 1, 1, 1), (11, 1, 2, 2),
      (12, 1, 1, 3), (20, 2, 2, 1);
  `);
});

afterAll(() => DB.close());

test("returns distinct playlist entry IDs and reorders duplicate tracks independently", () => {
  const tracks = playlist({ params: { id: "1" }, error }) as {
    id: number;
    playlistTrackId: number;
  }[];
  expect(tracks.map((track) => [track.id, track.playlistTrackId])).toEqual([
    [1, 10],
    [2, 11],
    [1, 12],
  ]);
  expect(
    rearrangePlaylist({
      body: { playlistId: 1, playlistTrackIds: [12, 10, 11] },
      error,
    }),
  ).toEqual([12, 10, 11]);
  expect(
    DB.query(
      "SELECT id, position FROM playlistTracks WHERE playlistId = 1 ORDER BY position",
    ).all(),
  ).toEqual([
    { id: 12, position: 1 },
    { id: 10, position: 2 },
    { id: 11, position: 3 },
  ]);
});

test("rejects stale, repeated, or foreign entry IDs without changing the order", () => {
  for (const ids of [
    [10, 11],
    [10, 10, 11],
    [10, 11, 20],
  ]) {
    expect(
      rearrangePlaylist({
        body: { playlistId: 1, playlistTrackIds: ids },
        error,
      }),
    ).toEqual({
      status: 409,
      message: "Playlist changed. Refresh and try again.",
    });
  }
  expect(
    DB.query(
      "SELECT id FROM playlistTracks WHERE playlistId = 1 ORDER BY position",
    ).all(),
  ).toEqual([{ id: 10 }, { id: 11 }, { id: 12 }]);
});

test("removes only the selected entry and reports a stale or foreign entry", () => {
  deletePlaylistTrack({ query: { playlistId: 1, playlistTrackId: 12 }, error });
  expect(DB.query("SELECT id FROM playlistTracks ORDER BY id").all()).toEqual([
    { id: 10 },
    { id: 11 },
    { id: 20 },
  ]);
  expect(
    deletePlaylistTrack({
      query: { playlistId: 1, playlistTrackId: 20 },
      error,
    }),
  ).toEqual({
    status: 409,
    message: "Playlist track not found. Refresh and try again.",
  });
});

test("retains the existing track ID reorder and position delete contracts", () => {
  rearrangePlaylist({ body: { playlistId: 1, trackIds: [2, 1] }, error });
  deletePlaylistTrack({ query: { playlistId: 1, position: 1 }, error });
  expect(DB.query("SELECT id FROM playlistTracks ORDER BY id").all()).toEqual([
    { id: 10 },
    { id: 12 },
    { id: 20 },
  ]);
});

test("serves entry-based edits and conflicts through the HTTP routes", async () => {
  const app = new Elysia()
    .put("/rearrangePlaylist", (params) =>
      rearrangePlaylist(params as RearrangePlaylist),
    )
    .delete("/deletePlaylistTrack", ({ query, error: routeError }) => {
      if (!query.playlistId || !query.playlistTrackId) {
        return routeError(400, "Playlist and entry IDs are required.");
      }
      return deletePlaylistTrack({
        query: {
          playlistId: query.playlistId,
          playlistTrackId: query.playlistTrackId,
        },
        error: routeError,
      });
    });

  const reorder = await app.handle(
    new Request("http://localhost/rearrangePlaylist", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ playlistId: 1, playlistTrackIds: [12, 10, 11] }),
    }),
  );
  expect(reorder.status).toBe(200);
  const remove = await app.handle(
    new Request(
      "http://localhost/deletePlaylistTrack?playlistId=1&playlistTrackId=12",
      { method: "DELETE" },
    ),
  );
  expect(remove.status).toBe(200);
  const stale = await app.handle(
    new Request(
      "http://localhost/deletePlaylistTrack?playlistId=1&playlistTrackId=12",
      { method: "DELETE" },
    ),
  );
  expect(stale.status).toBe(409);
});
