# Changelog

## 0.2.1 (29 November 2026)

A code review found these. Each fix has a test that fails without it.

| What changed | Why |
|---|---|
| Before the wall reloads itself (after an update, or from the Reconnecting screen), it asks for the page and waits until Home Assistant serves it. | While Home Assistant is starting, the page can answer "404: Not Found". The wall reloaded straight onto that and stayed there, with nothing to retry. |
| Room icons come from ordinary room words or from the area's own icon in Home Assistant. | A name for one household does not belong in the code. If a room loses its icon, set the area's icon (Settings, Areas). |
| Tests, comments and the README use invented examples. | A public project should hold sample data only. |

A wall still running 0.2.0 does this first update with the old code, so it may need one reload by hand.

The project history was restarted from this version, so earlier versions and releases are no longer published.
