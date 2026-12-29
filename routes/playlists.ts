import { ARTWORK_URL, DB } from "..";

import byteSize from "byte-size";

type PlaylistProps = {
  id: number;
  name: string;
  createdOn: string;
  modifiedOn: string;
  tracks: number;
  artworks: string[];
  duration: string;
  size: string;
};

type PlaylistsProps = PlaylistProps[];

const formatTime = (seconds: number) => {
  const totalSeconds = Math.floor(seconds);
  const minutes = Math.floor(totalSeconds / 60);

  if (minutes < 60) return `${minutes} ${minutes === 1 ? "min" : "mins"}`;

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const remainingSeconds = totalSeconds % 60;

  return `${hours}${hours === 1 ? "hr" : "hrs"} ${remainingMinutes}${
    remainingMinutes === 1 ? "min" : "mins"
  } ${remainingSeconds}${remainingSeconds === 1 ? "sec" : "secs"}`;
};

export default function playlists(limit: number) {
  // ? Get playlists
  let playlists: PlaylistsProps = <PlaylistsProps>(
    DB.query(
      `SELECT * FROM playlists ORDER BY modifiedOn DESC${
        limit > 0 ? " LIMIT " + limit : ""
      }`,
    ).all()
  );

  // ? Get playlist tracks for each playlist
  playlists.forEach(({ id }, i) => {
    playlists[i].tracks = DB.query(
      `SELECT COUNT(trackId) tracks
        FROM playlistTracks
        JOIN tracks
        ON trackId = tracks.id
        WHERE playlistId = ${id}
      `,
    ).values()[0][0] as number;

    playlists[i].size = `${byteSize(
      DB.query(
        `SELECT SUM(size) size
          FROM playlistTracks
          JOIN tracks
          ON trackId = tracks.id
          WHERE playlistId = ${id}
        `,
      ).values()[0][0] as number,
    )}`;

    playlists[i].duration = formatTime(
      DB.query(
        `SELECT SUM(duration) duration
          FROM playlistTracks
          JOIN tracks
          ON trackId = tracks.id
          WHERE playlistId = ${id}
        `,
      ).values()[0][0] as number,
    );

    playlists[i].artworks = DB.query(
      `SELECT ('${ARTWORK_URL}' || artwork) artwork
        FROM playlistTracks
        JOIN tracks
        ON trackId = tracks.id
        WHERE playlistId = ${id}
        LIMIT 4
      `,
    )
      .all()
      .map(({ artwork }: any) => artwork);
  });

  return playlists;
}
