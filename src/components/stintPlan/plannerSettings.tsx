import { Card, Checkbox, Form, InputNumber, Space } from "antd";
import React from "react";

export interface PlannerSettings {
  fuelTankMinimum: number;
  useFuelTankMinimum: boolean;
  pitStopExtra: number;
  usePitStopExtra: boolean;
  showAllFields: boolean;
  autoCalculate: boolean;
}

export const defaultPlannerSettings: PlannerSettings = {
  fuelTankMinimum: 1,
  useFuelTankMinimum: true,
  pitStopExtra: 1,
  usePitStopExtra: true,
  showAllFields: false,
  autoCalculate: true,
};

const storageKey = "stintPlannerSettings";

export const loadPlannerSettings = (): PlannerSettings => {
  try {
    const stored = localStorage.getItem(storageKey);
    if (!stored) return defaultPlannerSettings;
    const parsed: unknown = JSON.parse(stored);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("fuelTankMinimum" in parsed) ||
      typeof parsed.fuelTankMinimum !== "number" ||
      !Number.isFinite(parsed.fuelTankMinimum) ||
      parsed.fuelTankMinimum < 0 ||
      ("useFuelTankMinimum" in parsed && typeof parsed.useFuelTankMinimum !== "boolean") ||
      !("pitStopExtra" in parsed) ||
      typeof parsed.pitStopExtra !== "number" ||
      !Number.isFinite(parsed.pitStopExtra) ||
      parsed.pitStopExtra < 0 ||
      ("usePitStopExtra" in parsed && typeof parsed.usePitStopExtra !== "boolean") ||
      !("showAllFields" in parsed) ||
      typeof parsed.showAllFields !== "boolean" ||
      ("autoCalculate" in parsed && typeof parsed.autoCalculate !== "boolean")
    ) {
      throw new Error("Invalid stint planner settings");
    }
    return {
      fuelTankMinimum: parsed.fuelTankMinimum,
      useFuelTankMinimum:
        "useFuelTankMinimum" in parsed && typeof parsed.useFuelTankMinimum === "boolean"
          ? parsed.useFuelTankMinimum
          : defaultPlannerSettings.useFuelTankMinimum,
      pitStopExtra: parsed.pitStopExtra,
      usePitStopExtra:
        "usePitStopExtra" in parsed && typeof parsed.usePitStopExtra === "boolean"
          ? parsed.usePitStopExtra
          : defaultPlannerSettings.usePitStopExtra,
      showAllFields: parsed.showAllFields,
      autoCalculate:
        "autoCalculate" in parsed && typeof parsed.autoCalculate === "boolean"
          ? parsed.autoCalculate
          : defaultPlannerSettings.autoCalculate,
    };
  } catch (error) {
    console.warn("Failed to load stint planner settings from localStorage", error);
    return defaultPlannerSettings;
  }
};

export const savePlannerSettings = (settings: PlannerSettings) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch (error) {
    console.warn("Failed to save stint planner settings to localStorage", error);
  }
};

export const FuelTankMinimumControl: React.FC<{
  settings: PlannerSettings;
  onChange: (settings: PlannerSettings) => void;
  visible?: boolean;
}> = ({ settings, onChange, visible = true }) => (
  <Space align="center">
    <Checkbox
      checked={settings.useFuelTankMinimum}
      onChange={(event) => onChange({ ...settings, useFuelTankMinimum: event.target.checked })}
    >
      Use fuel tank minimum
    </Checkbox>
    {/* Remount the input when Activity restores its disconnected effects. */}
    {visible && (
      <InputNumber
        aria-label="Fuel tank minimum (litres)"
        min={0}
        step={0.1}
        value={settings.fuelTankMinimum}
        onChange={(value) => {
          if (value !== null && Number.isFinite(value) && value >= 0) {
            onChange({ ...settings, fuelTankMinimum: value });
          }
        }}
      />
    )}
    <span>litres</span>
  </Space>
);

export const PitStopExtraControl: React.FC<{
  settings: PlannerSettings;
  onChange: (settings: PlannerSettings) => void;
  visible?: boolean;
}> = ({ settings, onChange, visible = true }) => (
  <Space align="center">
    <Checkbox
      checked={settings.usePitStopExtra}
      onChange={(event) => onChange({ ...settings, usePitStopExtra: event.target.checked })}
    >
      Use pit stop extra
    </Checkbox>
    {/* Remount the input when Activity restores its disconnected effects. */}
    {visible && (
      <InputNumber
        aria-label="Pit stop extra (seconds)"
        min={0}
        step={0.1}
        value={settings.pitStopExtra}
        onChange={(value) => {
          if (value !== null && Number.isFinite(value) && value >= 0) {
            onChange({ ...settings, pitStopExtra: value });
          }
        }}
      />
    )}
    <span>seconds</span>
  </Space>
);

export const PlannerSettingsMenu: React.FC<{
  settings: PlannerSettings;
  onChange: (settings: PlannerSettings) => void;
}> = ({ settings, onChange }) => (
  <Card title="Settings" style={{ maxWidth: 600 }}>
    <Form layout="vertical">
      <Form.Item extra="This will be deducted from the actual fuel tank volume when computing consumption.">
        <FuelTankMinimumControl settings={settings} onChange={onChange} />
      </Form.Item>
      <Form.Item extra="This will be added to the pit lane time of a selected track to simulate the time for stopping and accelerating the car around the pit box.">
        <PitStopExtraControl settings={settings} onChange={onChange} />
      </Form.Item>
      <Form.Item extra="When true all input fields are shown (used for debugging).">
        <Checkbox
          checked={settings.showAllFields}
          onChange={(event) => onChange({ ...settings, showAllFields: event.target.checked })}
        >
          Show all fields
        </Checkbox>
      </Form.Item>
      <Form.Item extra="Recalculate automatically when planner inputs change, keeping the previous result until the new one arrives.">
        <Checkbox
          checked={settings.autoCalculate}
          onChange={(event) => onChange({ ...settings, autoCalculate: event.target.checked })}
        >
          Auto calculate
        </Checkbox>
      </Form.Item>
    </Form>
  </Card>
);
