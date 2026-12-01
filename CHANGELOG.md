# PrSAT 3.0 Changelog

> **Note:** This is a local build for deployment to fitelson.org.

## 2026-12-01 — DoSAT code-review fixes

A full review of the decision page found no wrong verdict. It was checked with
4,000 random problems against an independent implementation of the semantics, a
plain encoding solved by the native Z3 binary and a grid search; with 65 fully
specified models on 5 to 7 variable graphs; and with 600 unparenthesized inputs.
These are the fixes for what it did find.

Decision page
- An irrational value is shown readably: a root of a quadratic as a radical
  (`√2/2 ≈ 0.707107`, `(-1 + √5)/2 ≈ 0.618034`), any other as a numbered root of
  its polynomial (`root 1 of 2x^5 - 1 ≈ 0.870551`), each with a decimal rounded
  to six places. It used to be Z3's `(root-obj ...)` text. Values are still
  stored and evaluated exactly; only their display changed.
- A syntax error gives its position in the row as typed, and says what follows
  it. The position used to refer to an internal rewritten line (`Pr(X) = `
  reported column 17), followed by the parser's raw list of expected tokens.
  Errors inside `Pr(...)` are located in the row too. Evaluate model no longer
  prefixes its messages with "Constraint line 1:".
- An error about the whole problem names the row the page shows (`Premise 44:`,
  `Constraint 45:`, `Conclusion:`). Blank and comment rows used not to count.
- `<->` is guarded once on each side, as in PrSAT 3.0, not written as two
  conditionals that copy both sides. A chain of `<->` no longer doubles in size
  at every step, so a long chain is accepted (about sixteen was the limit), and
  one random problem that took over a minute now solves at once. Solver input is
  byte-identical for every compared input without `<->` (2,343 random problems
  and the seven examples); with `<->` it is the same or smaller.
- A problem reported as ready is one Run accepts: the size limits are checked
  while typing, and their message appears with Run disabled. `(x^1024)^1024 = 1`
  used to be reported ready and then fail on Run.
- A probability term used several times is listed once in the result tables.
- Changing the time limit keeps the result on screen. It applies to the next run.
- Pasting several lines into a row gives each line a row of its own.

Hosting
- The Z3 engine files are requested under a hash of their contents
  (`z3-built.js?v=...`), and only those requests are cacheable for good. The
  server never answers a revalidation with "not modified", so every visit used
  to download all 39 MB again. A repeat visit now downloads neither file.
- Text and WebAssembly are compressed in transit: the first visit downloads
  about 9 MB, not 39 MB.
- The long-cache rule now matches this app's hashed bundles (`dosat-*.js`); it
  matched only `index-*`.

Left as they are: the batch draft still clears a result while it is unapplied
(deliberate, and tested); a division by a probability ratio can still be slow
for the solver; capitalised real-variable names are still refused.

## 2026-12-01 — December 2026 code-review fixes

The fixes found by the December 2026 review of classical PrSAT 3.0, brought to
DoSAT. The causal reduction is unchanged. Of 1,620 inputs compiled before and
after (every preset and regression fixture in both tasks and regularity modes,
biconditional chains, nested powers, free variables, over six graphs), 1,076
compile to byte-identical solver input, variables and guarded constraints and
88 are refused with the same message. The other 456 are the inputs described
below: 216 newly refused names and 240 already-refused inputs whose message
gained its line number or new wording. Solver settings, semantics, limits, the
exact evaluator and the presets with their expected verdicts are unchanged.

Decision page (production)
- Real variables must be lower-case words. A capital letter outside `Pr(...)`,
  as in `Pr(Y | do(X)) > X` or `Pr(Y) > B`, is now a syntax error in its row and
  disables Run; it used to be read silently as an unconstrained real variable.
  Names such as `Rate` must be written `rate`, and a saved problem that uses
  one is refused on Load with the line and the reason.
- The words Z3 refuses as the name of a real constant (`and`, `or`, `xor`,
  `distinct`, `as`) are refused when typed. They used to pass validation and
  fail in the solver. The words the compiler already refused at Run (`true`,
  `false`, `let`, `forall`, `exists`) are refused when typed as well. Every
  other lower-case word, including `pi`, `e` and `not`, is the user's variable.
