# TurkeyTime — Holiday Feast & Dinner Timetable Planner

A static web app for planning Thanksgiving and Christmas dinners backward from serving time — covering frozen turkey thawing, wet/dry brining, compound herb butter, oven or slow-cooker glazed ham, and make-ahead holiday sides.

## Features

- **Backward-Scheduled Master Timetable** anchored to your exact dinner date and serving time (thawing, brining, air-drying, day-before prep, roasting, resting, and carving) with cookbook-style **Ingredients** and numbered **Steps**.
- **Feast Day Kitchen Flow** interactive Gantt swimlane map (`Main Oven` / `Oven 1 & 2`, `Slow Cooker`, `Resting Board`, `Stovetop`, `Counter Prep`) with a live cursor crosshair and active-task readout.
- **Recipes, Butter & Prep** scaled automatically to turkey/ham weights, guest count, and butter level (`Classic`, `Generous`, `Chef Decadent`).
- **Cumulative Shopping List** consolidating shared ingredients (butter, garlic, broth, onions, citrus, herbs, pantry staples) by grocery aisle with persistent check-off boxes and Markdown export.
- **Make-Ahead Friendly**: Day-before skin-on garlic mashed potatoes, blanched green beans, trimmed Brussels sprouts, upgraded boxed stuffing, gravy stock base, and cranberry sauce.
- **Zero Build Step**: Pure static HTML, CSS, and vanilla ES modules with `localStorage` persistence, shareable URL links, and print-ready schedules.

## Local Development

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Running Tests

```bash
node tests/culinary.test.mjs
```
