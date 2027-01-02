import {
  PredictExpertParam,
  PredictExpertParamSchema,
  PitRule,
  TireChangeMode,
} from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_pb";
import { create } from "@bufbuild/protobuf";
import { Duration, DurationSchema } from "@bufbuild/protobuf/wkt";
import { defaultPlannerSettings, PlannerSettings } from "./plannerSettings";

type OptionalNumber = number | null | undefined;

export const tireChanges = [
  { value: TireChangeMode.UNSPECIFIED, label: "Unspecified" },
  { value: TireChangeMode.NONE, label: "None" },
  { value: TireChangeMode.ALL, label: "All tyres" },
  { value: TireChangeMode.LEFT, label: "Left side" },
  { value: TireChangeMode.RIGHT, label: "Right side" },
  { value: TireChangeMode.FRONT, label: "Front" },
  { value: TireChangeMode.REAR, label: "Rear" },
];

interface StintValues {
  avgLaptime?: OptionalNumber;
  lps?: OptionalNumber;
  inLaptime?: OptionalNumber;
  outLaptime?: OptionalNumber;
  lapConsumption?: OptionalNumber;
  tireChangeMode?: TireChangeMode;
  driverChange?: boolean;
}

export interface PlannerValues {
  race?: {
    duration?: OptionalNumber;
    session?: OptionalNumber;
    lc?: OptionalNumber;
    laps?: OptionalNumber;
    pitRule?: PitRule;
  };
  stints?: StintValues[];
  car?: {
    currentTrackPos?: OptionalNumber;
    inPit?: boolean;
    stintLap?: OptionalNumber;
    remainLapTime?: OptionalNumber;
  };
  fuel?: { tankVolume?: OptionalNumber; refuelRate?: OptionalNumber };
  pit?: { overall?: OptionalNumber; lane?: OptionalNumber };
  pitTimeMode?: "overall" | "lane";
  carTireChange?: {
    leftSide?: OptionalNumber;
    rightSide?: OptionalNumber;
    front?: OptionalNumber;
    rear?: OptionalNumber;
    all?: OptionalNumber;
  };
  driverChangeDuration?: OptionalNumber;
}

export const initialPlannerValues: PlannerValues = {
  race: { duration: 3600 },
  stints: [{ lps: 10, avgLaptime: 60 }],
  pit: { overall: 45 },
  pitTimeMode: "overall",
  driverChangeDuration: 30,
};

const numberValue = (value: OptionalNumber, label: string, max: number, integer = false) => {
  if (value == null) return undefined;
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > max ||
    (integer && !Number.isInteger(value))
  ) {
    throw new Error(
      `${label} must be a non-negative ${integer ? "whole number" : "number"} no greater than ${max}.`,
    );
  }
  return value;
};

const count = (value: OptionalNumber, label: string) => numberValue(value, label, 2147483647, true);
const scalar = (value: OptionalNumber, label: string) => numberValue(value, label, 3.402823466e38);

const duration = (value: OptionalNumber, label: string) => {
  const seconds = numberValue(value, label, 315576000000);
  if (seconds === undefined) return undefined;
  const whole = Math.floor(seconds);
  const nanos = Math.round((seconds - whole) * 1e9);
  return create(DurationSchema, {
    seconds: BigInt(whole + Math.floor(nanos / 1e9)),
    nanos: nanos % 1e9,
  });
};

export const calculateStintConsumption = (tankVolume: number, laps: number) =>
  Math.floor(Math.round(tankVolume * 100) / laps) / 100;

export const usableTankVolume = (tankVolume: number, settings: PlannerSettings) =>
  Math.max(0, tankVolume - (settings.useFuelTankMinimum ? settings.fuelTankMinimum : 0));

const stintParam = (stint: StintValues, index: number, availableTank: number | undefined) => {
  const label = `Stint ${index + 1}`;
  const lps = count(stint.lps, `${label} laps per stint`);
  const average = duration(stint.avgLaptime, `${label} average lap time`);
  if (!lps || !average || (average.seconds === 0n && average.nanos === 0)) {
    throw new Error(`${label} needs a positive lap time and at least one lap.`);
  }
  let consumption = scalar(stint.lapConsumption, `${label} fuel per lap`);
  if (consumption === undefined || consumption === 0) {
    if (availableTank === undefined) {
      throw new Error(
        `Enter an available tank volume to calculate ${label.toLowerCase()} fuel per lap.`,
      );
    }
    consumption = calculateStintConsumption(availableTank, lps);
  }
  return {
    avgLaptime: average,
    lps,
    inLaptime: duration(stint.inLaptime, `${label} in-lap time`),
    outLaptime: duration(stint.outLaptime, `${label} out-lap time`),
    lapConsumption: consumption,
    tireChangeMode: stint.tireChangeMode,
    driverChange: stint.driverChange,
  };
};

