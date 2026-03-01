import { estimateBubbleWrapCostPlus } from "./bubblewrapEstimator";

const input = {
  dispatchCity: "Pune",
  deliveryCity: "Chennai",
  quantityRolls: 50,
  spec: {
    widthM: 1,
    lengthPerRollM: 100,
    micron: 40,
    layers: 2,
    bubbleType: "SMALL",
    materialGrade: "RECYCLED",
  },
};

const rateCard = {
  materialPerKg: { recycled: 86, virgin: 118 },
  conversionPerKg: 18,
  packingPerRoll: 45,
  wastePercentDefault: 5,
  markupPercent: 18,
  gstPercent: 18,
  assumptions: { ldpeDensityKgPerM3: 920 },
};

const freightRules = {
  routes: [{ fromCity: "Pune", toCity: "Chennai", pricePerRoll: 180 }],
  fallbackPricePerRoll: 220,
};

const result = estimateBubbleWrapCostPlus(input, rateCard, freightRules);
console.log("result is ", result);