- An exponent that is not an integer literal of magnitude at most 1024
  (`x^(1/2)`, `x^y`, `x^2^3`, `x^1025`) is refused when typed, with the
  compiler's own message. It used to be refused only when Run was clicked. The
  compiler still checks it.
- After a solver failure that leaves Z3 unusable (out of memory or an abort),
  the page loads a fresh Z3 instance with a new solver and evaluator and stops
  the failed instance's threads. Every later run used to fail until the page
  was reloaded.
- Evaluate model reports why a well-formed constraint is refused, not the
  syntax error of the wrapped form.
- Help text documents real variables and exponents.
- Checked and already correct, so not changed: one Z3 context per solver and per
  evaluator for the whole page session (1,000 model searches, 1,000 entailment
  checks and 1,000 evaluations in one instance grew Z3's memory from 17.17 MB
  to 17.45 MB); solver and model handles are released; cancelling interrupts
  and never reloads Z3; all displayed values are exact; unassigned variables
  get a value by model completion; Run is enabled from one rule; a run clears
  the previous model first; Backspace at the start of the first row and Load
  do not corrupt rows; long or deep input is bounded before parsing; the time
  limit is reported as such.

Inherited PrSAT modules (retired classical page, kept for reference and tests)
- Applied the PrSAT 3.0 fix set: one shared Z3 context in `WrappedSolver`, one
  Z3 reload per cancel with the old threads stopped, recovery from a Z3 abort,
  Z3's reason on `unknown`, model completion, exact large values and quadratic
  irrationals, the variables table, undefined-term marking, lower-case real
  variables with `v_` names in solver input, integer-literal exponents at parse
  time, capped nested powers, non-doubling biconditional guards, the stack
  overflow guard, the single Find Model rule, clearing of stale models, and the
  Backspace, Load From File and evaluator-typing fixes.
- The causal compiler keeps its own conventions through explicit options
  (`CAUSAL_SOLVER_INPUT`, `guard_div0_conditions_in_causal_constraint`,
  `unchecked_constraint_parser`): raw variable names, its own size limits, and
  the two-conditional biconditional guard. A chain of about sixteen or more
  `<->` on one line is therefore still refused as too large, as before.
- The retired causal model finder passes the causal conventions to
  `WrappedSolver`, so it gains the shared context and reads models correctly.

Tests
- New `src/causal_decision_lifetime.spec.ts` (page solve path against real Z3:
  260 decisions and evaluations with two contexts, exact values, unassigned
  variables, reserved names) and `src/wrapped_solver.spec.ts` (from 3.0). Unit
  regressions for the name, exponent and Z3-reload behaviour; eight Chromium
  regressions for the decision page and eight for the retired classical page.
  Causal specs that used capitalised free variables (`Rate`, `Alpha`) now use
  lower-case names.
- Checks: build, lint and 1,451 unit tests pass, with 77 Chromium cases on the
  decision page and 57 on the retired reference pages.

## 2026-12-01 — Toolchain refresh

- Refreshed the exact-pinned build and test toolchain: Vite 8.4.0, Vitest 5.1.2,
  Playwright 1.65.1, ESLint 10.16.0, jsdom 31.0.1, @types/node 26.6.11; the
  separately locked lint tool now uses ESLint 10.16.0 and typescript-eslint 8.74.0
  (TypeScript 6.0.3 API unchanged). TypeScript 7.0.2 is unchanged. Node pin 26.14.0,
  npm pin 12.2.3.
- Runtime dependencies are unchanged (z3-solver 5.4.1, engine 5.4.1.0).
- Source, compiler, solver, semantics and limits are unchanged. Checks: build,
  lint, 1,374 unit tests and 69 DoSAT Chromium tests pass; the built package
  passes causal SAT, exact Pr(Y)=7/18, entailment and UNSAT probes; npm audit
  reports zero vulnerabilities.

## 2026-10-13 — Larger compound conclusions

