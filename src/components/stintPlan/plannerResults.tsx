import {
  PitPart,
  PredictResult,
  StintPart,
  TireChangeMode,
} from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_pb";
import { Duration } from "@bufbuild/protobuf/wkt";
import { Alert, Button, Flex, Table, TableColumnsType, Tooltip, Typography } from "antd";
import React from "react";

const tireChangeLabels: Record<TireChangeMode, string> = {
  [TireChangeMode.UNSPECIFIED]: "none",
  [TireChangeMode.NONE]: "none",
  [TireChangeMode.ALL]: "all",
  [TireChangeMode.LEFT]: "left",
  [TireChangeMode.RIGHT]: "right",
  [TireChangeMode.FRONT]: "front",
  [TireChangeMode.REAR]: "rear",
};

const formatDuration = (duration?: Duration, tenths = false): string => {
  if (!duration) return "Not provided";
  const totalNanos = duration.seconds * 1000000000n + BigInt(duration.nanos);
  const absolute = totalNanos < 0n ? -totalNanos : totalNanos;
  const unit = tenths ? 100000000n : 1000000000n;
  const rounded = (absolute + unit / 2n) / unit;
  const totalSeconds = tenths ? rounded / 10n : rounded;
  const sign = totalNanos < 0n && rounded !== 0n ? "-" : "";
  const seconds = (totalSeconds % 60n).toString().padStart(2, "0");
  if (tenths) {
    return `${sign}${(totalSeconds / 60n).toString().padStart(2, "0")}:${seconds}.${rounded % 10n}`;
  }
  const hours = totalSeconds / 3600n;
  const minutes = (totalSeconds % 3600n) / 60n;
  return `${sign}${hours.toString().padStart(2, "0")}:${minutes
    .toString()
    .padStart(2, "0")}:${seconds}`;
};

interface ResultRow {
  key: number;
  stint?: {
    number: number;
    start?: Duration;
    end?: Duration;
    duration?: Duration;
    data: StintPart;
  };
  pit?: { duration?: Duration; data: PitPart };
}

const columns: TableColumnsType<ResultRow> = [
  {
    title: "Stint",
    children: [
      { title: "No.", render: (_, row) => row.stint?.number ?? "-" },
      { title: "Start", render: (_, row) => (row.stint ? formatDuration(row.stint.start) : "-") },
      { title: "End", render: (_, row) => (row.stint ? formatDuration(row.stint.end) : "-") },
      {
        title: "Duration",
        render: (_, row) => (row.stint ? formatDuration(row.stint.duration) : "-"),
      },
      { title: "Laps", render: (_, row) => row.stint?.data.laps ?? "-" },
      { title: "First lap", render: (_, row) => row.stint?.data.lapStart ?? "-" },
      { title: "Last lap", render: (_, row) => row.stint?.data.lapEnd ?? "-" },
    ],
  },
  {
    title: "Pit",
    children: [
      {
        title: "Duration",
        render: (_, row) => (row.pit ? formatDuration(row.pit.duration, true) : "-"),
      },
      {
        title: "Fuel",
        render: (_, row) => (row.pit ? row.pit.data.fuelAdded.toFixed(1) : "-"),
      },
      {
        title: "TC",
        render: (_, row) => {
          if (!row.pit) return "-";
          const mode = row.pit.data.tireChangeMode;
          return tireChangeLabels[mode] ?? `Unknown (${mode})`;
        },
      },
      {
        title: "DC",
        render: (_, row) => (row.pit ? (row.pit.data.driverChange ? "Yes" : "No") : "-"),
      },
      {
        title: "Service",
        render: (_, row) =>
          row.pit ? (
            <Tooltip
              trigger={["hover", "focus"]}
              title={
                <>
                  <div>Fuel: {formatDuration(row.pit.data.fuelDuration, true)}</div>
                  <div>Tyres: {formatDuration(row.pit.data.tireChangeDuration, true)}</div>
                  <div>Driver: {formatDuration(row.pit.data.driverChangeDuration, true)}</div>
                </>
              }
            >
              <span tabIndex={0}>{formatDuration(row.pit.data.serviceDuration, true)}</span>
            </Tooltip>
          ) : (
            "-"
          ),
      },
    ],
  },
];

export interface ResultStint {
  lps: number;
  tireChangeMode?: TireChangeMode;
  driverChange?: boolean;
}

// A row without a pit stop leaves the tyre and driver change settings open.
const toResultStints = (rows: ResultRow[]): ResultStint[] =>
  rows.flatMap(({ stint, pit }) =>
    stint && stint.data.laps > 0
      ? [
          {
            lps: stint.data.laps,
            ...(pit && {
              tireChangeMode: pit.data.tireChangeMode,
              driverChange: pit.data.driverChange,
            }),
          },
        ]
      : [],
  );

export const PlannerResults: React.FC<{
  result: PredictResult;
  onUseAsInput: (stints: ResultStint[]) => void;
}> = ({ result, onUseAsInput }) => {
  const rows: ResultRow[] = [];
  let pendingStint: ResultRow | undefined;
  let unknownParts = 0;
  let stintNumber = 0;
  result.parts.forEach((part, index) => {
    if (part.partType.case === "stint") {
      pendingStint = {
        key: index,
        stint: {
          number: ++stintNumber,
          start: part.start,
          end: part.end,
          duration: part.duration,
          data: part.partType.value,
        },
      };
      rows.push(pendingStint);
    } else if (part.partType.case === "pit") {
      const pit = { duration: part.duration, data: part.partType.value };
      if (pendingStint) {
        pendingStint.pit = pit;
      } else {
        rows.push({ key: index, pit });
      }
      pendingStint = undefined;
    } else {
      unknownParts += 1;
      pendingStint = undefined;
    }
  });
  const resultStints = toResultStints(rows);

  return (
    <section aria-label="Prediction results" style={{ marginTop: 24 }}>
      <Typography.Title level={3}>Prediction results</Typography.Title>
      {unknownParts > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`${unknownParts} prediction ${unknownParts === 1 ? "part has" : "parts have"} no recognised type.`}
          style={{ marginBottom: 16 }}
        />
      )}
      <Table
        title={() => (
          <Flex justify="end">
            <Button disabled={!resultStints.length} onClick={() => onUseAsInput(resultStints)}>
              Use as input
            </Button>
          </Flex>
        )}
        columns={columns}
        dataSource={rows}
        pagination={false}
        scroll={{ x: "max-content" }}
        locale={{ emptyText: "The prediction returned no displayable parts." }}
      />
    </section>
  );
};
