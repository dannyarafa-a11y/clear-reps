# Clear Reps: notes for Claude

Danny's personal workout app. He trains about 3x a week (often with a personal trainer who picks
exercises on the day), is getting back into the gym after time off, and finds workouts confusing.
The app's job is **clarity and calm**: one thing at a time, plain words, explain every change.

Live at https://dannyarafa-a11y.github.io/clear-reps/ (GitHub Pages from `main`, root). Installed
on his iPhone as a home-screen app. He usually tests on the phone, often mid-workout.

## Ground rules
- **Design ("Sunny Blocks", Nov 2026):** warm and friendly, not "tech UI". Cream ground `#FFF8EC`,
  deep brown ink `#23180F` (buttons are ink), colour blocks: butter `--sun` for "do this now", mint for
  progress, pink for wins. Sky blue `--muscle` is only for the body map. Bricolage Grotesque (display) +
  DM Sans (text), self-hosted in `fonts/`. Sentence case everywhere, no tracked capitals, few borders,
  big tap targets. No dark mode, no orange. The theme lives in the tokens at the top of `css/app.css`
  plus the "Sunny Blocks theme" block at the bottom.
- **Keep the knowledge.** Danny likes the body map and wants to learn: say things in plain words first,
  then name the real term (reps in reserve, deload, double progression). Never dumb it down by deleting.
- **No build step.** Plain HTML/CSS/JS, served as static files. Keep it that way.
- **Bump `VERSION` in `sw.js` on every change**, or phones keep the old copy.
  The app checks for updates on open and switches over, except during an active workout.
- **Never lose a workout in progress.** `S.active` is saved after every set (`saveActiveSoon`)
  and restored on boot.
- **Ask Danny before anything that costs money** (e.g. an AI API key). He decided against the
  in-app AI coach; the monthly summary is exported to an AI instead.
- Test in a phone-sized browser (Playwright, `devices['iPhone 13']`) before pushing.

## Files
- `index.html`: shell; registers the service worker.
- `js/smart.js`: loaded **before** `app.js`; only defines functions (may use app.js globals at
  call time). Rolling muscle load, plan adjustments, debriefs, swap, at-home helpers' consumers,
  My own workout, soreness check-in, learning layer, monthly AI summary, timer chime, iOS fixes.
- `js/app.js`: everything else. Data (`MUSCLES`, `EX` exercises, `DAYS` A/B/C, `HOME_DAYS`,
  `STRETCHES`), state `S`, views (`viewToday`, `viewLearn` = Body tab, `viewProgress`), the session
  flow (warm-up → one exercise per screen → stretch → finish), and one delegated click handler
  keyed on `data-act`.
- `js/store.js`: local-first IndexedDB store with optional Supabase sync (`documents` table,
  one row per doc, RLS by `auth.uid()`). Email + password sign-in.
- `js/body.js`: muscle-map SVG paths (MIT, @mjcdev/react-body-highlighter). `bodyFig(levels)`
  draws front/back; a level is a number 0–1 (blue intensity), `"plan"` (grey) or `{col,rank}`.
- `data/library.json`: 820 exercises from Free Exercise DB (public domain); photos in
  `img/<id>/0.webp` (start) and `1.webp` (finish).
- `supabase/`: schema, migrations, `health-sync` Edge Function (Apple Health via an iPhone
  Shortcut), unused `coach` function.

## How the "smart" parts work (all plain rules, no AI)
- **The plan:** a round of four full-body workouts (`DAYS`, ids "1"–"4"), done in order whenever he
  trains; there is no weekly target. Each is a leg lift, a push and a pull (3 sets) plus two finishers
  (2 sets, `setsFor`). Main lifts alternate between two sets so each returns every second workout.
  `BLOCKS` holds the versions of the round; `refreshDue` offers the next one after four rounds
  (`settings.block`, `settings.blockStart`) and nothing changes unless he accepts. Old A/B/C workouts
  keep their saved `dayName` in history.
- **Progression:** each set starts from the matching set last time (`plannedSets`); weight goes
  up when every set hits the top of the rep range (`targetFor`). Easy/Good/Tough adjusts the
  next set live.
- **Phases** are counted in workouts done, not weeks (`currentWeek()` now returns that count):
  first 4 ease in (2 sets, 3–4 RIR) → build (1–3 RIR), with 2 lighter workouts after every 14 (`phaseFor`).