- Raised the shared causal constraint/expression token limit from 512 to 2,048.
  Raised the probability-occurrence limit from 64 to 128 in both parsing and
  compilation; the full conclusion contains 67 occurrences.
  The full division-free independence conclusion now fits on one source line
  with Regular off. Character, nesting, graph and expansion bounds remain
  in force. Boundary and browser regressions cover the limit and zero support.
- Added a linear prefix-depth check before recursive parsing to prevent long
  malformed negation/minus chains from blocking validation. The existing AST
  depth limit remains 128; parser recursion errors receive a clear depth message.

## 2026-10-12 — Expand the graph input

- Apply content sizing to the graph textarea as well as the conclusion, including
  loaded examples, explicit line breaks and width changes. The full graph text
  stays visible beside the fitted diagram; parsing and model state are unchanged.

## 2026-10-12 — Automatic inline evaluation and readable diagrams/conclusions

- Correct the evaluator to PrSAT's automatic behavior: row edits and batch Parse
  evaluate without a button click, and values or True/False appear beside inputs.
  Valid rows continue when another has invalid syntax; term details are expandable.
- Debounce typing and queue the latest checks behind native settlement. Cancel,
  Clear and unapplied drafts suppress queued work; model replacement reevaluates
  retained valid rows in the new captured model. No overlapping native calls.
- Fit the entire DAG to its panel. Expand the conclusion textarea to its content,
  with full-width preview and one line per top-level conjunction clause. Preserve
  nested Boolean grouping and exact numerals; parser/solver semantics are unchanged.
- The scoped default-model implementation review is PASS. The widest typeset
  conclusion clauses still require horizontal scrolling on phone screens; full
  input text remains visible in the expanding editor.

## 2026-10-12 — PrSAT-style batch model checks

- Replace the single evaluation field with the existing row editor and a separate
  batch input. Parse accepts one expression or constraint per line; individual
  previews and syntax errors identify the affected row.
- Evaluate all applied rows serially against the same captured model, with an
  exact value or constraint truth for each. Undefined terms and unassigned real
  variables remain explicit and do not hide subsequent valid results.
- Preserve the original premises, witness, verdict and solver export. Drafts,
  edits, replacement models and cancellation suppress the whole in-flight batch
  while retaining ownership until native work settles. Existing solver and
  evaluator mathematics are unchanged. Checks use existing 64-line/50000-character
  budgets; the review is scoped to this UI/editor integration.

## 2026-10-12 — Guard-preserving constraint optimization

- Complete both scoped implementation reviews with PASS. Fix exact-zero
  classification for accepted nonzero decimals that underflow JavaScript numbers;
  eleven unit cases and two browser regressions protect this boundary.
- Simplify routine testing to units plus the 59 public-page browser cases. Keep
  all 49 legacy browser cases in explicit legacy/all commands, archive five
  assertion-free probes, and preserve the meaningful large-number regression.
  See TESTING.md for when legacy coverage is required.
- Raise the causal graph limit to eight Boolean variables, with up to 256 rows
  per regime. Existing input and expansion budgets remain.
- Inline polynomial arithmetic, fold exact rational constants, share total
  quotient definitions and retain bounded repeated-squaring chains.
- Prune irrelevant ancestors in each intervention regime, extract and cancel
  mechanism factors under their original support guards, and normalize bounded
  mass fractions. Both solver stages use the same polynomial input.
- Validate SAT models and countermodels against the original guarded constraints
  before exposing a witness. Cancellation, fallback and solver defaults remain.
- The Pearl admissions entailment now uses fourteen causal parameters and no
  arithmetic auxiliaries, below five KB instead of the former 73 KB / 718 reals.
- Implementation checks and the scoped phase gate are recorded in
  reviews/constraint_implementation_2026-10-12T23-41-52Z/.

## 2026-10-12 — Pearl-style Simpson admissions model

- At the user's request, entailment now directly checks the premises together
  with failure of the guarded conclusion, without a preliminary consistency
  search. ENTAILS includes vacuous entailment and makes no consistency claim.
  Satisfiability remains a direct check of the active constraints. SMT export
  contains only the selected query; default QF_NRA/NLSat behavior is preserved.

- Adapted Pearl's Figure 4.9 with aptitude U and career objectives Z, removing
  the direct M -> A edge to express the intended absence of a direct gender
  effect. M is male, E the choice of easy department, and A admission.
