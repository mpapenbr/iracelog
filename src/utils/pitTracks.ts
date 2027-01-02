import { Event } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/event/v1/event_pb";
import { Track } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/track/v1/track_pb";

export interface PitTrack {
  key: string;
  label: string;
  laneLength: number; // meters
  pitSpeed: number; // km/h
}

/**
 * Combines the pit speeds used in events with those of the tracks. Each track and rounded pit speed
 * is listed once. Tracks without pit length and entries without pit speed are skipped.
 */
export const combinePitTracks = (events: Event[], tracks: Track[]): PitTrack[] => {
  const tracksById = new Map(tracks.map((track) => [track.id, track]));
  const result = new Map<string, PitTrack>();
  const add = (trackId: number, speed: number) => {
    const track = tracksById.get(trackId);
    const laneLength = track?.pitInfo?.laneLength ?? 0;
    const pitSpeed = Math.round(speed);
    if (!track || !(laneLength > 0) || !(pitSpeed > 0)) return;
    const key = `${trackId}:${pitSpeed}`;
    const name = [track.name, track.config].filter(Boolean).join(" - ");
    result.set(key, { key, label: `${name} (${pitSpeed} km/h)`, laneLength, pitSpeed });
  };

  events.forEach((event) => add(event.trackId, event.pitSpeed));
  tracks.forEach((track) => add(track.id, track.pitSpeed));

  return [...result.values()].sort((a, b) => a.label.localeCompare(b.label));
};

/** Seconds needed to pass the pit lane at pit speed, rounded to one fractional digit. */
export const pitLaneSeconds = ({ laneLength, pitSpeed }: PitTrack) =>
  Math.round((laneLength / (pitSpeed / 3.6)) * 10) / 10;
