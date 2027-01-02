import { PredictService } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_service_pb";
import { PredictExpertParam } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_pb";
import { Alert, Form, Layout, Menu, Typography } from "antd";
import React, { Activity, useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useMatch,
  useSearchParams,
} from "react-router";
import { FuelCalculator } from "../components/stintPlan/fuelCalculator";
import { PlannerInputs } from "../components/stintPlan/plannerInputs";
import { PlannerValues, plannerValuesFromParam } from "../components/stintPlan/plannerRequest";
import {
  loadPlannerSettings,
  PlannerSettings,
  PlannerSettingsMenu,
  savePlannerSettings,
} from "../components/stintPlan/plannerSettings";
import { LoadedPlan, SavedPlans } from "../components/stintPlan/savedPlans";
import { useAppSelector } from "../stores";
import { useClient } from "../utils/useClient";

const { Content, Sider } = Layout;

export const StintPlanPage: React.FC = () => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [settings, setSettings] = useState(loadPlannerSettings);
  const updateSettings = (next: PlannerSettings) => {
    setSettings(next);
    savePlannerSettings(next);
  };
  const planner = useMatch("/plan/:planner")?.params.planner;
  const showPlanner = planner === "stint-planner";
  const loggedIn = useAppSelector((state) => state.userInfo.loggedIn);
  const showSavedPlans = planner === "saved-plans";
  // owned here because the saved plans read and write the planner inputs
  const [plannerForm] = Form.useForm<PlannerValues>();
  const [plan, setPlan] = useState<LoadedPlan>();
  const [loadCount, setLoadCount] = useState(0);
  const [loadedParam, setLoadedParam] = useState<PredictExpertParam>();
  const [sharedLoadError, setSharedLoadError] = useState<string>();
  const client = useClient(PredictService);
  const clientRef = useRef(client);
  const ignoredSharedPlanUuid = useRef<string>();
  const sharedPlanUuid = searchParams.get("uuid");

  useEffect(() => {
    if (!sharedPlanUuid) {
      ignoredSharedPlanUuid.current = undefined;
      return;
    }
    if (
      !showPlanner ||
      ignoredSharedPlanUuid.current === sharedPlanUuid ||
      plan?.uuid === sharedPlanUuid
    )
      return;
    setSharedLoadError(undefined);
    return clientRef.current.loadStoredParam({ uuid: { id: sharedPlanUuid } }, (err, response) => {
      if (err) {
        setSharedLoadError(`Unable to open the shared plan: ${err.message}`);
        return;
      }
      if (!response.param?.param) {
        setSharedLoadError("Unable to open the shared plan: it has no data.");
        return;
      }
      const entry = response.param;
      Object.entries(plannerValuesFromParam(entry.param!, settings)).forEach(([key, value]) =>
        plannerForm.setFieldValue(key as keyof PlannerValues, value),
      );
      setPlan({
        uuid: entry.uuid?.id ?? sharedPlanUuid,
        name: entry.name,
        description: entry.description,
        isPublic: entry.isPublic,
        isEditable: entry.isEditable,
      });
      setLoadedParam(entry.param);
      setLoadCount((count) => count + 1);
    });
  }, [showPlanner, sharedPlanUuid, plan?.uuid, settings]);

  return (
    <Layout>
      <Sider theme="light" width={170}>
        <Menu
          theme="light"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={[
            {
              key: "/plan/fuel-calculator",
              label: <Link to="/plan/fuel-calculator">Fuel calculator</Link>,
            },
            {
              key: "/plan/stint-planner",
              label: <Link to="/plan/stint-planner">Stint planner</Link>,
            },
            {
              key: "/plan/saved-plans",
              label: <Link to="/plan/saved-plans">Saved plans</Link>,
            },
            {
              key: "/plan/settings",
              label: <Link to="/plan/settings">Settings</Link>,
            },
          ]}
        />
      </Sider>
      <Content style={{ padding: "0 16px" }}>
        <Activity mode={planner === "fuel-calculator" ? "visible" : "hidden"}>
          <FuelCalculator
            visible={planner === "fuel-calculator"}
            settings={settings}
            onSettingsChange={updateSettings}
          />
        </Activity>
        <div hidden={!showPlanner}>
          <PlannerInputs
            form={plannerForm}
            loadCount={loadCount}
            loadedParam={loadedParam}
            visible={showPlanner}
            settings={settings}
            plan={plan}
            loggedIn={loggedIn}
            onSettingsChange={updateSettings}
            onPlanReset={() => {
              ignoredSharedPlanUuid.current = sharedPlanUuid ?? undefined;
              setSharedLoadError(undefined);
              setPlan(undefined);
              setLoadedParam(undefined);
            }}
          />
        </div>
        {showPlanner && sharedLoadError && (
          <Alert type="error" showIcon title={sharedLoadError} style={{ marginBottom: 16 }} />
        )}
        {showSavedPlans && (
          <SavedPlans
            form={plannerForm}
            settings={settings}
            plan={plan}
            loggedIn={loggedIn}
            onPlanChange={setPlan}
            onLoaded={(param) => {
              setLoadedParam(param);
              setLoadCount((count) => count + 1);
            }}
          />
        )}
        {planner === "settings" && (
          <PlannerSettingsMenu settings={settings} onChange={updateSettings} />
        )}
        <Routes>
          <Route index element={<Navigate to="fuel-calculator" replace />} />
          <Route
            path=":planner"
            element={
              planner !== "fuel-calculator" &&
              planner !== "settings" &&
              !showPlanner &&
              !showSavedPlans ? (
                <Typography.Text>Planner not found.</Typography.Text>
              ) : null
            }
          />
        </Routes>
      </Content>
    </Layout>
  );
};