- Constructed strictly positive Boolean mechanisms that preserve every cell
  of the supplied E/M/A table after summing over U and Z. The active conclusion
  checks the statistical reversal, zero department-fixed gender effect,
  benefit of choosing E and background invariance of M under both E choices.
- Added fourteen optional exact model checks and a negative control against
  interpreting the observed female advantage as a department-fixed causal
  advantage. Guidance distinguishes fixing a department from conditioning on
  postintervention selection. U is explicit in the app; no latent-ID engine
  was added. The other six presets are unchanged; the runtime changes are described above.
- This supersedes the unpublished three-node candidates. Review and publication
  records: reviews/pearl_admissions_2026-10-12T21-37-55Z/.

## 2026-10-12 — Explicit entailment presets and supplied Simpson table

- Added active, saved conclusions to Berkson, M-bias, instrument bias
  amplification, treatment–confounder feedback and front-door; all five now
  use Check entailment. Their probabilities and Regular settings are unchanged.
- Kept positivity failure as a non-entailment example. Changed Simpson to the
  supplied E/M/A count table, with its corresponding reversal and explicit
  common-cause DAG assumption.
- Updated model-inspection guidance and Save/Load regressions. The instrument
  and front-door conclusions use exact risk values to avoid the resource cost
  of the initial symbolic formulas; full adjustment expressions remain optional
  model checks. Compiler, solver and evaluator sources are unchanged.
- Validation and the scoped consensus/publication status are recorded in
  reviews/entailment_presets_2026-10-12T18-57-44Z/VERIFICATION.md and PROJECT.md.

## 2026-10-12 — DoSAT literature examples

- Replaced the public decision-page presets with Berkson selection bias, M-bias,
  instrumental-variable bias amplification, treatment–confounder feedback,
  front-door adjustment, and positivity failure; retained the existing Simpson
  reversal and its exact inputs.
- Added collapsible descriptions, primary literature links, and exact expressions
  to evaluate after a model is returned. Numbers are constructed Boolean examples.
  Background causes are explicit graph nodes; no latent-variable engine was added.
- Kept all previous solver/UI scenarios as independent regression fixtures.
- Local verification: 1,318 unit tests and 103 Chromium tests pass, as do typed
  lint and production build. Independent rational enumeration checks every
  specified mechanism, premise and displayed evaluation value. The scoped phase
  review and publication status are recorded in PROJECT.md.

## 2026-08-31

### Changed: Project Webpage Branding

- Added `(*a.k.a.*, The Probability Table Generator)` beneath the PrSAT 3.0 project-page subtitle, with responsive desktop/mobile styling.
- Deployed the updated project webpage to `https://fitelson.org/PrSAT/`.

## 2026-07-10

### Fixed: Solver Soundness, Input Races, and Evaluation

- Invalidated parsed constraints as soon as a debounced textbox edit begins, so Find Model can never solve a stale constraint set that no longer matches the visible input.
- Added the missing nonzero-base guard for negative integer powers, including powers nested inside probabilistic constraints.
- Evaluated division-by-zero guards in their local Boolean context, keeping solver and model-evaluator results consistent under disjunction and the other logical connectives.
- Started the cancellation deadline at the abort request rather than after cancellation cleanup, with bounded fallback and deduplicated solver reinitialization.
- Gave conjunction, disjunction, conditional, and biconditional their conventional precedence while preserving right associativity within each level.
- Added explicit limits of 12 sentence letters per truth table and absolute integer exponents of 1024 to prevent accidental exponential or linear resource exhaustion.
- Parenthesized negative power bases in MathML output and documented power/precedence behavior in both help surfaces.

### Changed: Chromium Test Gate and Production Caching

- Upgraded Playwright and the development toolchain, removed Firefox/WebKit projects, and made the browser suite Chromium-only and serial.
- Included browser tests and configuration files in TypeScript and ESLint checks; fixed a missing `await` and other async test hygiene issues.
- Added end-to-end coverage for stale debounced input plus unit regressions for negative powers, local division-by-zero guards, precedence, cancellation timing, and resource limits.
- Restricted immutable caching to Vite's content-hashed assets; stable Z3 and service-worker filenames now revalidate.
- Re-enabled the three previously skipped cancellation scenarios after making them bounded and reliable.
- Verification: `npm run lint`, `npm run build`, and `npm test` pass (600 unit tests and all 19 Chromium tests). `npm audit` reports 0 vulnerabilities.