- **7-day body map** (`muscleStatus`): sets fade linearly over 7 days; colour blue → green
  (right amount for the phase) → orange → red. Used on the Body tab only.
- **In-workout map** (`sessionGrad`): same colour scale, judged per session (2–5 sets per
  muscle easing in, 3–8 building). Plan previews stay plain blue.
- **Plan adjustments** (`planAdjust`): −1 set for muscles that are recovering, sore or overworked.
  It never adds sets (the old +1 rule inflated every session).
- **Learning layer** (`learnAdjust`): ease back after 10+ days off; trim after "brutal"
  sessions; lighten exercises that keep feeling Tough; break stalls (3 flat sessions);
  low readiness from Apple Health. Every change is explained in the pre-workout brief.
- **Soreness check-in:** saved on the workout as `sore:{muscle:1|2}`; sore = recovering 48h.
- **Monthly summary** (`monthReport`): Markdown written for Claude/ChatGPT to analyse.
- **Gym | Home switch:** `S.settings.where`; at home the four workouts use `HOME_DAYS`.
- **My own workout:** `dayId:"free"`, starts empty, `plan` = muscle groups picked on Home.

## Data and accounts
- Supabase project `clear-reps` (ref `vjppymebgysvxnrqunua`, eu-central-1), in Danny's own
  Supabase account. `js/config.js` holds the public anon key (safe to commit).
- The Apple Health sync key lives only in his iPhone Shortcut. Never commit it.
- Known open items: Shortcut steps double-count (set Start Date "is today", Group by Day);
  sleep arrives empty (check Zepp → Apple Health → Sleep).

## Working on this from another Claude account
- Connect GitHub (claude.ai → Settings → Connectors) with the same GitHub user, `dannyarafa-a11y`,
  and make sure the Claude GitHub app has access to `clear-reps`. Then start a Claude Code session
  on this repo. Commit straight to `main`; GitHub Pages redeploys in about a minute.
- Supabase is only needed for database work: connect the Supabase connector with Danny's own
  Supabase login (project `clear-reps`).
- Only one session should edit at a time. Pull before starting.
- Commit author: Danny Arafa. Danny reads replies on his phone: keep them short, no file paths.

## Where we left off (Nov 2026)
v3.0.0: Sunny Blocks restyle, round-of-four full-body plan, Home rebuilt around one workout card plus
round and win tiles, finish screen leads with what went up, win tiles on Progress.
Body map redrawn as a person (skin, no hair, a gap round each muscle; `bodyFig` takes `sel` to outline
muscles). Male or female figure: `settings.figure`, switch on the Body tab; `BODY_F` in `js/body.js`.
Body tab has "Get to know your muscles": `MUSCLE_INFO` + `muscleSheet` (what it does, how it feels,
exercises and stretches for it).

v3.7.0: stretch swaps. Each stretch card has "⇄ Swap"; options share a muscle, from `STRETCHES` plus
swap-only `STRETCH_EXTRA` (smart.js). The choice is remembered in `settings.stretchPref` {defaultId: preferredId}
and applied by `applyStretchPrefs` in `coolDownFor`; Settings can reset it.

v3.6.0: first-time exercises get a starting weight from his own lifts (`guessWeight`: same main muscle and same
kind of weight via `loadKind`, best recent e1RM −15%, needs 4+ workouts); the per-dumbbell total line refreshes
as a whole (`totLine`).

v3.5.0: warm-up moves have details (`WARM_INFO` in smart.js, matched by the start of the text: photo, muscles,
steps, why, video; rendered by `warmRows`); every cool-down stretch has steps (`STRETCH_HOW`, by library id) and a
"you should feel it in" line. Any new warm-up text needs a `WARM_INFO` entry.

v3.4.0: Settings has Program (`settings.split`: "full4" default, or "abc" = the old A/B/C split in `ABC_DAYS`;
`applyBlock` rebuilds `DAYS` in place) and a watch reminder (`settings.watchRemind`, default on, `watchNote`)
shown at warm-up and before saving. `HOME_DAYS` has home versions for both programs. The plan sheet also has a
switch button.

v3.3.0: exercises for his named machines (`m_*`, need the matching `g_*` item in My gym) are offered first in
Swap (`MY_MACHINE_ALTS`) and appear in the library and quick picks; anything made easier today is recorded
(`w.eased`, set `ow` = normal weight) and can be undone per exercise ("Use my normal", `unEase`) or all at once
from the brief.

