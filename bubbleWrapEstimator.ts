// bubbleWrapEstimator.ts

type BubbleType = "SMALL" | "LARGE";
type Layers = 2 | 3;
type MaterialGrade = "RECYCLED" | "VIRGIN" | "BLEND";

type BubbleWrapSpec = {
  widthM: number; // e.g., 1.0
  lengthPerRollM: number; // e.g., 100
  micron: number; // e.g., 40 (assumed effective thickness unless you later switch to GSM)
  layers: Layers; // 2 or 3
  bubbleType: BubbleType; // SMALL/LARGE
  materialGrade: MaterialGrade;
};

type RateCard = {
  materialPerKg: {
    recycled: number;
    virgin: number;
    blend?: { recycledPct: number; virginPct: number }; // optional, if grade=BLEND
  };
  conversionPerKg: number; // ₹/kg
  packingPerRoll: number; // ₹/roll (core + wrap + label)
  wastePercentDefault: number; // %
  markupPercent: number; // % applied on (material+conversion+packing)
  gstPercent?: number; // optional, e.g., 18
  assumptions?: {
    ldpeDensityKgPerM3?: number; // default 920
  };
};

type FreightRules = {
  // MVP simple: route-based per-roll freight
  routes: Array<{ fromCity: string; toCity: string; pricePerRoll: number }>;
  fallbackPricePerRoll: number;
};

type QuoteInput = {
  dispatchCity: string; // Pune
  deliveryCity: string; // Chennai
  quantityRolls: number; // 50
  spec: BubbleWrapSpec;
  wastePercentOverride?: number; // optional
};

type EstimateResult = {
  inputs: QuoteInput;
  derived: {
    areaPerRollM2: number;
    thicknessM: number;
    kgPerRollNet: number;
    kgPerRollWithWaste: number;
    totalKgWithWaste: number;
  };
  costs: {
    material: number;
    conversion: number;
    packing: number;
    subtotalFactoryCost: number;
    markupAmount: number;
    exWorksTotal: number;
    freight: number;
    deliveredBeforeGst: number;
    gst: number;
    grandTotal: number;
  };
  unitPrices: {
    exWorksPerRoll: number;
    deliveredPerRoll: number;
  };
  applied: {
    wastePercent: number;
    materialRatePerKg: number;
    freightPerRoll: number;
  };
  warnings: string[];
};

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function getMaterialRatePerKg(spec: BubbleWrapSpec, rc: RateCard): number {
  if (spec.materialGrade === "RECYCLED") return rc.materialPerKg.recycled;
  if (spec.materialGrade === "VIRGIN") return rc.materialPerKg.virgin;

  // BLEND
  const blend = rc.materialPerKg.blend;
  if (!blend) {
    throw new Error(
      "RateCard missing blend percentages for materialGrade=BLEND"
    );
  }
  const r = rc.materialPerKg.recycled;
  const v = rc.materialPerKg.virgin;
  return (blend.recycledPct / 100) * r + (blend.virginPct / 100) * v;
}

function getFreightPerRoll(
  dispatchCity: string,
  deliveryCity: string,
  fr: FreightRules
): number {
  const hit = fr.routes.find(
    (r) =>
      r.fromCity.toLowerCase() === dispatchCity.toLowerCase() &&
      r.toCity.toLowerCase() === deliveryCity.toLowerCase()
  );
  return hit ? hit.pricePerRoll : fr.fallbackPricePerRoll;
}

export function estimateBubbleWrapCostPlus(
  input: QuoteInput,
  rateCard: RateCard,
  freightRules: FreightRules
): EstimateResult {
  const warnings: string[] = [];

  // Basic validation (keep MVP simple but strict)
  const { widthM, lengthPerRollM, micron } = input.spec;
  if (widthM <= 0 || lengthPerRollM <= 0 || micron <= 0) {
    throw new Error("Invalid spec: width/length/micron must be > 0");
  }
  if (input.quantityRolls <= 0) throw new Error("quantityRolls must be > 0");

  const density = rateCard.assumptions?.ldpeDensityKgPerM3 ?? 920;

  // NOTE: In real manufacturing, "40 micron" can be ambiguous.
  // For MVP we treat micron as effective thickness.
  warnings.push(
    "Micron treated as effective thickness; verify against actual GSM/kg-per-roll to avoid pricing drift."
  );

  const areaPerRoll = widthM * lengthPerRollM; // m^2
  const thicknessM = micron * 1e-6; // m
  const volumeM3 = areaPerRoll * thicknessM; // m^3
  const kgPerRollNet = volumeM3 * density; // kg

  const wastePercent =
    input.wastePercentOverride ?? rateCard.wastePercentDefault;
  if (wastePercent < 0 || wastePercent > 40)
    warnings.push("Waste% looks unusual. Double-check.");
  const wasteFactor = 1 + wastePercent / 100;

  const kgPerRollWithWaste = kgPerRollNet * wasteFactor;
  const totalKgWithWaste = kgPerRollWithWaste * input.quantityRolls;

  const materialRate = getMaterialRatePerKg(input.spec, rateCard);
  const materialCost = totalKgWithWaste * materialRate;
  const conversionCost = totalKgWithWaste * rateCard.conversionPerKg;
  const packingCost = input.quantityRolls * rateCard.packingPerRoll;

  const subtotalFactoryCost = materialCost + conversionCost + packingCost;

  const markupAmount = subtotalFactoryCost * (rateCard.markupPercent / 100);
  const exWorksTotal = subtotalFactoryCost + markupAmount;

  const freightPerRoll = getFreightPerRoll(
    input.dispatchCity,
    input.deliveryCity,
    freightRules
  );
  const freightCost = freightPerRoll * input.quantityRolls;

  const deliveredBeforeGst = exWorksTotal + freightCost;

  const gstPercent = rateCard.gstPercent ?? 0;
  const gst = deliveredBeforeGst * (gstPercent / 100);
  const grandTotal = deliveredBeforeGst + gst;

  const exWorksPerRoll = exWorksTotal / input.quantityRolls;
  const deliveredPerRoll = grandTotal / input.quantityRolls;

  return {
    inputs: input,
    derived: {
      areaPerRollM2: round2(areaPerRoll),
      thicknessM,
      kgPerRollNet: round2(kgPerRollNet),
      kgPerRollWithWaste: round2(kgPerRollWithWaste),
      totalKgWithWaste: round2(totalKgWithWaste),
    },
    costs: {
      material: round2(materialCost),
      conversion: round2(conversionCost),
      packing: round2(packingCost),
      subtotalFactoryCost: round2(subtotalFactoryCost),
      markupAmount: round2(markupAmount),
      exWorksTotal: round2(exWorksTotal),
      freight: round2(freightCost),
      deliveredBeforeGst: round2(deliveredBeforeGst),
      gst: round2(gst),
      grandTotal: round2(grandTotal),
    },
    unitPrices: {
      exWorksPerRoll: round2(exWorksPerRoll),
      deliveredPerRoll: round2(deliveredPerRoll),
    },
    applied: {
      wastePercent,
      materialRatePerKg: materialRate,
      freightPerRoll,
    },
    warnings,
  };
}
