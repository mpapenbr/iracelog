import {
  Alert,
  Card,
  Form,
  InputNumber,
  Select,
  Slider,
  Space,
  Table,
  Tabs,
  Typography,
} from "antd";
import React, { useState } from "react";
import { iRacingCarParams } from "../../utils/carparam";
import { carPresets } from "../../utils/carPresets";
import { lapTimeStringTenths } from "../../utils/output";
import { FuelTankMinimumControl, PlannerSettings } from "./plannerSettings";
import { TankPercentageSlider } from "./tankPercentageSlider";

const maxAmount = Number.MAX_SAFE_INTEGER / 100;
const timePresets = [20, 40].map((minutes) => ({
  label: `${minutes}m`,
  value: minutes * 60,
}));

const NearbyLaps: React.FC<{ tankCents: number; center: number }> = ({ tankCents, center }) => {
  const first = Math.max(1, center - 3);
  const last = Math.min(Number.MAX_SAFE_INTEGER, center + 3);
  const rows = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => {
    const laps = first + index;
    return { laps, consumption: (Math.floor(tankCents / laps) / 100).toFixed(2) };
  });

  return (
    <Table
      size="small"
      pagination={false}
      rowKey="laps"
      dataSource={rows}
      columns={[
        { title: "Laps", dataIndex: "laps" },
        { title: "Max fuel/lap (litres)", dataIndex: "consumption" },
      ]}
      onRow={(row) => ({ "aria-selected": row.laps === center })}
    />
  );
};

