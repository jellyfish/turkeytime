// TurkeyTime Culinary Calculation & Scheduling Engine
// Pure deterministic scheduling relative to dinner serving time.

export const KG_TO_LB = 2.2046226218;
export const LB_TO_KG = 1 / KG_TO_LB;

export function kgToLb(kg) {
  return kg * KG_TO_LB;
}

export function lbToKg(lb) {
  return lb * LB_TO_KG;
}

export function fToC(f) {
  return Math.round(((f - 32) * 5) / 9 / 5) * 5;
}

export function formatTemp(f, tempUnit = 'F') {
  const c = fToC(f);
  if (tempUnit === 'C') {
    return `${c}°C (${f}°F)`;
  }
  return `${f}°F (${c}°C)`;
}

export function formatWeight(kg, weightUnit = 'kg') {
  if (weightUnit === 'lb') {
    return `${kgToLb(kg).toFixed(1)} lb`;
  }
  return `${Number(kg).toFixed(2)} kg`;
}

export function formatButter(grams) {
  const sticks = grams / 113.4;
  const tbsp = Math.round(grams / 14.175);
  const cups = grams / 226.8;
  const stickText =
    sticks >= 0.95
      ? `${(Math.round(sticks * 4) / 4).toString().replace(/\.0$/, '')} ${sticks > 1.12 ? 'sticks' : 'stick'}`
      : `${tbsp} tbsp`;
  const cupText = cups >= 0.45 ? ` / ${(Math.round(cups * 4) / 4)} cup${cups > 1.1 ? 's' : ''}` : '';
  return `${Math.round(grams)} g (${stickText}${cupText})`;
}

export const DEFAULT_CONFIG = {
  planName: 'Holiday Feast',
  // Default to upcoming Saturday at 18:00
  dinnerDateTime: getDefaultDinnerDateTime(),
  guests: 10,
  weightUnit: 'kg', // 'kg' | 'lb'
  tempUnit: 'F', // 'F' | 'C'
  ovens: 1, // 1 | 2
  butterLevel: 'generous', // 'classic' | 'generous' | 'decadent'

  turkey: {
    enabled: true,
    weightKg: 6.5,
    frozen: true,
    brine: 'wet', // 'none' | 'wet' | 'dry'
    highHeatStart: true, // 425F for 30 min then 325F for crisp golden skin
  },

  ham: {
    enabled: true,
    weightKg: 3.5,
    type: 'precooked', // 'precooked' | 'boneless' | 'fresh'
    method: 'oven', // 'oven' | 'slowcooker'
    glaze: 'maple-dijon', // 'maple-dijon' | 'brown-sugar' | 'honey-clove'
  },

  sides: {
    stuffing: {
      enabled: true,
      boxes: 3,
      finish: 'oven', // 'stovetop' | 'oven' (crisp top in oven during rest)
      aromaticsUpgrade: true, // sauteed onion & celery in butter + broth
      makeAhead: true, // chop veggies day before
    },
    mashedPotatoes: {
      enabled: true,
      makeAhead: true, // boil & mash day before, reheat day of
      reheatMethod: 'oven', // 'oven' | 'stovetop' | 'slowcooker'
    },
    greenBeans: {
      enabled: true,
      style: 'garlic-butter', // 'garlic-butter' | 'almondine' | 'casserole'
      makeAhead: true, // trim & blanch day before
    },
    brusselsSprouts: {
      enabled: true,
      style: 'roasted-butter', // 'roasted-butter' | 'bacon-balsamic'
      makeAhead: true, // trim & halve day before
    },
    gravy: {
      enabled: true,
      makeAhead: true, // make stock/roux base day before, finish with pan drippings
    },
    cranberrySauce: {
      enabled: true,
      makeAhead: true, // cook 1-2 days ahead
    },
    dinnerRolls: {
      enabled: true,
    },
  },

  customSides: [],
};

