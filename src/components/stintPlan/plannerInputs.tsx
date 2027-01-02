import {
  CalculatorOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  ShareAltOutlined,
} from "@ant-design/icons";
import {
  PitRule,
  PredictResult,
} from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_pb";
import { PredictService } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_service_pb";
import {
  Alert,
  Button,
  Card,
  Col,
  ColProps,
  Collapse,
  Form,
  FormInstance,
  Input,
  InputNumber,
  message,
  Radio,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tooltip,
  theme,
  Typography,
} from "antd";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { LoadedPlan } from "./savedPlans";
import { PitTrackSelectContainer } from "../../container/PitTrackSelectContainer";
import { iRacingCarParams } from "../../utils/carparam";
import { carPresets } from "../../utils/carPresets";
import { lapTimeStringTenths } from "../../utils/output";
import { pitLaneSeconds } from "../../utils/pitTracks";
import { useClient } from "../../utils/useClient";
import {
  buildPlannerParam,
  calculateStintConsumption,
  initialPlannerValues,
  PlannerValues,
  tireChanges,
  usableTankVolume,
} from "./plannerRequest";
import { PlannerResults, ResultStint } from "./plannerResults";
import { PitStopExtraControl, PlannerSettings } from "./plannerSettings";
import { TankPercentageSlider } from "./tankPercentageSlider";

const pitRules = [
  { value: PitRule.UNSPECIFIED, label: "Unspecified" },
  { value: PitRule.PARALLEL_TIRE_CHANGE_REFUEL, label: "Tyres and refuelling in parallel" },
  { value: PitRule.SEQUENTIAL_TIRE_CHANGE_REFUEL, label: "Tyres and refuelling sequentially" },
];

const raceDurationPresets = [1, 2, 4, 6, 12, 24].map((hours) => ({
  label: `${hours}h`,
  value: hours * 3600,
}));
const tabOrder = ["race", "car", "position", "stints", "fuel", "service"];

interface NumberFieldProps {
  name: (string | number)[];
  label: string;
  integer?: boolean;
  extra?: string;
  compactLabel?: string;
  compactSpan?: number;
  colProps?: ColProps;
  onBlur?: () => void;
  onChange?: () => void;
}

const NumberField: React.FC<NumberFieldProps> = ({
  name,
  label,
  integer,
  extra,
  compactLabel,
  colProps,
  compactSpan,
  onBlur,
  onChange,
}) => (
  <Col xs={compactSpan ? 12 : 24} sm={compactSpan ? 8 : 12} lg={compactSpan ?? 8} {...colProps}>
    <Form.Item name={name} label={compactLabel ?? label} extra={extra}>
      <InputNumber
        aria-label={compactLabel ? label : undefined}
        min={0}
        step={integer ? 1 : 0.1}
        precision={integer ? 0 : undefined}
        onBlur={onBlur}
        onChange={onChange}
        style={{ width: "100%" }}
      />
    </Form.Item>
  </Col>
);

const StintFuelField: React.FC<{ lps?: number; lapConsumption?: number; tank?: number }> = ({
  lps,
  lapConsumption,
  tank,
}) => {
  const fuel = lps && lapConsumption ? lps * lapConsumption : undefined;
  // the tolerance ignores floating point noise of the multiplication
  const exceedsTank = fuel !== undefined && tank != null && fuel - tank > 1e-9;
  return (
    <Col xs={12} sm={8} lg={3}>
      <Form.Item
        label="L/stint"
        validateStatus={exceedsTank ? "warning" : undefined}
        help={exceedsTank ? "Exceeds tank volume" : undefined}
      >
        <Input readOnly aria-label="Fuel per stint (litres)" value={fuel?.toFixed(1) ?? ""} />
      </Form.Item>
    </Col>
  );
};