## 2026-06-12

### Added: Decimals toggle in Evaluate model

New "Decimals" button to the right of Clear in the Evaluate model toolbar (ported from the 3.1 experimental fork). Toggles all evaluation results between exact values and 4-decimal-place approximations (e.g. 111/88 vs 1.2614); the button relabels to "Fractions" while decimals are shown. Quadratic-root values show their decimal approximation; higher-degree roots keep their exact display. Implemented via a `show_decimals` editable in `model_evaluators` (`src/text_to_display.ts`) and a new optional `extra_toolbar_buttons` parameter on `generic_input_block` (`src/block_playground.ts`). Verification: `npm run build` passes; `npx vitest --run` passes (585 tests, 1 skipped). Committed (3ff62b6), pushed, and deployed to fitelson.org on 2026-06-12.

## 2026-06-10

### Fixed: Soundness and Runtime Bugs from June 2026 Review

- Fixed SMT-LIB emission for nested constraint-level conditionals so `=>` stays binary instead of being flattened into an invalid n-ary/right-association shape.
- Fixed nested subtraction and division emission so right operands are preserved instead of being flattened into left-associative n-ary arithmetic.
- Reworked exponentiation support: integer literal powers are expanded to multiplication/division before reaching Z3, while unsupported non-integer exponents fail with a clear error.
- Fixed parser backtracking for chained sentence/constraint connectives by replacing repeated alternatives with right-associative chain parsing.
- Preserved exact numeric literal source text for large/precise literals so SMT-LIB output no longer silently rounds values or emits JS scientific notation.
- Scoped conditional-probability denominator guards to their logical context instead of globally hoisting `Pr(Y) != 0` assertions under disjunction/conditional/biconditional contexts.
- Declared and evaluated free real variables in solver/evaluator paths, and skipped non-state real declarations during probability-table model extraction.
- Added Z3 native timeout support to the live wrapped solver path.

### Fixed: UI, Input, Display, and Data-Structure Bugs

- Fixed timeout clearing, stale exception/status display, repeated cancel clicks, disabled solve options during active solves, empty-constraint Find Model enablement, save-table-image padding restoration, and global unhandled-rejection messages.
- Fixed batch/file input synchronization, repeated load of the same file, clipboard error handling, stale async display output after edits/removals, focused-row removal, and redundant focus churn.
- Hid the degenerate one-state `a_i` table, model evaluator pane, and save-table-as-image control for arithmetic-only constraints with no sentence letters.
- Fixed rational model stringification, root polynomial exponent/trailing-zero handling, displayed polynomial signs, exact S-expression matching, abortable sleep cleanup, `EditableDLL.watch_remove`, duplicate-data `DLL.insert_before`, and bounded random floats.

### Changed: Build, Deploy, and Documentation

- `npm run build` now refreshes bundled Z3 WASM/JS assets before TypeScript/Vite build.
- `npm run deploy` now uploads `dist/.` so dotfiles such as `.htaccess` are included.
- Production `.htaccess` now caches JS/CSS/WASM assets aggressively while keeping HTML fresh.
- Updated README clone URL, in-app help text, project webpage syntax/results text, and removed the stale Vite favicon link.
- Added regression tests for the critical SMT-LIB soundness failures, parser/numeric-literal fixes, model parsing/display helpers, S-expression matching, and input focus behavior.
- Verification: `npm run build` passes; `npx vitest --run` passes with 585 tests passing and 1 skipped.

## 2026-04-18 (later)

### Upgraded: z3-solver 4.15.4 → 4.16.0

- Bumped `z3-solver` to the latest upstream release. Rebuilt bundled WASM assets. All 567 unit tests pass.

**Changes:**
- `package.json`, `package-lock.json`: `z3-solver` 4.15.4 → 4.16.0
- `public/z3-built.js`, `public/z3-built.wasm`: refreshed via `npm run copy-files`