export function getDefaultDinnerDateTime() {
  const now = new Date();
  const target = new Date(now);
  const day = target.getDay();
  // Next Saturday (day 6); if today is Saturday, pick next Saturday so thawing schedule makes sense
  let daysUntilSat = (6 - day + 7) % 7;
  if (daysUntilSat < 4) daysUntilSat += 7;
  target.setDate(target.getDate() + daysUntilSat);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T18:00`;
}

export function parseLocalDateTime(str) {
  if (!str) return new Date();
  const [datePart, timePart = '18:00'] = str.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = timePart.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}

export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60000);
}

export function roundToNearest5(minutes) {
  return Math.round(minutes / 5) * 5;
}

export function getDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calendarDayDiff(dateA, dateB) {
  // Returns integer days: dateA - dateB in local calendar days
  const a = new Date(dateA.getFullYear(), dateA.getMonth(), dateA.getDate());
  const b = new Date(dateB.getFullYear(), dateB.getMonth(), dateB.getDate());
  return Math.round((a - b) / 86400000);
}

/**
 * Creates a Date on `baseDate + dayOffset` at a specific local hour:minute.
 */
function atDayClock(baseDate, dayOffset, hour, minute = 0) {
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + dayOffset,
    hour,
    minute,
    0,
    0
  );
}

/**
 * Returns minutes offset of `targetDate` relative to `dinnerTime`.
 */
function offsetFromDinner(targetDate, dinnerTime) {
  return Math.round((targetDate.getTime() - dinnerTime.getTime()) / 60000);
}

/**
 * Snaps a multi-day fridge deadline (like moving a frozen turkey to the fridge)
 * to a comfortable waking hour (8:00 AM – 8:00 PM), never later than required
 * so the turkey always gets at least the full safe thaw time.
 */
function snapEarlierToWakingHour(date) {
  const d = new Date(date.getTime());
  const mins = d.getHours() * 60 + d.getMinutes();
  // Round down to nearest 30 min first
  d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
  if (mins < 8 * 60) {
    // Between midnight and 8:00 AM -> pull back to 8:00 PM the previous evening
    d.setDate(d.getDate() - 1);
    d.setHours(20, 0, 0, 0);
  } else if (mins > 20 * 60) {
    // After 8:00 PM -> pull back to 8:00 PM same evening
    d.setHours(20, 0, 0, 0);
  }
  return d;
}

/**
 * Computes turkey thawing, brining, roasting, and resting durations (in minutes).
 */
export function computeTurkeyTimings(turkey) {
  const weightKg = Math.max(2, Math.min(14, Number(turkey.weightKg) || 6.5));
  const weightLb = kgToLb(weightKg);

  // Thawing in fridge: USDA 24h per 4–5 lbs (~1 day per 2.0 kg).
  // Use 12 hours per kg (24h per 2 kg = 4.4 lb), rounded up to 6-hour increments, minimum 24h if frozen.
  let thawHours = 0;
  if (turkey.frozen) {
    thawHours = Math.max(24, Math.ceil((weightKg * 12) / 6) * 6);
  }

  // Brining & air-dry timings
  let brineHours = 0;
  let airDryHours = 0;
  if (turkey.brine === 'wet') {
    // 16h for small birds (<5kg), 20h for medium (5-7.5kg), 24h for large (>7.5kg)
    brineHours = weightKg < 5 ? 16 : weightKg <= 7.5 ? 20 : 24;
    // Air-drying uncovered in fridge after rinsing makes skin super crisp
    airDryHours = 8;
  } else if (turkey.brine === 'dry') {
    // Dry brine uncovered in fridge for 24-36 hours (doubles as air-drying!)
    brineHours = weightKg < 6 ? 24 : 36;
    airDryHours = 0;
  }

  // Unstuffed roast time at 325°F (165°C)
  // Smooth curve matching USDA unstuffed chart:
  // 8 lb (3.6kg) ~ 155m, 12 lb (5.4kg) ~ 185m, 14 lb (6.4kg) ~ 205m,
  // 16 lb (7.3kg) ~ 225m, 20 lb (9.1kg) ~ 255m, 24 lb (10.9kg) ~ 285m
  const rawRoastMin = 70 + weightLb * 9.5;
  const roastMinutes = roundToNearest5(Math.max(120, Math.min(330, rawRoastMin)));

  // Resting time: 45-65 minutes depending on size (stays piping hot tented in foil)
  const restMinutes = roundToNearest5(Math.max(45, Math.min(70, 35 + weightKg * 2.5)));

  // Tempering + butter prep before going into the oven
  const temperMinutes = 60;
  const butterPrepMinutes = 25;
  const carveMinutes = 15;

  return {
    weightKg,
    weightLb,
    thawHours,
    brineHours,
    airDryHours,
    roastMinutes,
    restMinutes,
    temperMinutes,
    butterPrepMinutes,
    carveMinutes,
  };
}

/**
 * Computes ham warming/roasting, glazing, and resting durations (in minutes).
 */
export function computeHamTimings(ham) {
  const weightKg = Math.max(1, Math.min(10, Number(ham.weightKg) || 3.5));
  const weightLb = kgToLb(weightKg);
  const method = ham.method === 'slowcooker' ? 'slowcooker' : 'oven';

  let cookMinutes;
  let targetTempF;
  if (method === 'slowcooker') {
    if (ham.type === 'fresh') {
      // Uncooked fresh ham on LOW: ~6 to 7.5 hours depending on weight
      cookMinutes = roundToNearest5(Math.max(330, Math.min(480, 270 + weightKg * 32)));
      targetTempF = 145;
    } else {
      // Pre-cooked bone-in/spiral or boneless ham on LOW: ~3.5 to 5 hours
      cookMinutes = roundToNearest5(Math.max(210, Math.min(315, 165 + weightKg * 22)));
      targetTempF = 140;
    }
    const glazeMinutes = 30;
    const coveredMinutes = Math.max(150, cookMinutes - glazeMinutes);
    return {
      weightKg,
      weightLb,
      method,
      cookMinutes,
      coveredMinutes,
      glazeMinutes,
      restMinutes: 15,
      targetTempF,
    };
  }

  if (ham.type === 'fresh') {
    // Uncooked fresh ham: ~20 min/lb at 325F to 145F
    cookMinutes = roundToNearest5(Math.max(90, weightLb * 20));
    targetTempF = 145;
  } else if (ham.type === 'boneless') {
    // Pre-cooked boneless: ~15 min/lb to 140F
    cookMinutes = roundToNearest5(Math.max(55, weightLb * 15));
    targetTempF = 140;
  } else {
    // Pre-cooked bone-in / spiral: ~12-14 min/lb covered at 325F to 140F
    cookMinutes = roundToNearest5(Math.max(60, weightLb * 13));
    targetTempF = 140;
  }

  const glazeMinutes = 20;
  const coveredMinutes = Math.max(35, cookMinutes - glazeMinutes);
  const restMinutes = 20;

  return {
    weightKg,
    weightLb,
    method,
    cookMinutes,
    coveredMinutes,
    glazeMinutes,
    restMinutes,
    targetTempF,
  };
}

/**
 * Calculates butter, seasoning, brine, and glaze quantities.
 */
export function computeQuantities(config) {
  const butterMult =
    config.butterLevel === 'classic' ? 0.8 : config.butterLevel === 'decadent' ? 1.35 : 1.0;
  const guests = Math.max(2, Number(config.guests) || 10);

  const items = [];
  let totalButterGrams = 0;

  // Turkey compound herb butter & brine
  let turkeyButter = null;
  let brineRecipe = null;
  if (config.turkey.enabled) {
    const kg = Number(config.turkey.weightKg) || 6.5;
    // Generous baseline: ~36g butter per kg (~235g / ~2 sticks for a 6.5kg bird)
    const rawButter = Math.max(115, Math.round((kg * 36 * butterMult) / 5) * 5);
    totalButterGrams += rawButter;

    const isBrined = config.turkey.brine !== 'none';
    const garlicCloves = Math.max(4, Math.round(kg * 1.1));
    const herbTbsp = Math.max(3, Math.round(kg * 0.75)); // finely chopped sage, thyme, rosemary

    turkeyButter = {
      butterGrams: rawButter,
      garlicCloves,
      sageTbsp: Math.max(1, Math.round(herbTbsp * 0.4)),
      thymeTbsp: Math.max(1, Math.round(herbTbsp * 0.35)),
      rosemaryTbsp: Math.max(1, Math.round(herbTbsp * 0.25)),
      lemonZest: kg > 7 ? 2 : 1,
      kosherSaltTsp: isBrined ? 1 : Math.round(kg * 1.1),
      blackPepperTsp: Math.max(1.5, Math.round(kg * 0.4 * 2) / 2),
      isBrined,
    };

    items.push({
      dish: 'Turkey Herb Butter',
      grams: rawButter,
      note: 'Rubbed generously under breast skin & all over outside',
    });

    if (config.turkey.brine === 'wet') {
      // ~1.25L water per kg of bird, min 6L, max 12L
      const waterLiters = Math.max(6, Math.min(12, Math.round(kg * 1.25)));
      const kosherSaltGrams = Math.round(waterLiters * 45); // ~4.5% equilibrium/classic brine
      const brownSugarGrams = Math.round(waterLiters * 30);
      brineRecipe = {
        type: 'wet',
        waterLiters,
        kosherSaltGrams,
        kosherSaltCups: (kosherSaltGrams / 240).toFixed(2).replace(/\.00$/, ''),
        brownSugarGrams,
        brownSugarCups: (brownSugarGrams / 200).toFixed(2).replace(/\.00$/, ''),
        peppercornsTbsp: Math.max(1, Math.round(waterLiters / 4)),
        bayLeaves: Math.max(3, Math.round(waterLiters / 2)),
        oranges: waterLiters >= 8 ? 2 : 1,
        garlicHeads: 1,
      };
    } else if (config.turkey.brine === 'dry') {
      const kosherSaltTbsp = Math.max(3, Math.round((kgToLb(kg) / 4) * 1.2 * 2) / 2);
      brineRecipe = {
        type: 'dry',
        kosherSaltTbsp,
        bakingPowderTsp: Math.max(1, Math.round(kg * 0.35)),
        brownSugarTbsp: Math.max(1, Math.round(kosherSaltTbsp * 0.35)),
        blackPepperTsp: Math.max(1.5, Math.round(kg * 0.35)),
      };
    }
  }

  // Ham glaze
  let hamGlaze = null;
  if (config.ham.enabled) {
    const kg = Number(config.ham.weightKg) || 3.5;
    const glazeButter = Math.round((45 * butterMult) / 5) * 5;
    totalButterGrams += glazeButter;
    items.push({
      dish: 'Ham Glaze',
      grams: glazeButter,
      note: 'Melted into glaze for glossy caramelization',
    });
    const scale = Math.max(0.75, kg / 3.5);
    hamGlaze = {
      type: config.ham.glaze,
      butterGrams: glazeButter,
      sweetenerCups: (Math.round(0.75 * scale * 4) / 4).toFixed(2).replace(/\.?0+$/, ''),
      dijonTbsp: Math.max(2, Math.round(3 * scale)),
      ciderCups: (Math.round(0.5 * scale * 4) / 4).toFixed(2).replace(/\.?0+$/, ''),
    };
  }

  // Boxed stuffing
  let stuffingQty = null;
  if (config.sides.stuffing.enabled) {
    const boxes = Math.max(1, Number(config.sides.stuffing.boxes) || 3);
    // Standard box calls for 1/4 cup (57g); upgraded uses ~75g per box!
    const perBox = Math.round(75 * butterMult);
    const stuffingButter = boxes * perBox;
    totalButterGrams += stuffingButter;
    stuffingQty = {
      boxes,
      butterGrams: stuffingButter,
      brothCups: Number((boxes * 1.5).toFixed(1)),
      celeryCups: Math.ceil(boxes * 0.75),
      onionCups: Math.ceil(boxes * 0.75),
    };
    items.push({
      dish: `Boxed Stuffing (${boxes} ${boxes === 1 ? 'box' : 'boxes'})`,
      grams: stuffingButter,
      note: config.sides.stuffing.aromaticsUpgrade
        ? 'Sweating celery & onion + rich buttery broth'
        : 'Melted into broth instead of plain water',
    });
  }

  // Skin-on garlic mashed potatoes
  let potatoesKg = 0;
  let potatoesQty = null;
  if (config.sides.mashedPotatoes.enabled) {
    potatoesKg = Math.round(guests * 0.25 * 2) / 2; // ~250g per person
    const mashButter = Math.round((guests * 22 * butterMult) / 5) * 5; // ~22g/person + dot on top
    const creamCups = (Math.round((guests * 0.1) * 4) / 4).toFixed(2).replace(/\.?0+$/, '');
    const sourCreamCups = (Math.round(Math.max(0.5, guests * 0.05) * 4) / 4).toFixed(2).replace(/\.?0+$/, '');
    const boilGarlicCloves = Math.max(5, Math.round(guests * 0.7));
    const butterGarlicCloves = Math.max(2, Math.round(guests * 0.3));
    totalButterGrams += mashButter;
    potatoesQty = {
      weightKg: potatoesKg,
      butterGrams: mashButter,
      creamCups,
      sourCreamCups,
      boilGarlicCloves,
      butterGarlicCloves,
      totalGarlicCloves: boilGarlicCloves + butterGarlicCloves,
    };
    items.push({
      dish: `Skin-On Garlic Mashed Potatoes (${potatoesKg.toFixed(1)} kg)`,
      grams: mashButter,
      note: 'Garlic-infused butter folded into hot mash + extra pats for reheating',
    });
  }

  // Green beans
  let greenBeansQty = null;
  if (config.sides.greenBeans.enabled) {
    const gbButter = Math.round((guests * 6 * butterMult) / 5) * 5;
    const weightKg = Math.max(0.5, Math.round(guests * 0.1 * 4) / 4);
    totalButterGrams += gbButter;
    greenBeansQty = {
      weightKg,
      butterGrams: gbButter,
      garlicCloves: Math.max(3, Math.round(guests * 0.4)),
      almondCups: (Math.round(Math.max(0.5, guests * 0.05) * 4) / 4).toFixed(2).replace(/\.?0+$/, ''),
    };
    items.push({
      dish: 'Green Beans',
      grams: gbButter,
      note: 'Sautéed with garlic & lemon right before serving',
    });
  }

  // Brussels sprouts
  let brusselsQty = null;
  if (config.sides.brusselsSprouts.enabled) {
    const bsButter = Math.round((guests * 6 * butterMult) / 5) * 5;
    const weightKg = Math.max(0.5, Math.round(guests * 0.11 * 4) / 4);
    totalButterGrams += bsButter;
    brusselsQty = {
      weightKg,
      butterGrams: bsButter,
      oliveOilTbsp: Math.max(2, Math.round(guests * 0.3)),
      baconStrips: Math.max(4, Math.round(guests * 0.6)),
      balsamicTbsp: Math.max(2, Math.round(guests * 0.25)),
    };
    items.push({
      dish: 'Brussels Sprouts',
      grams: bsButter,
      note: 'Browned butter drizzle on crispy roasted sprouts',
    });
  }

  // Gravy
  let gravyQty = null;
  if (config.sides.gravy.enabled) {
    const gravyButter = Math.round((60 * butterMult) / 5) * 5;
    totalButterGrams += gravyButter;
    gravyQty = {
      butterGrams: gravyButter,
      flourTbsp: Math.max(4, Math.round(gravyButter / 14)),
      brothLiters: guests > 12 ? 2 : 1.5,
    };
    items.push({
      dish: 'Pan Gravy',
      grams: gravyButter,
      note: 'Roux base + glossy butter mount at the end',
    });
  }

  // Cranberry sauce
  let cranberryQty = null;
  if (config.sides.cranberrySauce.enabled) {
    const bags = guests > 12 ? 2 : 1;
    cranberryQty = {
      grams: bags * 340,
      sugarCups: bags,
      orangeJuiceCups: bags,
      oranges: bags,
    };
  }

  // Dinner rolls
  let rollsQty = null;
  if (config.sides.dinnerRolls.enabled) {
    const rollButter = Math.round((guests * 10 * butterMult) / 5) * 5;
    totalButterGrams += rollButter;
    rollsQty = {
      count: Math.ceil(guests * 1.5),
      butterGrams: rollButter,
    };
    items.push({
      dish: 'Warm Dinner Rolls',
      grams: rollButter,
      note: 'Brushed on warm tops + softened table butter',
    });
  }

  return {
    totalButterGrams,
    totalButterSticks: Math.ceil(totalButterGrams / 113.4),
    totalButterPounds: (totalButterGrams / 453.6).toFixed(2),
    butterBreakdown: items,
    turkeyButter,
    brineRecipe,
    hamGlaze,
    potatoesKg,
    stuffingQty,
    potatoesQty,
    greenBeansQty,
    brusselsQty,
    gravyQty,
    cranberryQty,
    rollsQty,
  };
}

/**
 * Generates the complete schedule relative to dinnerDateTime.
 */
export function generatePlan(config) {
  const dinnerTime = parseLocalDateTime(config.dinnerDateTime);
  const tempUnit = config.tempUnit || 'F';
  const weightUnit = config.weightUnit || 'kg';
  const quantities = computeQuantities(config);

  const tasks = [];
  const warnings = [];
  const ovenSlots = []; // For Feast Day Gantt & conflict detection

  const addTask = ({
    id,
    title,
    details = '',
    ingredients = [],
    steps = [],
    category, // 'turkey' | 'ham' | 'stuffing' | 'potatoes' | 'veg' | 'gravy' | 'sides' | 'kitchen'
    station, // 'fridge' | 'counter' | 'oven' | 'stovetop' | 'rest' | 'table'
    startOffsetMin, // minutes relative to dinnerTime (negative = before dinner)
    durationMin = 15,
    makeAhead = false,
    ovenTempF = null,
    ovenIndex = 1,
    activeWork = true, // true = hands-on prep/cooking, false = passive thawing/roasting/resting
    tip = null,
  }) => {
    const startTime = addMinutes(dinnerTime, startOffsetMin);
    const endTime = addMinutes(startTime, durationMin);
    const dayDiff = calendarDayDiff(startTime, dinnerTime);
    const fallbackDetails = details || steps.join(' ');

    const task = {
      id,
      title,
      details: fallbackDetails,
      ingredients,
      steps,
      category,
      station,
      startOffsetMin,
      endOffsetMin: startOffsetMin + durationMin,
      durationMin,
      startTime,
      endTime,
      dayKey: getDayKey(startTime),
      dayDiff, // 0 = Feast Day, -1 = Day Before, -2 = 2 Days Before, etc.
      makeAhead: makeAhead || dayDiff < 0,
      ovenTempF,
      ovenIndex,
      activeWork,
      tip,
    };
    tasks.push(task);

    if (station === 'oven' && dayDiff === 0) {
      ovenSlots.push({
        id,
        title,
        category,
        startOffsetMin,
        endOffsetMin: startOffsetMin + durationMin,
        ovenTempF,
        ovenIndex,
      });
    }
    return task;
  };

  // Helper for Day-Before make-ahead scheduling (calm afternoon sequence starting at 1:00 PM Day Before)
  let dayBeforeCursor = atDayClock(dinnerTime, -1, 13, 0);
  const nextDayBeforeSlot = (durationMin) => {
    const startOffset = offsetFromDinner(dayBeforeCursor, dinnerTime);
    dayBeforeCursor = addMinutes(dayBeforeCursor, Math.max(15, Math.ceil(durationMin / 5) * 5));
    return startOffset;
  };

  // =========================================================================
  // 1. TURKEY TIMELINE (Working backward from dinnerTime!)
  // =========================================================================
  let turkeyTimings = null;
  let turkeyRestStartOffset = -60;
  let turkeyOvenEndOffset = -60;
  let turkeyOvenStartOffset = -260;

  if (config.turkey.enabled) {
    turkeyTimings = computeTurkeyTimings(config.turkey);
    const tb = quantities.turkeyButter;
    const br = quantities.brineRecipe;

    // Rest ends at -15m so carving runs -18m to -3m; oven-out gives a generous 60m+ window for sides
    const restEnd = -15;
    const restStart = restEnd - turkeyTimings.restMinutes;
    turkeyRestStartOffset = restStart;
    turkeyOvenEndOffset = restStart;
    turkeyOvenStartOffset = turkeyOvenEndOffset - turkeyTimings.roastMinutes;

    const temperStart = turkeyOvenStartOffset - turkeyTimings.temperMinutes;
    const prepBirdStart = turkeyOvenStartOffset - 35;

    // --- Thawing & Brining Chain (Snapped to humane waking hours, never cutting thaw short!) ---
    let preRoastAnchorDate = addMinutes(dinnerTime, temperStart);

    if (config.turkey.brine === 'wet') {
      // Wet brine starts at 6:00 PM two days before -> finishes 10:00 AM - 6:00 PM day before -> air-dries overnight!
      const brineStartDate = atDayClock(dinnerTime, -2, 18, 0);
      const airDryStartDate = addMinutes(brineStartDate, turkeyTimings.brineHours * 60);
      const makeBrineDate = addMinutes(brineStartDate, -120); // 4:00 PM two days before
      const actualAirDryHours = Math.max(
        6,
        Math.round((preRoastAnchorDate.getTime() - airDryStartDate.getTime()) / 3600000)
      );

      addTask({
        id: 'turkey-make-brine',
        title: 'Simmer & Chill Turkey Brine',
        ingredients: [
          `${br.kosherSaltGrams} g (${br.kosherSaltCups} cups) coarse kosher salt`,
          `${br.brownSugarGrams} g (${br.brownSugarCups} cups) brown sugar`,
          `${br.waterLiters} L water & ice combined (start with 2 L hot water)`,
          `${br.peppercornsTbsp} tbsp black peppercorns & ${br.bayLeaves} bay leaves`,
          `${br.oranges} halved orange${br.oranges > 1 ? 's' : ''} & ${br.garlicHeads} smashed garlic head`,
        ],
        steps: [
          'Bring 2 L water to a simmer in a large pot with salt, brown sugar, peppercorns, bay leaves, orange halves, and garlic.',
          'Stir 3–4 min until salt and sugar dissolve completely.',
          `Pour into a brining bucket/cooler and add cold water plus ice to reach ${br.waterLiters} L total.`,
          'Chill until completely cold (≤ 4°C / 40°F) before submerging the turkey.',
        ],
        category: 'turkey',
        station: 'stovetop',
        startOffsetMin: offsetFromDinner(makeBrineDate, dinnerTime),
        durationMin: 25,
        makeAhead: true,
        activeWork: true,
        tip: 'Brine must be cold (≤4°C / 40°F) before the turkey goes in — use ice cubes to cool it fast.',
      });

      addTask({
        id: 'turkey-wet-brine',
        title: `Submerge Turkey in Wet Brine (${turkeyTimings.brineHours}h)`,
        ingredients: [
          `Thawed ${formatWeight(turkeyTimings.weightKg, weightUnit)} turkey`,
          'Chilled wet brine',
        ],
        steps: [
          'Unwrap turkey and remove neck and giblets from both cavities (reserve for gravy stock).',
          'Submerge turkey breast-side down in the chilled brine inside a brining bag, large pot, or clean cooler.',
          `Weigh down with a plate if floating and keep cold (≤ 4°C / 40°F) for ${turkeyTimings.brineHours} hours.`,
        ],
        category: 'turkey',
        station: 'fridge',
        startOffsetMin: offsetFromDinner(brineStartDate, dinnerTime),
        durationMin: turkeyTimings.brineHours * 60,
        makeAhead: true,
        activeWork: false,
        tip: 'If using a pre-basted/injected turkey (like Butterball), halve the salt in the brine.',
      });

      addTask({
        id: 'turkey-rinse-airdry',
        title: `Remove from Brine, Pat Dry & Air-Dry Overnight (~${actualAirDryHours}h)`,
        steps: [
          'Lift turkey out of the brine and discard the used brining liquid.',
          'Rinse the bird briefly inside and out under cold running water.',
          'Pat thoroughly dry with paper towels (moisture is the enemy of crisp skin).',
          'Set uncovered on a wire rack over a rimmed sheet pan in the fridge overnight.',
        ],
        category: 'turkey',
        station: 'fridge',
        startOffsetMin: offsetFromDinner(airDryStartDate, dinnerTime),
        durationMin: 20,
        makeAhead: true,
        activeWork: true,
      });

      preRoastAnchorDate = brineStartDate;
    } else if (config.turkey.brine === 'dry') {
      // Dry brine 24-48h before roasting: morning day before for <6kg, evening 2 days before for >=6kg
      const dryBrineDate =
        turkeyTimings.weightKg < 6
          ? atDayClock(dinnerTime, -1, 10, 0)
          : atDayClock(dinnerTime, -2, 18, 0);
      const actualDryHours = Math.max(
        18,
        Math.round((preRoastAnchorDate.getTime() - dryBrineDate.getTime()) / 3600000)
      );

      addTask({
        id: 'turkey-dry-brine',
        title: `Dry-Brine Turkey Uncovered in Fridge (~${actualDryHours}h)`,
        ingredients: [
          `Thawed ${formatWeight(turkeyTimings.weightKg, weightUnit)} turkey`,
          `${br.kosherSaltTbsp} tbsp coarse kosher salt`,
          `${br.bakingPowderTsp} tsp aluminum-free baking powder`,
          `${br.brownSugarTbsp} tbsp brown sugar`,
          `${br.blackPepperTsp} tsp cracked black pepper`,
        ],
        steps: [
          'Remove neck & giblets (save for gravy) and pat turkey completely dry with paper towels.',
          'Whisk kosher salt, baking powder, brown sugar, and pepper together in a small bowl.',
          'Loosen breast skin gently and rub a pinch directly on the meat, then season the entire outside and cavity evenly.',
          'Place uncovered on a rack over a sheet pan in the fridge until Feast Day.',
        ],
        category: 'turkey',
        station: 'fridge',
        startOffsetMin: offsetFromDinner(dryBrineDate, dinnerTime),
        durationMin: 20,
        makeAhead: true,
        activeWork: true,
        tip: 'No rinsing needed before roasting — the salt fully absorbs and seasons deep into the meat while air-drying the skin.',
      });

      preRoastAnchorDate = dryBrineDate;
    }

    if (config.turkey.frozen) {
      const rawThawDate = addMinutes(preRoastAnchorDate, -turkeyTimings.thawHours * 60);
      const thawDate = snapEarlierToWakingHour(rawThawDate);
      const totalThawHours = Math.round(
        (preRoastAnchorDate.getTime() - thawDate.getTime()) / 3600000
      );
      const thawDays = (totalThawHours / 24).toFixed(1).replace(/\.0$/, '');

      addTask({
        id: 'turkey-thaw',
        title: `Move Frozen Turkey to Fridge to Thaw (${thawDays} days)`,
        ingredients: [
          `Frozen ${formatWeight(turkeyTimings.weightKg, weightUnit)} (${turkeyTimings.weightLb.toFixed(1)} lb) turkey`,
        ],
        steps: [
          'Keep the frozen turkey sealed in its original plastic wrapper.',
          'Set breast-side up on a rimmed baking tray or roasting pan on the lowest fridge shelf.',
          `Allow at least ${turkeyTimings.thawHours}h (~${thawDays} days scheduled) to thaw completely${config.turkey.brine !== 'none' ? ' before brining begins' : ''}.`,
        ],
        category: 'turkey',
        station: 'fridge',
        startOffsetMin: offsetFromDinner(thawDate, dinnerTime),
        durationMin: 10,
        makeAhead: true,
        activeWork: false,
        tip: 'Keep it in its original wrapper on a tray to catch any drips. A thawed turkey stays safely fresh in the fridge for 1–2 extra days.',
      });
    }

    // --- Day-Before Compound Herb Butter ---
    addTask({
      id: 'turkey-herb-butter',
      title: 'Mix Compound Herb Butter',
      ingredients: [
        `${formatButter(tb.butterGrams)} softened unsalted butter`,
        `${tb.sageTbsp} tbsp fresh sage, finely chopped`,
        `${tb.thymeTbsp} tbsp fresh thyme leaves`,
        `${tb.rosemaryTbsp} tbsp fresh rosemary, minced`,
        `${tb.garlicCloves} garlic cloves, finely minced`,
        `Zest of ${tb.lemonZest} lemon${tb.lemonZest > 1 ? 's' : ''} (save lemon halves for cavity)`,
        `${tb.kosherSaltTsp} tsp kosher salt${tb.isBrined ? ' (light — bird is brined)' : ''} & ${tb.blackPepperTsp} tsp cracked black pepper`,
      ],
      steps: [
        'Mash softened butter with herbs, minced garlic, lemon zest, salt, and pepper until evenly combined.',
        'Roll into a log in parchment or plastic wrap (or spoon into a covered bowl) and refrigerate overnight.',
      ],
      category: 'turkey',
      station: 'counter',
      startOffsetMin: nextDayBeforeSlot(15),
      durationMin: 15,
      makeAhead: true,
      activeWork: true,
      tip: 'Making this the day before lets the garlic and herbs infuse the butter deeply.',
    });

    // --- Feast Day Turkey Steps ---
    addTask({
      id: 'turkey-temper',
      title: 'Pull Turkey & Herb Butter to Room Temp',
      steps: [
        'Remove turkey and compound herb butter from the fridge 1 hour before roasting so the meat cooks evenly and butter softens.',
        `Position main oven rack on the lowest slot and preheat to ${formatTemp(config.turkey.highHeatStart ? 425 : 325, tempUnit)} about 30 min before roasting.`,
      ],
      category: 'turkey',
      station: 'counter',
      startOffsetMin: temperStart,
      durationMin: 10,
      activeWork: true,
    });

    addTask({
      id: 'turkey-butter-truss',
      title: 'Slather Turkey with Herb Butter & Aromatics',
      ingredients: [
        `${formatButter(tb.butterGrams)} softened compound herb butter`,
        '1 yellow onion, quartered',
        'Zested lemon halves & 1 halved garlic head',
        'Handful of fresh sage, thyme & rosemary sprigs',
        '1 cup chicken or turkey broth (for roasting pan)',
      ],
      steps: [
        'Pat turkey skin dry once more with paper towels.',
        'Slide your fingers gently under the breast skin to separate it from the meat without tearing.',
        'Push ~60% of the herb butter directly onto the breast meat under the skin and massage evenly.',
        'Rub the remaining herb butter generously all over the outside skin, legs, and wings.',
        'Stuff cavity loosely with onion, lemon halves, garlic head, and herb sprigs; tie legs loosely and tuck wing tips underneath.',
        'Place breast-side up on a roasting rack and pour 1 cup broth into the bottom of the pan.',
      ],
      category: 'turkey',
      station: 'counter',
      startOffsetMin: prepBirdStart,
      durationMin: 25,
      activeWork: true,
      tip: 'Tuck wing tips underneath the bird so they do not scorch.',
    });

    const roastSteps = config.turkey.highHeatStart
      ? [
          `Roast at ${formatTemp(425, tempUnit)} for the first 30 min to jump-start deep golden skin.`,
          `Reduce oven temperature to ${formatTemp(325, tempUnit)} for the remaining ${turkeyTimings.roastMinutes - 30} min.`,
          'Baste with buttery pan juices every 45–60 min; tent breast loosely with foil once rich mahogany.',
          `Pull when instant-read thermometer reads ${formatTemp(165, tempUnit)} in deepest breast and ${formatTemp(175, tempUnit)} in thigh.`,
        ]
      : [
          `Roast at ${formatTemp(325, tempUnit)} for ~${Math.floor(turkeyTimings.roastMinutes / 60)}h ${turkeyTimings.roastMinutes % 60}m.`,
          'Baste with buttery pan juices every 45–60 min; tent breast loosely with foil if browning quickly.',
          `Pull when instant-read thermometer reads ${formatTemp(165, tempUnit)} in deepest breast and ${formatTemp(175, tempUnit)} in thigh.`,
        ];

    addTask({
      id: 'turkey-roast',
      title: `Roast Turkey (${Math.floor(turkeyTimings.roastMinutes / 60)}h ${turkeyTimings.roastMinutes % 60}m)`,
      steps: roastSteps,
      category: 'turkey',
      station: 'oven',
      startOffsetMin: turkeyOvenStartOffset,
      durationMin: turkeyTimings.roastMinutes,
      ovenTempF: 325,
      ovenIndex: 1,
      activeWork: false,
      tip: 'Always trust an instant-read thermometer over pop-up plastic timers!',
    });

    addTask({
      id: 'turkey-rest',
      title: `Rest Turkey Tented with Foil (${turkeyTimings.restMinutes}m)`,
      steps: [
        'Transfer turkey carefully to a large carving board and tent loosely with foil.',
        'Pour roasting pan drippings through a strainer into a fat separator for pan gravy.',
        `Let turkey rest undisturbed for ${turkeyTimings.restMinutes} min while the oven finishes ham glaze and sides.`,
      ],
      category: 'turkey',
      station: 'rest',
      startOffsetMin: restStart,
      durationMin: turkeyTimings.restMinutes,
      activeWork: false,
      tip: 'A whole turkey stays piping hot for over an hour — never rush the rest!',
    });

    addTask({
      id: 'turkey-carve',
      title: 'Carve Turkey & Platter',
      steps: [
        'Remove legs and thighs first, separating drumsticks from thighs.',
        'Remove whole breast lobes off the wishbone, then slice crosswise into thick juicy medallions.',
        'Arrange on a warmed serving platter and brush lightly with warm buttery pan juices.',
      ],
      category: 'turkey',
      station: 'counter',
      startOffsetMin: -18,
      durationMin: 15,
      activeWork: true,
    });
  }

  // =========================================================================
  // 2. HAM TIMELINE (Smart 1-Oven vs 2-Oven Coordination)
  // =========================================================================
  let hamTimings = null;
  if (config.ham.enabled) {
    hamTimings = computeHamTimings(config.ham);
    const hg = quantities.hamGlaze;
    const glazeName =
      hg.type === 'maple-dijon'
        ? 'Maple-Dijon Butter Glaze'
        : hg.type === 'brown-sugar'
        ? 'Brown Sugar Pineapple Butter Glaze'
        : 'Honey Clove Butter Glaze';

    const sweetenerIngredient =
      hg.type === 'maple-dijon'
        ? `${hg.sweetenerCups} cup pure maple syrup (or half brown sugar)`
        : hg.type === 'brown-sugar'
        ? `${hg.sweetenerCups} cup dark brown sugar`
        : `${hg.sweetenerCups} cup liquid honey`;
    const juiceIngredient =
      hg.type === 'brown-sugar'
        ? `${hg.ciderCups} cup pineapple juice`
        : `${hg.ciderCups} cup apple cider or orange juice`;

    // Prep glaze day before
    addTask({
      id: 'ham-glaze-prep',
      title: `Make ${glazeName}`,
      ingredients: [
        `${formatButter(hg.butterGrams)} unsalted butter`,
        sweetenerIngredient,
        `${hg.dijonTbsp} tbsp Dijon or whole-grain mustard`,
        juiceIngredient,
        '1/2 tsp warm spice (pinch clove, cinnamon & black pepper)',
      ],
      steps: [
        'Combine all glaze ingredients in a small saucepan over medium heat.',
        'Simmer 5 min, whisking occasionally, until thickened and glossy.',
        'Cool to room temp and refrigerate until ready to brush on Feast Day.',
      ],
      category: 'ham',
      station: 'stovetop',
      startOffsetMin: nextDayBeforeSlot(15),
      durationMin: 10,
      makeAhead: true,
      activeWork: true,
    });

    if (hamTimings.method === 'slowcooker') {
      // Slow Cooker Ham — completely frees up the oven for turkey & sides!
      const slowEnd = -15;
      const slowGlazeStart = slowEnd - hamTimings.glazeMinutes;
      const slowStart = slowEnd - hamTimings.cookMinutes;

      addTask({
        id: 'ham-prep',
        title: 'Load Ham & Glaze into Slow Cooker',
        ingredients: [
          `${formatWeight(hamTimings.weightKg, weightUnit)} ham`,
          `Half of your prepared ${glazeName}`,
          '1/2 cup apple cider, pineapple juice, or broth',
        ],
        steps: [
          'Pull ham from the fridge 30 min ahead; butter or line the slow cooker insert for easy cleanup.',
          'Place ham cut-side down inside the slow cooker (if the bone is slightly tall, tent tightly with heavy-duty foil under the lid so steam stays trapped).',
          'Pour 1/2 cup juice or cider around the base and brush half the butter glaze over the ham and between slices.',
        ],
        category: 'ham',
        station: 'counter',
        startOffsetMin: slowStart - 20,
        durationMin: 15,
        activeWork: true,
        tip: 'Using the slow cooker keeps your main oven 100% dedicated to the turkey and roasting sides!',
      });

      addTask({
        id: 'ham-slowcook',
        title: `Slow-Cook Ham on LOW (${Math.floor(hamTimings.coveredMinutes / 60)}h ${hamTimings.coveredMinutes % 60}m)`,
        steps: [
          `Cover and cook on LOW for ~${Math.floor(hamTimings.coveredMinutes / 60)}h ${hamTimings.coveredMinutes % 60}m (avoid lifting the lid so heat stays steady).`,
          `Ham should be hot and steaming through (approaching ${formatTemp(hamTimings.targetTempF, tempUnit)} internal) before the final glaze coat.`,
        ],
        category: 'ham',
        station: 'slowcooker',
        startOffsetMin: slowStart,
        durationMin: hamTimings.coveredMinutes,
        activeWork: false,
      });

      addTask({
        id: 'ham-glaze-roast',
        title: `Brush Final Glaze in Slow Cooker (${hamTimings.glazeMinutes}m)`,
        ingredients: [`Remaining warm ${glazeName}`],
        steps: [
          'Uncover slow cooker, spoon buttery pan juices over the ham, and brush remaining glaze generously across the surface.',
          `Cover and cook 25–30 min more on LOW until internal temp reaches ${formatTemp(hamTimings.targetTempF, tempUnit)} and glaze is rich and syrupy.`,
          'Optional: for blistered caramelized edges, transfer ham to a foil-lined sheet pan and broil/roast 5–8 min right before slicing.',
        ],
        category: 'ham',
        station: 'slowcooker',
        startOffsetMin: slowGlazeStart,
        durationMin: hamTimings.glazeMinutes,
        activeWork: false,
      });

      addTask({
        id: 'ham-rest-slice',
        title: 'Switch to WARM, Slice & Platter Ham',
        steps: [
          'Switch slow cooker to WARM (or lift ham onto a carving board and tent loosely for 10–15 min).',
          'Slice onto a warmed platter and ladle glossy slow-cooker glaze juices over top.',
        ],
        category: 'ham',
        station: 'rest',
        startOffsetMin: slowEnd,
        durationMin: 12,
        activeWork: false,
      });

      if (config.turkey.enabled && config.ovens === 1) {
        warnings.push({
          severity: 'tip',
          title: 'Oven Freed Up — Ham in Slow Cooker',
          message: `Cooking the ham in your slow cooker keeps your single oven completely free for the turkey roast and high-heat side dishes.`,
        });
      }
    } else {
      // Determine oven slot for Ham
      const hamOvenIndex = config.ovens >= 2 ? 2 : 1;

      let hamGlazeEnd = -20;
      let hamGlazeStart = hamGlazeEnd - hamTimings.glazeMinutes;
      let hamCoveredEnd = hamGlazeStart;
      let hamCoveredStart = hamCoveredEnd - hamTimings.coveredMinutes;

      if (config.turkey.enabled && config.ovens === 1) {
        // Align ham covered baking so it shares the 325°F oven with the turkey,
        // finishing covered stage right around when turkey comes out (turkeyOvenEndOffset),
        // then glazes at 400°F alongside Brussels sprouts!
        if (turkeyOvenEndOffset <= -55) {
          hamCoveredEnd = turkeyOvenEndOffset;
          hamCoveredStart = hamCoveredEnd - hamTimings.coveredMinutes;
          hamGlazeStart = turkeyOvenEndOffset + 5;
          hamGlazeEnd = hamGlazeStart + hamTimings.glazeMinutes;

          if (hamCoveredStart < turkeyOvenStartOffset + 35 && config.turkey.highHeatStart) {
            warnings.push({
              severity: 'info',
              title: 'Single-Oven Ham & Turkey Sharing',
              message: `Both turkey and covered ham bake at ${formatTemp(325, tempUnit)}. Position oven racks so the foil-wrapped ham sits beside or below the turkey after the initial 425°F blast, or switch Ham Cooking Method to "Slow Cooker" to free up the oven completely.`,
            });
          } else {
            warnings.push({
              severity: 'tip',
              title: 'Smart 1-Oven Synchronization Active',
              message: `Your ham shares the ${formatTemp(325, tempUnit)} oven during the final ${hamTimings.coveredMinutes} min of the turkey roast, then glazes at ${formatTemp(400, tempUnit)} during the turkey's rest window. (Switch Ham to Slow Cooker if oven space is tight.)`,
            });
          }
        }
      }

      addTask({
        id: 'ham-prep',
        title: 'Score & Wrap Ham for Warming',
        ingredients: [
          `${formatWeight(hamTimings.weightKg, weightUnit)} ham`,
          '1/2 cup apple cider or water (for pan steam)',
        ],
        steps: [
          'Pull ham from the fridge 45 min before baking to take off the chill.',
          'If unsliced, lightly score a shallow diamond pattern across the fat cap.',
          'Set cut-side down in a baking dish, pour 1/2 cup cider/water into the bottom, and seal tightly with heavy-duty foil.',
        ],
        category: 'ham',
        station: 'counter',
        startOffsetMin: hamCoveredStart - 45,
        durationMin: 15,
        activeWork: true,
      });

      addTask({
        id: 'ham-bake-covered',
        title: `Bake Ham Covered (${hamTimings.coveredMinutes}m)`,
        steps: [
          `Bake tightly covered at ${formatTemp(325, tempUnit)} for ${hamTimings.coveredMinutes} min.${config.turkey.enabled && config.ovens === 1 ? ' Shares the oven with the turkey at the same temp.' : ''}`,
          `Warm until center nears ${formatTemp(hamTimings.targetTempF - 10, tempUnit)} before uncovering to glaze.`,
        ],
        category: 'ham',
        station: 'oven',
        startOffsetMin: hamCoveredStart,
        durationMin: hamTimings.coveredMinutes,
        ovenTempF: 325,
        ovenIndex: hamOvenIndex,
        activeWork: false,
      });

      addTask({
        id: 'ham-glaze-roast',
        title: `Glaze & Caramelize Ham (${hamTimings.glazeMinutes}m)`,
        ingredients: [`Warm ${glazeName}`],
        steps: [
          'Remove foil and brush half the warmed glaze generously over the ham (and between spiral slices).',
          `Roast uncovered at ${formatTemp(400, tempUnit)} for 10 min, brush with remaining glaze, and roast 10 min more.`,
          `Pull when bubbling and caramelized (${formatTemp(hamTimings.targetTempF, tempUnit)} internal).`,
        ],
        category: 'ham',
        station: 'oven',
        startOffsetMin: hamGlazeStart,
        durationMin: hamTimings.glazeMinutes,
        ovenTempF: 400,
        ovenIndex: hamOvenIndex,
        activeWork: false,
      });

      addTask({
        id: 'ham-rest-slice',
        title: 'Rest & Platter Ham',
        steps: [
          'Tent ham loosely with foil and rest 15–20 min.',
          'Slice onto a warmed platter and spoon glossy caramelized pan glaze over top.',
        ],
        category: 'ham',
        station: 'rest',
        startOffsetMin: hamGlazeEnd,
        durationMin: 18,
        activeWork: false,
      });
    }
  }

  // =========================================================================
  // 3. SIDES TIMELINE (Make-Ahead Optimized!)
  // =========================================================================
  const sideOvenIndex = config.ovens >= 2 ? 2 : 1;
  // Ideal day-of finishing oven window: right after turkey comes out to rest (typically -65 to -5)
  const restWindowStart = config.turkey.enabled ? turkeyRestStartOffset + 5 : -55;

  // --- Cranberry Sauce (2 days before if make-ahead!) ---
  if (config.sides.cranberrySauce.enabled) {
    const cq = quantities.cranberryQty;
    const cranIngredients = [
      `${cq.grams} g fresh cranberries (rinsed)`,
      `${cq.sugarCups} cup${cq.sugarCups > 1 ? 's' : ''} granulated sugar`,
      `${cq.orangeJuiceCups} cup${cq.orangeJuiceCups > 1 ? 's' : ''} fresh orange juice + zest of ${cq.oranges} orange${cq.oranges > 1 ? 's' : ''}`,
      'Pinch of cinnamon & kosher salt',
    ];
    const cranSteps = [
      'Combine sugar and orange juice in a medium saucepan and bring to a boil to dissolve sugar.',
      'Stir in cranberries, orange zest, cinnamon, and salt.',
      'Simmer 12–15 min until most berries pop and sauce thickens slightly (it firms up more as it chills).',
      'Cool completely, transfer to a covered container, and refrigerate.',
    ];

    if (config.sides.cranberrySauce.makeAhead) {
      addTask({
        id: 'cranberry-cook',
        title: 'Cook Homemade Cranberry Sauce',
        ingredients: cranIngredients,
        steps: cranSteps,
        category: 'sides',
        station: 'stovetop',
        startOffsetMin: offsetFromDinner(atDayClock(dinnerTime, -2, 16, 30), dinnerTime),
        durationMin: 20,
        makeAhead: true,
        activeWork: true,
        tip: 'Tastes even brighter and sets to a perfect jammy texture after chilling 1–2 days.',
      });
      addTask({
        id: 'cranberry-serve',
        title: 'Spoon Cranberry Sauce into Serving Bowl',
        steps: [
          'Pull chilled cranberry sauce from the fridge 30 min before dinner so it is lightly cool rather than ice-cold.',
          'Stir gently and transfer to a serving bowl with a spoon.',
        ],
        category: 'sides',
        station: 'counter',
        startOffsetMin: -30,
        durationMin: 5,
        activeWork: true,
      });
    } else {
      addTask({
        id: 'cranberry-cook',
        title: 'Cook Cranberry Sauce',
        ingredients: cranIngredients,
        steps: cranSteps,
        category: 'sides',
        station: 'stovetop',
        startOffsetMin: -180,
        durationMin: 20,
        activeWork: true,
      });
    }
  }

  // --- Skin-On Garlic Mashed Potatoes (Make-Ahead Star!) ---
  if (config.sides.mashedPotatoes.enabled) {
    const pq = quantities.potatoesQty;
    const potWeightStr = formatWeight(pq.weightKg, weightUnit);
    const mashIngredients = [
      `${potWeightStr} Yukon Gold or red-skinned potatoes, scrubbed clean & cubed (leave skins ON!)`,
      `${pq.boilGarlicCloves} whole peeled garlic cloves (simmered right with the potatoes)`,
      `${pq.butterGarlicCloves} garlic cloves, finely minced (infused into warm butter & cream)`,
      `${formatButter(pq.butterGrams)} unsalted butter (divided: most for mash, 2–3 tbsp dotted on top)`,
      `${pq.creamCups} cup heavy cream or whole milk`,
      `${pq.sourCreamCups} cup sour cream or cream cheese (keeps reheated mash silky)`,
      'Kosher salt, freshly cracked black pepper & optional chopped chives',
    ];

    if (config.sides.mashedPotatoes.makeAhead) {
      addTask({
        id: 'potatoes-make-ahead',
        title: `Make Skin-On Garlic Mashed Potatoes (${potWeightStr})`,
        ingredients: mashIngredients,
        steps: [
          'Scrub potatoes well, remove any blemishes (leave the tender skins on!), and cut into even 4 cm (1.5 in) chunks.',
          `Place cubed potatoes and ${pq.boilGarlicCloves} whole peeled garlic cloves in a large pot; cover with cold water + 2 tbsp kosher salt and bring to a boil.`,
          'Simmer 18–20 min until potatoes and garlic are completely fork-tender, then drain thoroughly and steam dry 2 min in the hot dry pot.',
          `Meanwhile, gently melt most of the butter in a small saucepan over low heat, bloom the ${pq.butterGarlicCloves} minced garlic cloves 1 min until fragrant (do not brown), then warm the cream right in the garlic butter.`,
          'Mash the skin-on potatoes and tender boiled garlic together, folding in the warm garlic butter-cream, sour cream, salt, and generous black pepper until chunky-creamy and velvety.',
          'Spread into a buttered casserole dish, dot top with extra pats of butter, cover tightly, and refrigerate.',
        ],
        category: 'potatoes',
        station: 'stovetop',
        startOffsetMin: nextDayBeforeSlot(35),
        durationMin: 35,
        makeAhead: true,
        activeWork: true,
        tip: 'Boiling whole garlic with the potatoes gives sweet mellow depth while blooming minced garlic in the warm butter gives rich aroma—and leaving Yukon Gold skins on saves peeling time and adds great texture.',
      });

      addTask({
        id: 'potatoes-temper',
        title: 'Pull Garlic Mashed Potatoes from Fridge',
        steps: [
          'Remove covered skin-on garlic mashed potato casserole from the fridge 45–60 min before reheating so the center warms through evenly.',
        ],
        category: 'potatoes',
        station: 'counter',
        startOffsetMin: restWindowStart - 45,
        durationMin: 5,
        activeWork: true,
      });

      if (config.sides.mashedPotatoes.reheatMethod === 'oven') {
        const reheatStart = Math.max(restWindowStart, -50);
        addTask({
          id: 'potatoes-reheat',
          title: 'Reheat Garlic Mashed Potatoes in Oven',
          ingredients: [
            'Prepared skin-on garlic mashed potato casserole',
            'Splash of warm cream, 1–2 tbsp butter & optional fresh chives for topping',
          ],
          steps: [
            `Bake tightly covered with foil at ${formatTemp(375, tempUnit)}–${formatTemp(400, tempUnit)} for 35–40 min until piping hot (${formatTemp(165, tempUnit)} center).`,
            'Stir in a splash of warm cream, melt a fresh pat of butter on top, and scatter with chives before serving.',
          ],
          category: 'potatoes',
          station: 'oven',
          startOffsetMin: reheatStart,
          durationMin: 38,
          ovenTempF: 400,
          ovenIndex: sideOvenIndex,
          activeWork: false,
        });
      } else if (config.sides.mashedPotatoes.reheatMethod === 'slowcooker') {
        addTask({
          id: 'potatoes-reheat',
          title: 'Warm Garlic Mashed Potatoes in Slow Cooker',
          ingredients: [
            'Prepared skin-on garlic mashed potatoes',
            'Splash of warm cream & extra butter pats',
          ],
          steps: [
            'Butter the inside of a slow cooker and transfer garlic mashed potatoes inside.',
            'Add a splash of cream and dot with butter; cover and warm on LOW for ~2 hours, stirring once halfway.',
          ],
          category: 'potatoes',
          station: 'slowcooker',
          startOffsetMin: -120,
          durationMin: 115,
          activeWork: false,
        });
      } else {
        addTask({
          id: 'potatoes-reheat',
          title: 'Reheat Garlic Mashed Potatoes on Stovetop',
          ingredients: [
            'Prepared skin-on garlic mashed potatoes',
            'Splash of warm milk/cream & extra butter',
          ],
          steps: [
            'Transfer potatoes to a heavy Dutch oven over low heat with a splash of cream and butter.',
            'Warm gently 20 min, stirring every few minutes until steaming hot and velvety.',
          ],
          category: 'potatoes',
          station: 'stovetop',
          startOffsetMin: -30,
          durationMin: 22,
          activeWork: true,
        });
      }
    } else {
      addTask({
        id: 'potatoes-peel',
        title: `Scrub & Cube Skin-On Potatoes + Peel Garlic (${potWeightStr})`,
        ingredients: [
          `${potWeightStr} Yukon Gold or red-skinned potatoes`,
          `${pq.totalGarlicCloves} garlic cloves (${pq.boilGarlicCloves} whole + ${pq.butterGarlicCloves} minced)`,
        ],
        steps: [
          'Scrub potatoes thoroughly (leave skins on!) and cut into even 4 cm (1.5 in) chunks.',
          `Submerge potatoes and ${pq.boilGarlicCloves} whole peeled garlic cloves in cold salted water in your boiling pot until ready to cook; mince remaining ${pq.butterGarlicCloves} cloves for the butter.`,
        ],
        category: 'potatoes',
        station: 'counter',
        startOffsetMin: -105,
        durationMin: 12,
        activeWork: true,
      });
      addTask({
        id: 'potatoes-cook-day-of',
        title: 'Boil & Mash Skin-On Garlic Potatoes',
        ingredients: mashIngredients.slice(2),
        steps: [
          'Bring pot of skin-on potatoes and whole garlic to a boil and simmer 18–20 min until fork-tender.',
          'Drain thoroughly and steam dry 2 min in the hot dry pot.',
          `Melt butter in a small saucepan, bloom the ${pq.butterGarlicCloves} minced garlic cloves 1 min on low, and warm the cream inside.`,
          'Mash skin-on potatoes & boiled garlic with the warm garlic butter-cream, sour cream, salt, and pepper; cover to keep hot until dinner.',
        ],
        category: 'potatoes',
        station: 'stovetop',
        startOffsetMin: -45,
        durationMin: 30,
        activeWork: true,
      });
    }
  }

  // --- Boxed Stuffing ---
  if (config.sides.stuffing.enabled) {
    const sq = quantities.stuffingQty;
    const boxes = sq.boxes;
    const boxLabel = `${boxes} ${boxes === 1 ? 'box' : 'boxes'}`;

    if (config.sides.stuffing.aromaticsUpgrade && config.sides.stuffing.makeAhead) {
      addTask({
        id: 'stuffing-prep-veg',
        title: 'Dice Celery & Onion for Boxed Stuffing',
        ingredients: [
          `${sq.celeryCups} cup${sq.celeryCups > 1 ? 's' : ''} celery, finely diced`,
          `${sq.onionCups} cup${sq.onionCups > 1 ? 's' : ''} yellow onion, finely diced`,
          'Optional: 2 tbsp chopped fresh parsley or sage',
        ],
        steps: [
          'Finely dice celery and yellow onion into even small pieces so they soften quickly tomorrow.',
          'Seal in an airtight container and refrigerate until Feast Day.',
        ],
        category: 'stuffing',
        station: 'counter',
        startOffsetMin: nextDayBeforeSlot(15),
        durationMin: 10,
        makeAhead: true,
        activeWork: true,
      });
    }

    const stuffingIngredients = [
      `${boxLabel} boxed stuffing mix (e.g. Stove Top)`,
      `${sq.brothCups} cups chicken or turkey broth (replaces water 1:1)`,
      `${formatButter(sq.butterGrams)} unsalted butter`,
      ...(config.sides.stuffing.aromaticsUpgrade
        ? [`${sq.celeryCups} cup diced celery & ${sq.onionCups} cup diced yellow onion`]
        : []),
    ];

    if (config.sides.stuffing.finish === 'oven') {
      const stuffingPrepStart = -38;
      addTask({
        id: 'stuffing-stovetop',
        title: `Assemble Upgraded Boxed Stuffing (${boxLabel})`,
        ingredients: stuffingIngredients,
        steps: config.sides.stuffing.aromaticsUpgrade
          ? [
              'Melt 75% of the butter in a wide pot over medium heat and sauté diced onion & celery 5 min until tender and fragrant.',
              `Pour in ${sq.brothCups} cups chicken/turkey broth and bring to a rolling boil.`,
              `Remove from heat, stir in ${boxLabel} stuffing mix to coat evenly, cover tightly, and let steam 5 min.`,
              'Fluff with a fork, spread into a buttered baking dish, and dot top with remaining butter.',
            ]
          : [
              `Bring ${sq.brothCups} cups broth and 75% of the butter to a boil in a wide pot.`,
              `Remove from heat, stir in ${boxLabel} stuffing mix, cover tightly, and let steam 5 min.`,
              'Fluff with a fork, transfer to a buttered baking dish, and dot top with remaining butter.',
            ],
        category: 'stuffing',
        station: 'stovetop',
        startOffsetMin: stuffingPrepStart,
        durationMin: 15,
        activeWork: true,
        tip: 'Replacing water with warm turkey/chicken broth and adding extra butter transforms boxed stuffing!',
      });

      addTask({
        id: 'stuffing-bake-crisp',
        title: 'Crisp Stuffing Top in Oven',
        steps: [
          `Bake stuffing uncovered at ${formatTemp(400, tempUnit)} for 15–18 min until golden brown and lightly crisped on top.`,
        ],
        category: 'stuffing',
        station: 'oven',
        startOffsetMin: -23,
        durationMin: 18,
        ovenTempF: 400,
        ovenIndex: sideOvenIndex,
        activeWork: false,
      });
    } else {
      addTask({
        id: 'stuffing-stovetop',
        title: `Cook Boxed Stuffing on Stovetop (${boxLabel})`,
        ingredients: stuffingIngredients,
        steps: config.sides.stuffing.aromaticsUpgrade
          ? [
              'Melt butter in a wide pot over medium heat and sauté diced celery & onion 5 min until soft.',
              `Add ${sq.brothCups} cups chicken/turkey broth and bring to a boil.`,
              `Remove from heat, stir in ${boxLabel} stuffing mix, cover 5 min, then fluff with a fork and serve hot.`,
            ]
          : [
              `Bring ${sq.brothCups} cups broth and butter to a boil in a wide pot.`,
              `Remove from heat, stir in ${boxLabel} stuffing mix, cover 5 min, fluff with a fork, and serve hot.`,
            ],
        category: 'stuffing',
        station: 'stovetop',
        startOffsetMin: -20,
        durationMin: 15,
        activeWork: true,
      });
    }
  }

  // --- Green Beans ---
  if (config.sides.greenBeans.enabled) {
    const gbStyle = config.sides.greenBeans.style;
    const gbq = quantities.greenBeansQty;
    const gbWeightStr = formatWeight(gbq.weightKg, weightUnit);

    if (config.sides.greenBeans.makeAhead) {
      addTask({
        id: 'greenbeans-blanch',
        title: 'Trim & Blanch Green Beans Ahead',
        ingredients: [
          `${gbWeightStr} fresh green beans`,
          'Large pot of heavily salted water + bowl of ice water',
        ],
        steps: [
          'Wash green beans and trim off woody stem ends.',
          'Drop into boiling salted water for exactly 3 min until bright emerald and crisp-tender.',
          'Scoop immediately into an ice bath to lock in vibrant color, then drain and pat dry.',
          'Wrap in a clean kitchen towel inside a zip bag and refrigerate until Feast Day.',
        ],
        category: 'veg',
        station: 'stovetop',
        startOffsetMin: nextDayBeforeSlot(20),
        durationMin: 20,
        makeAhead: true,
        activeWork: true,
        tip: 'Blanching the day before guarantees bright green snap and only 6 minutes of skillet time on feast day.',
      });
    }

    if (gbStyle === 'casserole') {
      addTask({
        id: 'greenbeans-cook',
        title: 'Bake Green Bean Casserole',
        ingredients: [
          `${gbWeightStr} ${config.sides.greenBeans.makeAhead ? 'pre-blanched ' : ''}green beans`,
          `${formatButter(gbq.butterGrams)} butter + creamy mushroom sauce`,
          '1.5 cups crispy fried onions',
        ],
        steps: [
          'Toss green beans with creamy mushroom-butter sauce and half the crispy onions in a buttered baking dish.',
          `Bake uncovered at ${formatTemp(375, tempUnit)}–${formatTemp(400, tempUnit)} for 22 min until bubbling.`,
          'Scatter remaining crispy onions on top and bake 5 min more until deep golden.',
        ],
        category: 'veg',
        station: 'oven',
        startOffsetMin: -35,
        durationMin: 28,
        ovenTempF: 400,
        ovenIndex: sideOvenIndex,
        activeWork: false,
      });
    } else {
      const isAlmondine = gbStyle === 'almondine';
      const styleTitle = isAlmondine
        ? 'Sauté Green Beans Almondine in Butter'
        : 'Sauté Garlic Butter Green Beans';

      const gbIngredients = [
        `${gbWeightStr} ${config.sides.greenBeans.makeAhead ? 'pre-blanched ' : 'trimmed '}green beans`,
        `${formatButter(gbq.butterGrams)} unsalted butter`,
        `${gbq.garlicCloves} garlic cloves, thinly sliced`,
        ...(isAlmondine ? [`${gbq.almondCups} cup sliced almonds`] : []),
        'Zest of 1 lemon, flaky sea salt & cracked black pepper',
      ];

      const gbSteps = [
        ...(!config.sides.greenBeans.makeAhead
          ? ['Blanch trimmed green beans 3 min in boiling salted water, then drain thoroughly.']
          : []),
        'Melt butter in a wide skillet over medium heat until foaming.',
        isAlmondine
          ? 'Toast sliced almonds 2 min until fragrant and golden, then add sliced garlic for 45 sec.'
          : 'Bloom sliced garlic in the foaming butter for 45 sec until fragrant (do not brown).',
        'Toss in green beans and sauté 5 min until glossy and piping hot.',
        'Finish off heat with lemon zest, flaky sea salt, and cracked black pepper.',
      ];

      addTask({
        id: 'greenbeans-cook',
        title: styleTitle,
        ingredients: gbIngredients,
        steps: gbSteps,
        category: 'veg',
        station: 'stovetop',
        startOffsetMin: config.sides.greenBeans.makeAhead ? -12 : -25,
        durationMin: config.sides.greenBeans.makeAhead ? 8 : 20,
        activeWork: true,
      });
    }
  }

  // --- Brussels Sprouts ---
  if (config.sides.brusselsSprouts.enabled) {
    const isBacon = config.sides.brusselsSprouts.style === 'bacon-balsamic';
    const bsq = quantities.brusselsQty;
    const bsWeightStr = formatWeight(bsq.weightKg, weightUnit);

    if (config.sides.brusselsSprouts.makeAhead) {
      addTask({
        id: 'brussels-prep',
        title: 'Trim & Halve Brussels Sprouts',
        ingredients: [
          `${bsWeightStr} fresh Brussels sprouts`,
          ...(isBacon ? [`${bsq.baconStrips} strips thick-cut bacon (optional: pre-crisp today)`] : []),
        ],
        steps: [
          'Trim woody stem ends and discard any loose or yellowed outer leaves.',
          'Slice sprouts in half lengthwise (quarter extra-large sprouts so they roast evenly).',
          `Store dry in a sealed bag or container in the fridge.${isBacon ? ' Optionally dice and crisp bacon in a skillet now so it is ready to toss in tomorrow.' : ''}`,
        ],
        category: 'veg',
        station: 'counter',
        startOffsetMin: nextDayBeforeSlot(15),
        durationMin: 15,
        makeAhead: true,
        activeWork: true,
      });
    }

    const sproutStart = Math.max(restWindowStart + 8, -38);
    addTask({
      id: 'brussels-roast',
      title: isBacon
        ? 'Roast Brussels Sprouts with Bacon & Balsamic Butter'
        : 'Roast Brussels Sprouts & Toss with Browned Butter',
      ingredients: [
        `${bsWeightStr} halved Brussels sprouts`,
        `${bsq.oliveOilTbsp} tbsp olive oil + ${formatButter(bsq.butterGrams)} unsalted butter (divided)`,
        'Kosher salt & cracked black pepper',
        ...(isBacon
          ? [`${bsq.baconStrips} strips crispy chopped bacon`, `${bsq.balsamicTbsp} tbsp balsamic glaze`]
          : ['Flaky sea salt & squeeze of fresh lemon']),
      ],
      steps: [
        ...(!config.sides.brusselsSprouts.makeAhead
          ? ['Trim stems and halve Brussels sprouts lengthwise.']
          : []),
        'Toss sprouts with olive oil, half the butter (melted), salt, and pepper.',
        'Arrange cut-side down in a single uncrowded layer on a dark sheet pan.',
        `Roast at ${formatTemp(400, tempUnit)} for 25–28 min until deeply caramelized and crisp at the edges.`,
        isBacon
          ? 'Toss straight off the hot pan with remaining butter, crispy bacon, and a drizzle of balsamic glaze.'
          : 'Toss straight off the hot pan with remaining butter, flaky salt, and a bright squeeze of lemon.',
      ],
      category: 'veg',
      station: 'oven',
      startOffsetMin: sproutStart,
      durationMin: 28,
      ovenTempF: 400,
      ovenIndex: sideOvenIndex,
      activeWork: false,
      tip: 'Cut-side down on a dark sheet pan gives restaurant-style charred edges!',
    });
  }

  // --- Turkey Gravy ---
  if (config.sides.gravy.enabled) {
    const gq = quantities.gravyQty;
    if (config.sides.gravy.makeAhead) {
      addTask({
        id: 'gravy-base',
        title: 'Make Rich Gravy Stock & Butter Roux Base',
        ingredients: [
          'Turkey neck & giblets (or 500 g chicken wings)',
          '1 onion, 1 carrot & 2 celery ribs (roughly chopped) + 3 thyme sprigs',
          `${gq.brothLiters} L low-sodium chicken or turkey broth`,
          `${formatButter(gq.butterGrams)} unsalted butter (save 1 tbsp for Feast Day finish)`,
          `${gq.flourTbsp} tbsp all-purpose flour`,
        ],
        steps: [
          'Brown turkey neck/giblets (or wings) and chopped aromatics in a pot with 1 tbsp oil until deep golden.',
          `Pour in ${gq.brothLiters} L broth and thyme; simmer gently 45 min, then strain out solids.`,
          'Melt remaining butter in a clean saucepan, whisk in flour, and cook 2–3 min until nutty and light golden.',
          'Slowly whisk in warm strained stock, simmer 10 min until lightly thickened, cool, and refrigerate.',
        ],
        category: 'gravy',
        station: 'stovetop',
        startOffsetMin: nextDayBeforeSlot(50),
        durationMin: 50,
        makeAhead: true,
        activeWork: true,
        tip: 'Pre-making the stock base eliminates the #1 frantic last-minute Thanksgiving stress point.',
      });

      addTask({
        id: 'gravy-finish',
        title: 'Finish Gravy with Turkey Pan Drippings',
        ingredients: [
          'Make-ahead gravy base',
          'Defatted turkey roasting pan drippings',
          '1 tbsp cold unsalted butter + black pepper',
        ],
        steps: [
          'Warm the make-ahead gravy base in a saucepan over medium-low heat.',
          'Pour defatted turkey pan juices from the fat separator into the simmering gravy and cook 5–8 min.',
          'Taste for salt & pepper, then whisk in 1 tbsp cold butter off the heat for a glossy, velvety sheen.',
          'Pour into a warmed gravy boat.',
        ],
        category: 'gravy',
        station: 'stovetop',
        startOffsetMin: -28,
        durationMin: 15,
        activeWork: true,
      });
    } else {
      addTask({
        id: 'gravy-finish',
        title: 'Make Pan Gravy from Scratch',
        ingredients: [
          'Defatted turkey pan drippings + warm broth to make ~1 L liquid',
          `${formatButter(gq.butterGrams)} unsalted butter`,
          `${gq.flourTbsp} tbsp all-purpose flour`,
          'Salt & freshly cracked black pepper',
        ],
        steps: [
          'Pour turkey pan drippings into a fat separator and measure defatted juices (top up with warm broth to ~1 L).',
          'Melt butter in a saucepan over medium heat, whisk in flour, and cook 2 min until golden.',
          'Gradually whisk in drippings and broth so no lumps form; simmer 10 min until silky.',
          'Season to taste and transfer to a warmed gravy boat.',
        ],
        category: 'gravy',
        station: 'stovetop',
        startOffsetMin: -35,
        durationMin: 20,
        activeWork: true,
      });
    }
  }

  // --- Dinner Rolls ---
  if (config.sides.dinnerRolls.enabled) {
    const rq = quantities.rollsQty;
    addTask({
      id: 'rolls-warm',
      title: 'Warm Dinner Rolls & Brush with Melted Butter',
      ingredients: [
        `~${rq.count} soft dinner rolls`,
        `${formatButter(rq.butterGrams)} butter (2 tbsp melted for brushing + rest softened for table)`,
        'Pinch of flaky sea salt',
      ],
      steps: [
        `Place rolls on a sheet pan and warm at ${formatTemp(400, tempUnit)} for 6–8 min until lightly toasted.`,
        'Brush warm tops immediately with melted butter and sprinkle with flaky sea salt.',
      ],
      category: 'sides',
      station: 'oven',
      startOffsetMin: -10,
      durationMin: 8,
      ovenTempF: 400,
      ovenIndex: sideOvenIndex,
      activeWork: false,
    });
  }

  // --- Custom Sides ---
  for (const side of config.customSides || []) {
    if (!side.name || !side.name.trim()) continue;
    const prepMin = Math.max(5, Number(side.prepMin) || 15);
    const cookMin = Math.max(0, Number(side.cookMin) || 25);
    const method = side.method || 'oven'; // 'oven' | 'stovetop' | 'nocook'
    const makeAhead = Boolean(side.makeAhead);

    if (makeAhead) {
      addTask({
        id: `custom-${side.id}-prep`,
        title: `Prep ${side.name} Ahead`,
        steps: [
          side.notes ||
            `Complete ingredient prep and assembly for ${side.name} (${prepMin}m).`,
          'Cover tightly and refrigerate overnight to minimize Feast Day workload.',
        ],
        category: 'sides',
        station: 'counter',
        startOffsetMin: nextDayBeforeSlot(prepMin),
        durationMin: prepMin,
        makeAhead: true,
        activeWork: true,
      });
    } else if (prepMin > 0) {
      addTask({
        id: `custom-${side.id}-prep`,
        title: `Prep ${side.name}`,
        steps: [side.notes || `Prepare and assemble ingredients for ${side.name}.`],
        category: 'sides',
        station: 'counter',
        startOffsetMin: -(cookMin + prepMin + 10),
        durationMin: prepMin,
        activeWork: true,
      });
    }

    if (cookMin > 0 && method !== 'nocook') {
      const startOff =
        method === 'oven' ? Math.max(restWindowStart, -(cookMin + 10)) : -(cookMin + 8);
      const ovenTemp = Number(side.ovenTempF) || 400;
      addTask({
        id: `custom-${side.id}-cook`,
        title: `${method === 'oven' ? 'Bake / Reheat' : 'Cook'} ${side.name}`,
        steps: [
          side.notes ||
            `${method === 'oven' ? `Bake at ${formatTemp(375, tempUnit)}–${formatTemp(ovenTemp, tempUnit)}` : 'Cook on stovetop'} for ${cookMin} min until hot and ready to serve.`,
        ],
        category: 'sides',
        station: method === 'oven' ? 'oven' : 'stovetop',
        startOffsetMin: startOff,
        durationMin: cookMin,
        ovenTempF: method === 'oven' ? ovenTemp : null,
        ovenIndex: sideOvenIndex,
        activeWork: method === 'stovetop',
      });
    }
  }

  // =========================================================================
  // 4. TABLE SETTING & SERVING MILESTONES
  // =========================================================================
  addTask({
    id: 'table-set',
    title: 'Set the Table & Lay Out Serving Platters',
    steps: [
      'Set plates, cutlery, napkins, glassware, and table butter dish.',
      'Lay out empty serving platters, bowls, trivets, and serving spoons with a sticky note naming each dish so anyone can help plate up.',
    ],
    category: 'kitchen',
    station: 'table',
    startOffsetMin: offsetFromDinner(atDayClock(dinnerTime, -1, 18, 30), dinnerTime),
    durationMin: 20,
    makeAhead: true,
    activeWork: true,
  });

  if (config.turkey.enabled && config.ovens === 1) {
    // Explicit oven temperature bump reminder when turkey comes out to rest
    const highTempSides = ovenSlots.filter(
      (s) => s.ovenTempF >= 375 && s.startOffsetMin >= turkeyRestStartOffset
    );
    if (highTempSides.length > 0) {
      addTask({
        id: 'oven-ramp-up',
        title: `Bump Oven to ${formatTemp(400, tempUnit)} for Final Stretch`,
        steps: [
          `As soon as the turkey comes out to rest, raise oven to ${formatTemp(400, tempUnit)}.`,
          `Use this hot window for: ${highTempSides.map((s) => s.title.split('(')[0].trim()).join(', ')}.`,
        ],
        category: 'kitchen',
        station: 'counter',
        startOffsetMin: turkeyRestStartOffset + 1,
        durationMin: 5,
        activeWork: true,
      });
    }
  }

  addTask({
    id: 'dinner-serve',
    title: 'Serve Dinner!',
    steps: [
      'Carry hot platters, gravy boat, cranberry sauce, and warm buttered rolls to the table.',
      'Pour the drinks, carve the final slices, and enjoy the feast!',
    ],
    category: 'kitchen',
    station: 'table',
    startOffsetMin: 0,
    durationMin: 10,
    activeWork: true,
  });

  // =========================================================================
  // 5. OVEN CONFLICT ANALYSIS
  // =========================================================================
  if (config.ovens === 1) {
    // Check simultaneous oven slots with > 40°F temp difference
    for (let i = 0; i < ovenSlots.length; i++) {
      for (let j = i + 1; j < ovenSlots.length; j++) {
        const a = ovenSlots[i];
        const b = ovenSlots[j];
        const overlaps = a.startOffsetMin < b.endOffsetMin && b.startOffsetMin < a.endOffsetMin;
        if (overlaps && a.ovenTempF && b.ovenTempF && Math.abs(a.ovenTempF - b.ovenTempF) > 35) {
          warnings.push({
            severity: 'warning',
            title: 'Oven Temperature Overlap',
            message: `"${a.title}" (${formatTemp(a.ovenTempF, tempUnit)}) overlaps with "${b.title}" (${formatTemp(b.ovenTempF, tempUnit)}). Split the difference at ${formatTemp(Math.round((a.ovenTempF + b.ovenTempF) / 2 / 25) * 25, tempUnit)} or shift one to stovetop/slow cooker.`,
          });
        }
      }
    }

    // Check simultaneous dish count during rest window
    const restOvenItems = ovenSlots.filter(
      (s) => s.startOffsetMin >= turkeyRestStartOffset && s.id !== 'turkey-roast'
    );
    if (restOvenItems.length >= 4) {
      warnings.push({
        severity: 'tip',
        title: `Busy Final-Hour Oven (${restOvenItems.length} dishes)`,
        message: `You have ${restOvenItems.length} items using the oven during the turkey's rest window. Use two oven racks and consider reheating mashed potatoes on the stovetop or in a slow cooker to give everything plenty of breathing room.`,
      });
    }
  }

  // Sort all tasks chronologically (earlier start first, then dinner-serve last)
  tasks.sort((a, b) => {
    if (a.startOffsetMin !== b.startOffsetMin) return a.startOffsetMin - b.startOffsetMin;
    if (a.id === 'dinner-serve') return 1;
    if (b.id === 'dinner-serve') return -1;
    return a.title.localeCompare(b.title);
  });

  // Group tasks by day
  const dayMap = new Map();
  for (const t of tasks) {
    if (!dayMap.has(t.dayKey)) {
      dayMap.set(t.dayKey, {
        dayKey: t.dayKey,
        dayDiff: t.dayDiff,
        date: new Date(t.startTime.getFullYear(), t.startTime.getMonth(), t.startTime.getDate()),
        tasks: [],
      });
    }
    dayMap.get(t.dayKey).tasks.push(t);
  }

  const days = Array.from(dayMap.values()).sort((a, b) => a.dayDiff - b.dayDiff);

  // Summary metrics (Make-Ahead savings!)
  const makeAheadTasks = tasks.filter((t) => t.dayDiff < 0 && t.activeWork);
  const feastDayActiveTasks = tasks.filter((t) => t.dayDiff === 0 && t.activeWork && t.id !== 'dinner-serve');
  const makeAheadActiveMinutes = makeAheadTasks.reduce((s, t) => s + t.durationMin, 0);
  const feastDayActiveMinutes = feastDayActiveTasks.reduce((s, t) => s + t.durationMin, 0);

  const shoppingList = computeShoppingList(config, quantities);

  return {
    dinnerTime,
    tasks,
    days,
    ovenSlots,
    warnings,
    turkeyTimings,
    hamTimings,
    quantities,
    shoppingList,
    stats: {
      totalTasks: tasks.length,
      makeAheadCount: tasks.filter((t) => t.dayDiff < 0).length,
      feastDayCount: tasks.filter((t) => t.dayDiff === 0).length,
      makeAheadActiveMinutes,
      feastDayActiveMinutes,
      earliestTask: tasks[0] || null,
    },
  };
}

