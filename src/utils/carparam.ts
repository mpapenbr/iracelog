export interface IrCarParam {
  carId: number;
  tankVolume: number; // fuel tank volume in liters
  refuelRate: number; // fuel refuel rate in liters per second

  changeAll: number; // time to change all tires
  changeFront: number; // time to change front tires
  changeRear: number; // time to change rear tires
  changeLeft: number; // time to change left tires
  changeRight: number; // time to change right tires
}
const defaultCarParam: IrCarParam = {
  carId: 0,
  tankVolume: 60,
  refuelRate: 2,
  changeAll: 20.4,
  changeFront: 11.3,
  changeRear: 11.3,
  changeLeft: 11.3,
  changeRight: 11.3,
};
const lmp1Defaults: IrCarParam = {
  carId: 0,
  tankVolume: 0,
  refuelRate: 0,
  changeAll: 19.8,
  changeFront: 10.9,
  changeRear: 10.9,
  changeLeft: 10.9,
  changeRight: 10.9,
};
export const iRacingCarParams: IrCarParam[] = [
  {
    ...defaultCarParam,
  },
  {
    carId: 34, // mx5 cup
    tankVolume: 48.1,
    refuelRate: 0.77,
    changeAll: 40.6,
    changeFront: 20.3,
    changeRear: 20.3,
    changeLeft: 20.3,
    changeRight: 20.3,
  },
  {
    carId: 35, // mx5 roadster
    tankVolume: 48.1,
    refuelRate: 0.77,
    changeAll: 40.6,
    changeFront: 20.3,
    changeRear: 20.3,
    changeLeft: 20.3,
    changeRight: 20.3,
  },
  {
    carId: 67, // mx5 mx52016
    tankVolume: 45,
    refuelRate: 0.74,
    changeAll: 40.6,
    changeFront: 20.3,
    changeRear: 20.3,
    changeLeft: 20.3,
    changeRight: 20.3,
  },
  {
    ...defaultCarParam,
    carId: 128, // Dallary P217
    changeAll: 19.8,
    changeFront: 10.9,
    changeRear: 10.9,
    changeLeft: 10.9,
    changeRight: 10.9,
    tankVolume: 75,
    refuelRate: 1.79, // 50l: 27.9s
  },
  // Note: GT3 cars should refill in 40s, except in NEC where it takes 120s
  // the current GT3 refuel rates are a bit "slower" since they are based on 50L refuel times rather than the full tank volume
  // maybe the measured time includes taking handling the fuel nozzle
  // see: https://forums.iracing.com/discussion/102780/temerario-fuel-fill-a-bit-slow?utm_source=community-search&utm_medium=organic-search&utm_term=gt3+refule+rate
  {
    ...defaultCarParam,
    carId: 132, // BMW M4 GT3
    tankVolume: 100,
    refuelRate: 2.35, // 50l: 21.2s
  },
  {
    ...defaultCarParam,
    carId: 133, // lamborghinievogt3
    tankVolume: 104,
    refuelRate: 2.44,
  },
  {
    ...defaultCarParam,
    carId: 144, // Ferrari 488 GT3 Evo 2020
    tankVolume: 101,
    refuelRate: 2.38, // 50l: 21s
  },
  {
    ...defaultCarParam,
    carId: 156, // Mercedes-AMG GT3 2020
    tankVolume: 106,
    refuelRate: 2.48, // 50l: 20.1s
  },
  {
    ...lmp1Defaults,
    carId: 159, // BMW M Hybrid
    tankVolume: 89,
    refuelRate: 2.12, // 50l: 23.6s
  },
  {
    ...defaultCarParam,
    carId: 168, // Cadillac V-Series.R GTP
    tankVolume: 89,
    refuelRate: 2.12, // 50l: 23.6s
  },
  {
    ...defaultCarParam,
    carId: 169, // Porsche 911 GT3 R
    tankVolume: 100,
    refuelRate: 2.35, // 50l: 21.2s
  },
  {
    ...lmp1Defaults,
    carId: 170, // Acura GTP
    tankVolume: 89,
    refuelRate: 2.12, // 50l: 23.6s
  },
  {
    ...defaultCarParam,
    carId: 173, // Ferrari 296 GTR
    tankVolume: 104,
    refuelRate: 2.45, // 50l: 20.4s
  },
  {
    ...lmp1Defaults,
    carId: 174, // Porsche 963 GTP
    tankVolume: 89,
    refuelRate: 2.12,
  },
  {
    ...defaultCarParam,
    carId: 176, // Audi R8 LMS GT3 Evo II
    tankVolume: 104,
    refuelRate: 2.45, // 50l: 20.4s
  },
  {
    ...defaultCarParam,
    carId: 184, // Corvette Z06 GT3
    tankVolume: 104,
    refuelRate: 2.45, // 50l: 20.4s
  },
  {
    ...defaultCarParam,
    carId: 185, // Ford Mustang GT3
    tankVolume: 110,
    refuelRate: 2.58, // 50l: 19.4s
  },
  {
    ...defaultCarParam,
    carId: 188, // McLaren 720S GT3
    tankVolume: 110,
    refuelRate: 2.58, // 50l: 19.4s
  },
  {
    ...defaultCarParam,
    carId: 194, // Acura NSX GT3
    tankVolume: 112,
    refuelRate: 2.63, // 50l: 19s
  },
  {
    ...lmp1Defaults,
    carId: 196, // Ferrari 499P
    tankVolume: 89,
    refuelRate: 2.12,
  },
  {
    ...defaultCarParam,
    carId: 206, // Aston Martin Vantage GTR3 Evo
    tankVolume: 106,
    refuelRate: 2.48, // 50l: 20.1s
  },
  {
    ...defaultCarParam,
    carId: 208, // porsche9922cup
    tankVolume: 110,
    refuelRate: 2.38,
  },
  {
    ...lmp1Defaults,
    carId: 212, // Aston Martin Valkyrie LMH
    tankVolume: 96,
    refuelRate: 2.28,
  },
  {
    ...defaultCarParam,
    carId: 220, // LamboTemerario
    tankVolume: 108,
    refuelRate: 2.44, // TODO: change to actual refuel rate for LamboTemerario
  },
];
