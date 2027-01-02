import { EventService } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/event/v1/event_service_pb";
import { TrackService } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/track/v1/track_service_pb";
import { Form, Select } from "antd";
import React, { useEffect, useState } from "react";
import { globalWamp } from "../commons/globals";
import { useAppDispatch, useAppSelector } from "../stores";
import { loadPitTracks } from "../stores/grpc/slices/pitTracksSlice";
import { useClient } from "../utils/useClient";
import { PitTrack } from "../utils/pitTracks";

interface PitTrackSelectContainerProps {
  onSelect: (track: PitTrack) => void;
}

export const PitTrackSelectContainer: React.FC<PitTrackSelectContainerProps> = ({ onSelect }) => {
  const dispatch = useAppDispatch();
  const eventClient = useClient(EventService);
  const trackClient = useClient(TrackService);
  const { status, tracks } = useAppSelector((state) => state.pitTracks);
  const [selected, setSelected] = useState<string>();

  const load = () => {
    const tenantId = globalWamp.backendConfig.tenant.id;
    dispatch(loadPitTracks({ eventClient, trackClient, tenantId }));
  };

  useEffect(load, []);

  return (
    <Form.Item
      label="Track"
      extra="Sets the pit lane time from pit length, pit speed and pit stop extra."
      validateStatus={status === "failed" ? "error" : undefined}
      help={status === "failed" ? "Unable to load tracks. Open the list to retry." : undefined}
    >
      <Select
        aria-label="Track"
        placeholder="Select a track"
        options={tracks.map(({ key, label }) => ({ value: key, label }))}
        loading={status === "loading"}
        showSearch={{ optionFilterProp: "label" }}
        virtual={false}
        value={selected}
        onOpenChange={(open) => {
          if (open && status === "failed") load();
        }}
        onSelect={(key: string) => {
          const track = tracks.find((item) => item.key === key);
          if (!track) return;
          setSelected(key);
          onSelect(track);
        }}
      />
    </Form.Item>
  );
};