/**
 * Aggregates and consolidates all ingredients across enabled dishes by grocery aisle.
 */
export function computeShoppingList(config, quantities) {
  const q = quantities || computeQuantities(config);
  const wUnit = config.weightUnit || 'kg';
  const s = config.sides;

  const sections = [];
  const addSection = (id, title, subtitle, items) => {
    const clean = items.filter(Boolean);
    if (clean.length > 0) {
      sections.push({ id, title, subtitle, items: clean });
    }
  };

  // -------------------------------------------------------------------------
  // 1. MEAT & BUTCHER
  // -------------------------------------------------------------------------
  const meat = [];
  if (config.turkey.enabled) {
    const stateLabel = config.turkey.frozen ? 'Frozen whole turkey' : 'Fresh whole turkey';
    const brineNote =
      config.turkey.brine !== 'none'
        ? 'Prefer unenhanced / non-injected bird for brining'
        : 'Whole bird with neck & giblets';
    meat.push({
      id: 'shop-turkey',
      name: stateLabel,
      amount: `${formatWeight(config.turkey.weightKg, wUnit)} (${kgToLb(config.turkey.weightKg).toFixed(1)} lb)`,
      usedIn: ['The Turkey', ...(s.gravy.enabled ? ['Gravy Stock'] : [])],
      note: brineNote,
    });
  }
  if (config.ham.enabled) {
    const hamStyle =
      config.ham.type === 'fresh'
        ? 'Uncooked fresh ham'
        : config.ham.type === 'boneless'
        ? 'Pre-cooked boneless ham'
        : 'Pre-cooked bone-in or spiral-sliced ham';
    meat.push({
      id: 'shop-ham',
      name: hamStyle,
      amount: `${formatWeight(config.ham.weightKg, wUnit)} (${kgToLb(config.ham.weightKg).toFixed(1)} lb)`,
      usedIn: ['The Ham'],
    });
  }
  if (s.brusselsSprouts.enabled && s.brusselsSprouts.style === 'bacon-balsamic' && q.brusselsQty) {
    meat.push({
      id: 'shop-bacon',
      name: 'Thick-cut bacon',
      amount: `${q.brusselsQty.baconStrips} strips (~1 pack)`,
      usedIn: ['Brussels Sprouts'],
    });
  }
  if (s.gravy.enabled && s.gravy.makeAhead && !config.turkey.enabled) {
    meat.push({
      id: 'shop-gravy-wings',
      name: 'Chicken wings or backs (for stock)',
      amount: '500 g (~1 lb)',
      usedIn: ['Pan Gravy'],
    });
  }
  addSection('meat', 'Meat & Butcher', 'Centerpiece roasts & cured meats', meat);

  // -------------------------------------------------------------------------
  // 2. DAIRY & COLD CASE
  // -------------------------------------------------------------------------
  const dairy = [];
  if (q.totalButterGrams > 0) {
    dairy.push({
      id: 'shop-butter',
      name: 'Unsalted butter',
      amount: `${q.totalButterGrams} g — buy ${q.totalButterSticks} sticks (${q.totalButterPounds} lb)`,
      usedIn: q.butterBreakdown.map((b) => b.dish.replace(/\s*\([^)]*\)/g, '')),
    });
  }
  if (s.mashedPotatoes.enabled && q.potatoesQty) {
    const creamVal = Number(q.potatoesQty.creamCups) + 0.25; // extra splash for reheating
    dairy.push({
      id: 'shop-cream',
      name: 'Heavy cream (or whole milk)',
      amount: `${(Math.ceil(creamVal * 4) / 4).toFixed(2).replace(/\.?0+$/, '')} cups (~${Math.ceil(creamVal * 240)} mL)`,
      usedIn: ['Skin-On Garlic Mashed Potatoes'],
    });
    dairy.push({
      id: 'shop-sour-cream',
      name: 'Sour cream (or cream cheese)',
      amount: `${q.potatoesQty.sourCreamCups} cup (~${Math.round(Number(q.potatoesQty.sourCreamCups) * 240)} mL)`,
      usedIn: ['Skin-On Garlic Mashed Potatoes'],
    });
  }
  addSection('dairy', 'Dairy & Cold Case', 'Butter, cream & dairy staples', dairy);

  // -------------------------------------------------------------------------
  // 3. PRODUCE & FRESH HERBS
  // -------------------------------------------------------------------------
  const produce = [];

  if (s.mashedPotatoes.enabled && q.potatoesQty) {
    produce.push({
      id: 'shop-potatoes',
      name: 'Yukon Gold or red-skinned potatoes (for skin-on mash)',
      amount: formatWeight(q.potatoesQty.weightKg, wUnit),
      usedIn: ['Skin-On Garlic Mashed Potatoes'],
    });
  }

  if (s.greenBeans.enabled && q.greenBeansQty) {
    produce.push({
      id: 'shop-greenbeans',
      name: 'Fresh green beans',
      amount: formatWeight(q.greenBeansQty.weightKg, wUnit),
      usedIn: ['Green Beans'],
    });
  }

  if (s.brusselsSprouts.enabled && q.brusselsQty) {
    produce.push({
      id: 'shop-brussels',
      name: 'Fresh Brussels sprouts',
      amount: formatWeight(q.brusselsQty.weightKg, wUnit),
      usedIn: ['Brussels Sprouts'],
    });
  }

  if (s.cranberrySauce.enabled && q.cranberryQty) {
    const bags = Math.round(q.cranberryQty.grams / 340);
    produce.push({
      id: 'shop-cranberries',
      name: 'Fresh cranberries',
      amount: `${q.cranberryQty.grams} g (${bags} × 340 g bag${bags > 1 ? 's' : ''})`,
      usedIn: ['Cranberry Sauce'],
    });
  }

  // Cumulative Garlic (cloves + whole heads!)
  let totalCloves = 0;
  let wholeHeads = 0;
  const garlicUses = [];
  if (config.turkey.enabled && q.turkeyButter) {
    totalCloves += q.turkeyButter.garlicCloves;
    wholeHeads += 1; // cavity
    garlicUses.push('Turkey Herb Butter & Cavity');
    if (config.turkey.brine === 'wet' && q.brineRecipe) {
      wholeHeads += q.brineRecipe.garlicHeads;
      garlicUses.push('Wet Brine');
    }
  }
  if (s.mashedPotatoes.enabled && q.potatoesQty) {
    totalCloves += q.potatoesQty.totalGarlicCloves;
    garlicUses.push('Garlic Mashed Potatoes');
  }
  if (s.greenBeans.enabled && s.greenBeans.style !== 'casserole' && q.greenBeansQty) {
    totalCloves += q.greenBeansQty.garlicCloves;
    garlicUses.push('Green Beans');
  }
  if (totalCloves > 0 || wholeHeads > 0) {
    const headsForCloves = Math.ceil(totalCloves / 10);
    const totalHeads = wholeHeads + headsForCloves;
    const detailBits = [];
    if (totalCloves > 0) detailBits.push(`${totalCloves} cloves`);
    if (wholeHeads > 0) detailBits.push(`${wholeHeads} whole head${wholeHeads > 1 ? 's' : ''}`);
    produce.push({
      id: 'shop-garlic',
      name: 'Fresh garlic',
      amount: `${totalHeads} head${totalHeads > 1 ? 's' : ''} (${detailBits.join(' + ')})`,
      usedIn: garlicUses,
    });
  }

  // Cumulative Yellow Onions
  let totalOnions = 0;
  const onionUses = [];
  if (config.turkey.enabled) {
    totalOnions += 1;
    onionUses.push('Turkey Cavity');
  }
  if (s.stuffing.enabled && s.stuffing.aromaticsUpgrade && q.stuffingQty) {
    totalOnions += Math.max(1, Math.ceil(q.stuffingQty.onionCups * 0.75));
    onionUses.push('Boxed Stuffing');
  }
  if (s.gravy.enabled && s.gravy.makeAhead) {
    totalOnions += 1;
    onionUses.push('Gravy Stock');
  }
  if (totalOnions > 0) {
    produce.push({
      id: 'shop-onions',
      name: 'Yellow onions',
      amount: `${totalOnions} medium onion${totalOnions > 1 ? 's' : ''}`,
      usedIn: onionUses,
    });
  }

  // Cumulative Celery
  let celeryRibs = 0;
  const celeryUses = [];
  if (s.stuffing.enabled && s.stuffing.aromaticsUpgrade && q.stuffingQty) {
    celeryRibs += Math.ceil(q.stuffingQty.celeryCups * 2);
    celeryUses.push('Boxed Stuffing');
  }
  if (s.gravy.enabled && s.gravy.makeAhead) {
    celeryRibs += 2;
    celeryUses.push('Gravy Stock');
  }
  if (celeryRibs > 0) {
    produce.push({
      id: 'shop-celery',
      name: 'Celery',
      amount: `1 bunch (~${celeryRibs} ribs needed)`,
      usedIn: celeryUses,
    });
  }

  if (s.gravy.enabled && s.gravy.makeAhead) {
    produce.push({
      id: 'shop-carrots',
      name: 'Carrots',
      amount: '1–2 medium carrots',
      usedIn: ['Gravy Stock'],
    });
  }

  // Cumulative Lemons
  let totalLemons = 0;
  const lemonUses = [];
  if (config.turkey.enabled && q.turkeyButter) {
    totalLemons += q.turkeyButter.lemonZest;
    lemonUses.push('Turkey Butter & Cavity');
  }
  if (s.greenBeans.enabled && s.greenBeans.style !== 'casserole') {
    totalLemons += 1;
    lemonUses.push('Green Beans');
  }
  if (s.brusselsSprouts.enabled && s.brusselsSprouts.style === 'roasted-butter') {
    totalLemons += 1;
    lemonUses.push('Brussels Sprouts');
  }
  if (totalLemons > 0) {
    produce.push({
      id: 'shop-lemons',
      name: 'Fresh lemons',
      amount: `${totalLemons} lemon${totalLemons > 1 ? 's' : ''}`,
      usedIn: lemonUses,
    });
  }

  // Cumulative Oranges
  let totalOranges = 0;
  const orangeUses = [];
  if (config.turkey.enabled && config.turkey.brine === 'wet' && q.brineRecipe) {
    totalOranges += q.brineRecipe.oranges;
    orangeUses.push('Wet Brine');
  }
  if (s.cranberrySauce.enabled && q.cranberryQty) {
    totalOranges += q.cranberryQty.oranges;
    orangeUses.push('Cranberry Sauce');
  }
  if (totalOranges > 0) {
    produce.push({
      id: 'shop-oranges',
      name: 'Fresh oranges',
      amount: `${totalOranges} orange${totalOranges > 1 ? 's' : ''}`,
      usedIn: orangeUses,
    });
  }

  // Fresh Herbs bundle
  const herbNames = [];
  const herbUses = [];
  if (config.turkey.enabled) {
    herbNames.push('sage', 'thyme', 'rosemary');
    herbUses.push('Turkey Herb Butter & Cavity');
  }
  if (s.gravy.enabled && s.gravy.makeAhead) {
    if (!herbNames.includes('thyme')) herbNames.push('thyme');
    herbUses.push('Gravy Stock');
  }
  if (s.stuffing.enabled && s.stuffing.aromaticsUpgrade) {
    herbNames.push('parsley (optional)');
    herbUses.push('Boxed Stuffing');
  }
  if (s.mashedPotatoes.enabled) {
    herbNames.push('chives (optional)');
    herbUses.push('Garlic Mashed Potatoes');
  }
  if (herbNames.length > 0) {
    produce.push({
      id: 'shop-herbs',
      name: `Fresh herbs (${herbNames.join(', ')})`,
      amount: config.turkey.enabled ? '1–2 poultry herb packs (or 1 bunch each)' : '1 small bunch each',
      usedIn: herbUses,
    });
  }

  addSection('produce', 'Produce & Fresh Herbs', 'Vegetables, citrus, garlic & aromatics', produce);

  // -------------------------------------------------------------------------
  // 4. BAKERY & BOXED GOODS
  // -------------------------------------------------------------------------
  const bakery = [];
  if (s.stuffing.enabled && q.stuffingQty) {
    const b = q.stuffingQty.boxes;
    bakery.push({
      id: 'shop-stuffing-boxes',
      name: 'Boxed stuffing mix (e.g. Stove Top)',
      amount: `${b} box${b > 1 ? 'es' : ''}`,
      usedIn: ['Boxed Stuffing'],
    });
  }
  if (s.dinnerRolls.enabled && q.rollsQty) {
    bakery.push({
      id: 'shop-rolls',
      name: 'Soft dinner rolls',
      amount: `~${q.rollsQty.count} rolls (${Math.ceil(q.rollsQty.count / 12)} pack${q.rollsQty.count > 12 ? 's' : ''})`,
      usedIn: ['Dinner Rolls'],
    });
  }
  if (s.greenBeans.enabled && s.greenBeans.style === 'casserole') {
    bakery.push({
      id: 'shop-fried-onions',
      name: 'Crispy fried onions & creamy mushroom soup/sauce',
      amount: '1.5 cups fried onions + 1 can/jar mushroom sauce',
      usedIn: ['Green Bean Casserole'],
    });
  }
  if (s.greenBeans.enabled && s.greenBeans.style === 'almondine' && q.greenBeansQty) {
    bakery.push({
      id: 'shop-almonds',
      name: 'Sliced almonds',
      amount: `${q.greenBeansQty.almondCups} cup`,
      usedIn: ['Green Beans Almondine'],
    });
  }
  addSection('bakery', 'Bakery, Boxed & Packaged', 'Stuffing boxes, rolls & crunchy toppers', bakery);

  // -------------------------------------------------------------------------
  // 5. BROTH, LIQUIDS & GLAZE
  // -------------------------------------------------------------------------
  const liquids = [];

  // Cumulative Chicken / Turkey Broth
  let brothCups = 0;
  const brothUses = [];
  if (config.turkey.enabled) {
    brothCups += 1;
    brothUses.push('Turkey Roasting Pan');
  }
  if (s.stuffing.enabled && q.stuffingQty) {
    brothCups += q.stuffingQty.brothCups;
    brothUses.push('Boxed Stuffing');
  }
  if (s.gravy.enabled && q.gravyQty) {
    brothCups += s.gravy.makeAhead ? Math.round(q.gravyQty.brothLiters * 4.22) : 3;
    brothUses.push('Pan Gravy');
  }
  if (brothCups > 0) {
    const liters = (brothCups * 0.2366).toFixed(1);
    const cartons = Math.ceil((brothCups * 236.6) / 900);
    liquids.push({
      id: 'shop-broth',
      name: 'Low-sodium chicken or turkey broth',
      amount: `${liters} L (~${brothCups.toFixed(1).replace(/\.0$/, '')} cups) — buy ${cartons} × 900 mL carton${cartons > 1 ? 's' : ''}`,
      usedIn: brothUses,
    });
  }

  if (config.ham.enabled && q.hamGlaze) {
    const hg = q.hamGlaze;
    if (hg.type === 'maple-dijon') {
      liquids.push({
        id: 'shop-maple',
        name: 'Pure maple syrup',
        amount: `${hg.sweetenerCups} cup`,
        usedIn: ['Ham Glaze'],
      });
    } else if (hg.type === 'honey-clove') {
      liquids.push({
        id: 'shop-honey',
        name: 'Liquid honey',
        amount: `${hg.sweetenerCups} cup`,
        usedIn: ['Ham Glaze'],
      });
    }

    liquids.push({
      id: 'shop-dijon',
      name: 'Dijon or whole-grain mustard',
      amount: `${hg.dijonTbsp} tbsp`,
      usedIn: ['Ham Glaze'],
    });

    const totalJuiceCups = Number(hg.ciderCups) + 0.5; // glaze + pan/slow-cooker steam
    liquids.push({
      id: 'shop-ham-juice',
      name: hg.type === 'brown-sugar' ? 'Pineapple juice' : 'Apple cider (or orange juice)',
      amount: `${(Math.round(totalJuiceCups * 4) / 4).toFixed(2).replace(/\.?0+$/, '')} cups (glaze + pan moisture)`,
      usedIn: ['The Ham'],
    });
  }

  if (s.cranberrySauce.enabled && q.cranberryQty) {
    liquids.push({
      id: 'shop-oj',
      name: 'Orange juice',
      amount: `${q.cranberryQty.orangeJuiceCups} cup${q.cranberryQty.orangeJuiceCups > 1 ? 's' : ''}`,
      usedIn: ['Cranberry Sauce'],
    });
  }

  if (s.brusselsSprouts.enabled && s.brusselsSprouts.style === 'bacon-balsamic' && q.brusselsQty) {
    liquids.push({
      id: 'shop-balsamic',
      name: 'Balsamic glaze',
      amount: `${q.brusselsQty.balsamicTbsp} tbsp (1 small bottle)`,
      usedIn: ['Brussels Sprouts'],
    });
  }

  addSection('liquids', 'Broth, Juices & Condiments', 'Broths, glazes & sauces', liquids);

  // -------------------------------------------------------------------------
  // 6. PANTRY, SPICES & OILS
  // -------------------------------------------------------------------------
  const pantry = [];

  // Kosher salt
  const saltUses = [];
  let saltAmt = 'Standard box (for seasoning & boiling water)';
  if (config.turkey.enabled && config.turkey.brine === 'wet' && q.brineRecipe) {
    saltAmt = `At least ${q.brineRecipe.kosherSaltGrams + 60} g (~${q.brineRecipe.kosherSaltCups} cups for wet brine + seasoning)`;
    saltUses.push('Wet Brine');
  } else if (config.turkey.enabled && config.turkey.brine === 'dry' && q.brineRecipe) {
    saltAmt = `${q.brineRecipe.kosherSaltTbsp} tbsp for dry brine + extra for sides`;
    saltUses.push('Dry Brine');
  }
  saltUses.push('All Dishes');
  pantry.push({
    id: 'shop-salt',
    name: 'Coarse kosher salt & flaky sea salt',
    amount: saltAmt,
    usedIn: saltUses,
  });

  // Brown sugar
  let brownSugarGrams = 0;
  const brownSugarUses = [];
  if (config.turkey.enabled && config.turkey.brine === 'wet' && q.brineRecipe) {
    brownSugarGrams += q.brineRecipe.brownSugarGrams;
    brownSugarUses.push('Wet Brine');
  } else if (config.turkey.enabled && config.turkey.brine === 'dry' && q.brineRecipe) {
    brownSugarGrams += q.brineRecipe.brownSugarTbsp * 13;
    brownSugarUses.push('Dry Brine');
  }
  if (config.ham.enabled && q.hamGlaze && q.hamGlaze.type === 'brown-sugar') {
    brownSugarGrams += Math.round(Number(q.hamGlaze.sweetenerCups) * 200);
    brownSugarUses.push('Ham Glaze');
  }
  if (brownSugarGrams > 0) {
    const cups = (brownSugarGrams / 200).toFixed(2).replace(/\.?0+$/, '');
    pantry.push({
      id: 'shop-brown-sugar',
      name: 'Brown sugar (light or dark)',
      amount: `${brownSugarGrams} g (~${cups} cup${Number(cups) > 1 ? 's' : ''})`,
      usedIn: brownSugarUses,
    });
  }

  if (s.cranberrySauce.enabled && q.cranberryQty) {
    pantry.push({
      id: 'shop-white-sugar',
      name: 'Granulated white sugar',
      amount: `${q.cranberryQty.sugarCups} cup${q.cranberryQty.sugarCups > 1 ? 's' : ''}`,
      usedIn: ['Cranberry Sauce'],
    });
  }

  if (s.gravy.enabled && q.gravyQty) {
    pantry.push({
      id: 'shop-flour',
      name: 'All-purpose flour',
      amount: `${q.gravyQty.flourTbsp} tbsp`,
      usedIn: ['Pan Gravy'],
    });
  }

  if (config.turkey.enabled && config.turkey.brine === 'dry' && q.brineRecipe) {
    pantry.push({
      id: 'shop-baking-powder',
      name: 'Aluminum-free baking powder',
      amount: `${q.brineRecipe.bakingPowderTsp} tsp`,
      usedIn: ['Dry Brine'],
    });
  }

  if (s.brusselsSprouts.enabled && q.brusselsQty) {
    pantry.push({
      id: 'shop-olive-oil',
      name: 'Olive oil',
      amount: `${q.brusselsQty.oliveOilTbsp} tbsp`,
      usedIn: ['Brussels Sprouts'],
    });
  }

  pantry.push({
    id: 'shop-pepper',
    name:
      config.turkey.enabled && config.turkey.brine === 'wet'
        ? 'Whole black peppercorns & freshly cracked black pepper'
        : 'Freshly cracked black pepper',
    amount:
      config.turkey.enabled && config.turkey.brine === 'wet' && q.brineRecipe
        ? `${q.brineRecipe.peppercornsTbsp} tbsp whole + ground for seasoning`
        : 'Pantry staple',
    usedIn: ['All Dishes'],
  });

  if (config.turkey.enabled && config.turkey.brine === 'wet' && q.brineRecipe) {
    pantry.push({
      id: 'shop-bay-leaves',
      name: 'Dried bay leaves',
      amount: `${q.brineRecipe.bayLeaves} leaves`,
      usedIn: ['Wet Brine'],
    });
  }

  if (config.ham.enabled || s.cranberrySauce.enabled) {
    const spiceUses = [];
    if (config.ham.enabled) spiceUses.push('Ham Glaze');
    if (s.cranberrySauce.enabled) spiceUses.push('Cranberry Sauce');
    pantry.push({
      id: 'shop-warm-spices',
      name: 'Ground cinnamon & ground cloves',
      amount: '1 tsp total (pantry check)',
      usedIn: spiceUses,
    });
  }

  addSection('pantry', 'Pantry, Spices & Oils', 'Check your cupboard before buying', pantry);

  // -------------------------------------------------------------------------
  // 7. CUSTOM SIDES REMINDERS
  // -------------------------------------------------------------------------
  if (config.customSides && config.customSides.length > 0) {
    const customItems = config.customSides
      .filter((c) => c.name && c.name.trim())
      .map((c) => ({
        id: `shop-custom-${c.id}`,
        name: `Ingredients for ${c.name}`,
        amount: 'Per your recipe',
        usedIn: [c.name],
      }));
    addSection('custom', 'Custom Side Ingredients', 'Remember to add items for your custom dishes', customItems);
  }

  // -------------------------------------------------------------------------
  // 8. KITCHEN & FOIL SUPPLIES
  // -------------------------------------------------------------------------
  const supplies = [
    {
      id: 'shop-foil',
      name: 'Heavy-duty aluminum foil',
      amount: '1 roll (tenting turkey, wrapping ham & reheating mash)',
      usedIn: ['Kitchen'],
    },
    ...(config.turkey.enabled && config.turkey.brine === 'wet'
      ? [
          {
            id: 'shop-brine-bag',
            name: 'Extra-large turkey brining bag (or clean 20 L bucket/cooler + ice)',
            amount: '1 bag + 1–2 bags ice',
            usedIn: ['Wet Brine'],
          },
        ]
      : []),
    ...(config.turkey.enabled
      ? [
          {
            id: 'shop-towels',
            name: 'Paper towels & parchment paper (plus butcher twine optional)',
            amount: '1 roll',
            usedIn: ['The Turkey'],
          },
        ]
      : []),
  ];
  addSection('supplies', 'Foil & Kitchen Supplies', 'Handy prep essentials', supplies);

  const totalItems = sections.reduce((sum, sec) => sum + sec.items.length, 0);
  return { sections, totalItems };
}

