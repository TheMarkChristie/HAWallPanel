"""Build the wall into the integration: the rule and reload tests, the bundled icons, the type check, the Vite build, then
the output copied into custom_components/wall_panel/www (replacing what was there), with a gzip (and, when the brotli
module is installed, a brotli) copy next to every file over 10 kB, which Home Assistant's web server sends to browsers
that take it. Last, the built files are checked for anything that must never ship: the long-lived token, a fixed Home
Assistant address (the page uses its own origin), or anything but ordinary room words in the room-icon rules. The app's
version and the integration's must match: the page reloads itself when Home Assistant reports a newer one.

  python scripts/build.py
"""
import gzip
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
APP = os.path.join(ROOT, "app")
WWW = os.path.join(ROOT, "custom_components", "wall_panel", "www")
MANIFEST = os.path.join(ROOT, "custom_components", "wall_panel", "manifest.json")
# the house tools' settings files, one a house: the folder beside this one, or WALL_ENV_DIR
ENV_DIR = os.environ.get("WALL_ENV_DIR") or os.path.join(os.path.dirname(ROOT), "HomeAssistant")
ENV_FILES = (".env", ".env.scotland")
SECRET_KEY = ("TOKEN", "URL", "URL_LOCAL", "URL_NABU", "SECRET", "KEY", "PASSWORD", "CLIENT_ID")
COMPRESS_OVER = 10_000

try:
    import brotli  # type: ignore[import-not-found]
except ImportError:
    brotli = None


def run(cmd):
    print(">", cmd)
    r = subprocess.run(cmd, cwd=APP, shell=True)
    if r.returncode:
        sys.exit("failed: %s" % cmd)


def secrets(folder=ENV_DIR, files=ENV_FILES):
    """Every private value in every house's settings file, as (label, value). A missing first file, or nothing to look
    for, stops the build: a check with nothing to compare used to report a pass (28 Nov 2026 review, Q3-4)."""
    out = []
    if not os.path.exists(os.path.join(folder, files[0])):
        sys.exit("STOPPED: %s is not there, so the build cannot be checked for private values (set WALL_ENV_DIR)" % os.path.join(folder, files[0]))
    for name in files:
        path = os.path.join(folder, name)
        if not os.path.exists(path):
            continue
        for line in open(path, encoding="utf-8"):
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.strip().split("=", 1)
                v = v.strip().strip('"').rstrip("/")
                if k.endswith(SECRET_KEY) and len(v) > 8:
                    out.append(("%s (%s)" % (k, name), v))
                    host = re.sub(r"^https?://", "", v).split("/")[0].split(":")[0]
                    if "URL" in k and len(host) > 8:                # the address without its https:// counts too
                        out.append(("%s host (%s)" % (k, name), host))
    if not any("TOKEN" in k for k, _v in out):
        sys.exit("STOPPED: no token found in the settings files, so there is nothing to check the build against")
    return out


def compress(folder):
    count = 0
    for base, _dirs, files in os.walk(folder):
        for name in files:
            path = os.path.join(base, name)
            if name.endswith((".gz", ".br")) or os.path.getsize(path) <= COMPRESS_OVER:
                continue
            data = open(path, "rb").read()
            with open(path + ".gz", "wb") as out:
                out.write(gzip.compress(data, compresslevel=9, mtime=0))
            if brotli is not None:
                with open(path + ".br", "wb") as out:
                    out.write(brotli.compress(data, quality=11))
            count += 1
    return count


def main():
    app_version = json.load(open(os.path.join(APP, "package.json"), encoding="utf-8"))["version"]
    integration_version = json.load(open(MANIFEST, encoding="utf-8"))["version"]
    if app_version != integration_version:
        sys.exit("app/package.json says %s and the manifest %s: make them the same" % (app_version, integration_version))
    checks = secrets()                                       # before anything is built or replaced
    run("node --test src/model.test.ts src/reload.test.ts")
    run("node scripts/icons.mjs")
    run("npx tsc -p tsconfig.json")
    run("npx vite build")
    dist = os.path.join(APP, "dist")
    if os.path.isdir(WWW):
        shutil.rmtree(WWW)
    shutil.copytree(dist, WWW)
    found = []
    for folder, _dirs, files in os.walk(WWW):
        for name in files:
            data = open(os.path.join(folder, name), "rb").read()
            for key, value in checks:
                if value.encode() in data:
                    found.append("%s in %s" % (key, name))
    if found:
        shutil.rmtree(WWW)
        sys.exit("STOPPED: the build carries %s; nothing copied" % ", ".join(found))
    packed = compress(os.path.join(WWW, "assets"))
    run("node --test src/privacy.test.ts")     # reads the copy just made
    size = sum(os.path.getsize(os.path.join(f, n)) for f, _d, ns in os.walk(WWW) for n in ns if not n.endswith((".gz", ".br")))
    print("built %s into %s: %d files, %.1f MB, %d compressed copies%s, none of %d private values inside" % (
        app_version, WWW, sum(1 for _f, _d, ns in os.walk(WWW) for n in ns if not n.endswith((".gz", ".br"))), size / 1e6, packed,
        "" if brotli else " (gzip only: no brotli module)", len(checks)))


if __name__ == "__main__":
    main()
