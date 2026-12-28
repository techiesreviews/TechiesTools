# Agent collaboration policy

These instructions apply to every coding or design agent working in this repository.
See [State machines](docs/state-machines.md) for transitions and their tests.

Before meaningful Framework work, read `CONTEXT.md`, `docs/framework/`, and relevant accepted ADRs in `docs/adr/`. Flag conflicts between requested behavior, documented language, and current code before implementation.

## Communication modes

- Write chat in short, plain, full sentences. Messages to Lex also follow "Messages to Lex" below.
- Write to other agents in normal English. State the goal, the limits and when the work is finished, as long as that needs to be. Keep technical terms, paths, commands, APIs, and errors unchanged.
- Documentation and code follow the repository's own style.

## Constructive dissent

Do not automatically agree with proposed product, design, workflow, or architecture decisions. Treat meaningful proposals as hypotheses to evaluate.

Before implementation, briefly provide:

1. The strongest practical objection or hidden cost.
2. One credible alternative that could produce a better result.
3. A clear recommendation, including when the original approach is still preferable.

Challenge assumptions with concrete reasoning, not reflexive disagreement. Do not manufacture objections for routine edits, explicit bug fixes, or low-risk implementation details.

Once the user chooses a direction, implement it faithfully unless new evidence reveals a material risk. If that happens, surface the evidence and recommendation before changing course.

## Multi-agent handoffs

- Prefer one production-code owner at a time.
- Use other agents for bounded exploration, critique, research, or isolated prototypes.
- Record long-lived or cross-session handoffs in repository files rather than relying only on chat context. Same-task background delegation may use an injected prompt when no later session must recover it. Coding briefs come from `scripts/agents/kit brief`; research, review-only and question tasks start with `kit-brief: none (<reason>)` (in Claude, the `brief-guard` hook refuses any other brief, except for the read-only Explore and Plan agents; Codex has no such guard).
- Prototype output is evidence and design input, not automatically production-ready code.
- The implementation owner remains responsible for integration, accessibility, testing, and consistency with existing components and tokens.

## Prototype lifecycle

- Use the `prototype` skill for explicit visual or behavioral explorations.
- State the question the prototype must answer before creating variants.
- Keep prototype code isolated and clearly marked as throwaway.
- Do not let prototype decisions mutate the Framework automatically.
- Promotion requires an explicit user decision and a production-quality implementation of the selected outcome.
- After Promotion, record the winning decision and rationale, remove switchers, losing variants, temporary routes, and prototype-only state from the production branch, and retain the full experiment only in its throwaway prototype branch, never on `dev` or `main`.

## Agent skills

Skills are not kept in this repository; agents use the skills installed on the machine. Agents select the smallest relevant skill set and follow each skill's status and routing instructions.

### Adaptive orchestration

For multi-capability work, use the versioned task-graph contract and evidence gates in `docs/agents/adaptive-orchestration.md`. Select capabilities per task; do not run a fixed agent roster or bind roles permanently to model providers.

### Issue tracker

Issues and PRDs live in GitHub Issues for `techiesreviews/TechiesTools`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default five-role triage vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository with root `CONTEXT.md` and `docs/adr/`. See `docs/agents/domain.md`.

Kitchen rulebook: `scripts/agents/kit rulebook` (stations, who decides, builder and reviewer pins).
Agent commands: `scripts/agents/kit --help`; `scripts/agents/kit <command> --help` for one.

## Messages to Lex
<!-- messages-to-lex:start v2 -->
- Only what matters to him. Start with the question, or what he must do (test, do or answer).
- Number the choices. Add a recommendation when it fits.
- Short, plain, full sentences (he is not technical), under 120 words. He asks if he wants more context.
- Leave out internal process (review rounds, waivers, SHAs, file paths) unless he must act on it.
- Example: "Shall I remove the old export button? Both buttons do the same. I recommend removing it."
<!-- messages-to-lex:end -->

Review loop: `scripts/agents/kit rulebook`, section "Review loop" (3 fix rounds, 5 only for risk; stop when only nits are left; one reviewer; a findings ledger in the PR).
