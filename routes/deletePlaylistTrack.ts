import { DB } from "..";

export type DeletePlaylistTrack = {
  query: {
    playlistId: number | string;
    position?: number | string;
    playlistTrackId?: number | string;
  };
  error: any;
};

export default function deletePlaylistTrack(params: DeletePlaylistTrack) {
  const {
    query: { playlistId, position, playlistTrackId },
  } = params;

  if (playlistTrackId !== undefined) {
    const result = DB.run(
      "DELETE FROM playlistTracks WHERE id = ? AND playlistId = ?",
      [playlistTrackId, playlistId]
    );
    if (result.changes === 0) {
      return params.error(409, "Playlist track not found. Refresh and try again.");
    }
    return result;
  }

  if (position === undefined) {
    return params.error(400, "A playlist track ID or position is required.");
  }

  return DB.exec(
    `DELETE FROM playlistTracks WHERE position = ${position} AND playlistId = ${playlistId}`
  );
}