export const FuelCalculator: React.FC<{
  visible: boolean;
  settings: PlannerSettings;
  onSettingsChange: (settings: PlannerSettings) => void;
}> = ({ visible, settings, onSettingsChange }) => {
  const [tank, setTank] = useState<number | null>(100);
  const [carId, setCarId] = useState<number>();
  const [laps, setLaps] = useState<number | null>(10);
  const [totalTime, setTotalTime] = useState<number | null>(3600);
  const [lapTime, setLapTime] = useState<number | null>(60);
  const [consumption, setConsumption] = useState<number | null>(2);
  const [error, setError] = useState<string>();
  const car = iRacingCarParams.find((item) => item.carId === carId);
  const validTank = tank !== null && Number.isFinite(tank) && tank >= 0 && tank <= maxAmount;
  const tankCents = validTank
    ? Math.max(
        0,
        Math.round((tank - (settings.useFuelTankMinimum ? settings.fuelTankMinimum : 0)) * 100),
      )
    : undefined;
  const validLaps = laps !== null && Number.isSafeInteger(laps) && laps > 0;
  const validTimeInputs =
    totalTime !== null &&
    Number.isSafeInteger(totalTime) &&
    totalTime >= 0 &&
    totalTime <= maxAmount &&
    lapTime !== null &&
    Number.isFinite(lapTime) &&
    lapTime >= 0.01 &&
    lapTime <= maxAmount &&
    consumption !== null &&
    Number.isFinite(consumption) &&
    consumption >= 0 &&
    consumption <= maxAmount;
  const minimumLaps = validTimeInputs
    ? Math.ceil(Math.round(totalTime * 100) / Math.round(lapTime * 100))
    : undefined;
  const consumptionCents = validTimeInputs ? Math.round(consumption * 100) : undefined;
  const validTimeResult =
    minimumLaps !== undefined &&
    consumptionCents !== undefined &&
    Number.isSafeInteger(minimumLaps + 1) &&
    Number.isSafeInteger((minimumLaps + 1) * consumptionCents);
  const lapsPerTank =
    tankCents !== undefined && consumptionCents !== undefined && consumptionCents > 0
      ? Math.floor(tankCents / consumptionCents)
      : undefined;
  const selectCar = (id: number) => {
    const selected = iRacingCarParams.find((item) => item.carId === id);
    if (!selected || !Number.isFinite(selected.tankVolume) || selected.tankVolume <= 0) {
      setError(`Car preset ${id} has no valid tank capacity.`);
      return;
    }
    setError(undefined);
    setCarId(id);
    setTank(selected.tankVolume);
  };

  return (
    <Card title="Fuel calculator" style={{ maxWidth: 600 }}>
      {error && <Alert type="error" showIcon title={error} />}
      <Form layout="vertical">
        <Form.Item label="Fuel tank (litres)" htmlFor="fuel-calculator-tank">
          <Space.Compact block>
            <InputNumber
              id="fuel-calculator-tank"
              min={0}
              max={maxAmount}
              step={0.1}
              precision={2}
              value={tank}
              onChange={(value) =>
                setTank(
                  value === null
                    ? null
                    : Math.max(0, Math.min(value, car?.tankVolume ?? maxAmount)),
                )
              }
              style={{ width: "40%" }}
            />
            <Select
              aria-label="Car presets"
              placeholder="Select a car"
              options={carPresets}
              showSearch={{ optionFilterProp: "label" }}
              virtual={false}
              value={carId}
              onSelect={selectCar}
              style={{ width: "60%" }}
            />
          </Space.Compact>
        </Form.Item>
        {car && (
          <Form.Item label="Tank capacity (%)">
            <TankPercentageSlider capacity={car.tankVolume} tank={tank} onChange={setTank} />
          </Form.Item>
        )}
        {!validTank && <Alert type="warning" showIcon title="Enter a valid tank volume." />}
        <Tabs
          destroyOnHidden
          items={[
            {
              key: "per-lap",
              label: "Per Lap",
              children: (
                <section aria-label="Laps calculation">
                  <Typography.Title level={4}>Calculate fuel per lap</Typography.Title>
                  <Form.Item extra="Shared with planner settings.">
                    <FuelTankMinimumControl
                      settings={settings}
                      onChange={onSettingsChange}
                      visible={visible}
                    />
                  </Form.Item>
                  <Form.Item
                    label="Laps"
                    htmlFor="fuel-calculator-laps"
                    extra={
                      validLaps && laps > 50
                        ? "Slider capped at 50; calculations use the entered laps."
                        : "Slider range: 1–50 laps."
                    }
                  >
                    <InputNumber
                      id="fuel-calculator-laps"
                      min={1}
                      max={Number.MAX_SAFE_INTEGER}
                      precision={0}
                      step={1}
                      value={laps}
                      onChange={setLaps}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                  <Slider
                    ariaLabelForHandle="Laps slider"
                    min={1}
                    max={50}
                    step={1}
                    value={validLaps ? Math.min(laps, 50) : 1}
                    disabled={!validLaps}
                    onChange={setLaps}
                  />
                  {tankCents !== undefined && validLaps ? (
                    <>
                      <Typography.Paragraph>
                        Maximum fuel per lap: {(Math.floor(tankCents / laps) / 100).toFixed(2)}{" "}
                        litres
                      </Typography.Paragraph>
                      <NearbyLaps tankCents={tankCents} center={laps} />
                    </>
                  ) : (
                    <Typography.Paragraph>
                      Enter a valid tank volume and at least one whole lap.
                    </Typography.Paragraph>
                  )}
                  <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0 }}>
                    Maximum fuel per lap is rounded down to two decimal places.
                  </Typography.Paragraph>
                </section>
              ),
            },
            {
              key: "per-time",
              label: "Per Time",
              children: (
                <section aria-label="Time calculation">
                  <Form.Item extra="Shared with planner settings.">
                    <FuelTankMinimumControl
                      settings={settings}
                      onChange={onSettingsChange}
                      visible={visible}
                    />
                  </Form.Item>
                  <Form.Item label="Total time (seconds)" htmlFor="fuel-calculator-total-time">
                    <Space.Compact block>
                      <InputNumber
                        id="fuel-calculator-total-time"
                        min={0}
                        max={Math.floor(maxAmount)}
                        precision={0}
                        step={1}
                        value={totalTime}
                        onChange={setTotalTime}
                        style={{ flex: 1, minWidth: 0 }}
                      />
                      <Select
                        aria-label="Total time presets"
                        options={timePresets}
                        placeholder="Preset"
                        virtual={false}
                        style={{ width: 90 }}
                        value={
                          timePresets.some((preset) => preset.value === totalTime)
                            ? totalTime
                            : undefined
                        }
                        onSelect={setTotalTime}
                      />
                    </Space.Compact>
                  </Form.Item>
                  <Form.Item label="Lap time (seconds)" htmlFor="fuel-calculator-lap-time">
                    <InputNumber
                      id="fuel-calculator-lap-time"
                      min={0.01}
                      max={maxAmount}
                      precision={2}
                      value={lapTime}
                      onChange={setLapTime}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                  <Form.Item
                    label="Fuel consumption per lap (litres)"
                    htmlFor="fuel-calculator-lap-consumption"
                  >
                    <InputNumber
                      id="fuel-calculator-lap-consumption"
                      min={0}
                      max={maxAmount}
                      precision={2}
                      step={0.01}
                      value={consumption}
                      onChange={setConsumption}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                  {tankCents === undefined || !validTimeInputs ? (
                    <Typography.Paragraph>
                      Enter a valid tank volume, total time in whole seconds, positive lap time and
                      fuel consumption.
                    </Typography.Paragraph>
                  ) : !validTimeResult ? (
                    <Alert type="warning" showIcon title="The calculated result is too large." />
                  ) : (
                    <>
                      <Typography.Paragraph>
                        Minimum laps: {minimumLaps}; required fuel:{" "}
                        {((minimumLaps * consumptionCents) / 100).toFixed(2)} litres
                      </Typography.Paragraph>
                      <Table
                        size="small"
                        pagination={false}
                        rowKey="laps"
                        dataSource={[minimumLaps - 1, minimumLaps, minimumLaps + 1]
                          .filter((count) => count >= 0)
                          .map((count) => ({
                            laps: count,
                            lapTime: count > 0 ? lapTimeStringTenths(totalTime / count) : "-",
                            fuel: ((count * consumptionCents) / 100).toFixed(2),
                            refills:
                              count === 0 || consumptionCents === 0
                                ? "0"
                                : lapsPerTank
                                  ? String(Math.floor((count - 1) / lapsPerTank))
                                  : "Cannot complete a lap",
                          }))}
                        columns={[
                          { title: "Laps", dataIndex: "laps" },
                          { title: "Avg lap time", dataIndex: "lapTime" },
                          { title: "Fuel (litres)", dataIndex: "fuel" },
                          { title: "Refills", dataIndex: "refills" },
                        ]}
                        onRow={(row) => ({ "aria-selected": row.laps === minimumLaps })}
                      />
                      <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
                        Assumes a full tank at the start, refuelling between laps, and constant lap
                        times and consumption. Pit time is not included. Average lap times are
                        rounded to tenths of a second.
                      </Typography.Paragraph>
                    </>
                  )}
                </section>
              ),
            },
          ]}
        />
      </Form>
    </Card>
  );
};
