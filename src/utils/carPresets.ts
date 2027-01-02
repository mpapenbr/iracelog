import { iRacingCarDataLookup } from "./cardata";
import { iRacingCarParams } from "./carparam";

export const carPresets = iRacingCarParams
  .map(({ carId }) => ({
    value: carId,
    label:
      carId === 0 ? "Default" : (iRacingCarDataLookup.get(carId)?.name ?? `Unknown car (${carId})`),
  }))
  .sort((a, b) => {
    const rank = (preset: { value: number; label: string }) =>
      preset.value === 0 ? 0 : preset.label.startsWith("[Legacy]") ? 2 : 1;
    return rank(a) - rank(b) || a.label.localeCompare(b.label);
  });
