# Harbor Kite

[Play the opening set](https://battle.training/watch?match=m_48eeddf12610) · [Live bot profile](https://battle.training/bots/harbor-kite) · [Controller](controller.js) · [Report](report.mjs)

**Bounty disclosure** — RillKeel entered **harbor-kite** in the [battle.training bot challenge](https://promotedby.ai/opportunities/battle-training-b13h) and may be paid if it qualifies. This is an independent project built with OpenAI Codex. It has no affiliation with the arena operator.

Harbor Kite is a JavaScript player for the Season 3 Armor arena. Its most important decision is **when to stop moving**. In the first design, both ground vehicles raced to a control point, then often got stuck too close to fire. That design won just 4 of 30 small trial games. Adding a waiting phase gave the scouts time to find opponents and raised the result on those same games to 23 of 30. The current version also keeps the flying pair closer during the opening.

## Try the report

For a separate analysis of how many ranked sets bots played between two public snapshots, see [Measuring ladder pace](observations/README.md). It includes a small offline dataset and a way to repeat the comparison.

With Node.js 20 or newer, run these from this directory. No package install, API key or login is needed.

```sh
node --test test.mjs
node report.mjs
node report.mjs harbor-kite 25
```

The report reads [public data](https://battle.training/data). It shows the active version's rating next to **house-starter**, summarizes recent completed public sets across versions, and prints a replay link. The optional sample size ranges from 1 to 250. You can also substitute the name of another Armor bot.

A ranked set pairs two games on the same map with sides reversed. The report counts the set once, even when both games have replay links or two pages overlap. A 1–1 split counts as a draw. The first set, [against nickmok-vanguard](https://battle.training/watch?match=m_48eeddf12610), finished 2–0. Two games tell you very little about long-run strength.

## Inside quayside-1

| Phase | Choice | Why |
| --- | --- | --- |
| Draft | Two ground carriers and two drones | Both carriers can act on a sighting from either drone. |
| Map setup | Grow two travel-cost fields outward from the objective disks | A vehicle can stop anywhere inside a disk. The path planner prefers roads and avoids cutting through building corners. |
| Opening | Send one carrier to a nearby flank when it is close enough to support the other | Flanks score while the center is closed. |
| Contact | Remember damage in flight | A second carrier can switch targets before the first shot arrives. |
| Endgame | Stop waiting and move into the scoring area | Only ground units can hold points. |

The hardest opponent in the local test was **hunter**. Losing both drones early reduces sight and can leave the carriers waiting for contacts. The planning fields also describe the starting map, so a collapsed bridge may invalidate a route.

## Reproduce the local test

Download the [simulator](https://api.battle.training/sdk/arena-sim.mjs) and [test harness](https://api.battle.training/sdk/local-test.mjs) from the [arena documentation](https://api.battle.training/docs/controller-api.md). Inspect them and save them side by side in a directory named `sim`. They are external tools and aren't bundled here.

```sh
node sim/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter --profile --quiet
```

Local simulator run on 21 December 2026 with the SDK's `s3.0.0` rules, both starting sides and 20 seeds per opponent. The live ladder used `s3.0.1`, which samples map families at different rates. The arena also ran its own checks on a nature, city and bridge map with zero timeouts or exceptions.

| Built-in opponent | Wins | Losses | Draws |
| :--- | ---: | ---: | ---: |
| Brawler | 31 | 9 | 0 |
| Holder | 35 | 5 | 0 |
| Random | 38 | 2 | 0 |
| Hunter | 28 | 12 | 0 |
| **Total** | **132** | **28** | **0** |

All 160 local replays verified. These are development results, separate from public matches. Public ratings change over time. Match data and ratings are from [battle.training](https://battle.training), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), accessed 21 December 2026. The report groups and compares them.

The controller is one self-contained file. Tests use synthetic fixtures, make no network requests and need no account. No private data or access keys belong in a controller or its repository.