v3.2.0: Danny's real gym loaded once from his "Gym Equipment List" Sheet (`applyMyGym`, `MY_GYM_EXTRA`,
`settings.myGym`); confetti and "Nth workout this week" on every finish, own workouts included; Home round tile
counts all workouts this week; Apple Health shown as one readiness message against his own usual (`healthStrip`);
rounded skull on both figures (`SKULL`), heads were cut flat where hair was removed.

v3.1.0: weight/reps changes carry to later sets (`carryForward`); "⇄ Superset" button next to
Add exercise (`S.ssWith`); adding a set in a superset adds one to partners; Settings sheet (gear on Home)
holds the male/female figure, My gym, Backup & sync; cues are no longer cut off.

Done recently: Gym | Home switch, My own workout, rolling 7-day map, per-session map, soreness
check-in, learning layer, monthly AI summary, stretch fixes (single-person photos, coverage map,
video links), coach tab removed.

Open ideas Danny hasn't picked yet:
- Supersets: carry pairings into "Do again" / "Save as a workout", show them in history,
  maybe an optional faster A/B/C with built-in pairs.
- Apple Health sync fixes on the iPhone Shortcut (steps double-count, empty sleep).
- Sign-up lock: Danny has signed in (Nov 7), so "Allow new users to sign up" can now be turned off
  in Supabase → Authentication → Sign In / Providers (dashboard only; not possible via SQL).
- A real standing quad stretch photo is missing from the library (side-lying is used instead).

v3.8.0: Home's pink win tile is now a rotating highlights tile (`highlights`, `highlightTile`, `highlightsCard` in smart.js):
recent personal bests, lifts up 8%+ over the last 21 days, and "showing up"; tap to cycle. Progress lists them. Replaced
`bestWin` (it picked the biggest kg gain ever, so it was stuck on walking lunges). "Lifts gone up" now compares the best of
the last 30 days with the first session (e1RM); the strength chart opens on his most-trained recent lift unless he picks one.

v3.9.0: timed holds (plank, side plank, any `timed` exercise). Seconds move in 5s steps everywhere (`repStep`, `snapR`):
prefill, targets ("5 seconds more today") and the ± buttons, so no more 30 → 31 → 32. The logger has a hold timer
(`holdBox`/`holdStart`/`holdStop` in smart.js, state `S.hold`): 3s get-ready, countdown, chime; per-side holds run each
side; stopping early logs the seconds held. Easy/Good/Tough now work for bodyweight and timed moves too (Easy adds 2 reps
or 10s to the next set) and the labels read in seconds for holds (`FEEL_HOLD`).

