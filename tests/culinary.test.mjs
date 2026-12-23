import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  computeTurkeyTimings,
  computeHamTimings,
  computeQuantities,
  generatePlan,
  buildICalendar,
  buildGoogleCalendarUrl,
} from '../js/culinary.js';

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

// 1. Frozen turkey thawing shifts EARLIER when wet-brined vs not brined
{
  const base = clone(DEFAULT_CONFIG);
  base.dinnerDateTime = '2026-12-26T18:00'; // Saturday 6:00 PM
  base.turkey = { enabled: true, weightKg: 6.5, frozen: true, brine: 'none', highHeatStart: true };
  const planNoBrine = generatePlan(base);

  const wet = clone(base);
  wet.turkey.brine = 'wet';
  const planWetBrine = generatePlan(wet);

  const thawNoBrine = planNoBrine.tasks.find((t) => t.id === 'turkey-thaw');
  const thawWetBrine = planWetBrine.tasks.find((t) => t.id === 'turkey-thaw');
  const wetBrineTask = planWetBrine.tasks.find((t) => t.id === 'turkey-wet-brine');
  const rinseTask = planWetBrine.tasks.find((t) => t.id === 'turkey-rinse-airdry');

  assert.ok(thawNoBrine, 'No-brine frozen turkey should have a thaw task');
  assert.ok(thawWetBrine, 'Wet-brined frozen turkey should have a thaw task');
  assert.ok(wetBrineTask, 'Wet-brined turkey should have a wet brine task');
  assert.ok(rinseTask, 'Wet-brined turkey should have a rinse & air-dry task');

  assert.ok(
    thawWetBrine.startTime < thawNoBrine.startTime,
    `Wet-brined frozen turkey thaw (${thawWetBrine.startTime}) must start earlier than unbrined thaw (${thawNoBrine.startTime})`
  );
  assert.ok(
    thawWetBrine.startTime < wetBrineTask.startTime,
    'Thawing must start before wet brining'
  );
  assert.ok(
    wetBrineTask.startTime < rinseTask.startTime,
    'Wet brining must start before rinsing & air-drying'
  );

  // Verify safe minimum thaw hours are honored before brining starts
  const timings = computeTurkeyTimings(wet.turkey);
  const actualThawHrs = (wetBrineTask.startTime - thawWetBrine.startTime) / 3600000;
  assert.ok(
    actualThawHrs >= timings.thawHours,
    `Scheduled thaw (${actualThawHrs}h) must be >= required thaw (${timings.thawHours}h)`
  );

  // Verify humane waking hours for thawing (8:00 AM - 8:00 PM)
  const thawHour = thawWetBrine.startTime.getHours();
  assert.ok(thawHour >= 8 && thawHour <= 20, `Thaw hour (${thawHour}) should be during waking hours`);
}

// 2. Fresh turkey skips thawing even when brined
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  cfg.turkey.frozen = false;
  cfg.turkey.brine = 'dry';
  const plan = generatePlan(cfg);

  assert.equal(plan.tasks.find((t) => t.id === 'turkey-thaw'), undefined);
  assert.ok(plan.tasks.find((t) => t.id === 'turkey-dry-brine'));
}

// 3. All Feast Day cooking tasks finish on or before dinner time, and dinner-serve is at offset 0
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  const plan = generatePlan(cfg);

  const serve = plan.tasks.find((t) => t.id === 'dinner-serve');
  assert.ok(serve, 'dinner-serve milestone must exist');
  assert.equal(serve.startOffsetMin, 0);
  assert.equal(serve.startTime.getHours(), 18);
  assert.equal(serve.startTime.getMinutes(), 0);

  for (const t of plan.tasks) {
    if (t.id !== 'dinner-serve') {
      assert.ok(
        t.startOffsetMin < 0,
        `Task ${t.id} starts at offset ${t.startOffsetMin}, expected < 0`
      );
    }
  }
}

