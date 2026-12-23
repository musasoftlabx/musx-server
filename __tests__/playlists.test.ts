import { afterAll, expect, mock, test } from "bun:test";
import { Database } from "bun:sqlite";

const DB = new Database(":memory:");
mock.module("../index", () => ({
  ARTWORK_URL: "https://example.test/artwork/",
  DB,
}));

const { default: playlists } = await import("../routes/playlists");

DB.exec(`
  CREATE TABLE playlists (
    id INTEGER PRIMARY KEY, name TEXT, createdOn TEXT, modifiedOn TEXT,
    tracks INTEGER, artworks TEXT, duration TEXT, size TEXT
  );
  CREATE TABLE playlistTracks (playlistId INTEGER, trackId INTEGER);
  CREATE TABLE tracks (id INTEGER PRIMARY KEY, size INTEGER, duration REAL, artwork TEXT);
  INSERT INTO playlists (id, name) VALUES
    (1, 'Under an hour'), (2, 'Over an hour'), (3, 'Exactly an hour');
  INSERT INTO tracks (id, size, duration, artwork) VALUES
    (1, 1, 3599, 'under.jpg'),
    (2, 1, 7150, 'over.jpg'),
    (3, 1, 3600, 'exact.jpg');
  INSERT INTO playlistTracks (playlistId, trackId) VALUES
    (1, 1), (2, 2), (3, 3);
`);

afterAll(() => DB.close());

test("formats playlist durations as minutes or hours, minutes, and seconds", () => {
  const result = playlists(0);

  expect(result.map(playlist => playlist.duration)).toEqual([
    "1hr 0min 0sec",
    "1hr 59min 10sec",
    "59 mins",
  ]);
});