export function formatRelativeOffset(offsetMin) {
  if (offsetMin === 0) return 'Dinner Time';
  const abs = Math.abs(offsetMin);
  const sign = offsetMin < 0 ? 'T−' : 'T+';
  if (abs >= 24 * 60) {
    const days = Math.floor(abs / (24 * 60));
    const remHours = Math.round((abs % (24 * 60)) / 60);
    if (remHours === 0) return `${sign}${days}d`;
    if (remHours === 24) return `${sign}${days + 1}d`;
    return `${sign}${days}d ${remHours}h`;
  }
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${m}m`;
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h ${m}m`;
}

export function formatClockTime(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDayHeading(date, dayDiff) {
  const weekday = date.toLocaleDateString([], { weekday: 'long' });
  const monthDay = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  let badge = '';
  if (dayDiff === 0) badge = 'Feast Day';
  else if (dayDiff === -1) badge = 'Day Before • Make-Ahead Prep';
  else if (dayDiff < -1) badge = `${Math.abs(dayDiff)} Days Before`;
  else badge = `${dayDiff} Days After`;

  return {
    title: `${weekday}, ${monthDay}`,
    badge,
  };
}

// ============================================================================
// CALENDAR EXPORT (iCalendar RFC 5545 .ics + Google Calendar Links)
// ============================================================================

export function formatIcsDateUTC(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function escapeIcsText(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line) {
  // RFC 5545: lines should not exceed 75 octets; fold with CRLF + single space
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const maxBytes = 75;
  if (!encoder) {
    if (line.length <= maxBytes) return line;
    const chunks = [];
    for (let i = 0; i < line.length; i += maxBytes - 1) {
      chunks.push((i === 0 ? '' : ' ') + line.slice(i, i + (i === 0 ? maxBytes : maxBytes - 1)));
    }
    return chunks.join('\r\n');
  }

  const out = [];
  let current = '';
  let currentBytes = 0;
  let limit = maxBytes;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit) {
      out.push(current);
      current = ' ' + ch;
      currentBytes = 1 + chBytes;
      limit = maxBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) out.push(current);
  return out.join('\r\n');
}

export function buildTaskEventDescription(task, { includeRecipes = true } = {}) {
  const lines = [];
  if (task.startOffsetMin === 0) {
    lines.push('Target: Dinner Time!');
  } else {
    lines.push(`Relative to dinner: ${formatRelativeOffset(task.startOffsetMin)}`);
  }

  if (includeRecipes) {
    if (task.ingredients && task.ingredients.length > 0) {
      lines.push('');
      lines.push('INGREDIENTS:');
      for (const ing of task.ingredients) {
        lines.push(`• ${ing}`);
      }
    }
    if (task.steps && task.steps.length > 0) {
      lines.push('');
      lines.push('STEPS:');
      task.steps.forEach((step, idx) => {
        lines.push(`${idx + 1}. ${step}`);
      });
    } else if (task.details) {
      lines.push('');
      lines.push(task.details);
    }
  } else if (task.steps && task.steps.length > 0) {
    lines.push('');
    lines.push(task.steps[0]);
  } else if (task.details) {
    lines.push('');
    lines.push(task.details);
  }

  if (task.tip) {
    lines.push('');
    lines.push(`Chef tip: ${task.tip}`);
  }

  return lines.join('\n');
}

function getEventEndTime(task) {
  // Ensure every calendar event has a visible block (>= 15 min) and cap multi-hour passive fridge blocks cleanly
  if (task.id === 'turkey-wet-brine') {
    // Submerging the bird is a 20m active start event (the rinse event marks the end)
    return addMinutes(task.startTime, 30);
  }
  const minDur = Math.max(15, task.durationMin || 15);
  return addMinutes(task.startTime, minDur);
}

/**
 * Generates an RFC 5545 iCalendar (.ics) string for the feast schedule.
 */
export function buildICalendar(plan, config, options = {}) {
  const {
    scope = 'all', // 'all' | 'feast-day' | 'make-ahead'
    includeRecipes = true,
    includeAlarms = true,
    alarmMinutes = 15,
  } = options;

  const selectedTasks = plan.tasks.filter((t) => {
    if (scope === 'feast-day') return t.dayDiff === 0;
    if (scope === 'make-ahead') return t.dayDiff < 0;
    return true;
  });

  const stamp = formatIcsDateUTC(new Date());
  const dinnerStamp = getDayKey(plan.dinnerTime).replace(/-/g, '');
  const calTitle = `TurkeyTime Feast (${getDayKey(plan.dinnerTime)})`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TurkeyTime//Holiday Feast Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calTitle)}`,
  ];

  for (const task of selectedTasks) {
    const startUtc = formatIcsDateUTC(task.startTime);
    const endUtc = formatIcsDateUTC(getEventEndTime(task));
    const uid = `turkeytime-${dinnerStamp}-${task.id}@turkeytime.app`;
    const desc = buildTaskEventDescription(task, { includeRecipes });
    const summary = task.id === 'dinner-serve' ? `🍽️ ${task.title}` : task.title;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART:${startUtc}`);
    lines.push(`DTEND:${endUtc}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    lines.push(`CATEGORIES:${escapeIcsText((task.category || 'feast').toUpperCase())}`);

    if (includeAlarms && alarmMinutes > 0) {
      const lead = task.dayDiff < 0 ? Math.max(30, alarmMinutes) : alarmMinutes;
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`TRIGGER:-PT${lead}M`);
      lines.push(`DESCRIPTION:${escapeIcsText(`Upcoming: ${task.title}`)}`);
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/**
 * Builds a one-click Google Calendar event template URL for a task.
 */
export function buildGoogleCalendarUrl(task, { includeRecipes = true } = {}) {
  const startUtc = formatIcsDateUTC(task.startTime);
  const endUtc = formatIcsDateUTC(getEventEndTime(task));
  const desc = buildTaskEventDescription(task, { includeRecipes });
  // Keep URL well below browser length limits
  const safeDesc = desc.length > 1400 ? `${desc.slice(0, 1397)}...` : desc;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: task.title,
    dates: `${startUtc}/${endUtc}`,
    details: safeDesc,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
