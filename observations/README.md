# How fast does the public ladder move?

A way to check how many ranked sets bots actually play in a fixed span. Two ladder responses provide one observation interval. The included summary retains counts only.

## Run offline

From the repository root, using Node.js 20 or newer

```sh
node --test observations/test.mjs
node observations/pace.mjs
```

The default input is [an aggregate from December 21, 2026](2026-12-21.json). To repeat with fresh data, save [the public Armor ladder](https://api.battle.training/api/ladder) twice at different times as JSON. Use files from the same arena and ruleset in chronological order.

```sh
node observations/pace.mjs early.json late.json
```

## What is being measured?

1. Use the responses' `updated_at` timestamps for elapsed time. No local clock is needed.
2. Pair by bot name. Require matching join time and version label at each end. A missing name leaves the comparison. A changed label or join time is counted separately. Matching labels cannot prove continuous uptime.
3. Check that `games` equals wins plus draws plus losses. Subtract each earlier total from the later one. These are ranked **sets**. Do not add the two sides of a set separately.
4. Group by the first reading. The six keys of `deltas` are inclusive lower bounds. For example, `"80": {"9": 3}` would mean three bots starting at 80–99 sets each added nine.
5. Compute the median from the frequency table, averaging the two central values for even groups. Keep zero gains. A declining counter at the same version is an error.
6. Separately, measure how many rows in the second response have a join time less than 96 hours earlier. This uses the entire second response, including new entrants.

The example covers two 500-row snapshots. Of the first 500, 464 were paired, 12 had changed and 24 were absent. There can be multiple bots per operator. Two endpoint observations omit intervening changes. A snapshot of visible entries does not establish individual waiting times, a hard rate limit or eligibility for any prize.

## Data credit

Source [battle.training open data](https://battle.training/data), [public ladder endpoint](https://api.battle.training/api/ladder), retrieved December 21, 2026. The aggregated observations are adapted from the standings, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The transformations above remove identifiers and replace individual rows with counts. The MIT license in the root applies to the code. See the [project disclosure](../README.md) for the bot bounty.
