# Traveler Ai

A travel tracker and assistant. **Every trip. Every leg. On record.**

- **Journeys, past and planned:** flights, trains, boats, bicycles, cars and walking, with dates, carrier, booking number,
  cost and distance (a straight-line estimate between known cities when you do not type one).
- **Trips:** each trip keeps its hotels, transportation, activities, day trips, restaurants, food, drinks, bars, landmarks and
  other expenses, with date, place, cost, currency and a rating, totalled per kind and per currency.
- **Stats:** distance by mode, journeys done and planned, places reached, spend by kind.
- **Rova · AI agent:** answers from your own log (what is next, spend, distance, places, a packing list per mode). It never
  books, pays or sends anything.
- **Private by design:** everything is kept in your browser's local storage. Export and import as JSON, items as CSV.

Served by GitHub Pages from `main`, folder `/ (root)`: <https://logankenney.github.io/Traveler-Ai/>.

## Source of truth

This site is built and kept in Jarvis (`products/traveler-ai/site/` in the Jarvis repository) and copied here; a change is
made in Jarvis first. Rova is drawn by `mee/rova.js`, a copy published from Jarvis Mee Agents (the control copy). Do not
edit it here: change it in Jarvis and republish. The `Mee agent copy check` workflow fails if the copy no longer matches
`mee/SOURCE.json`.
