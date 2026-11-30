# Belt: project instructions

## Design bar (applies to every change)

Belt's design bar is world-class consumer apps (Spotify Wrapped, Duolingo, Apple Music). Simple means easy to understand, not plain. Every screen should feel crafted: rich stage lighting that builds toward payoff moments (dim while browsing, brighter before performing, fullest on results, level-ups, and share cards), Belt's five colors, glow, depth, motion, and a celebrating Belter. Keep it all ages and uncluttered, but never flat or placeholder-looking. When in doubt, show me a render before shipping.

Belt's five colors: #ff5d8f (pink), #3ddc97 (green), #ffb020 (gold), #9b8aff (violet), #4cc9f0 (blue). Ink #1d1631, paper #fbf9ff.

## Working conventions

- After editing any file in `css/` or `js/`, run `python3 tools/stamp.py` (content-hash stamps in the import map).
- Tests: `python3 tests/run.py` (Playwright). Screenshots land in `tests/out/`; look at them before shipping visual changes.
- Ship in small, testable steps; commit and push to `main` (GitHub Pages deploys from it), and say what to check after each step.
- The repo is public: no secrets, private business notes or copyrighted audio. Only the Supabase publishable key and project id may appear in code.
