# Changelog

## 0.2.2

- **Garage doors, gates, door covers and valves ask first.** They are no longer worked by one touch, they live on the
  Security tab, and an open one is counted in the banner. Other covers (blinds, curtains) work as before.
- **A lock-status sensor** reads Locked or Unlocked, sits with the locks and is counted when unlocked.
- **In Edit, one tile of a device with two controls** (a fan with a light, a two-gang switch) can be moved or hidden on
  its own. A wall label on a tile's own entity now wins over a label on its device.
- **The build's check for private values works again:** it read a settings file that no longer existed and still said
  nothing private was inside. It now stops when it has nothing to check against, and checks every house's values.
  The preview script takes the house on the command line and masks the house's address in what it prints.

## 0.2.1 (29 November 2026)

A code review found these. Each fix has a test that fails without it.

| What changed | Why |
|---|---|
| Before the wall reloads itself (after an update, or from the Reconnecting screen), it asks for the page and waits until Home Assistant serves it. | While Home Assistant is starting, the page can answer "404: Not Found". The wall reloaded straight onto that and stayed there, with nothing to retry. |
| Room icons come from ordinary room words or from the area's own icon in Home Assistant. | A name for one household does not belong in the code. If a room loses its icon, set the area's icon (Settings, Areas). |
| Tests, comments and the README use invented examples. | A public project should hold sample data only. |

A wall still running 0.2.0 does this first update with the old code, so it may need one reload by hand.

The project history was restarted from this version, so earlier versions and releases are no longer published.