## 2026-04-18

### Documented: Logical Combinations of Probabilistic Constraints

- Documented on the project webpage that the same logical connectives (`~`, `&`, `v`/`\/`/`∨`, `->`/`>`/`→`, `<->`/`<>`/`↔`) work at two levels: sentence-level (inside `Pr(...)`, joining statements of propositional calculus) and constraint-level (joining whole probabilistic constraints). Added a side-by-side comparison table.
- Fixed two typos in the in-app input instructions where the conditional connective (`->`/`→`/`>`) was mislabeled as "biconditional" in both the Constraint and Sentence sections.

**Changes:**
- `webpage/index.html`: New "Logical Combinations of Probabilistic Constraints" subsection under Syntax & Usage
- `src/constants.ts`: Corrected "biconditional" → "conditional" for the `->`/`→`/`>` rules in `CONSTRAINT_INPUT_INSTRUCTIONS`
- `src/compound_constraint_demo.spec.ts`: Added regression test that parses a compound constraint built from `&` and `<->` and verifies it via Z3

## 2026-02-28

### Added: Contributors Section to README

- Added Contributors section listing Koissi Adjorlolo, Claude, and Branden Fitelson
- Re-authored initial commit to Koissi Adjorlolo so he appears in GitHub's Contributors sidebar

**Changes:**
- `README.md`: Added Contributors section at top of file

### Changed: Source Code Link on Webpage

- Updated the source code link on the project webpage from `github.com/imapersonman/PrSAT` to `github.com/fitelson/PrSAT`

**Changes:**
- `webpage/index.html`: Updated GitHub URL in the Source Code section

## 2026-02-16

### Changed: "No model to display" Punctuation

- Changed "No model to display!" to "No model to display." (period instead of exclamation mark)

**Changes:**
- `src/text_to_display.ts`: Updated message text in `model_finder_display`

### Added: Deploy Script

- Added `npm run deploy` script that builds and uploads `dist/` to fitelson.org via `scp`

**Changes:**
- `package.json`: Added `deploy` script

### Fixed: Dev Server Command in README

- Fixed the "Running the development server" section: changed `npm install` to `npm run dev`

**Changes:**
- `README.md`: Corrected the command in the dev server instructions

## 2026-02-13

### Removed: GitHub Actions CI Workflows

- Removed Playwright and static deployment CI workflows (not needed — tests are run locally)

**Changes:**
- `.github/workflows/playwright.yml`: Deleted
- `.github/workflows/static.yml`: Deleted

## 2026-02-11

### Removed: Redundant Clear Button from Model Evaluate Dialog

- Removed the Clear button that appeared next to the "Evaluate model" heading
- The block's own Clear button (in the Load/Save/Clear/Batch toolbar) remains

**Changes:**
- `src/text_to_display.ts`: Removed `clear_all` function and inline Clear button from model evaluators section

## 2026-02-03

### Added: "v" as Disjunction Symbol

- The parser now accepts lowercase `v` as a disjunction symbol in addition to `∨` and `\/`
- Users can now write `A v B` instead of `A \/ B` or `A ∨ B`

**Changes:**
- `src/pr_sat.ts`: Added `'v'` to `possible_constraint_connectives.disjunction` and `possible_sentence_connectives.disjunction`
- `src/constants.ts`: Updated instruction text to include `v` option and removed "(hint: the '∨' is NOT a v)" notes

### Simplified: Syntax Error Message

- Simplified syntax error display for invalid constraint entries
- Previously showed "ⓘ Error!" button with detailed parser error in popup
- Now shows "Syntax error (not a wff)." directly on the button
- Instructions popup still available when clicked

**Changes:**
- `src/block_playground.ts`: Changed error state button text from `INFO_MESSAGE_ERROR` to `"Syntax error (not a wff)."`; removed error message appended to popup

## 2026-01-31

### Added: Clear Button for Constraint Entry

- Added "Clear" button to the main constraint entry area, positioned to the right of "Show Batch Input"
- Clicking it resets all constraints to a single empty input box

