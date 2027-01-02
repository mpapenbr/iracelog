import { EventService } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/event/v1/event_service_pb";
import { TrackService } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/track/v1/track_service_pb";
import { CallbackClient, ConnectError } from "@connectrpc/connect";
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { combinePitTracks, PitTrack } from "../../../utils/pitTracks";

export interface PitTracksState {
  status: "idle" | "loading" | "loaded" | "failed";
  tracks: PitTrack[];
}

const initialState: PitTracksState = { status: "idle", tracks: [] };

const collect = <T>(
  start: (onMessage: (message: T) => void, onClose: (err?: ConnectError) => void) => void,
) =>
  new Promise<T[]>((resolve, reject) => {
    const messages: T[] = [];
    start(
      (message) => messages.push(message),
      (err) => (err ? reject(err) : resolve(messages)),
    );
  });

export const loadPitTracks = createAsyncThunk<
  PitTrack[],
  {
    eventClient: CallbackClient<typeof EventService>;
    trackClient: CallbackClient<typeof TrackService>;
    tenantId: string;
  },
  { state: { pitTracks: PitTracksState } }
>(
  "pitTracks/load",
  async ({ eventClient, trackClient, tenantId }) => {
    const [events, tracks] = await Promise.all([
      collect<Parameters<Parameters<typeof eventClient.getEvents>[1]>[0]>((onMessage, onClose) =>
        eventClient.getEvents(
          { tenantSelector: { arg: { case: "externalId", value: { id: tenantId } } } },
          onMessage,
          onClose,
        ),
      ),
      collect<Parameters<Parameters<typeof trackClient.getTracks>[1]>[0]>((onMessage, onClose) =>
        trackClient.getTracks({}, onMessage, onClose),
      ),
    ]);
    return combinePitTracks(
      events.flatMap((response) => response.event ?? []),
      tracks.flatMap((response) => response.track ?? []),
    );
  },
  {
    // the data is only fetched once; a failed attempt may be repeated
    condition: (_, { getState }) => ["idle", "failed"].includes(getState().pitTracks.status),
  },
);

export const pitTracksSlice = createSlice({
  name: "pitTracks",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loadPitTracks.pending, (state) => {
        state.status = "loading";
      })
      .addCase(loadPitTracks.fulfilled, (state, action) => {
        state.status = "loaded";
        state.tracks = action.payload;
      })
      .addCase(loadPitTracks.rejected, (state, action) => {
        console.warn("Failed to load tracks for pit lane times", action.error);
        state.status = "failed";
      });
  },
});

export default pitTracksSlice.reducer;