// Stored numbers may be single precision, so trailing noise is cut off.
const rounded = (value: number) => Number(value.toPrecision(7));
// Proto scalars default to 0, which stands for "not entered" here.
const optional = (value: number | undefined) => (value ? rounded(value) : undefined);
const seconds = (value: Duration | undefined) =>
  value ? Number(value.seconds) + value.nanos / 1e9 : undefined;

/** Reverse of buildPlannerParam */
export const plannerValuesFromParam = (
  param: PredictExpertParam,
  settings: PlannerSettings = defaultPlannerSettings,
): PlannerValues => {
  const { race, car, fuel, pit, carTireChange } = param;
  // the stored tank volume is the usable one
  const reserve = settings.useFuelTankMinimum ? settings.fuelTankMinimum : 0;
  return {
    race: {
      duration: seconds(race?.duration),
      session: seconds(race?.session),
      lc: optional(race?.lc),
      laps: optional(race?.laps),
      pitRule: race?.pitRule || undefined,
    },
    stints: param.stints.map((stint) => ({
      avgLaptime: seconds(stint.avgLaptime),
      lps: optional(stint.lps),
      inLaptime: seconds(stint.inLaptime),
      outLaptime: seconds(stint.outLaptime),
      lapConsumption: optional(stint.lapConsumption),
      tireChangeMode: stint.tireChangeMode || undefined,
      driverChange: stint.driverChange,
    })),
    car: {
      currentTrackPos: optional(car?.currentTrackPos),
      inPit: car?.inPit,
      stintLap: optional(car?.stintLap),
      remainLapTime: seconds(car?.remainLapTime),
    },
    fuel: {
      tankVolume: fuel?.tankVolume ? rounded(fuel.tankVolume + reserve) : undefined,
      refuelRate: optional(fuel?.refuelRate),
    },
    pit: { overall: seconds(pit?.overall), lane: seconds(pit?.lane) },
    pitTimeMode: pit?.lane && !pit.overall ? "lane" : "overall",
    carTireChange: {
      leftSide: seconds(carTireChange?.leftSide),
      rightSide: seconds(carTireChange?.rightSide),
      front: seconds(carTireChange?.front),
      rear: seconds(carTireChange?.rear),
      all: seconds(carTireChange?.all),
    },
    driverChangeDuration: seconds(param.driverChangeDuration),
  };
};

export const buildPlannerParam = (
  values: PlannerValues,
  settings: PlannerSettings = defaultPlannerSettings,
) => {
  const raceDuration = duration(values.race?.duration, "Remaining race duration");
  const laps = count(values.race?.laps, "Total race laps");
  if ((!raceDuration || (raceDuration.seconds === 0n && raceDuration.nanos === 0)) && !laps) {
    throw new Error("Enter a positive race duration or total number of race laps.");
  }

  const stintValues = values.stints;
  if (!stintValues?.length) throw new Error("Add at least one stint.");
  const tankVolume = scalar(values.fuel?.tankVolume, "Available tank volume");
  const availableTank =
    tankVolume === undefined ? undefined : usableTankVolume(tankVolume, settings);
  const stints = stintValues.map((stint, index) => stintParam(stint, index, availableTank));
  const pitLane = values.pitTimeMode === "lane" ? values.pit?.lane : undefined;
  const validatedLane = numberValue(pitLane, "Pit lane time", 315576000000);
  const common = {
    race: {
      duration: raceDuration,
      session: duration(values.race?.session, "Current session time"),
      lc: count(values.race?.lc, "Completed laps"),
      laps,
      pitRule: values.race?.pitRule,
    },
    car: {
      currentTrackPos: scalar(values.car?.currentTrackPos, "Current track position"),
      inPit: values.car?.inPit,
      stintLap: count(values.car?.stintLap, "Current stint lap"),
      remainLapTime: duration(values.car?.remainLapTime, "Remaining lap time"),
    },
    fuel: {
      tankVolume: availableTank,
      refuelRate: scalar(values.fuel?.refuelRate, "Refuelling rate"),
    },
    pit: {
      overall:
        values.pitTimeMode !== "lane"
          ? duration(values.pit?.overall, "Overall pit time")
          : undefined,
      lane: validatedLane === undefined ? undefined : duration(validatedLane, "Pit lane time"),
    },
  };

  return create(PredictExpertParamSchema, {
    ...common,
    stints,
    carTireChange: {
      leftSide: duration(values.carTireChange?.leftSide, "Left tyre change time"),
      rightSide: duration(values.carTireChange?.rightSide, "Right tyre change time"),
      front: duration(values.carTireChange?.front, "Front tyre change time"),
      rear: duration(values.carTireChange?.rear, "Rear tyre change time"),
      all: duration(values.carTireChange?.all, "All tyre change time"),
    },
    driverChangeDuration: duration(values.driverChangeDuration, "Driver change time"),
  });
};