v3.10.0: recovery by the clock (`recovery()` in smart.js). Each muscle has a 0–1 "still tired" score that fades:
trained 3+ sets ≈ 48 h, lighter ≈ 30 h; very sore ≈ 72 h, a bit sore ≈ 48 h from the check-in (`REC_H`). His own
pattern (`recoveryPace`): muscles sore after half+ of 3+ check-ins get ×1.25, never sore over 4+ get ×0.85.
≥0.25 = recovering (−1 set), ≥0.6 = −2 sets where there are 3+ (`planAdjust`). Brief says why per muscle ("fresh in about
1.5 days", `recWhy`). Back-to-back days (<30 h since last) get a brief note naming what's still recovering. My own
workout chips outline recovering groups. Progress has "Your plan" (`planCard`): phase + progress bar + what's next, most-done
lifts with now / next / goal for the end of the block, recovery right now, and next workout's changes with reasons.
`stalled` no longer fires when the lift hit the top of the range last time.

v3.10.1: if last time climbed in weight (10 → 12 → 14 kg), every set is prefilled at the top weight (`climbed` in `plannedSets`), and the target text says to do all sets there.

v3.11.0: every planned set gets the same target weight and reps (`plannedSets` uses `targetFor` for all sets, not a copy of
each set last time, which turned a tired 12, 12, 7 into 12, 12, 8). Reps aim at the best set last time (`aim` in `targetFor`).
Session pill counts exercises only ("2 of 5"; "Warm-up" / "Stretch" otherwise). Progress has "Progress check" (`paceCard`,
`liftPace`): per lift Slow down (went up and reps fell under the range or mostly Tough) / Go heavier (past the range or mostly
Easy twice) / Stuck / Good pace (e1RM % per week) / Building.

v3.12.0 (Dec 2026, from his November and December summaries): the round is now two workouts alternating
(1 = 3, 2 = 4), six or seven moves each: a leg lift, a push and pull done as a built-in pair (`PAIR_IDX`,
`planPairs`, set as `w.groups` in `startSession`), a second leg move so quads and hamstrings are both trained
every session, and paired finishers. Every finisher now returns every second session. New `cablecrunch`.
Effort rule: leave 1 or 2 reps on early sets, push the last set; 3 minutes rest after a Tough set on a big lift.
Tough alone no longer eases the weight: `tooHeavy` needs reps under the range in the latest session.
`stalled` compares reps per set, not totals (a session with fewer sets used to count as a stall).
Workouts save `names` so exercises made on another device stop showing as "Custom exercise".
Monthly report ignores impossible sleep values (the Shortcut sometimes sends a running total).
Wild card: `resolveDay` appends one extra finisher to every full-body gym workout (`WILD`, `pickWild`: the one
done longest ago that his gym has; saved as `w.wild`), so sessions vary while the core lifts repeat.
New `farmer` (weighted and timed), `kbswing`, `hangraise`, `ballslam`. Refresh is offered every 4 rounds.

v3.13.0: InBody on Progress ("Body composition", in `js/smart.js`). The app can't read photos, so he copies
`IB_PROMPT`, sends it with a photo of the sheet to an AI, and pastes the reply; `ibParse` reads the
`key: value` block (tolerant of markdown, units and `?`), drops impossible values and shows a check-before-save
preview. Tests are check-ins with `kind:"inbody"` and an `ib` object; the sheet's history row is imported as
`partial` tests. `inbodyCard` shows muscle / fat % / weight with change since the test before, a plain verdict
(`ibVerdict`), trend lines, left-right balance, and the next test (`ibNext`: every 4 weeks, `IB_EVERY_DAYS`).
v3.14.0: Progress is four short pages behind a sticky segmented control (`S.progTab`, saved as `cr_prog`):
Overview (tiles, highlights, 8 weeks, plan), Lifts (strength chart, pace, what the app noticed), Health (InBody,
body check-in, Apple Health), Log (history, backup & sync). Sign-in jumps set `progTab="log"`. Detail is folded
behind taps (`details.acc`, "Show more") rather than deleted. InBody is a small dashboard: score ring, icon tiles,
one date-spaced chart with a Muscle / Body fat / Weight switch (`ibChart`, `S.ibMetric`), next test; the full
report (`ibReportSheet`) adds a make-up bar, range bars against the sheet's normal bands (`ibRanges`, by
`settings.figure`), part-by-part tiles and icon tiles. `IB_PROMPT` now reads the whole sheet.
Body check-in takes several photos (`photoIds`; `photoId` stays as the first for old data), shrunk to 1600 px
before saving. Photos are hidden and not loaded until he taps Show (`S.showPhotos`). `photoCompareSheet` compares
two photos side by side, press-and-hold to swap, or overlaid with a fade slider (`S.cmp`).

v3.14.1: no plan trim takes an exercise below 2 sets. Recovery/overwork cuts (`planAdjust`) only touch lifts with 3+ sets; "brutal" and low-readiness trims (`learnAdjust`) land on the last two lifts with 3+ sets (`trimTail`) and name them. Back-to-back days used to leave finishers at 1 set.

v3.14.2: an update that arrives mid-workout sets `window.crUpdate`; discarding the workout or starting a new one reloads into the new version first.

v3.15.0: days view. Home has "Your days" (`daysCard` in smart.js): last week and this week as Mon–Sun dots, one line
about the gap since the last workout (`dayStatus`: done today / in a row / 2 days off / 3+ days = sun-coloured nudge),
and "N of goal this week". Progress → Overview "Your calendar" (`calendarCard`) replaces the 8-week bars: 8 weeks of dots
with a count per week (mint when the goal is hit), average days apart, longest gap, back-to-back days, weeks-in-a-row
streak, and a 2 / 3 / 4 a week goal switch (`settings.weekGoal`, default 3). Tapping a dot opens that workout.

v3.15.1: weeks start on Sunday everywhere (`weekStart`): Your days, calendar, weekly goal, monthly report weeks, and the "Nth workout this week" counts (which used to be a rolling 7 days).