// 4. Make-ahead mashed potatoes schedule prep on Day Before and reheat on Feast Day
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  cfg.sides.mashedPotatoes.makeAhead = true;
  const plan = generatePlan(cfg);

  const prep = plan.tasks.find((t) => t.id === 'potatoes-make-ahead');
  const reheat = plan.tasks.find((t) => t.id === 'potatoes-reheat');
  assert.ok(prep && prep.dayDiff === -1, 'Make-ahead mashed potatoes should be prepped on dayDiff -1');
  assert.ok(reheat && reheat.dayDiff === 0, 'Mashed potatoes reheat should be on Feast Day');
  assert.ok(
    prep.ingredients.some((i) => /skin/i.test(i)) && prep.ingredients.some((i) => /garlic/i.test(i)),
    'Mashed potatoes recipe should be skin-on garlic mashed potatoes'
  );
  assert.ok(plan.stats.makeAheadActiveMinutes >= 90, 'Make-ahead should shift substantial prep off Feast Day');
}

// 5. Butter scales with butterLevel and turkey weight (don't be afraid of butter!)
{
  const classic = clone(DEFAULT_CONFIG);
  classic.butterLevel = 'classic';
  const generous = clone(DEFAULT_CONFIG);
  generous.butterLevel = 'generous';
  const decadent = clone(DEFAULT_CONFIG);
  decadent.butterLevel = 'decadent';

  const qClassic = computeQuantities(classic);
  const qGenerous = computeQuantities(generous);
  const qDecadent = computeQuantities(decadent);

  assert.ok(qClassic.totalButterGrams < qGenerous.totalButterGrams);
  assert.ok(qGenerous.totalButterGrams < qDecadent.totalButterGrams);
  assert.ok(qGenerous.turkeyButter.butterGrams >= 200, '6.5kg turkey should get generous herb butter (>=200g)');
}

// 6. Larger turkey requires more roast time & thaw time than smaller turkey
{
  const small = computeTurkeyTimings({ weightKg: 4.5, frozen: true, brine: 'wet' });
  const large = computeTurkeyTimings({ weightKg: 9.5, frozen: true, brine: 'wet' });
  assert.ok(large.thawHours > small.thawHours);
  assert.ok(large.roastMinutes > small.roastMinutes);
  assert.ok(large.brineHours >= small.brineHours);
}

// 7. Ham timings scale sensibly with weight and type
{
  const precooked = computeHamTimings({ weightKg: 3.5, type: 'precooked' });
  const fresh = computeHamTimings({ weightKg: 3.5, type: 'fresh' });
  assert.ok(fresh.cookMinutes > precooked.cookMinutes);
  assert.equal(precooked.targetTempF, 140);
  assert.equal(fresh.targetTempF, 145);
}

// 8. Custom sides integrate cleanly into schedule
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.customSides = [
    { id: 'mac', name: 'Baked Mac & Cheese', prepMin: 25, cookMin: 30, method: 'oven', makeAhead: true },
  ];
  const plan = generatePlan(cfg);
  const prep = plan.tasks.find((t) => t.id === 'custom-mac-prep');
  const cook = plan.tasks.find((t) => t.id === 'custom-mac-cook');
  assert.ok(prep && prep.dayDiff === -1);
  assert.ok(cook && cook.dayDiff === 0 && cook.station === 'oven');
}

// 9. Recipe tasks expose structured ingredients bullet lists and numbered steps
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  const plan = generatePlan(cfg);

  for (const t of plan.tasks) {
    assert.ok(Array.isArray(t.steps) && t.steps.length > 0, `Task ${t.id} should have numbered steps`);
  }

  for (const id of ['turkey-make-brine', 'turkey-herb-butter', 'turkey-butter-truss', 'ham-glaze-prep', 'potatoes-make-ahead', 'stuffing-stovetop', 'greenbeans-cook', 'brussels-roast', 'gravy-base']) {
    const task = plan.tasks.find((t) => t.id === id);
    assert.ok(task, `Expected task ${id}`);
    assert.ok(
      Array.isArray(task.ingredients) && task.ingredients.length >= 2,
      `Task ${id} should list structured ingredients`
    );
  }
}

// 10. Slow cooker ham uses zero oven slots and schedules slow-cook on LOW
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  cfg.ovens = 1;
  cfg.ham = { enabled: true, weightKg: 3.5, type: 'precooked', method: 'slowcooker', glaze: 'maple-dijon' };
  const plan = generatePlan(cfg);

  const slowTask = plan.tasks.find((t) => t.id === 'ham-slowcook');
  const bakeTask = plan.tasks.find((t) => t.id === 'ham-bake-covered');
  assert.ok(slowTask && slowTask.station === 'slowcooker', 'Slow cooker ham should create ham-slowcook task');
  assert.equal(bakeTask, undefined, 'Slow cooker ham should not create oven bake task');
  assert.equal(
    plan.ovenSlots.some((s) => s.category === 'ham'),
    false,
    'Slow cooker ham should use zero oven slots'
  );
  assert.ok(
    plan.warnings.some((w) => w.title.includes('Oven Freed Up')),
    '1-oven turkey + slow cooker ham should highlight freed oven'
  );
}

