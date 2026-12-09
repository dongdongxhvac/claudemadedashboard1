# Existing-engineer baseline — generators and gates

The station `web/public/training/existing engineer baseline/existing_engineer_print_station.html`
is built by `build_station.py` from `docs_v2/*.html` (hand-written pages) and the generators here
(`gen_*.py`). Paths inside the scripts are the session layout (`/home/claude/v2`); adjust when
running elsewhere.

Two gates run inside `build_station.py` and stop the build:

- `check_svg.py` — loads every doc with an inline SVG in Chromium (Playwright), measures each
  `<text>` and `<rect>`, and fails on (a) text that runs past the box it sits in, (b) two texts
  overlapping, (c) an arrow label that crosses a box border. Added 2026-12-09 after the BMS chain
  diagram shipped with overlapping labels three times; it then found 20 more in the one-line docs.
- quiz length check (in `gen_quiz.py` / `gen_bms_quiz.py`) — every option within ±15 % of the
  question's mean length, the correct option longest in 12–30 % of questions, answer positions
  balanced. The two tells from inbox #5: "always C" and "the longest one".

- page-count check — each doc renders to its expected page count (a card that grows one line
  can push a footer onto a new page; the BMS overview did exactly that on 2026-12-09).

Rule that follows from all three: lay a diagram out, then measure it — never ship from a PNG glance.
