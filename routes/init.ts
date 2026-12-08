import { DB } from "..";
import { existsSync, mkdirSync } from "fs";
import subProcess from "child_process";

export default async function init() {
  DB.exec("PRAGMA timezone = 'Africa/Nairobi';");
  DB.exec("PRAGMA journal_mode = WAL;"); //WAL DELETE
  DB.exec("PRAGMA synchronous = NORMAL;");
  DB.exec("PRAGMA cache_size = -64000;");
  DB.exec("PRAGMA busy_timeout = 5000;");
  // const journalMode = DB.query<{ journal_mode: string }, []>(
  //   "PRAGMA journal_mode = WAL;",
  // ).get();
  // if (journalMode?.journal_mode.toLowerCase() !== "wal") {
  //   throw new Error("Failed to enable SQLite WAL journal mode");
  // }

  DB.exec(
    `CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path VARCHAR(100),
      syncDate DATETIME,
      title VARCHAR (255),
      album VARCHAR(255),
      albumArtist VARCHAR(255),
      artists VARCHAR(255),
      genre VARCHAR(20),
      year VARCHAR(15),
      track TINYINT(3),
      rating TINYINT(1),
      plays TINYINT(4),
      bitrate INT(10),
      size MEDIUMINT,
      duration DOUBLE,
      format VARCHAR(5),
      channels TINYINT(1),
      channelLayout VARCHAR(15),
      sampleRate INT(10),
      encoder VARCHAR(20),
      artwork VARCHAR(255),
      waveform VARCHAR(255),
      palette VARCHAR(255),
      lyrics TEXT
    )`,
  );

  DB.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idxPath ON tracks (path)`);

  DB.exec(
    `CREATE TABLE IF NOT EXISTS "users" (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username VARCHAR(50),
      email VARCHAR(50),
      password VARCHAR(50),
      avatar VARCHAR(255),
      createdOn DATETIME
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS "plays" (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trackId INTEGER,
      playedOn DATETIME,
      FOREIGN KEY ("trackId") REFERENCES "tracks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS "playlists" (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER,
      name VARCHAR(30),
      description TEXT,
      artwork VARCHAR(50),
      createdOn DATETIME,
      modifiedOn DATETIME,
      FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS "playlistTracks" (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlistId INTEGER,
      trackId INTEGER,
      position INTEGER,
      startsAt DOUBLE,
      endsAt DOUBLE,
      addedOn DATETIME,
      FOREIGN KEY ("playlistId") REFERENCES "playlists" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("trackId") REFERENCES "tracks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS "scanErrors" (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track VARCHAR(255),
      operation VARCHAR(20),
      error TEXT,
      scannedOn DATETIME
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS deletedTracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path VARCHAR(100),
      title VARCHAR (255),
      artists VARCHAR(255),
      deletedOn DATETIME
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS searchHistory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      query VARCHAR(100),
      searchedOn DATETIME
    )`,
  );

  DB.exec(
    `CREATE TABLE IF NOT EXISTS trackGains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trackId INTEGER,
      decibels INTEGER,
      alteredBy VARCHAR(20),
      alteredOn DATETIME,
      FOREIGN KEY ("trackId") REFERENCES "tracks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
  );

  //DB.exec(`ALTER TABLE playlistTracks ADD COLUMN position INTEGER`);
  //DB.exec(`ALTER TABLE playlistTracks DROP COLUMN priority`);

  // ? Create artwork & waveform directories if it doesn't exist
  //!existsSync("./Artwork") && mkdirSync("./Artwork", { recursive: true });
  //!existsSync("./Waveform") && mkdirSync("./Waveform", { recursive: true });

  !existsSync("./Artwork") &&
    subProcess.exec(
      `ln -s /mnt/d/musx/Artwork /media/Artwork`,
      (err, stdout, stderr) => {
        if (err) console.error(err);
        else {
          console.log(`stdout: ${stdout.toString()}`);
          console.log(`stderr: ${stderr.toString() || "No err"}`);
        }
      },
    );

  !existsSync("./Waveform") &&
    subProcess.exec(
      `ln -s /mnt/d/musx/Waveform /media/Waveform`,
      (err, stdout, stderr) => {
        if (err) console.error(err);
        else {
          console.log(`stdout: ${stdout.toString()}`);
          console.log(`stderr: ${stderr.toString() || "No err"}`);
        }
      },
    );

  //DB.query(`DROP TABLE IF EXISTS searchHistory`).run();
}

//DB.query(`CREATE UNIQUE INDEX IF NOT EXISTS idxPath ON tracks (path)`).run();

/* 
  // ? Move columns
  DB.exec(`
    BEGIN;
    CREATE TABLE playlistTracks_tmp (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlistId INTEGER,
      trackId INTEGER,
      position INTEGER,
      startsAt DOUBLE,
      endsAt DOUBLE,
      addedOn DATETIME,
      FOREIGN KEY ("playlistId") REFERENCES "playlists" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY ("trackId") REFERENCES "tracks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    );
    INSERT INTO playlistTracks_tmp (id, playlistId, trackId, position, startsAt, endsAt, addedOn) SELECT id, playlistId, trackId, position, startsAt, endsAt, addedOn FROM playlistTracks;
    DROP TABLE playlistTracks;
    ALTER TABLE playlistTracks_tmp RENAME TO playlistTracks;
    COMMIT;
  `); */