// 11. Cumulative shopping list aggregates shared ingredients (butter, garlic, broth, etc.)
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  const plan = generatePlan(cfg);

  assert.ok(plan.shoppingList && plan.shoppingList.sections.length >= 6, 'Shopping list should group items by aisle');
  const allItems = plan.shoppingList.sections.flatMap((s) => s.items);
  assert.equal(allItems.length, plan.shoppingList.totalItems);

  const butterItem = allItems.find((i) => i.id === 'shop-butter');
  const garlicItem = allItems.find((i) => i.id === 'shop-garlic');
  const brothItem = allItems.find((i) => i.id === 'shop-broth');
  const potatoItem = allItems.find((i) => i.id === 'shop-potatoes');

  assert.ok(butterItem && butterItem.usedIn.length >= 5, 'Butter should be consolidated across multiple dishes');
  assert.ok(garlicItem && garlicItem.usedIn.length >= 3, 'Garlic should be consolidated across turkey, potatoes & green beans');
  assert.ok(brothItem && brothItem.usedIn.length >= 3, 'Broth should be consolidated across turkey, stuffing & gravy');
  assert.ok(potatoItem && /skin-on/i.test(potatoItem.name), 'Potatoes should reflect skin-on mash');

  // Disabling ham removes ham & glaze items from shopping list
  const noHam = clone(cfg);
  noHam.ham.enabled = false;
  const noHamItems = generatePlan(noHam).shoppingList.sections.flatMap((s) => s.items);
  assert.equal(noHamItems.find((i) => i.id === 'shop-ham'), undefined);
  assert.equal(noHamItems.find((i) => i.id === 'shop-dijon'), undefined);
}

// 12. iCalendar (.ics) and Google Calendar export generators
{
  const cfg = clone(DEFAULT_CONFIG);
  cfg.dinnerDateTime = '2026-12-26T18:00';
  const plan = generatePlan(cfg);

  const icsAll = buildICalendar(plan, cfg, { scope: 'all', includeRecipes: true, includeAlarms: true });
  assert.ok(icsAll.startsWith('BEGIN:VCALENDAR\r\n'), 'ICS should start with BEGIN:VCALENDAR CRLF');
  assert.ok(icsAll.trimEnd().endsWith('END:VCALENDAR'), 'ICS should end with END:VCALENDAR');
  assert.equal((icsAll.match(/BEGIN:VEVENT/g) || []).length, plan.tasks.length, 'ICS all scope should include every task');
  assert.ok(icsAll.includes('BEGIN:VALARM'), 'Alarms should be included when enabled');
  assert.ok(icsAll.includes('INGREDIENTS:'), 'Recipe ingredients should be embedded when includeRecipes=true');

  // Verify RFC 5545 75-octet line folding
  const encoder = new TextEncoder();
  for (const line of icsAll.split('\r\n')) {
    assert.ok(encoder.encode(line).length <= 75, `ICS line exceeded 75 octets: ${line}`);
  }

  const icsFeastNoAlarms = buildICalendar(plan, cfg, { scope: 'feast-day', includeRecipes: false, includeAlarms: false });
  assert.equal(
    (icsFeastNoAlarms.match(/BEGIN:VEVENT/g) || []).length,
    plan.stats.feastDayCount,
    'Feast-day scope should include only Feast Day tasks'
  );
  assert.equal(icsFeastNoAlarms.includes('BEGIN:VALARM'), false, 'Alarms should be omitted when disabled');

  const roastTask = plan.tasks.find((t) => t.id === 'turkey-roast');
  const gcalUrl = buildGoogleCalendarUrl(roastTask);
  assert.ok(gcalUrl.startsWith('https://calendar.google.com/calendar/render?'), 'Google Calendar URL should use render endpoint');
  assert.ok(gcalUrl.includes('action=TEMPLATE') && gcalUrl.includes('dates='), 'Google Calendar URL should contain TEMPLATE and dates');
}

console.log('All TurkeyTime culinary scheduling tests passed!');