v3.16.0: exercise upgrades and kept swaps. `UPGRADES` (app.js, by `resolveDay`): when his gym has it, the plan uses a
better version: curl → plate-loaded preacher curl, pushdown → overhead triceps extension (Maeda 2023), cable crunch → ab
crunch machine (he couldn't check form without a mirror), cable row → chest-supported row. Shown as "better version of X"
with the reason (`swapNote`), with "use X today" / "always use X". Kept swaps: the swap sheet has "Use it in future
workouts too" (`S.swapKeep`), and a swap made in a plan workout offers "Keep it in my plan"; saved in
`settings.planSwaps` {planId: exerciseId} (an id mapped to itself keeps the original and turns its upgrade off).
`resolveDay` returns `upgraded` and `kept`; sessions save them. Settings lists the plan swaps with a reset.
Not for My own / built workouts (`isFreeDay`).

v3.17.0: "Last time" on the exercise screen is a button (`lastTimeLine`) that opens `exHistSheet`: the strength chart for that exercise plus every session's sets (`exHistRows`, last 10). If the plan swapped it in (upgrade or kept swap), the replaced exercise's chart and log show under it.

v3.18.0: hold timer cues (`holdTick`, `holdSay` via speechSynthesis + buzz, label flash). Timed: "Get ready", "Go", "Halfway" (20s+), "15 seconds left" (40s+), 5 to 1, "Done". New open timer (`holdStart(k,true)`, `S.hold.open`): counts up, calls every 10 s, Stop logs the time (auto-stops at 10 min). Voice can be muted (`settings.holdVoice`).

v3.19.0: workouts 1 and 3 (no hip hinge) end with `backext`, 2 sets, so the lower back gets direct work every session; 2 and 4 already have the RDL.

v3.20.0: finished workouts stay finished. He could log every set, never tap Save, and find the workout reopened on
exercise 1. Now: `restorePlace` reopens at the saved step (`cr_pos`), or the stretch / Save screen when every set is logged;
`tidyForgotten` saves a forgotten workout by itself (2 h after the last set when all are logged, 8 h when part done; `s.at` is
the time each set was logged and becomes the finish time); Home's in-progress card has "Finish and save". Saves run in a queue
(`putWorkout`) and an active copy never overwrites a done one; finishing only leaves the screen if the save worked
(`finishActive`). Sync (store.js): a doc changed while it was uploading stays queued, a pulled "active" never replaces a local
"done", and a dropped IndexedDB connection is reopened. Fewer sets than usual now says so beside the set number ("Set 1 of 2 ·
usually 3"), and lighter (deload) workouts are recorded in `w.eased` with the reason, so Easier | Normal works there too.

v3.21.0: UX pass, less scrolling mid-workout. Lift screen: Swap sits beside the move number, "Last time" is one line, the coaching
line hides after the first set, 3 recent weights in one row, so Easy / Good / Tough stay on screen (`showFeel` scrolls to them after each logged set on small phones or in pairs);
long weights ("37.5") shrink to fit (`.stepper.long`). Stretches are an accordion (`details.stcard`): one open, marking it done
opens the next. The stretch button says "Next: save workout" (it used to say "Finish workout" and saved nothing). "How was it
overall?" comes right after the celebration. The pre-workout brief opens by itself only when something changed today. The plan
sheet folds every workout but the next one. Home shows the workout before the refresh offer.

v3.22.0: Home folds "My own workout" and "Your body and your plan" (`.homefold`, state in `S.folds`). The debrief lists only lifts that
changed (weight moved, slipped, new, or weight goes up next time); lifts that just need one more rep are folded under "N more on
track" with that advice said once. Block goals moved from Overview to Lifts (`goalsCard`).

v3.22.1: sync no longer stops at the first failure (`runSync` in store.js): docs go before photos, each item is tried on its own, and the last error shows in Backup & sync. A progress photo that kept getting a 400 from Storage had held back every workout from Dec 12 on. Photos are copied into memory before upload (iOS IndexedDB blobs), empty ones are skipped.

v3.23.0: walking lunges → Bulgarian split squat (one dumbbell at the chest, so grip stops limiting the legs) via `UPGRADES.lunge`; new `smithsplit` (safety-stop and wrist-twist cues) and `hacksquat` (new equipment item, `MY_GYM_V` 2026-12 adds it) offered first in Swap. Photos are now stored in IndexedDB as bytes (`buf`), not Blobs: iOS returned the old Blobs empty, which is why check-in photos got a 400 and never uploaded; `blobBytes` reads either.
