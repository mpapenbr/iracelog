import { Slider, Typography } from "antd";
import React from "react";

export const TankPercentageSlider: React.FC<{
  capacity: number;
  tank: number | null | undefined;
  onChange: (tank: number) => void;
  onChangeComplete?: () => void;
}> = ({ capacity, tank, onChange, onChangeComplete }) => {
  const valid = tank != null && Number.isFinite(tank) && tank >= 0 && tank <= capacity;
  const exactPercentage = valid ? (tank / capacity) * 100 : undefined;
  const percentage = exactPercentage === undefined ? undefined : Math.round(exactPercentage);
  const rounded =
    exactPercentage !== undefined &&
    percentage !== undefined &&
    Math.abs(exactPercentage - percentage) > 1e-9;

  return (
    <>
      <Slider
        ariaLabelForHandle="Tank capacity (%)"
        min={0}
        max={100}
        step={1}
        value={percentage ?? 0}
        disabled={percentage === undefined}
        onChange={(value) => onChange(Math.round(capacity * value) / 100)}
        onChangeComplete={onChangeComplete}
        tooltip={{ formatter: (value) => `${value}%` }}
      />
      <Typography.Text>
        {percentage === undefined
          ? "Enter a tank volume."
          : `${percentage}%${rounded ? " (rounded)" : ""}`}
      </Typography.Text>
    </>
  );
};