interface PlannerInputsProps {
  form: FormInstance<PlannerValues>;
  // changes whenever a stored plan was put into the form
  loadCount: number;
  loadedParam?: PredictExpertParam;
  visible: boolean;
  settings: PlannerSettings;
  plan?: LoadedPlan;
  loggedIn: boolean;
  onSettingsChange: (settings: PlannerSettings) => void;
  onPlanReset: () => void;
}

export const PlannerInputs: React.FC<PlannerInputsProps> = ({
  form,
  loadCount,
  loadedParam,
  visible,
  settings,
  plan,
  loggedIn,
  onSettingsChange,
  onPlanReset,
}) => {
  const navigate = useNavigate();
  const { token } = theme.useToken();
  const [messageApi, messageContextHolder] = message.useMessage();
  const [activeTab, setActiveTab] = useState("race");
  const [selectedPreset, setSelectedPreset] = useState<number>();
  const [selectedStint, setSelectedStint] = useState(0);
  const [resetCount, setResetCount] = useState(0);
  const [seenLoadCount, setSeenLoadCount] = useState(loadCount);
  if (seenLoadCount !== loadCount) {
    setSeenLoadCount(loadCount);
    setSelectedPreset(undefined);
    setSelectedStint(0);
  }
  const raceDuration = Form.useWatch(["race", "duration"], form);
  const selectedCar = iRacingCarParams.find((item) => item.carId === selectedPreset);
  const client = useClient(PredictService);
  const [result, setResult] = useState<PredictResult>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const cancelRequest = useRef<(() => void) | undefined>(undefined);
  const requestId = useRef(0);
  const calculatedLoadCount = useRef(0);

  const fillStintConsumption = (index: number, overwrite = false) => {
    const values: PlannerValues = form.getFieldsValue(true);
    const stint = values.stints?.[index];
    const tank = values.fuel?.tankVolume;
    if (
      !stint ||
      (!overwrite && stint.lapConsumption != null && stint.lapConsumption !== 0) ||
      tank == null ||
      !Number.isFinite(tank) ||
      tank < 0 ||
      stint.lps == null ||
      !Number.isSafeInteger(stint.lps) ||
      stint.lps <= 0
    )
      return;
    form.setFieldValue(
      ["stints", index, "lapConsumption"],
      calculateStintConsumption(usableTankVolume(tank, settings), stint.lps),
    );
  };

  const fillEmptyStints = () => {
    const values: PlannerValues = form.getFieldsValue(true);
    values.stints?.forEach((_, index) => fillStintConsumption(index));
  };

  const clearPrediction = () => {
    requestId.current += 1;
    cancelRequest.current?.();
    cancelRequest.current = undefined;
    setLoading(false);
    setResult(undefined);
    setError(undefined);
  };

  useEffect(() => {
    clearPrediction();
    return () => {
      requestId.current += 1;
      cancelRequest.current?.();
      cancelRequest.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (!visible) clearPrediction();
  }, [visible]);

  const calculate = (keepResult = false, loaded?: PredictExpertParam) => {
    requestId.current += 1;
    cancelRequest.current?.();
    cancelRequest.current = undefined;
    setLoading(false);
    if (!keepResult) setResult(undefined);
    setError(undefined);
    let param = loaded;
    if (!param) {
      fillEmptyStints();
      try {
        param = buildPlannerParam(form.getFieldsValue(true), settings);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to prepare the prediction.");
        return;
      }
    }

    const id = requestId.current;
    setLoading(true);
    const onResponse = (err: Error | undefined, response: { result?: PredictResult }) => {
      if (id !== requestId.current) return;
      cancelRequest.current = undefined;
      setLoading(false);
      if (err) {
        setError(`Prediction failed: ${err.message}`);
      } else if (!response.result) {
        setError("Prediction failed: the server returned no result.");
      } else {
        setResult(response.result);
      }
    };
    cancelRequest.current = client.predictRaceExpert({ param }, onResponse);
  };

  const predictionInputsChanged = () => {
    if (settings.autoCalculate) calculate(true);
    else clearPrediction();
  };

  useEffect(() => {
    if (visible && loadCount > 0 && loadedParam && calculatedLoadCount.current !== loadCount) {
      calculatedLoadCount.current = loadCount;
      calculate(false, loadedParam);
    }
  }, [loadCount, visible, loadedParam]);

  // Lap times and fuel per lap are not part of the result, so they come from the current stints.
  const applyResultStints = (resultStints: ResultStint[]) => {
    const current = (form.getFieldsValue(true) as PlannerValues).stints ?? [];
    form.setFieldValue(
      "stints",
      resultStints.map((stint, index) => ({
        ...current[Math.min(index, current.length - 1)],
        ...stint,
      })),
    );
    setSelectedStint(0);
    setActiveTab("stints");
    clearPrediction();
  };

  const selectPreset = (carId: number) => {
    const preset = iRacingCarParams.find((item) => item.carId === carId);
    if (!preset || !Number.isFinite(preset.tankVolume) || preset.tankVolume <= 0) {
      setError(`Car preset ${carId} has no valid tank capacity.`);
      return;
    }
    form.setFieldsValue({
      fuel: { tankVolume: preset.tankVolume, refuelRate: preset.refuelRate },
      carTireChange: {
        all: preset.changeAll,
        front: preset.changeFront,
        rear: preset.changeRear,
        leftSide: preset.changeLeft,
        rightSide: preset.changeRight,
      },
    });
    fillEmptyStints();
    setSelectedPreset(carId);
    predictionInputsChanged();
  };

  const share = async () => {
    if (!plan?.uuid) return;
    const url = new URL("/plan/stint-planner", window.location.origin);
    url.searchParams.set("uuid", plan.uuid);
    try {
      await navigator.clipboard.writeText(url.toString());
      messageApi.success("Plan link copied");
    } catch (err) {
      messageApi.error(
        `Unable to copy the plan link: ${err instanceof Error ? err.message : "clipboard unavailable"}.`,
      );
    }
  };

  const reset = () => {
    clearPrediction();
    form.resetFields();
    setSelectedPreset(undefined);
    setSelectedStint(0);
    setActiveTab("race");
    setResetCount((count) => count + 1);
    onPlanReset();
    navigate("/plan/stint-planner", { replace: true });
  };

  return (
    <div style={{ width: "100%", maxWidth: 1100 }}>
      {messageContextHolder}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          padding: "12px 0",
          background: token.colorBgLayout,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <Typography.Title level={3} ellipsis style={{ margin: 0 }}>
            {plan?.name ?? "Stint planner"}
          </Typography.Title>
          {plan?.description && (
            <Typography.Text type="secondary" ellipsis>
              {plan.description}
            </Typography.Text>
          )}
        </div>
        <Space.Compact>
          <Tooltip title="Calculate">
            <Button
              type="primary"
              shape="circle"
              aria-label="Calculate"
              icon={<CalculatorOutlined />}
              loading={loading}
              onClick={() => calculate()}
            />
          </Tooltip>
          <Tooltip title="Reset planner">
            <Button
              shape="circle"
              aria-label="Reset planner"
              icon={<ReloadOutlined />}
              onClick={reset}
            />
          </Tooltip>
          {loggedIn && plan?.uuid && (
            <Tooltip title="Copy share link">
              <Button
                shape="circle"
                aria-label="Share plan"
                icon={<ShareAltOutlined />}
                onClick={share}
              />
            </Tooltip>
          )}
        </Space.Compact>
      </div>
      {error && <Alert type="error" showIcon title="Unable to calculate" description={error} />}
      <Form
        form={form}
        layout="vertical"
        initialValues={initialPlannerValues}
        onValuesChange={predictionInputsChanged}
      >
        {/* remounted after a load: hidden inputs would keep showing their old values */}
        <Card key={`${loadCount}-${resetCount}`} style={{ marginTop: 16 }}>
          <Tabs
            activeKey={!settings.showAllFields && activeTab === "position" ? "race" : activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: "race",
                label: "Race",
                children: (
                  <>
                    <Row gutter={[16, 0]}>
                      <Col xs={24} sm={12} lg={8}>
                        <Form.Item
                          label="Remaining race duration (seconds)"
                          htmlFor="planner-race-duration"
                        >
                          <Space.Compact block>
                            <Form.Item name={["race", "duration"]} noStyle>
                              <InputNumber
                                id="planner-race-duration"
                                min={0}
                                step={60}
                                style={{ flex: 1, minWidth: 0 }}
                              />
                            </Form.Item>
                            <Select
                              aria-label="Race duration presets"
                              options={raceDurationPresets}
                              placeholder="Preset"
                              virtual={false}
                              style={{ width: 90 }}
                              value={
                                raceDurationPresets.some((preset) => preset.value === raceDuration)
                                  ? raceDuration
                                  : undefined
                              }
                              onSelect={(value) => {
                                form.setFieldValue(["race", "duration"], value);
                                predictionInputsChanged();
                              }}
                            />
                          </Space.Compact>
                        </Form.Item>
                      </Col>
                      {settings.showAllFields && (
                        <>
                          <NumberField
                            name={["race", "session"]}
                            label="Current session time (seconds)"
                          />
                          <NumberField name={["race", "lc"]} label="Completed laps" integer />
                        </>
                      )}
                      <NumberField
                        name={["race", "laps"]}
                        label="Total race laps"
                        integer
                        extra="Use 0 for a time-based race."
                      />
                      <Col xs={24} sm={12} lg={8}>
                        <Form.Item
                          name={["race", "pitRule"]}
                          label="Pit rule"
                          extra="Applies to tyre changes and refuelling."
                        >
                          <Select options={pitRules} placeholder="Select a pit rule" />
                        </Form.Item>
                      </Col>
                    </Row>
                    <div>
                      If both duration and total laps are set, the race ends at the first limit
                      reached.
                    </div>
                  </>
                ),
              },
              {
                key: "stints",
                label: "Stints",
                children: (
                  <Form.List name="stints">
                    {(fields, { add, remove, move }) => (
                      <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
                        {fields
                          .filter(
                            (_, index) => index === Math.min(selectedStint, fields.length - 1),
                          )
                          .map((field) => (
                            <Card key={field.key} title={`Stint ${field.name + 1}`}>
                              <Row gutter={[8, 0]} role="group" aria-label="Stint inputs">
                                <NumberField
                                  name={[field.name, "avgLaptime"]}
                                  label="Average lap time (seconds)"
                                  compactLabel="Avg lap (s)"
                                  compactSpan={3}
                                />
                                <NumberField
                                  name={[field.name, "inLaptime"]}
                                  label="In-lap time (seconds)"
                                  compactLabel="In lap (s)"
                                  compactSpan={3}
                                />
                                <NumberField
                                  name={[field.name, "outLaptime"]}
                                  label="Out-lap time (seconds)"
                                  compactLabel="Out lap (s)"
                                  compactSpan={3}
                                />
                                <NumberField
                                  name={[field.name, "lps"]}
                                  label="Laps per stint"
                                  compactLabel="Laps"
                                  compactSpan={2}
                                  integer
                                  onChange={() => fillStintConsumption(field.name, true)}
                                  onBlur={() => fillStintConsumption(field.name)}
                                />
                                <NumberField
                                  name={[field.name, "lapConsumption"]}
                                  label="Fuel per lap (litres)"
                                  compactLabel="L/lap"
                                  compactSpan={3}
                                  onBlur={() => fillStintConsumption(field.name)}
                                />
                                <Form.Item noStyle shouldUpdate>
                                  {() => {
                                    const values: PlannerValues = form.getFieldsValue(true);
                                    const stint = values.stints?.[field.name];
                                    return (
                                      <StintFuelField
                                        lps={stint?.lps ?? undefined}
                                        lapConsumption={stint?.lapConsumption ?? undefined}
                                        tank={values.fuel?.tankVolume ?? undefined}
                                      />
                                    );
                                  }}
                                </Form.Item>
                                <Col xs={12} sm={8} lg={5}>
                                  <Form.Item
                                    name={[field.name, "tireChangeMode"]}
                                    label="Tyre change"
                                  >
                                    <Select
                                      aria-label="Tyres changed after stint"
                                      options={tireChanges}
                                      placeholder="Select tyres"
                                    />
                                  </Form.Item>
                                </Col>
                                <Col xs={12} sm={8} lg={2}>
                                  <Form.Item
                                    name={[field.name, "driverChange"]}
                                    label="DC"
                                    valuePropName="checked"
                                  >
                                    <Switch aria-label="Driver change after stint" />
                                  </Form.Item>
                                </Col>
                              </Row>
                              <Typography.Text type="secondary">
                                Empty in/out times use the average lap time. Empty or zero fuel per
                                lap is calculated from tank volume and laps per stint.
                              </Typography.Text>
                            </Card>
                          ))}
                        <>
                          <Collapse
                            size="small"
                            defaultActiveKey="plan"
                            items={[
                              {
                                key: "plan",
                                label: "Stint table",
                                children: (
                                  <Form.Item noStyle shouldUpdate>
                                    {() => {
                                      const stintValues = form.getFieldsValue(true).stints;
                                      return (
                                        <section aria-label="Stint plan">
                                          <Table
                                            size="small"
                                            pagination={false}
                                            scroll={{ x: "max-content" }}
                                            dataSource={fields.map((field) => ({
                                              key: field.key,
                                              index: field.name,
                                              values: stintValues?.[field.name],
                                            }))}
                                            onRow={(row) => ({
                                              onClick: () => setSelectedStint(row.index),
                                              "aria-selected": row.index === selectedStint,
                                              style: {
                                                cursor: "pointer",
                                                background:
                                                  row.index === selectedStint
                                                    ? token.colorFillAlter
                                                    : undefined,
                                              },
                                            })}
                                            columns={[
                                              {
                                                title: "No.",
                                                render: (_, row) => (
                                                  <Button
                                                    type="link"
                                                    size="small"
                                                    aria-label={`Select stint ${row.index + 1}`}
                                                    aria-pressed={row.index === selectedStint}
                                                    onClick={() => setSelectedStint(row.index)}
                                                  >
                                                    {row.index + 1}
                                                  </Button>
                                                ),
                                              },
                                              {
                                                title: "Laps",
                                                render: (_, row) => row.values?.lps ?? "-",
                                              },
                                              {
                                                title: "Avg lap",
                                                render: (_, row) =>
                                                  row.values?.avgLaptime == null
                                                    ? "-"
                                                    : lapTimeStringTenths(row.values.avgLaptime),
                                              },
                                              {
                                                title: "Fuel/lap",
                                                render: (_, row) =>
                                                  row.values?.lapConsumption ?? "-",
                                              },
                                              {
                                                title: "In lap",
                                                render: (_, row) =>
                                                  row.values?.inLaptime == null
                                                    ? "-"
                                                    : lapTimeStringTenths(row.values.inLaptime),
                                              },
                                              {
                                                title: "Out lap",
                                                render: (_, row) =>
                                                  row.values?.outLaptime == null
                                                    ? "-"
                                                    : lapTimeStringTenths(row.values.outLaptime),
                                              },
                                              {
                                                title: "TC",
                                                render: (_, row) =>
                                                  tireChanges.find(
                                                    (option) =>
                                                      option.value === row.values?.tireChangeMode,
                                                  )?.label ?? "-",
                                              },
                                              {
                                                title: "DC",
                                                render: (_, row) =>
                                                  row.values?.driverChange ? "Yes" : "No",
                                              },
                                              {
                                                title: "Actions",
                                                render: (_, row) => (
                                                  <Space size={0}>
                                                    {([-1, 1] as const).map((direction) => {
                                                      const target = row.index + direction;
                                                      const up = direction === -1;
                                                      return (
                                                        <Button
                                                          key={direction}
                                                          type="text"
                                                          size="small"
                                                          icon={
                                                            up ? (
                                                              <ArrowUpOutlined />
                                                            ) : (
                                                              <ArrowDownOutlined />
                                                            )
                                                          }
                                                          aria-label={`Move stint ${row.index + 1} ${up ? "up" : "down"}`}
                                                          disabled={
                                                            target < 0 || target >= fields.length
                                                          }
                                                          onClick={(event) => {
                                                            event.stopPropagation();
                                                            move(row.index, target);
                                                            setSelectedStint((selected) =>
                                                              selected === row.index
                                                                ? target
                                                                : selected === target
                                                                  ? row.index
                                                                  : selected,
                                                            );
                                                          }}
                                                        />
                                                      );
                                                    })}
                                                    <Button
                                                      type="text"
                                                      size="small"
                                                      icon={<DeleteOutlined />}
                                                      aria-label={`Remove stint ${row.index + 1}`}
                                                      disabled={fields.length <= 1}
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        remove(row.index);
                                                        setSelectedStint((selected) =>
                                                          selected === row.index
                                                            ? Math.min(selected, fields.length - 2)
                                                            : selected > row.index
                                                              ? selected - 1
                                                              : selected,
                                                        );
                                                      }}
                                                    />
                                                  </Space>
                                                ),
                                              },
                                            ]}
                                          />
                                        </section>
                                      );
                                    }}
                                  </Form.Item>
                                ),
                              },
                            ]}
                          />
                          <Button
                            type="dashed"
                            icon={<PlusOutlined aria-hidden="true" />}
                            onClick={() => {
                              const current =
                                form.getFieldsValue(true).stints?.[
                                  Math.min(selectedStint, fields.length - 1)
                                ];
                              if (!current) {
                                setError("Unable to add stint: the selected stint was not found.");
                                return;
                              }
                              add({ ...current });
                              setSelectedStint(fields.length);
                            }}
                          >
                            Add stint
                          </Button>
                        </>
                      </Space>
                    )}
                  </Form.List>
                ),
              },
              ...(settings.showAllFields
                ? [
                    {
                      key: "position",
                      label: "Position",
                      children: (
                        <Row gutter={[16, 0]}>
                          <NumberField
                            name={["car", "currentTrackPos"]}
                            label="Current track position"
                          />
                          <NumberField
                            name={["car", "stintLap"]}
                            label="Current stint lap"
                            integer
                          />
                          <NumberField
                            name={["car", "remainLapTime"]}
                            label="Remaining lap time (seconds)"
                          />
                          <Col xs={24} sm={12} lg={8}>
                            <Form.Item
                              name={["car", "inPit"]}
                              label="Car is in the pits"
                              valuePropName="checked"
                            >
                              <Switch />
                            </Form.Item>
                          </Col>
                        </Row>
                      ),
                    },
                  ]
                : []),
              {
                key: "car",
                label: "Car",
                children: (
                  <Row gutter={[16, 0]}>
                    <Col xs={24} sm={12} lg={8}>
                      <Form.Item label="Presets">
                        <Select
                          aria-label="Presets"
                          options={carPresets}
                          placeholder="Select a preset"
                          showSearch={{ optionFilterProp: "label" }}
                          virtual={false}
                          value={selectedPreset}
                          onSelect={selectPreset}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={12} lg={8}>
                      <Form.Item
                        name={["fuel", "tankVolume"]}
                        label="Available tank volume (litres)"
                        extra={
                          settings.useFuelTankMinimum
                            ? `Predictions reserve ${settings.fuelTankMinimum} litres.`
                            : "Predictions use the full tank volume."
                        }
                        normalize={(value: number | null) =>
                          value === null || !selectedCar
                            ? value
                            : Math.max(0, Math.min(value, selectedCar.tankVolume))
                        }
                      >
                        <InputNumber
                          min={0}
                          step={0.1}
                          onBlur={fillEmptyStints}
                          style={{ width: "100%" }}
                        />
                      </Form.Item>
                    </Col>
                    {selectedCar && (
                      <Col xs={24} sm={12} lg={8}>
                        <Form.Item label="Tank capacity (%)">
                          <Form.Item noStyle shouldUpdate>
                            {() => (
                              <TankPercentageSlider
                                capacity={selectedCar.tankVolume}
                                tank={form.getFieldsValue(true).fuel?.tankVolume}
                                onChange={(value) => {
                                  form.setFieldValue(["fuel", "tankVolume"], value);
                                  predictionInputsChanged();
                                }}
                                onChangeComplete={fillEmptyStints}
                              />
                            )}
                          </Form.Item>
                        </Form.Item>
                      </Col>
                    )}
                    <NumberField
                      name={["fuel", "refuelRate"]}
                      label="Refuelling rate (litres/second)"
                    />
                    <Col span={24}>
                      <Row gutter={[16, 0]} role="group" aria-label="Tyre change times">
                        {(
                          [
                            ["leftSide", "Left"],
                            ["rightSide", "Right"],
                            ["front", "Front"],
                            ["rear", "Rear"],
                            ["all", "All"],
                          ] as const
                        ).map(([key, side]) => (
                          <NumberField
                            key={key}
                            name={["carTireChange", key]}
                            label={`${side} tyres (seconds)`}
                            compactLabel={`${side} tyres (s)`}
                            colProps={{ xs: 12, sm: 8, lg: { flex: "1 1 0" } }}
                          />
                        ))}
                      </Row>
                    </Col>
                  </Row>
                ),
              },
              {
                key: "fuel",
                label: "Pit",
                children: (
                  <Row gutter={[16, 0]}>
                    <Col xs={24}>
                      <Form.Item name="pitTimeMode" label="Pit time used for prediction">
                        <Radio.Group
                          options={[
                            { label: "Overall pit time", value: "overall" },
                            { label: "Pit lane time", value: "lane" },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <NumberField
                      name={["pit", "overall"]}
                      label="Overall pit time (seconds)"
                      compactLabel="Overall (s)"
                      colProps={{ xs: 12, sm: 4, lg: 4 }}
                    />
                    <NumberField
                      name={["pit", "lane"]}
                      label="Pit lane time (seconds)"
                      compactLabel="Pit lane (s)"
                      colProps={{ xs: 12, sm: 4, lg: 4 }}
                    />
                    <Col xs={24} sm={16}>
                      <PitTrackSelectContainer
                        onSelect={(track) => {
                          const extra = settings.usePitStopExtra ? settings.pitStopExtra : 0;
                          form.setFieldValue(
                            ["pit", "lane"],
                            Math.round((pitLaneSeconds(track) + extra) * 100) / 100,
                          );
                          predictionInputsChanged();
                        }}
                      />
                    </Col>
                    <Col xs={24}>
                      <Form.Item extra="Added to the pit lane time when a track is selected.">
                        <PitStopExtraControl
                          settings={settings}
                          visible={visible}
                          onChange={onSettingsChange}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
              {
                key: "service",
                label: "Service times",
                children: (
                  <Row gutter={[16, 0]}>
                    <NumberField
                      name={["driverChangeDuration"]}
                      label="Minimum driver change time (seconds)"
                    />
                  </Row>
                ),
              },
            ].sort((a, b) => tabOrder.indexOf(a.key) - tabOrder.indexOf(b.key))}
          />
        </Card>
      </Form>
      {result && <PlannerResults result={result} onUseAsInput={applyResultStints} />}
    </div>
  );
};
