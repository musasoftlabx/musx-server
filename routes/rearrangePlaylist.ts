import { DB } from "..";

export type RearrangePlaylist = {
  error: any;
  body: { playlistId: number; trackIds?: number[]; playlistTrackIds?: number[] };
};

export default function rearrangePlaylist(params: RearrangePlaylist) {
  const {
    body: { playlistId, trackIds, playlistTrackIds },
  } = params;

  if (playlistTrackIds) {
    const reorder = DB.transaction(() => {
      const entries = DB.query<{ id: number }, [number]>(
        "SELECT id FROM playlistTracks WHERE playlistId = ?",
      ).all(playlistId);
      const existing = new Set(entries.map((entry) => entry.id));
      if (
        playlistTrackIds.length !== entries.length ||
        new Set(playlistTrackIds).size !== entries.length ||
        playlistTrackIds.some((id) => !existing.has(id))
      ) {
        return false;
      }

      const update = DB.query(
        "UPDATE playlistTracks SET position = ? WHERE id = ? AND playlistId = ?",
      );
      playlistTrackIds.forEach((id, index) =>
        update.run(index + 1, id, playlistId),
      );
      return true;
    });

    if (!reorder()) {
      return params.error(409, "Playlist changed. Refresh and try again.");
    }
    return playlistTrackIds;
  }

  if (!trackIds) {
    return params.error(400, "Playlist track IDs are required.");
  }

  let position = 1;

  for (const trackId of trackIds) {
    DB.exec(
      `UPDATE playlistTracks SET position = ${position} WHERE trackId = ${trackId} AND playlistId = ${playlistId}`
    );
    position++;
  }

  return trackIds;
}