**Changes:**
- `src/block_playground.ts`: Added `clear_button` in `generic_input_block()` that calls `block.set_fields([''])`

## 2026-01-29

### Improved: Simplified Quadratic Irrational Display

- Quadratic irrationals are now displayed in simplified form with decimal approximation
- Previously showed verbose unsimplified quadratic formula: `(-6 + √(6² - 4*8*(-1))) / (2*8)`
- Now shows simplified exact form plus decimal: `(-3 + √17) / 8 ≈ 0.1404`

**Simplifications applied:**
- Computes discriminant `b² - 4ac`
- Extracts perfect square factors from the radical (e.g., `√68 = 2√17`)
- Reduces fraction by GCD of numerator terms and denominator
- Appends 4-decimal approximation

**Special cases:**
- Perfect square discriminant: displays as rational number (no radical)
- Denominator of 1: omits fraction bar
- Zero constant term: shows just the radical term

**Changes:**
- `src/text_to_display.ts`: Added `gcd`, `gcd3`, `extractPerfectSquare`, `simplifyQuadraticRoot` helper functions; rewrote `quad_root_to_display` to use simplified form

## 2026-01-28

### Fixed: False "Division by zero!" in Model Evaluator

- Division-by-zero check now correctly handles the eliminated state variable
- Previously, `Pr(X | ~Y)` would incorrectly show "Division by zero!" even when `Pr(~Y) > 0`, because the eliminated state variable (e.g., `a_4`) was not substituted before evaluation — Z3's model completion assigned it 0

**Example:** With a model where `a_2 = 0` and `a_4 = 1/2`, evaluating `Pr(X | ~Y)` no longer falsely reports division by zero (`Pr(~Y) = a_2 + a_4 = 1/2`)

**Changes:**
- `src/z3_integration.ts`: Div-by-zero constraints now go through `eliminate_state_variable_index_in_constraint_or_real_expr()` before evaluation, matching what was already done for the main expression

### Fixed: Conditional Probability Division by Zero

- Model evaluator now correctly shows "Division by zero!" for conditional probabilities when the condition has probability zero
- Previously, `Pr(A | B)` would incorrectly evaluate to `0` when `Pr(B) = 0`; now it correctly reports undefined (0/0)

**Example:** With a model where `Pr(~Q) = 0`, evaluating `Pr(P | ~Q)` now shows "Division by zero!" instead of `0`

**Changes:**
- `src/pr_sat.ts`: `div0_conditions_in_real_expr()` now generates a div-by-zero check for `given_probability` expressions
- `src/z3_integration.ts`:
  - Fixed `real_expr_to_arith()` to construct state variable sums symbolically (was incorrectly evaluating the first variable)
  - Added `model_completion` parameter to `model.eval()` to correctly evaluate eliminated state variables in div-by-zero checks

### Updated: Video Demo Link

- Changed video demo URL to `https://youtu.be/F_WbzKr7qJQ`

**Changes:**
- `src/text_to_display.ts`: Updated link in the intro section

## 2026-01-26

### Added: Save Table as Image Button

- New "Save table as image" button exports the probability table as a high-resolution PNG (2x pixel ratio)
- Button appears on its own row below the "Save translated constraints" and "Save SMTLIB input" buttons
- Only appears when a model is found (SAT result)
- The other two save buttons now appear for all solver results (SAT, UNSAT, cancelled, etc.)

**Changes:**
- `package.json`: Added `html-to-image` dependency
- `src/text_to_display.ts`: Added import and button logic in `start_search_solver`

### Simplified: Timeout Input

- Replaced hours/minutes/seconds fields with a single "seconds" field
- Default: 60 seconds, range: 1-3600 seconds

**Changes:**
- `src/text_to_display.ts`: Simplified `timeout()` function to single seconds input
- `tests/test_ids.ts`: Removed unused `hours` and `minutes` test IDs
- `tests/simple.spec.ts`: Updated `set_timeout()` helper function

## 2026-01-25

### Updated: Video Demo Link

- Changed video demo URL to `https://youtu.be/KKVGHH0zCQM`
- Link text changed from "brief video demo" to "Here"

**Changes:**
- `src/text_to_display.ts`: Updated link in the intro section

