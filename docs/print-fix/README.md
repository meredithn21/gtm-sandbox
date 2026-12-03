# Printable report fix: before and after (Dec 2 2026)

PDFs printed by headless Chrome (Letter, 0.75 in margins) from the same markup `generatePlan()` builds, without the
print dialog: the Full Report for MX (`20261113T234618Z_mx_0f7bfd`, Does Not Pass) and Argyle
(`20261113T234046Z_argyle_6c2640`, Passes With Gaps), and an empty Improvement Plan for MX.

- `before/`: main at `469310c`. All rule cards forced into one row: titles cut off, chips spilling out, the deciding
  card's tag overlapping its neighbours, the last Preferred card clipped at the page edge.
- `after/`: branch `fix/printable-report-layout`. Cards wrap in a grid (gate ID, title, chip), Preferred below Required,
  and the "In the Plan" heading no longer ends a page alone.
