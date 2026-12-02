# Layout and font fix: before and after (Dec 2 2026)

Full-page screenshots of the local site (`python -m http.server 8765 -d dashboard`) at 1440, 1024, 768 and 390 px wide,
before and after branch `fix/requirements-layout-and-font`. Pages: Friction Findings (MX run `20261113T234618Z_mx_0f7bfd`),
Home, Methods, Get Started and Run History. Each page is rendered in an iframe of the exact width by headless Chrome, so
the 390 px shots are a true phone width. File names are `<page>-<width>.jpg`, scaled to half size (2600 px tall) to keep the repo small.

- `before/`: main at `7a3b89c` (Michroma and Manrope; Requirements cards in one row).
- `after/`: the branch (Plus Jakarta Sans and Inter; Requirements as a wrapping card grid).