### Added: Demo Text File Download Link

- Added link to download the demo text file after the video demo sentence
- Link points to `https://fitelson.org/PrSAT/PrSAT_3.0_demo_examples.txt`

**Changes:**
- `src/text_to_display.ts`: Added download link in the intro section

### Changed: Consistent State Variable Naming

- State variables now use `a_i` naming (1-indexed) throughout the application
- Previously, saved constraints and SMTLIB output used `s_i` (0-indexed) while the HTML display used `a_i` (1-indexed)
- Now all outputs are consistent: `a_1`, `a_2`, etc.

**Changes:**
- `src/pr_sat.ts`: `state_index_id()` now returns `a_${index + 1}` instead of `s_${index}`
- `src/z3_integration.ts`: `model_to_assigned_exprs()` now converts 1-indexed variable names back to 0-indexed internal indices when parsing Z3 model output

### Improved: Immediate Display of Translated Constraints

- Translated constraints now appear immediately when "Find Model" is pressed, before the solver starts searching
- Previously, constraints only appeared after the solver finished
- Save buttons ("Save translated constraints", "Save SMTLIB input") appear once solving completes

**Changes:**
- `src/z3_integration.ts`: Added `onTranslated` callback to `SolverOptions2`
- `src/text_to_display.ts`: Updated `start_search_solver` to display constraints via the callback

### Fixed: Cancel/Timeout Now Preserves Display

- Translated constraints and probability table now remain visible after cancel or timeout
- Previously, cancelling a search would clear the bottom part of the page

**Root Cause:** When Z3 reinitializes during cancel, it triggered `invalidate()` while state was still 'looking', which set state to 'waiting' and cleared the display.

**Changes:**
- `src/z3_integration.ts`: Z3 now reinitializes after any cancel, ensuring clean state for next search
- `src/text_to_display.ts`:
  - `invalidate()` now skips when state is 'looking' to prevent clearing display during cancel
  - Removed page reload from `cancel_fallback` - Z3 reinitialization is sufficient
  - Exception state now re-enables the "Find Model" button

### Added: Clear Button for Evaluate Model

- Added "Clear" button next to "Evaluate model" heading
- Clicking it resets the section to its initial state (one empty input box)

**Changes:**
- `src/text_to_display.ts`: Added `clear_all()` function and Clear button in `model_evaluators()`

## 2026-01-24

### Updated: Video Demo Link

- Changed video demo link to `https://www.youtube.com/watch?v=HkccWiMYI5Q`

## 2026-01-23

### Updated: Z3 Solver

- Upgraded `z3-solver` npm package from 4.14.0 to 4.15.4
- Updated WASM files in `public/` and `dist/` directories

## 2026-01-22

### Fixed: iOS Safari Compatibility

**Problem:** The app was showing "Unexpected Exception! [object Event]" on iOS Safari, while working fine on desktop browsers.

**Root Cause:** Two issues were identified:
1. CSS `@import` for Google Fonts conflicted with cross-origin isolation headers required by Z3's SharedArrayBuffer
2. The server (ICDSoft/Apache) needed specific headers to enable SharedArrayBuffer on mobile Safari

**Changes:**

#### `src/style.css`
- Removed `@import url('https://fonts.googleapis.com/...')` statement
- Google Fonts CSS imports break cross-origin isolation (COEP) on iOS Safari

#### `index.html`
- Changed page title from "Vite + TS" to "PrSAT 3.0"
- Added Google Fonts via `<link>` tags with `crossorigin` attribute (compatible with COEP)

#### `src/text_to_display.ts`
- Improved `window.onerror` handler to provide meaningful error messages
- Added specific detection for Z3 WebAssembly loading failures
- Error messages now include source location (file:line:column)

#### `dist/.htaccess` (new file)
- Added Apache configuration for proper WASM support and cross-origin isolation
- **Important:** This file must be uploaded to the server with the dist folder

### Notes

- The `.htaccess` file is required for iOS Safari compatibility on Apache servers (e.g., ICDSoft)
- GitHub Pages (imapersonman.github.io) handles these headers automatically
- Desktop browsers are more lenient with cross-origin isolation requirements
