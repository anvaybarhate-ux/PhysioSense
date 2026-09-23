# design.md — Frontend Design Direction

> **Status: placeholder.** The team will supply the actual visual direction later. This file exists now so the doc set is complete and so an AI agent knows *not* to invent a design system before this is filled in — check `memory.md` for whether this has been updated before styling any new UI.

## To Be Filled In

- [ ] Color palette (primary/secondary/accent, semantic colors for form-score feedback e.g. good/warning/bad)
- [ ] Typography (font family, scale)
- [ ] Layout direction (dashboard density, patient camera-view layout, mobile responsiveness priorities)
- [ ] Component style references (rounded vs sharp, shadows, spacing scale)
- [ ] Any reference sites/apps whose look the team wants to match or avoid
- [ ] Accessibility requirements (contrast, motion-reduction for the pose overlay, screen-reader considerations for dashboards)

## Interim Guidance Until This Is Filled In

Until this file is completed, default to:
- Tailwind's default design tokens (no custom theme yet)
- Clean, clinical-but-friendly healthcare aesthetic — avoid anything that looks alarming or overly clinical/cold
- Keep components simple and swappable — don't hardcode styling deep into logic components, so restyling later doesn't require touching the CV engine or business logic

**⚠️ AI agents: do not build final polished UI until this file is updated. Build functional, cleanly-structured components first (per `phase.md`), and treat visual polish as a pass that happens once `design.md` is real.**
