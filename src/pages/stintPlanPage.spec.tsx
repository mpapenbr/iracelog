import {
  PitRule,
  PartSchema,
  PredictResult,
  PredictResultSchema,
  TireChangeMode,
} from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_pb";
import { PredictParamContainerSchema } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_service_pb";
import { EventSchema } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/event/v1/event_pb";
import { TrackSchema } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/track/v1/track_pb";
import { create } from "@bufbuild/protobuf";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { pitTracksSlice } from "../stores/grpc/slices/pitTracksSlice";
import { resetUserInfo, updateUserInfo, userInfoSlice } from "../stores/grpc/slices/userInfoSlice";
import { UserInfoSchema } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/user/v1/user_pb";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { StintPlanPage } from "./stintPlanPage";
import { buildPlannerParam } from "../components/stintPlan/plannerRequest";
import { PlannerResults } from "../components/stintPlan/plannerResults";
import { defaultPlannerSettings } from "../components/stintPlan/plannerSettings";
import { iRacingCarParams } from "../utils/carparam";

const clients = vi.hoisted(() => ({
  expert: vi.fn(),
  events: vi.fn(),
  tracks: vi.fn(),
  list: vi.fn(),
  load: vi.fn(),
  store: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("../utils/useClient", () => ({
  useClient: () => ({
    predictRaceExpert: clients.expert,
    getEvents: clients.events,
    getTracks: clients.tracks,
    listStoredParams: clients.list,
    loadStoredParam: clients.load,
    storeParam: clients.store,
    deleteStoredParam: clients.remove,
  }),
}));
vi.mock("../commons/globals", () => ({
  globalWamp: { backendConfig: { tenant: { id: "tenant" } } },
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  clients.expert.mockReset();
  clients.events.mockReset();
  clients.tracks.mockReset();
  localStorage.setItem(
    "stintPlannerSettings",
    JSON.stringify({ ...defaultPlannerSettings, autoCalculate: false }),
  );
});

const CurrentPath = () => {
  const location = useLocation();
  return <div data-testid="path">{location.pathname}</div>;
};

const createStore = (loggedIn: boolean) => {
  const store = configureStore({
    reducer: { pitTracks: pitTracksSlice.reducer, userInfo: userInfoSlice.reducer },
  });
  if (loggedIn) store.dispatch(updateUserInfo(create(UserInfoSchema)));
  return store;
};

const renderPage = (path: string, store = createStore(true)) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <CurrentPath />
        <Routes>
          <Route path="/plan/*" element={<StintPlanPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );

const enterManualStintFuel = () => {
  fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
  fireEvent.change(screen.getByLabelText("Fuel per lap (litres)"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("tab", { name: "Race" }));
};

// saving needs a valid plan; without a tank volume the fuel per lap has to be entered
const enterManualStintFuelOnPlanner = () => {
  fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
  enterManualStintFuel();
  fireEvent.click(screen.getByRole("link", { name: "Saved plans" }));
};

describe("Stint plan", () => {
  test("shows stint inputs in the requested compact order", () => {
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    const inputs = screen.getByRole("group", { name: "Stint inputs" });
    expect(
      Array.from(
        inputs.querySelectorAll('[role="spinbutton"], [role="combobox"], [role="switch"]'),
      ).map((element) => element.getAttribute("aria-label")),
    ).toEqual([
      "Average lap time (seconds)",
      "In-lap time (seconds)",
      "Out-lap time (seconds)",
      "Laps per stint",
      "Fuel per lap (litres)",
      "Tyres changed after stint",
      "Driver change after stint",
    ]);
    expect(
      Array.from(inputs.children).map((child) =>
        Array.from(child.classList).find((name) => name.startsWith("ant-col-lg-")),
      ),
    ).toEqual([
      "ant-col-lg-3",
      "ant-col-lg-3",
      "ant-col-lg-3",
      "ant-col-lg-2",
      "ant-col-lg-3",
      "ant-col-lg-3",
      "ant-col-lg-5",
      "ant-col-lg-2",
    ]);
  });

  test("shows the fuel per stint and warns when it exceeds the tank", () => {
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    const fuel = screen.getByLabelText("Fuel per lap (litres)");
    const stintFuel = screen.getByLabelText("Fuel per stint (litres)") as HTMLInputElement;
    expect(stintFuel.readOnly).toBe(true);
    fireEvent.change(fuel, { target: { value: "3" } });
    expect(stintFuel.value).toBe("30.0");
    expect(screen.queryByText("Exceeds tank volume")).toBeNull();
    fireEvent.change(fuel, { target: { value: "3.16" } });
    expect(stintFuel.value).toBe("31.6");
    expect(screen.getByText("Exceeds tank volume")).toBeTruthy();
  });

  test("fills stint consumption from the tank and preserves a filled value", () => {
    clients.expert.mockImplementation(() => () => {});
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(
      screen.getByText(/Enter an available tank volume to calculate stint 1 fuel per lap/),
    ).toBeTruthy();
    expect(clients.expert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    fireEvent.change(screen.getByLabelText("Laps per stint"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    const tank = screen.getByLabelText("Available tank volume (litres)");
    fireEvent.change(tank, { target: { value: "45" } });
    fireEvent.blur(tank);
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    const fuel = screen.getByLabelText("Fuel per lap (litres)") as HTMLInputElement;
    expect(Number(fuel.value)).toBe(3.66);
    fireEvent.change(screen.getByLabelText("Laps per stint"), { target: { value: "10" } });
    expect(Number(fuel.value)).toBe(4.4);
    fireEvent.change(fuel, { target: { value: "0" } });
    fireEvent.blur(fuel);
    expect(Number(fuel.value)).toBe(4.4);
    fireEvent.change(fuel, { target: { value: "2.25" } });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.stints[0].lapConsumption).toBe(2.25);
  });

  test("computes each expert stint using the enabled fuel minimum", () => {
    const values = {
      race: { duration: 3600 },
      fuel: { tankVolume: 45 },
      stints: [
        { avgLaptime: 60, lps: 12 },
        { avgLaptime: 60, lps: 10, lapConsumption: 0 },
        { avgLaptime: 60, lps: 10, lapConsumption: 2 },
      ],
    };
    const withMinimum = buildPlannerParam(values);
    expect(withMinimum.stints.map((stint) => stint.lapConsumption)).toEqual([
      expect.closeTo(3.66),
      expect.closeTo(4.4),
      2,
    ]);
    const withoutMinimum = buildPlannerParam(values, {
      fuelTankMinimum: 1,
      useFuelTankMinimum: false,
      pitStopExtra: 1,
      usePitStopExtra: true,
      showAllFields: false,
      autoCalculate: true,
    });
    expect(withoutMinimum.stints.map((stint) => stint.lapConsumption)).toEqual([3.75, 4.5, 2]);
    const emptyTank = buildPlannerParam({ ...values, fuel: { tankVolume: 0 } });
    expect(emptyTank.stints[0].lapConsumption).toBe(0);
  });

  test("orders the planner tabs, including debug tabs", () => {
    renderPage("/plan/stint-planner");
    const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs()).toEqual(["Race", "Car", "Stints", "Pit", "Service times"]);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show all fields" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    expect(tabs()).toEqual(["Race", "Car", "Position", "Stints", "Pit", "Service times"]);
  });

  test("shares the fuel minimum and checkbox across calculator tabs and settings", () => {
    const { unmount } = renderPage("/plan/fuel-calculator");
    const checkbox = () =>
      screen.getByRole("checkbox", { name: "Use fuel tank minimum" }) as HTMLInputElement;
    const amount = () =>
      screen.getByRole("spinbutton", { name: "Fuel tank minimum (litres)" }) as HTMLInputElement;
    const enabled = checkbox();
    const minimum = amount();
    expect(enabled.closest(".ant-space")).not.toBeNull();
    expect(enabled.closest(".ant-space")).toBe(minimum.closest(".ant-space"));
    expect((enabled as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Maximum fuel per lap: 9.90 litres")).toBeTruthy();

    fireEvent.change(minimum, { target: { value: "2.5" } });
    expect(screen.getByText("Maximum fuel per lap: 9.75 litres")).toBeTruthy();
    fireEvent.blur(minimum);
    fireEvent.click(enabled);
    expect(screen.getByText("Maximum fuel per lap: 10.00 litres")).toBeTruthy();
    const row = within(screen.getByRole("region", { name: "Laps calculation" })).getByRole("row", {
      selected: true,
    });
    expect(within(row).getAllByRole("cell")[1].textContent).toBe("10.00");

    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    expect(checkbox().checked).toBe(false);
    expect(Number(amount().value)).toBe(2.5);
    expect(checkbox().closest(".ant-space")).toBe(amount().closest(".ant-space"));
    fireEvent.change(screen.getByLabelText("Fuel tank (litres)"), { target: { value: "2" } });
    expect(screen.queryByText("Cannot complete a lap")).toBeNull();
    fireEvent.click(checkbox());
    expect(screen.getAllByText("Cannot complete a lap")).toHaveLength(3);
    fireEvent.change(amount(), { target: { value: "0" } });
    expect(screen.queryByText("Cannot complete a lap")).toBeNull();
    fireEvent.change(amount(), { target: { value: "3.5" } });
    fireEvent.blur(amount());
    fireEvent.click(screen.getByRole("tab", { name: "Per Lap" }));
    expect(checkbox().checked).toBe(true);
    expect(Number(amount().value)).toBe(3.5);
    expect(screen.getByText("Maximum fuel per lap: 0.00 litres")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    expect(checkbox().checked).toBe(true);
    expect(Number(amount().value)).toBe(3.5);
    fireEvent.click(checkbox());
    fireEvent.change(amount(), { target: { value: "0.5" } });
    fireEvent.blur(amount());
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    expect(checkbox().checked).toBe(false);
    expect(Number(amount().value)).toBe(0.5);
    expect(screen.getByText("Maximum fuel per lap: 0.20 litres")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(checkbox());
    fireEvent.change(amount(), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    expect(checkbox().checked).toBe(true);
    expect(Number(amount().value)).toBe(1.5);
    expect(screen.getAllByText("Cannot complete a lap")).toHaveLength(3);
    fireEvent.click(checkbox());
    unmount();
    renderPage("/plan/settings");
    expect(checkbox().checked).toBe(false);
    expect(Number(amount().value)).toBe(1.5);
  });

  test("preserves previously saved settings when the checkbox is added", () => {
    localStorage.setItem(
      "stintPlannerSettings",
      JSON.stringify({ fuelTankMinimum: 2.5, pitStopExtra: 3, showAllFields: true }),
    );
    renderPage("/plan/settings");
    expect(
      (screen.getByRole("checkbox", { name: "Use fuel tank minimum" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      Number(
        (screen.getByRole("spinbutton", { name: "Fuel tank minimum (litres)" }) as HTMLInputElement)
          .value,
      ),
    ).toBe(2.5);
    expect(
      Number((screen.getByLabelText("Pit stop extra (seconds)") as HTMLInputElement).value),
    ).toBe(3);
    expect(
      (screen.getByRole("checkbox", { name: "Show all fields" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByRole("checkbox", { name: "Auto calculate" }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  test("applies the shared fuel minimum checkbox to predictions", () => {
    clients.expert.mockImplementation(() => () => {});
    renderPage("/plan/settings");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Fuel tank minimum (litres)" }), {
      target: { value: "2.5" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Use fuel tank minimum" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "10" },
    });
    expect(screen.getByText("Predictions use the full tank volume.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.fuel.tankVolume).toBe(10);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Use fuel tank minimum" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[1][0].param.fuel.tankVolume).toBe(7.5);
  });

  test("configures and persists settings, including debug field visibility", () => {
    const { unmount } = renderPage("/plan/stint-planner");
    expect(screen.queryByLabelText("Current session time (seconds)")).toBeNull();
    expect(screen.queryByLabelText("Completed laps")).toBeNull();
    expect(screen.queryByRole("tab", { name: "Position" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    const fuel = screen.getByRole("spinbutton", {
      name: "Fuel tank minimum (litres)",
    }) as HTMLInputElement;
    const pit = screen.getByLabelText("Pit stop extra (seconds)") as HTMLInputElement;
    const show = screen.getByRole("checkbox", { name: "Show all fields" }) as HTMLInputElement;
    const auto = screen.getByRole("checkbox", { name: "Auto calculate" }) as HTMLInputElement;
    expect(Number(fuel.value)).toBe(1);
    expect(Number(pit.value)).toBe(1);
    expect(fuel.getAttribute("aria-valuemin")).toBe("0");
    expect(pit.getAttribute("aria-valuemin")).toBe("0");
    fireEvent.keyDown(fuel, { key: "ArrowUp" });
    expect(Number(fuel.value)).toBeCloseTo(1.1);
    fireEvent.keyDown(pit, { key: "ArrowUp" });
    expect(Number(pit.value)).toBeCloseTo(1.1);
    expect(show.checked).toBe(false);
    expect(auto.checked).toBe(false);
    fireEvent.change(fuel, { target: { value: "2.5" } });
    fireEvent.change(pit, { target: { value: "0.5" } });
    fireEvent.click(show);
    fireEvent.click(auto);
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    fireEvent.change(screen.getByLabelText("Current session time (seconds)"), {
      target: { value: "25" },
    });
    expect(screen.getByLabelText("Completed laps")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Position" }));
    fireEvent.change(screen.getByLabelText("Current track position"), {
      target: { value: "0.5" },
    });
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show all fields" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    expect(screen.queryByRole("tab", { name: "Position" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show all fields" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    expect(
      Number((screen.getByLabelText("Current session time (seconds)") as HTMLInputElement).value),
    ).toBe(25);
    fireEvent.click(screen.getByRole("tab", { name: "Position" }));
    expect(
      Number((screen.getByLabelText("Current track position") as HTMLInputElement).value),
    ).toBe(0.5);
    unmount();
    renderPage("/plan/settings");
    expect(
      Number(
        (screen.getByRole("spinbutton", { name: "Fuel tank minimum (litres)" }) as HTMLInputElement)
          .value,
      ),
    ).toBe(2.5);
    expect(
      Number((screen.getByLabelText("Pit stop extra (seconds)") as HTMLInputElement).value),
    ).toBe(0.5);
    expect(
      (screen.getByRole("checkbox", { name: "Show all fields" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByRole("checkbox", { name: "Auto calculate" }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  test("auto calculates changes while keeping the previous prediction visible", () => {
    localStorage.setItem(
      "stintPlannerSettings",
      JSON.stringify({ ...defaultPlannerSettings, autoCalculate: true }),
    );
    const callbacks: Array<
      (error: Error | undefined, response: { result?: PredictResult }) => void
    > = [];
    clients.expert.mockImplementation((_request, callback) => {
      callbacks.push(callback);
      return vi.fn();
    });
    renderPage("/plan/stint-planner");
    enterManualStintFuel();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    act(() => callbacks[0](undefined, { result: create(PredictResultSchema) }));
    expect(screen.getByRole("region", { name: "Prediction results" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Remaining race duration (seconds)"), {
      target: { value: "1800" },
    });

    expect(clients.expert).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("region", { name: "Prediction results" })).toBeTruthy();
    act(() => callbacks[1](undefined, { result: create(PredictResultSchema) }));
  });

  test("applies configured fuel reserve without negative available fuel", () => {
    clients.expert.mockImplementation(() => () => {});
    renderPage("/plan/settings");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Fuel tank minimum (litres)" }), {
      target: { value: "2.5" },
    });
    fireEvent.change(screen.getByLabelText("Pit stop extra (seconds)"), {
      target: { value: "0.5" },
    });
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    fireEvent.change(screen.getByLabelText("Fuel tank (litres)"), { target: { value: "2" } });
    expect(screen.getByText("Maximum fuel per lap: 0.00 litres")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    expect(screen.getAllByText("Cannot complete a lap")).toHaveLength(3);
    fireEvent.click(screen.getByRole("tab", { name: "Per Lap" }));
    fireEvent.change(screen.getByLabelText("Fuel tank (litres)"), { target: { value: "100" } });
    expect(screen.getByText("Maximum fuel per lap: 9.75 litres")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Pit" }));
    fireEvent.change(screen.getByLabelText("Pit lane time (seconds)"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("radio", { name: "Pit lane time" }));
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param).toMatchObject({
      fuel: { tankVolume: 0 },
      pit: { lane: { seconds: 20n, nanos: 0 } },
    });
  });

  test("opens the fuel calculator by default and supports direct links", () => {
    const { unmount } = renderPage("/plan");
    expect(screen.getByTestId("path").textContent).toBe("/plan/fuel-calculator");
    expect(screen.getByRole("link", { name: "Fuel calculator" }).getAttribute("href")).toBe(
      "/plan/fuel-calculator",
    );
    unmount();

    renderPage("/plan/fuel-calculator");
    expect(screen.getByLabelText("Laps")).toBeTruthy();
    expect(
      screen.queryByRole("spinbutton", { name: "Remaining race duration (seconds)" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Simple planner" })).toBeNull();
    expect(screen.getByRole("link", { name: "Stint planner" }).getAttribute("href")).toBe(
      "/plan/stint-planner",
    );
  });

  test("calculates nearby laps and consumption from the tank volume", () => {
    renderPage("/plan/fuel-calculator");
    const tank = screen.getByLabelText("Fuel tank (litres)") as HTMLInputElement;
    const laps = screen.getByLabelText("Laps") as HTMLInputElement;
    const lapsResult = within(screen.getByRole("region", { name: "Laps calculation" }));
    expect(Number(tank.value)).toBe(100);
    expect(screen.queryByRole("slider", { name: "Tank capacity (%)" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Consumption calculation" })).toBeNull();
    expect(screen.queryByLabelText("Fuel per lap (litres)")).toBeNull();

    fireEvent.change(laps, { target: { value: "3" } });
    expect(lapsResult.getByText("Maximum fuel per lap: 33.00 litres")).toBeTruthy();
    expect(
      lapsResult
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent),
    ).toEqual(["1", "2", "3", "4", "5", "6"]);
    fireEvent.change(tank, { target: { value: "90" } });
    expect(lapsResult.getByText("Maximum fuel per lap: 29.66 litres")).toBeTruthy();
    fireEvent.change(laps, { target: { value: "6" } });
    fireEvent.change(tank, { target: { value: "100" } });
    expect(lapsResult.getByText("Maximum fuel per lap: 16.50 litres")).toBeTruthy();
  });

  test("links the 1–50 laps slider to its input and allows larger entered values", () => {
    renderPage("/plan/fuel-calculator");
    const laps = screen.getByLabelText("Laps") as HTMLInputElement;
    const lapsSlider = screen.getByRole("slider", { name: "Laps slider" });
    expect(lapsSlider.getAttribute("aria-valuemin")).toBe("1");
    expect(lapsSlider.getAttribute("aria-valuemax")).toBe("50");
    fireEvent.keyDown(lapsSlider, { key: "ArrowRight", code: "ArrowRight", keyCode: 39 });
    expect(Number(laps.value)).toBe(11);
    fireEvent.keyDown(lapsSlider, { key: "End", code: "End", keyCode: 35 });
    expect(Number(laps.value)).toBe(50);
    fireEvent.keyDown(lapsSlider, { key: "Home", code: "Home", keyCode: 36 });
    expect(Number(laps.value)).toBe(1);
    fireEvent.change(laps, { target: { value: "500" } });
    expect(lapsSlider.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("Maximum fuel per lap: 0.19 litres")).toBeTruthy();
    expect(screen.getByText(/Slider capped at 50/)).toBeTruthy();
  });

  test("handles empty inputs and zero tank without invalid results", () => {
    renderPage("/plan/fuel-calculator");
    const tank = screen.getByLabelText("Fuel tank (litres)");
    const laps = screen.getByLabelText("Laps");
    fireEvent.change(tank, { target: { value: "0" } });
    expect(screen.getByText("Maximum fuel per lap: 0.00 litres")).toBeTruthy();
    fireEvent.change(laps, { target: { value: "" } });
    expect(screen.queryByText(/Maximum fuel per lap:/)).toBeNull();
    fireEvent.change(tank, { target: { value: "" } });
    expect(screen.getByText("Enter a valid tank volume.")).toBeTruthy();
  });

  test("calculates time-based fuel and lap-boundary refills using the shared tank", () => {
    renderPage("/plan/fuel-calculator");
    const tank = screen.getByLabelText("Fuel tank (litres)");
    const laps = screen.getByLabelText("Laps") as HTMLInputElement;
    fireEvent.change(laps, { target: { value: "7" } });
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));

    const totalTime = screen.getByLabelText("Total time (seconds)");
    const lapTime = screen.getByLabelText("Lap time (seconds)");
    const consumption = screen.getByLabelText("Fuel consumption per lap (litres)");
    fireEvent.change(totalTime, { target: { value: "241" } });
    fireEvent.change(lapTime, { target: { value: "60" } });
    fireEvent.change(consumption, { target: { value: "40" } });
    const result = within(screen.getByRole("region", { name: "Time calculation" }));
    expect(result.getByText("Minimum laps: 5; required fuel: 200.00 litres")).toBeTruthy();
    expect(
      result
        .getAllByRole("row")
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole("cell")
            .map((cell) => cell.textContent),
        ),
    ).toEqual([
      ["4", "01:00.3", "160.00", "1"],
      ["5", "00:48.2", "200.00", "2"],
      ["6", "00:40.2", "240.00", "2"],
    ]);

    fireEvent.change(tank, { target: { value: "30" } });
    expect(result.getAllByText("Cannot complete a lap")).toHaveLength(3);
    fireEvent.change(consumption, { target: { value: "0" } });
    expect(result.getByText("Minimum laps: 5; required fuel: 0.00 litres")).toBeTruthy();
    expect(result.getAllByText("0")).toHaveLength(3);

    fireEvent.click(screen.getByRole("tab", { name: "Per Lap" }));
    expect(Number((screen.getByLabelText("Laps") as HTMLInputElement).value)).toBe(7);
    expect(screen.getByText("Maximum fuel per lap: 4.14 litres")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    expect(Number((screen.getByLabelText("Total time (seconds)") as HTMLInputElement).value)).toBe(
      241,
    );
  });

  test("handles exact time boundaries and invalid time inputs", () => {
    renderPage("/plan/fuel-calculator");
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    const totalTime = screen.getByLabelText("Total time (seconds)");
    const lapTime = screen.getByLabelText("Lap time (seconds)");
    fireEvent.change(totalTime, { target: { value: "3" } });
    fireEvent.change(lapTime, { target: { value: "0.30" } });
    expect(screen.getByText("Minimum laps: 10; required fuel: 20.00 litres")).toBeTruthy();
    fireEvent.change(lapTime, { target: { value: "0.29" } });
    expect(screen.getByText("Minimum laps: 11; required fuel: 22.00 litres")).toBeTruthy();
    fireEvent.change(totalTime, { target: { value: "0" } });
    expect(screen.getByText("Minimum laps: 0; required fuel: 0.00 litres")).toBeTruthy();
    const rows = within(screen.getByRole("region", { name: "Time calculation" })).getAllByRole(
      "row",
    );
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getAllByRole("cell")[1].textContent).toBe("-");
    fireEvent.change(lapTime, { target: { value: "" } });
    expect(screen.queryByText(/Minimum laps:/)).toBeNull();
    expect(screen.getByText(/Enter a valid tank volume, total time/)).toBeTruthy();
  });

  test("applies integer total time presets next to the input", () => {
    renderPage("/plan/fuel-calculator");
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    const totalTime = screen.getByLabelText("Total time (seconds)") as HTMLInputElement;
    const presets = screen.getByRole("combobox", { name: "Total time presets" });
    expect(totalTime.closest(".ant-space-compact")).toBe(presets.closest(".ant-space-compact"));
    fireEvent.mouseDown(presets);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "20m",
      "40m",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "20m" }));
    expect(Number(totalTime.value)).toBe(1200);
    expect(screen.getByText("Minimum laps: 20; required fuel: 40.00 litres")).toBeTruthy();
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "40m" }));
    expect(Number(totalTime.value)).toBe(2400);
    expect(screen.getByText("Minimum laps: 40; required fuel: 80.00 litres")).toBeTruthy();
    fireEvent.change(totalTime, { target: { value: "60.5" } });
    expect(screen.queryByText(/Minimum laps:/)).toBeNull();
    fireEvent.blur(totalTime);
    expect(Number.isInteger(Number(totalTime.value))).toBe(true);
  });

  test("searches car presets and applies the percentage to the original tank capacity", async () => {
    renderPage("/plan/fuel-calculator");
    const tank = screen.getByLabelText("Fuel tank (litres)") as HTMLInputElement;
    const presets = screen.getByRole("combobox", { name: "Car presets" });
    fireEvent.mouseDown(presets);
    expect(screen.getAllByRole("option")[0].textContent).toBe("Default");
    fireEvent.change(presets, { target: { value: "mAzDa" } });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Global Mazda MX-5 Cup",
      "[Legacy] Mazda MX-5 Cup - 2010",
      "[Legacy] Mazda MX-5 Roadster - 2010",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "Global Mazda MX-5 Cup" }));
    await waitFor(() => expect(presets.getAttribute("aria-expanded")).toBe("false"));
    expect(Number(tank.value)).toBe(45);
    const slider = screen.getByRole("slider", { name: "Tank capacity (%)" });
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.change(tank, { target: { value: "22.55" } });
    expect(slider.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("50% (rounded)")).toBeTruthy();
    fireEvent.keyDown(slider, { key: "ArrowRight", code: "ArrowRight", keyCode: 39 });
    expect(Number(tank.value)).toBe(22.95);
    expect(slider.getAttribute("aria-valuenow")).toBe("51");
    fireEvent.keyDown(slider, { key: "End", code: "End", keyCode: 35 });
    expect(Number(tank.value)).toBe(45);
    fireEvent.keyDown(slider, { key: "Home", code: "Home", keyCode: 36 });
    expect(Number(tank.value)).toBe(0);
    fireEvent.change(tank, { target: { value: "90" } });
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.blur(tank);
    expect(Number(tank.value)).toBe(45);
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Default" }));
    expect(Number(tank.value)).toBe(60);
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
  });

  test("opens the stint planner directly", () => {
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Service times" }));
    expect(
      Number(
        (screen.getByLabelText("Minimum driver change time (seconds)") as HTMLInputElement).value,
      ),
    ).toBe(30);
    expect(screen.queryByRole("spinbutton", { name: "Laps" })).toBeNull();
    expect(screen.getByRole("link", { name: "Stint planner" }).closest("li")?.className).toContain(
      "ant-menu-item-selected",
    );
  });

  test("preserves fuel calculator inputs and car selection across planner submenus", async () => {
    renderPage("/plan/fuel-calculator");
    const presets = screen.getByRole("combobox", { name: "Car presets" });
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Default" }));
    await waitFor(() => expect(presets.getAttribute("aria-expanded")).toBe("false"));
    fireEvent.change(screen.getByLabelText("Fuel tank (litres)"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Laps"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("tab", { name: "Per Time" }));
    fireEvent.change(screen.getByLabelText("Total time (seconds)"), { target: { value: "1200" } });
    fireEvent.change(screen.getByLabelText("Lap time (seconds)"), { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("Fuel consumption per lap (litres)"), {
      target: { value: "2.5" },
    });

    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    expect(Number((screen.getByLabelText("Fuel tank (litres)") as HTMLInputElement).value)).toBe(
      30,
    );
    expect(
      screen.getByRole("slider", { name: "Tank capacity (%)" }).getAttribute("aria-valuenow"),
    ).toBe("50");
    expect(Number((screen.getByLabelText("Total time (seconds)") as HTMLInputElement).value)).toBe(
      1200,
    );
    expect(Number((screen.getByLabelText("Lap time (seconds)") as HTMLInputElement).value)).toBe(
      90,
    );
    expect(
      Number(
        (screen.getByLabelText("Fuel consumption per lap (litres)") as HTMLInputElement).value,
      ),
    ).toBe(2.5);
    fireEvent.click(screen.getByRole("tab", { name: "Per Lap" }));
    expect(Number((screen.getByLabelText("Laps") as HTMLInputElement).value)).toBe(12);
  });

  test("preserves expert inputs and cancels pending predictions when leaving the planner", async () => {
    const cancel = vi.fn();
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    clients.expert.mockImplementation((_request: unknown, callback: typeof respond) => {
      respond = callback;
      return cancel;
    });
    renderPage("/plan/stint-planner");
    fireEvent.change(screen.getByLabelText("Remaining race duration (seconds)"), {
      target: { value: "7200" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    const presets = screen.getByRole("combobox", { name: "Presets" });
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Default" }));
    await waitFor(() => expect(presets.getAttribute("aria-expanded")).toBe("false"));
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "45" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Pit" }));
    fireEvent.change(screen.getByLabelText("Pit lane time (seconds)"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Pit lane time" }));
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    fireEvent.change(screen.getByLabelText("Average lap time (seconds)"), {
      target: { value: "95" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    expect(cancel).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    act(() => respond(undefined, { result: create(PredictResultSchema) }));
    expect(screen.queryByRole("region", { name: "Prediction results" })).toBeNull();
    expect(
      Number((screen.getByLabelText("Average lap time (seconds)") as HTMLInputElement).value),
    ).toBe(95);
    expect(screen.getByRole("button", { name: "Remove stint 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Race" }));
    expect(
      Number(
        (screen.getByLabelText("Remaining race duration (seconds)") as HTMLInputElement).value,
      ),
    ).toBe(7200);
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    expect(
      screen.getByRole("slider", { name: "Tank capacity (%)" }).getAttribute("aria-valuenow"),
    ).toBe("75");
    fireEvent.click(screen.getByRole("tab", { name: "Pit" }));
    expect((screen.getByRole("radio", { name: "Pit lane time" }) as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[1][0].param).toMatchObject({
      race: { duration: { seconds: 7200n } },
      fuel: { tankVolume: 44 },
      pit: { lane: { seconds: 20n } },
      stints: [{ avgLaptime: { seconds: 60n } }, { avgLaptime: { seconds: 95n } }],
    });
  });

  test("copies the selected stint when adding and keeps the copies independent", async () => {
    clients.expert.mockImplementation(() => () => {});
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    const change = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    change("Average lap time (seconds)", "90");
    change("Laps per stint", "14");
    change("Fuel per lap (litres)", "2.25");
    change("In-lap time (seconds)", "94");
    change("Out-lap time (seconds)", "95");
    const selector = screen.getByRole("combobox", { name: "Tyres changed after stint" });
    fireEvent.mouseDown(selector);
    fireEvent.click(screen.getByText("Front", { selector: ".ant-select-item-option-content" }));
    await waitFor(() => expect(selector.getAttribute("aria-expanded")).toBe("false"));
    fireEvent.click(screen.getByRole("switch", { name: "Driver change after stint" }));

    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    expect(
      screen.getByRole("button", { name: "Select stint 2" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      Number((screen.getByLabelText("Average lap time (seconds)") as HTMLInputElement).value),
    ).toBe(90);
    expect(Number((screen.getByLabelText("Laps per stint") as HTMLInputElement).value)).toBe(14);
    expect(Number((screen.getByLabelText("Fuel per lap (litres)") as HTMLInputElement).value)).toBe(
      2.25,
    );
    expect(Number((screen.getByLabelText("In-lap time (seconds)") as HTMLInputElement).value)).toBe(
      94,
    );
    expect(
      Number((screen.getByLabelText("Out-lap time (seconds)") as HTMLInputElement).value),
    ).toBe(95);
    expect(
      screen
        .getByRole("switch", { name: "Driver change after stint" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    const secondRow = within(screen.getByRole("region", { name: "Stint plan" })).getAllByRole(
      "row",
    )[2];
    expect(within(secondRow).getAllByRole("cell")[6].textContent).toBe("Front");
    expect(within(secondRow).getAllByRole("cell")[2].textContent).toBe("01:30.0");

    change("Average lap time (seconds)", "100");
    change("Fuel per lap (litres)", "");
    fireEvent.click(screen.getByRole("switch", { name: "Driver change after stint" }));
    fireEvent.click(screen.getByRole("button", { name: "Select stint 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    expect(
      Number((screen.getByLabelText("Average lap time (seconds)") as HTMLInputElement).value),
    ).toBe(90);
    expect(Number((screen.getByLabelText("Fuel per lap (litres)") as HTMLInputElement).value)).toBe(
      2.25,
    );
    expect(
      screen
        .getByRole("switch", { name: "Driver change after stint" })
        .getAttribute("aria-checked"),
    ).toBe("true");

    change("Average lap time (seconds)", "110");
    fireEvent.click(screen.getByRole("button", { name: "Select stint 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    expect((screen.getByLabelText("Fuel per lap (litres)") as HTMLInputElement).value).toBe("");
    expect(
      screen
        .getByRole("switch", { name: "Driver change after stint" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.stints).toMatchObject([
      {
        avgLaptime: { seconds: 90n },
        lps: 14,
        lapConsumption: 2.25,
        tireChangeMode: TireChangeMode.FRONT,
        driverChange: true,
      },
      {
        avgLaptime: { seconds: 100n },
        lps: 14,
        lapConsumption: expect.closeTo(3.14),
        tireChangeMode: TireChangeMode.FRONT,
        driverChange: false,
      },
      {
        avgLaptime: { seconds: 110n },
        lps: 14,
        lapConsumption: 2.25,
        inLaptime: { seconds: 94n },
        outLaptime: { seconds: 95n },
        tireChangeMode: TireChangeMode.FRONT,
        driverChange: true,
      },
      {
        avgLaptime: { seconds: 100n },
        lps: 14,
        lapConsumption: expect.closeTo(3.14),
        tireChangeMode: TireChangeMode.FRONT,
        driverChange: false,
      },
    ]);
  });

  test("edits, selects, reorders and removes expert stints while retaining their values", () => {
    const cancel = vi.fn();
    clients.expert.mockImplementation(() => cancel);
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    const plan = within(screen.getByRole("region", { name: "Stint plan" }));
    const getRows = () =>
      plan
        .getAllByRole("row")
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole("cell")
            .map((cell) => cell.textContent),
        );
    const lapTime = () => screen.getByLabelText("Average lap time (seconds)") as HTMLInputElement;

    fireEvent.change(lapTime(), { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("Fuel per lap (litres)"), { target: { value: "2.1" } });
    fireEvent.change(screen.getByLabelText("In-lap time (seconds)"), { target: { value: "91" } });
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    expect(screen.getAllByLabelText("Average lap time (seconds)")).toHaveLength(1);
    expect(Number(lapTime().value)).toBe(90);
    fireEvent.change(lapTime(), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Fuel per lap (litres)"), { target: { value: "3.2" } });
    fireEvent.click(screen.getByRole("switch", { name: "Driver change after stint" }));
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    fireEvent.change(lapTime(), { target: { value: "110" } });
    expect(getRows().map((row) => [row[2], row[3], row[4], row[7]])).toEqual([
      ["01:30.0", "2.1", "01:31.0", "No"],
      ["01:40.0", "3.2", "01:31.0", "Yes"],
      ["01:50.0", "3.2", "01:31.0", "Yes"],
    ]);

    fireEvent.click(plan.getAllByRole("row")[1]);
    expect(Number(lapTime().value)).toBe(90);
    expect(plan.getByRole("button", { name: "Select stint 1" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    fireEvent.click(plan.getByRole("button", { name: "Move stint 3 up" }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(getRows().map((row) => row[2])).toEqual(["01:30.0", "01:50.0", "01:40.0"]);
    expect(Number(lapTime().value)).toBe(90);
    fireEvent.click(plan.getByRole("button", { name: "Move stint 1 down" }));
    expect(getRows().map((row) => row[2])).toEqual(["01:50.0", "01:30.0", "01:40.0"]);
    expect(Number(lapTime().value)).toBe(90);
    expect(plan.getByRole("button", { name: "Select stint 2" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(plan.getByRole("button", { name: "Move stint 1 down" }));
    expect(getRows().map((row) => row[2])).toEqual(["01:30.0", "01:50.0", "01:40.0"]);
    expect(Number(lapTime().value)).toBe(90);
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[1][0].param.stints).toMatchObject([
      {
        avgLaptime: { seconds: 90n },
        inLaptime: { seconds: 91n },
        lapConsumption: expect.closeTo(2.1),
      },
      { avgLaptime: { seconds: 110n } },
      { avgLaptime: { seconds: 100n }, lapConsumption: expect.closeTo(3.2), driverChange: true },
    ]);

    fireEvent.click(plan.getByRole("button", { name: "Remove stint 3" }));
    expect(Number(lapTime().value)).toBe(90);
    fireEvent.click(plan.getByRole("button", { name: "Remove stint 1" }));
    expect(Number(lapTime().value)).toBe(110);
    expect(plan.getByRole("button", { name: "Remove stint 1" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(plan.getByRole("button", { name: "Move stint 1 up" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(plan.getByRole("button", { name: "Move stint 1 down" }).hasAttribute("disabled")).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[2][0].param.stints).toMatchObject([
      { avgLaptime: { seconds: 110n }, lps: 10 },
    ]);
  });

  test("keeps Calculate available across planner tabs", () => {
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show all fields" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    const calculate = screen.getByRole("button", { name: "Calculate" });
    expect(calculate.hasAttribute("disabled")).toBe(false);
    expect(calculate.closest('[style*="position: sticky"]')).toBeTruthy();

    for (const tab of ["Race", "Stints", "Position", "Car", "Pit", "Service times"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      expect(screen.getByRole("button", { name: "Calculate" })).toBe(calculate);
    }
  });

  test("applies and edits car presets", async () => {
    const cancel = vi.fn();
    clients.expert.mockImplementation(() => cancel);
    renderPage("/plan/stint-planner");

    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Show all fields" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    fireEvent.click(screen.getByRole("tab", { name: "Position" }));
    fireEvent.change(screen.getByLabelText("Current track position"), {
      target: { value: "0.5" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    const presets = screen.getByRole("combobox", { name: "Presets" });
    fireEvent.mouseDown(presets);
    const options = screen.getAllByRole("option");
    const labels = options.map((option) => option.textContent ?? "");
    const regular = labels.slice(1).filter((label) => !label.startsWith("[Legacy]"));
    const legacy = labels.slice(1).filter((label) => label.startsWith("[Legacy]"));
    expect(labels).toHaveLength(iRacingCarParams.length);
    expect(labels).toEqual([
      "Default",
      ...regular.sort((a, b) => a.localeCompare(b)),
      ...legacy.sort((a, b) => a.localeCompare(b)),
    ]);
    expect(labels).toContain("Porsche 911 Cup (992.2)");
    expect(labels).toContain("[Legacy] Mazda MX-5 Cup - 2010");
    fireEvent.change(presets, { target: { value: "mAzDa" } });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Global Mazda MX-5 Cup",
      "[Legacy] Mazda MX-5 Cup - 2010",
      "[Legacy] Mazda MX-5 Roadster - 2010",
    ]);
    fireEvent.change(presets, { target: { value: "no matching car" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    fireEvent.change(presets, { target: { value: "mAzDa" } });
    fireEvent.click(screen.getByRole("option", { name: "Global Mazda MX-5 Cup" }));
    await waitFor(() => expect(presets.getAttribute("aria-expanded")).toBe("false"));

    const fieldValues: Record<string, number> = {
      "Available tank volume (litres)": 45,
      "Refuelling rate (litres/second)": 0.74,
      "Left tyres (seconds)": 20.3,
      "Right tyres (seconds)": 20.3,
      "Front tyres (seconds)": 20.3,
      "Rear tyres (seconds)": 20.3,
      "All tyres (seconds)": 40.6,
    };
    for (const [label, value] of Object.entries(fieldValues)) {
      expect(Number((screen.getByLabelText(label) as HTMLInputElement).value)).toBe(value);
    }

    fireEvent.change(screen.getByLabelText("All tyres (seconds)"), { target: { value: "42" } });
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "40" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param).toMatchObject({
      car: { currentTrackPos: 0.5 },
      fuel: { tankVolume: 39, refuelRate: expect.closeTo(0.74) },
      carTireChange: {
        all: { seconds: 42n },
        leftSide: { seconds: 20n, nanos: 300000000 },
      },
    });

    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Default" }));
    await waitFor(() => expect(presets.getAttribute("aria-expanded")).toBe("false"));
    expect(cancel).toHaveBeenCalledOnce();
    expect(
      Number((screen.getByLabelText("Available tank volume (litres)") as HTMLInputElement).value),
    ).toBe(60);
    expect(Number((screen.getByLabelText("All tyres (seconds)") as HTMLInputElement).value)).toBe(
      20.4,
    );
    fireEvent.change(screen.getByLabelText("All tyres (seconds)"), { target: { value: "10" } });
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Default" }));
    expect(Number((screen.getByLabelText("All tyres (seconds)") as HTMLInputElement).value)).toBe(
      20.4,
    );
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    expect(
      Number((screen.getByLabelText("Available tank volume (litres)") as HTMLInputElement).value),
    ).toBe(60);
    expect(Number((screen.getByLabelText("All tyres (seconds)") as HTMLInputElement).value)).toBe(
      20.4,
    );
  });

  test("adjusts the tank using whole percentages of the selected preset", async () => {
    const cancel = vi.fn();
    clients.expert.mockImplementation(() => cancel);
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    const tank = screen.getByLabelText("Available tank volume (litres)") as HTMLInputElement;
    expect(screen.queryByRole("slider", { name: "Tank capacity (%)" })).toBeNull();
    fireEvent.change(tank, { target: { value: "120" } });
    expect(Number(tank.value)).toBe(120);
    const presets = screen.getByRole("combobox", { name: "Presets" });
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Global Mazda MX-5 Cup" }));
    await waitFor(() => expect(presets.getAttribute("aria-expanded")).toBe("false"));
    const slider = screen.getByRole("slider", { name: "Tank capacity (%)" });
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    expect(Number(tank.value)).toBe(45);

    fireEvent.change(tank, { target: { value: "22.55" } });
    expect(slider.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText("50% (rounded)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.fuel.tankVolume).toBeCloseTo(21.55);
    fireEvent.keyDown(slider, { key: "ArrowRight", code: "ArrowRight", keyCode: 39 });
    expect(cancel).toHaveBeenCalledOnce();
    expect(slider.getAttribute("aria-valuenow")).toBe("51");
    expect(Number(tank.value)).toBeCloseTo(22.95);
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[1][0].param.fuel.tankVolume).toBeCloseTo(21.95);

    fireEvent.keyDown(slider, { key: "Home", code: "Home", keyCode: 36 });
    expect(Number(tank.value)).toBe(0);
    fireEvent.keyDown(slider, { key: "End", code: "End", keyCode: 35 });
    expect(Number(tank.value)).toBe(45);
    fireEvent.change(tank, { target: { value: "90" } });
    fireEvent.blur(tank);
    expect(Number(tank.value)).toBe(45);
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.change(tank, { target: { value: "" } });
    expect(slider.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Enter a tank volume.")).toBeTruthy();
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "Default" }));
    expect(Number(tank.value)).toBe(60);
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    expect(
      Number((screen.getByLabelText("Available tank volume (litres)") as HTMLInputElement).value),
    ).toBe(60);
    expect(
      screen.getByRole("slider", { name: "Tank capacity (%)" }).getAttribute("aria-valuenow"),
    ).toBe("100");
  });

  test("sets the lane time from a track, loading the track list once", async () => {
    clients.expert.mockImplementation(() => () => {});
    const track = (id: number, name: string, laneLength: number, pitSpeed: number) => ({
      track: create(TrackSchema, { id, name, config: "GP", pitSpeed, pitInfo: { laneLength } }),
    });
    clients.events.mockImplementation((_request, onMessage, onClose) => {
      for (const [trackId, pitSpeed] of [
        [1, 72.4],
        [1, 71.6],
        [2, 80],
        [3, 0],
      ]) {
        onMessage({ event: create(EventSchema, { trackId, pitSpeed }) });
      }
      onClose(undefined);
    });
    clients.tracks.mockImplementation((_request, onMessage, onClose) => {
      onMessage(track(1, "Alpha", 400, 56.33));
      onMessage(track(2, "No pit", 0, 80));
      onMessage(track(3, "No speed", 300, 0));
      onClose(undefined);
    });
    renderPage("/plan/stint-planner");
    enterManualStintFuel();
    fireEvent.click(screen.getByRole("tab", { name: "Pit" }));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Track" }));
    await screen.findByTitle("Alpha - GP (72 km/h)");
    expect(
      Array.from(document.querySelectorAll(".ant-select-item-option"), (item) => item.textContent),
    ).toEqual(["Alpha - GP (56 km/h)", "Alpha - GP (72 km/h)"]);
    fireEvent.click(screen.getByTitle("Alpha - GP (72 km/h)"));
    const lane = screen.getByLabelText("Pit lane time (seconds)") as HTMLInputElement;
    // 400 m at 72 km/h take 20 s, plus 1 s pit stop extra
    expect(Number(lane.value)).toBe(21);

    fireEvent.click(screen.getByRole("radio", { name: "Pit lane time" }));
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.pit.lane).toMatchObject({
      seconds: 21n,
      nanos: 0,
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Use pit stop extra" }));
    expect(Number(lane.value)).toBe(21);
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Track" }));
    fireEvent.click(document.querySelector(".ant-select-item-option-selected")!);
    expect(Number(lane.value)).toBe(20);

    fireEvent.click(screen.getByRole("link", { name: "Fuel calculator" }));
    fireEvent.click(screen.getByRole("link", { name: "Stint planner" }));
    expect(clients.events).toHaveBeenCalledOnce();
    expect(clients.tracks).toHaveBeenCalledOnce();
  });

  test("sends defaults to the prediction endpoint", () => {
    clients.expert.mockImplementation(() => () => {});
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Car" }));
    fireEvent.change(screen.getByLabelText("Available tank volume (litres)"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));

    expect(clients.expert).toHaveBeenCalledOnce();
    expect(clients.expert.mock.calls[0][0].param).toMatchObject({
      race: { duration: { seconds: 3600n, nanos: 0 } },
      pit: { overall: { seconds: 45n, nanos: 0 } },
      stints: [{ lps: 10, avgLaptime: { seconds: 60n } }],
      driverChangeDuration: { seconds: 30n },
    });
  });

  test("applies race duration presets", () => {
    const cancel = vi.fn();
    clients.expert.mockImplementation(() => cancel);
    renderPage("/plan/stint-planner");
    enterManualStintFuel();
    const duration = screen.getByLabelText("Remaining race duration (seconds)") as HTMLInputElement;
    const presets = screen.getByRole("combobox", { name: "Race duration presets" });
    expect(duration.closest(".ant-space-compact")).toBe(presets.closest(".ant-space-compact"));
    expect(duration.closest(".ant-space-compact")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    fireEvent.mouseDown(presets);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "1h",
      "2h",
      "4h",
      "6h",
      "12h",
      "24h",
    ]);
    for (const hours of [1, 2, 4, 6, 12, 24]) {
      if (hours !== 1) fireEvent.mouseDown(presets);
      fireEvent.click(screen.getByRole("option", { name: `${hours}h` }));
      expect(Number(duration.value)).toBe(hours * 3600);
    }
    expect(cancel).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[1][0].param.race.duration.seconds).toBe(86400n);

    fireEvent.change(duration, { target: { value: "5000" } });
    fireEvent.mouseDown(presets);
    fireEvent.click(screen.getByRole("option", { name: "24h" }));
    expect(Number(duration.value)).toBe(86400);
  });

  test("uses only the selected pit time while preserving both values", () => {
    const cancel = vi.fn();
    clients.expert.mockImplementation(() => cancel);
    renderPage("/plan/stint-planner");
    enterManualStintFuel();
    fireEvent.click(screen.getByRole("tab", { name: "Pit" }));
    const overall = screen.getByLabelText("Overall pit time (seconds)") as HTMLInputElement;
    const lane = screen.getByLabelText("Pit lane time (seconds)") as HTMLInputElement;
    fireEvent.change(overall, { target: { value: "50" } });
    fireEvent.change(lane, { target: { value: "20" } });

    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.pit).toMatchObject({
      overall: { seconds: 50n },
    });
    expect(clients.expert.mock.calls[0][0].param.pit.lane).toBeUndefined();
    fireEvent.click(screen.getByRole("radio", { name: "Pit lane time" }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(Number(overall.value)).toBe(50);
    expect(Number(lane.value)).toBe(20);
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[1][0].param.pit).toMatchObject({
      lane: { seconds: 20n },
    });
    expect(clients.expert.mock.calls[1][0].param.pit.overall).toBeUndefined();
  });

  test("validates only the selected pit time, including empty and zero values", () => {
    const values = {
      race: { duration: 3600 },
      stints: [{ avgLaptime: 60, lps: 10, lapConsumption: 2 }],
      pit: { overall: -1, lane: 0 },
      pitTimeMode: "lane" as const,
    };
    const param = buildPlannerParam(values);
    expect(param.pit?.lane?.seconds).toBe(0n);
    expect(param.pit?.overall).toBeUndefined();
    expect(() => buildPlannerParam({ ...values, pitTimeMode: "overall" })).toThrow(
      /Overall pit time/,
    );
    const empty = buildPlannerParam({ ...values, pit: { overall: 45 } });
    expect(empty.pit?.overall).toBeUndefined();
    expect(empty.pit?.lane).toBeUndefined();
  });

  test("maps all input groups to the prediction parameters", () => {
    const param = buildPlannerParam({
      race: {
        duration: 3600,
        session: 8.25,
        lc: 2,
        laps: 30,
        pitRule: PitRule.SEQUENTIAL_TIRE_CHANGE_REFUEL,
      },
      stints: [
        {
          avgLaptime: 60,
          lps: 10,
          inLaptime: 61,
          outLaptime: 62,
          lapConsumption: 2.5,
          tireChangeMode: TireChangeMode.FRONT,
          driverChange: true,
        },
      ],
      car: { currentTrackPos: 0.5, inPit: true, stintLap: 3, remainLapTime: 30.5 },
      fuel: { tankVolume: 100, refuelRate: 2 },
      pit: { overall: 45, lane: 20 },
      carTireChange: { leftSide: 1, rightSide: 2, front: 3, rear: 4, all: 5 },
      driverChangeDuration: 30,
    });
    expect(param).toMatchObject({
      race: {
        duration: { seconds: 3600n },
        session: { seconds: 8n, nanos: 250000000 },
        lc: 2,
        laps: 30,
        pitRule: PitRule.SEQUENTIAL_TIRE_CHANGE_REFUEL,
      },
      stints: [
        {
          avgLaptime: { seconds: 60n },
          lps: 10,
          inLaptime: { seconds: 61n },
          outLaptime: { seconds: 62n },
          lapConsumption: 2.5,
          tireChangeMode: TireChangeMode.FRONT,
          driverChange: true,
        },
      ],
      car: {
        currentTrackPos: 0.5,
        inPit: true,
        stintLap: 3,
        remainLapTime: { seconds: 30n, nanos: 500000000 },
      },
      fuel: { tankVolume: 99, refuelRate: 2 },
      pit: { overall: { seconds: 45n } },
      carTireChange: {
        leftSide: { seconds: 1n },
        rightSide: { seconds: 2n },
        front: { seconds: 3n },
        rear: { seconds: 4n },
        all: { seconds: 5n },
      },
      driverChangeDuration: { seconds: 30n },
    });
  });

  test("maps edited expert inputs and displays both response part types", async () => {
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    clients.expert.mockImplementation((_request: unknown, callback: typeof respond) => {
      respond = callback;
      return () => {};
    });
    renderPage("/plan/stint-planner");
    fireEvent.change(screen.getByLabelText("Remaining race duration (seconds)"), {
      target: { value: "7200.5" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    fireEvent.change(screen.getByLabelText("Fuel per lap (litres)"), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));
    fireEvent.change(screen.getByLabelText("Laps per stint"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("tab", { name: "Service times" }));
    fireEvent.change(screen.getByLabelText("Minimum driver change time (seconds)"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param).toMatchObject({
      race: { duration: { seconds: 7200n, nanos: 500000000 } },
      stints: [{ lapConsumption: 2.5 }, { lps: 12, avgLaptime: { seconds: 60n } }],
      driverChangeDuration: { seconds: 30n },
    });

    act(() =>
      respond(undefined, {
        result: create(PredictResultSchema, {
          parts: [
            {
              start: { seconds: 0n, nanos: 499000000 },
              end: { seconds: 600n, nanos: 500000000 },
              duration: { seconds: 599n, nanos: 999000000 },
              partType: {
                case: "stint",
                value: { laps: 10, lapStart: 1, lapEnd: 10, fuelConsumption: 25.46 },
              },
            },
            {
              start: { seconds: 600n },
              end: { seconds: 645n },
              duration: { seconds: 45n, nanos: 950000000 },
              partType: {
                case: "pit",
                value: {
                  fuelAdded: 25.64,
                  fuelDuration: { seconds: 12n, nanos: 500000000 },
                  tireChangeDuration: { seconds: 20n },
                  driverChangeDuration: { seconds: 30n },
                  serviceDuration: { seconds: 59n, nanos: 950000000 },
                  tireChangeMode: TireChangeMode.ALL,
                  driverChange: true,
                },
              },
            },
          ],
        }),
      }),
    );
    const results = within(screen.getByRole("region", { name: "Prediction results" }));
    expect(results.getByRole("columnheader", { name: "Stint" })).toBeTruthy();
    expect(results.getByRole("columnheader", { name: "Pit" })).toBeTruthy();
    expect(results.getByRole("columnheader", { name: "No." })).toBeTruthy();
    expect(results.queryByRole("columnheader", { name: "Fuel used (litres)" })).toBeNull();
    expect(results.getByRole("columnheader", { name: "Fuel" })).toBeTruthy();
    expect(results.getByRole("columnheader", { name: "TC" })).toBeTruthy();
    expect(results.getByRole("columnheader", { name: "DC" })).toBeTruthy();
    expect(results.getByRole("columnheader", { name: "Service" })).toBeTruthy();
    const body = results.getByRole("table").querySelector("tbody")!;
    expect(within(body).getAllByRole("row")).toHaveLength(1);
    expect(
      within(body)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([
      "1",
      "00:00:00",
      "00:10:01",
      "00:10:00",
      "10",
      "1",
      "10",
      "00:46.0",
      "25.6",
      "all",
      "Yes",
      "01:00.0",
    ]);
    fireEvent.focus(results.getByText("01:00.0"));
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toContain("Fuel: 00:12.5");
    expect(tooltip.textContent).toContain("Tyres: 00:20.0");
    expect(tooltip.textContent).toContain("Driver: 00:30.0");
  });

  test("replaces the expert stints with the predicted ones", () => {
    const stint = (laps: number) => ({
      partType: { case: "stint" as const, value: { laps } },
    });
    clients.expert.mockImplementation((_request: unknown, callback: Function) => {
      callback(undefined, {
        result: create(PredictResultSchema, {
          parts: [
            stint(11),
            {
              partType: {
                case: "pit",
                value: { tireChangeMode: TireChangeMode.LEFT, driverChange: true },
              },
            },
            stint(4),
          ],
        }),
      });
      return () => {};
    });
    renderPage("/plan/stint-planner");
    enterManualStintFuel();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    fireEvent.click(screen.getByRole("button", { name: "Use as input" }));
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));

    expect(clients.expert.mock.calls[1][0].param.stints).toMatchObject([
      {
        lps: 11,
        lapConsumption: 2,
        avgLaptime: { seconds: 60n },
        tireChangeMode: TireChangeMode.LEFT,
        driverChange: true,
      },
      { lps: 4, lapConsumption: 2, avgLaptime: { seconds: 60n }, driverChange: false },
    ]);
  });

  test("displays returned pit changes rather than submitted stint settings", async () => {
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    clients.expert.mockImplementation((_request: unknown, callback: typeof respond) => {
      respond = callback;
      return () => {};
    });
    renderPage("/plan/stint-planner");
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    fireEvent.change(screen.getByLabelText("Fuel per lap (litres)"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add stint" }));

    fireEvent.click(screen.getByRole("button", { name: "Select stint 1" }));
    const selector = screen.getByRole("combobox", { name: "Tyres changed after stint" });
    fireEvent.mouseDown(selector);
    fireEvent.click(screen.getByText("Front", { selector: ".ant-select-item-option-content" }));
    await waitFor(() => expect(selector.getAttribute("aria-expanded")).toBe("false"));
    fireEvent.click(screen.getByRole("switch", { name: "Driver change after stint" }));
    fireEvent.click(screen.getByRole("button", { name: "Select stint 2" }));
    const secondSelector = screen.getByRole("combobox", { name: "Tyres changed after stint" });
    fireEvent.mouseDown(secondSelector);
    const dropdown = Array.from(document.querySelectorAll<HTMLElement>(".ant-select-dropdown")).at(
      -1,
    )!;
    fireEvent.click(
      within(dropdown).getByText("Rear", { selector: ".ant-select-item-option-content" }),
    );
    await waitFor(() => expect(secondSelector.getAttribute("aria-expanded")).toBe("false"));

    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(clients.expert.mock.calls[0][0].param.stints[0]).toMatchObject({
      tireChangeMode: TireChangeMode.FRONT,
      driverChange: true,
    });
    act(() =>
      respond(undefined, {
        result: create(PredictResultSchema, {
          parts: [
            {
              partType: {
                case: "pit",
                value: { tireChangeMode: TireChangeMode.ALL, driverChange: true },
              },
            },
            { partType: { case: "stint", value: {} } },
            {
              partType: {
                case: "pit",
                value: { tireChangeMode: TireChangeMode.REAR, driverChange: false },
              },
            },
            { partType: { case: "stint", value: {} } },
            {
              partType: {
                case: "pit",
                value: { tireChangeMode: TireChangeMode.LEFT, driverChange: true },
              },
            },
            { partType: { case: "stint", value: {} } },
            {
              partType: {
                case: "pit",
                value: { tireChangeMode: TireChangeMode.NONE, driverChange: false },
              },
            },
            { partType: { case: "stint", value: {} } },
          ],
        }),
      }),
    );
    const body = within(screen.getByRole("region", { name: "Prediction results" }))
      .getByRole("table")
      .querySelector("tbody")!;
    const rows = within(body)
      .getAllByRole("row")
      .map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      );
    expect(rows.map((row) => [row[9], row[10]])).toEqual([
      ["all", "Yes"],
      ["rear", "No"],
      ["left", "Yes"],
      ["none", "No"],
      ["-", "-"],
    ]);
  });

  test("displays short tyre-change values including unspecified as none", () => {
    const modes = [
      TireChangeMode.UNSPECIFIED,
      TireChangeMode.NONE,
      TireChangeMode.ALL,
      TireChangeMode.LEFT,
      TireChangeMode.RIGHT,
      TireChangeMode.FRONT,
      TireChangeMode.REAR,
    ];
    const result = create(PredictResultSchema, {
      parts: modes.flatMap((tireChangeMode) => [
        create(PartSchema, { partType: { case: "stint", value: {} } }),
        create(PartSchema, { partType: { case: "pit", value: { tireChangeMode } } }),
      ]),
    });
    render(<PlannerResults result={result} onUseAsInput={vi.fn()} />);
    const body = screen.getByRole("table").querySelector("tbody")!;
    expect(
      within(body)
        .getAllByRole("row")
        .map((row) => within(row).getAllByRole("cell")[9].textContent),
    ).toEqual(["none", "none", "all", "left", "right", "front", "rear"]);
  });

  test("keeps unmatched and consecutive parts in order and warns about unknown parts", () => {
    const result = create(PredictResultSchema, {
      parts: [
        {
          duration: { seconds: 12n, nanos: 500000000 },
          partType: {
            case: "pit",
            value: { fuelAdded: 5 },
          },
        },
        { partType: { case: "stint", value: { laps: 3 } } },
        { partType: { case: "stint", value: { laps: 4 } } },
        { partType: { case: "pit", value: { fuelAdded: 7 } } },
        { partType: { case: "pit", value: { fuelAdded: 8 } } },
        {},
        { partType: { case: "pit", value: { fuelAdded: 9 } } },
      ],
    });
    render(<PlannerResults result={result} onUseAsInput={vi.fn()} />);
    expect(screen.getByText("1 prediction part has no recognised type.")).toBeTruthy();
    const body = screen.getByRole("table").querySelector("tbody")!;
    const rows = within(body)
      .getAllByRole("row")
      .map((row) =>
        within(row)
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      );
    expect(rows).toHaveLength(5);
    expect([rows[0][0], rows[0][4], rows[0][7], rows[0][8]]).toEqual(["-", "-", "00:12.5", "5.0"]);
    expect([rows[1][0], rows[1][4], rows[1][8]]).toEqual(["1", "3", "-"]);
    expect([rows[2][0], rows[2][4], rows[2][8]]).toEqual(["2", "4", "7.0"]);
    expect([rows[3][0], rows[3][4], rows[3][8]]).toEqual(["-", "-", "8.0"]);
    expect([rows[4][0], rows[4][4], rows[4][8]]).toEqual(["-", "-", "9.0"]);
  });

  test("formats long and negative durations at the requested precision", async () => {
    const result = create(PredictResultSchema, {
      parts: [
        {
          start: { seconds: -1n, nanos: -600000000 },
          end: { seconds: 3599n, nanos: 600000000 },
          duration: { seconds: 3600n },
          partType: { case: "stint", value: { fuelConsumption: 0 } },
        },
        {
          duration: { seconds: 3601n, nanos: 400000000 },
          partType: {
            case: "pit",
            value: { fuelAdded: 0, serviceDuration: { seconds: 0n, nanos: -40000000 } },
          },
        },
      ],
    });
    render(<PlannerResults result={result} onUseAsInput={vi.fn()} />);
    const body = screen.getByRole("table").querySelector("tbody")!;
    const cells = within(body)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect([cells[1], cells[2], cells[3], cells[7], cells[8], cells[11]]).toEqual([
      "-00:00:02",
      "01:00:00",
      "01:00:00",
      "60:01.4",
      "0.0",
      "00:00.0",
    ]);
    fireEvent.mouseOver(screen.getByText("00:00.0"));
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toContain("Fuel: Not provided");
    expect(tooltip.textContent).toContain("Tyres: Not provided");
    expect(tooltip.textContent).toContain("Driver: Not provided");
  });

  test("reports invalid inputs and server failures without displaying stale results", () => {
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    const cancel = vi.fn();
    clients.expert.mockImplementation((_request: unknown, callback: typeof respond) => {
      respond = callback;
      return cancel;
    });
    renderPage("/plan/stint-planner");
    fireEvent.change(screen.getByLabelText("Remaining race duration (seconds)"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    expect(screen.getByText(/Enter a positive race duration/)).toBeTruthy();
    expect(clients.expert).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Remaining race duration (seconds)"), {
      target: { value: "3600" },
    });
    enterManualStintFuel();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    act(() => respond(new Error("Service unavailable"), {}));
    expect(screen.getByText(/Service unavailable/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));
    fireEvent.change(screen.getByLabelText("Remaining race duration (seconds)"), {
      target: { value: "1800" },
    });
    expect(cancel).toHaveBeenCalledOnce();
    act(() => respond(undefined, { result: create(PredictResultSchema) }));
    expect(screen.queryByRole("region", { name: "Prediction results" })).toBeNull();
  });
});

describe("Saved plans", () => {
  const stored = (
    id: string,
    name: string,
    updated: number,
    isEditable = true,
    isPublic = false,
    owner = "tester",
  ) =>
    create(PredictParamContainerSchema, {
      uuid: { id },
      name,
      description: `${name} description`,
      isPublic,
      isEditable,
      owner,
      actionStamp: { updatedAt: { seconds: BigInt(updated) } },
      param: {
        race: { duration: { seconds: 7200n } },
        stints: [{ lps: 21, avgLaptime: { seconds: 91n }, lapConsumption: 3.2 }],
        fuel: { tankVolume: 100 },
        pit: { lane: { seconds: 25n } },
      },
    });
  const entries = [stored("a", "Sebring", 1000), stored("b", "Spa", 2000)];

  beforeEach(() => {
    clients.list.mockReset().mockImplementation((_request, onMessage, onClose) => {
      entries.forEach((param) => onMessage({ param }));
      onClose(undefined);
      return vi.fn();
    });
    clients.load.mockReset().mockImplementation((request, callback) => {
      callback(undefined, { param: entries.find((item) => item.uuid?.id === request.uuid.id) });
    });
    clients.store.mockReset().mockImplementation((request, callback) => {
      callback(undefined, {
        param: create(PredictParamContainerSchema, {
          ...request.param,
          uuid: request.param.uuid ?? { id: "new" },
          isEditable: true,
        }),
      });
    });
    clients.remove.mockReset().mockImplementation((_request, callback) => callback(undefined, {}));
  });

  const names = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).queryAllByRole("cell")[0]?.textContent)
      .filter(Boolean);
  const submitDialog = async (name: string) => {
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: name } });
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
  };

  test("shows owner and public columns for a logged in user", () => {
    renderPage("/plan/saved-plans");

    expect(screen.getByRole("columnheader", { name: "Public" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Owner" })).toBeTruthy();
    expect(screen.getAllByText("tester")).toHaveLength(2);
    const headerNames = screen
      .getAllByRole("columnheader")
      .map((header) => header.textContent?.trim());
    expect(headerNames.indexOf("Owner")).toBe(headerNames.indexOf("Updated at") - 1);
  });

  test("shows 50 plans by default", () => {
    const manyEntries = Array.from({ length: 55 }, (_, index) =>
      stored(String(index), `Plan ${index}`, index),
    );
    clients.list.mockImplementation((_request, onMessage, onClose) => {
      manyEntries.forEach((param) => onMessage({ param }));
      onClose(undefined);
      return vi.fn();
    });

    renderPage("/plan/saved-plans");

    expect(names()).toHaveLength(50);
  });

  test("loads an entry into the planner and saves it under its uuid", async () => {
    renderPage("/plan/saved-plans");
    expect(names()).toEqual(["Spa", "Sebring"]);
    fireEvent.click(screen.getByRole("button", { name: "Open Sebring" }));
    expect(screen.getByTestId("path").textContent).toBe("/plan/stint-planner");
    expect(screen.getByRole("heading", { name: "Sebring" })).toBeTruthy();
    expect(screen.getByText("Sebring description")).toBeTruthy();
    const duration = screen.getByLabelText("Remaining race duration (seconds)") as HTMLInputElement;
    await waitFor(() => expect(duration.value).toBe("7200"));
    fireEvent.click(screen.getByRole("tab", { name: "Stints" }));
    expect((screen.getByLabelText("Laps per stint") as HTMLInputElement).value).toBe("21");
    fireEvent.change(screen.getByLabelText("Laps per stint"), { target: { value: "20" } });

    fireEvent.click(screen.getByRole("link", { name: "Saved plans" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const [{ param }] = clients.store.mock.calls[0];
    expect(param.uuid).toMatchObject({ id: "a" });
    expect(param.name).toBe("Sebring");
    expect(param.isPublic).toBe(false);
    expect(param.param.$typeName).toBe("iracelog.predict.v1.PredictExpertParam");
    expect(param.param.stints[0].lps).toBe(20);
    // tank volume and pit lane time survive the round trip
    expect(param.param.fuel.tankVolume).toBe(100);
    expect(param.param.pit.lane.seconds).toBe(25n);
    expect(param.param.pit.overall).toBeUndefined();
  });

  test("copies a UUID link for a loaded plan", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderPage("/plan/saved-plans");
    fireEvent.click(screen.getByRole("button", { name: "Open Spa" }));
    fireEvent.click(screen.getByRole("button", { name: "Share plan" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const url = new URL(writeText.mock.calls[0][0]);
    expect(url.pathname).toBe("/plan/stint-planner");
    expect(url.searchParams.get("uuid")).toBe("b");
  });

  test("resets a loaded plan, its inputs, route and prediction results", async () => {
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    clients.expert.mockImplementation((_request, callback) => {
      respond = callback;
      return vi.fn();
    });
    renderPage("/plan/stint-planner?uuid=b");
    await waitFor(() => expect(clients.expert).toHaveBeenCalledOnce());
    act(() => respond(undefined, { result: create(PredictResultSchema) }));
    expect(screen.getByRole("region", { name: "Prediction results" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset planner" }));

    expect(screen.getByRole("heading", { name: "Stint planner" })).toBeTruthy();
    expect(screen.getByTestId("path").textContent).toBe("/plan/stint-planner");
    expect(
      (screen.getByLabelText("Remaining race duration (seconds)") as HTMLInputElement).value,
    ).toBe("3600");
    expect(screen.queryByRole("region", { name: "Prediction results" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share plan" })).toBeNull();
  });

  test("calculates and displays results whenever a plan is opened", async () => {
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    clients.expert.mockImplementation((_request, callback) => {
      respond = callback;
      return vi.fn();
    });
    renderPage("/plan/saved-plans");
    fireEvent.click(screen.getByRole("button", { name: "Open Spa" }));

    await waitFor(() => expect(clients.expert).toHaveBeenCalledOnce());
    act(() => respond(undefined, { result: create(PredictResultSchema) }));
    expect(screen.getByRole("region", { name: "Prediction results" })).toBeTruthy();
  });

  test("opens a UUID link directly and calculates the shared plan", async () => {
    let respond: (
      error: Error | undefined,
      response: { result?: PredictResult },
    ) => void = () => {};
    clients.expert.mockImplementation((_request, callback) => {
      respond = callback;
      return vi.fn();
    });

    renderPage("/plan/stint-planner?uuid=b");
    await waitFor(() => expect(clients.expert).toHaveBeenCalledOnce());
    expect(screen.getByRole("heading", { name: "Spa" })).toBeTruthy();
    expect(screen.getByText("Spa description")).toBeTruthy();
    expect(clients.expert.mock.calls[0][0].param.race.duration.seconds).toBe(7200n);
    act(() => respond(undefined, { result: create(PredictResultSchema) }));
    expect(screen.getByRole("region", { name: "Prediction results" })).toBeTruthy();
  });

  test("asks for a name before saving a new entry", async () => {
    renderPage("/plan/saved-plans");
    enterManualStintFuelOnPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await submitDialog("  ");
    expect(await screen.findByText("Please enter a name.")).toBeTruthy();
    expect(clients.store).not.toHaveBeenCalled();
    await submitDialog("Fresh");
    await waitFor(() => expect(clients.store).toHaveBeenCalledOnce());
    expect(clients.store.mock.calls[0][0].param.uuid).toBeUndefined();
    expect(clients.store.mock.calls[0][0].param.isPublic).toBe(false);
    expect(screen.getByRole("group", { name: "Current plan" }).textContent).toContain("Fresh");
  });

  test("copies an entry without its uuid and keeps the current plan", async () => {
    renderPage("/plan/saved-plans");
    fireEvent.click(screen.getByRole("button", { name: "Copy Spa" }));
    await submitDialog("Spa 2");
    await waitFor(() => expect(clients.store).toHaveBeenCalledOnce());
    const [{ param }] = clients.store.mock.calls[0];
    expect(param.uuid).toBeUndefined();
    expect([param.name, param.description]).toEqual(["Spa 2", "Spa description"]);
    expect(param.isPublic).toBe(false);
    expect(screen.getByText("Unsaved plan")).toBeTruthy();
  });

  test("edits name and description of an entry, keeping uuid and data", async () => {
    renderPage("/plan/saved-plans");
    fireEvent.click(screen.getByRole("button", { name: "Open Spa" }));
    fireEvent.click(screen.getByRole("link", { name: "Saved plans" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Spa" }));
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByLabelText("Description") as HTMLInputElement).value).toBe(
      "Spa description",
    );
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Public" }));
    await submitDialog("Spa 24h");
    await waitFor(() => expect(clients.store).toHaveBeenCalledOnce());
    const [{ param }] = clients.store.mock.calls[0];
    expect(param.uuid).toMatchObject({ id: "b" });
    expect([param.name, param.description]).toEqual(["Spa 24h", "Spa description"]);
    expect(param.isPublic).toBe(true);
    expect(param.param.stints[0].lps).toBe(21);
    expect(screen.getByRole("group", { name: "Current plan" }).textContent).toContain("Spa 24h");
  });

  test("deletes only after confirmation", async () => {
    renderPage("/plan/saved-plans");
    fireEvent.click(screen.getByRole("button", { name: "Delete Spa" }));
    const dialog = await screen.findByRole("dialog");
    expect(clients.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(clients.remove).toHaveBeenCalledOnce());
    expect(clients.remove.mock.calls[0][0]).toEqual({ uuid: { id: "b" } });
  });

  test("keeps load, copy and save as available for a non-editable entry", async () => {
    const immutable = stored("public", "Public plan", 3000, false, true);
    clients.list.mockImplementation((_request, onMessage, onClose) => {
      onMessage({ param: immutable });
      onClose(undefined);
      return vi.fn();
    });
    clients.load.mockImplementation((_request, callback) =>
      callback(undefined, { param: immutable }),
    );

    renderPage("/plan/saved-plans");
    expect(
      (screen.getByRole("button", { name: "Edit Public plan" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Delete Public plan" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Copy Public plan" }) as HTMLButtonElement).disabled,
    ).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Open Public plan" }));
    fireEvent.click(screen.getByRole("link", { name: "Saved plans" }));
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Save As" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  test("shows saved plans read-only to a logged out user", () => {
    const store = createStore(false);
    renderPage("/plan/saved-plans", store);
    expect(screen.getByRole("link", { name: "Saved plans" })).toBeTruthy();
    expect(clients.list).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Open Spa" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save As" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit Spa" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy Spa" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete Spa" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Public" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Owner" })).toBeNull();

    act(() => void store.dispatch(updateUserInfo(create(UserInfoSchema))));
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Public" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Owner" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Spa" }));
    expect(screen.getByTestId("path").textContent).toBe("/plan/stint-planner");
    expect(screen.getByRole("button", { name: "Share plan" })).toBeTruthy();

    act(() => void store.dispatch(resetUserInfo()));
    expect(screen.queryByRole("button", { name: "Share plan" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Saved plans" }));
    expect(screen.getByRole("group", { name: "Current plan" }).textContent).toContain(
      "Spa description",
    );
    expect(screen.getByRole("button", { name: "Open Spa" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Public" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Owner" })).toBeNull();
  });

  test("filters the entries by name", async () => {
    renderPage("/plan/saved-plans");
    fireEvent.click(screen.getAllByLabelText("Filter by name")[0]);
    fireEvent.change(await screen.findByLabelText("Name filter"), { target: { value: "SEB" } });
    await waitFor(() => expect(names()).toEqual(["Sebring"]));
  });
});
