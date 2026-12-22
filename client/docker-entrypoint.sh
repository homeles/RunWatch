#!/bin/sh
set -eu

# Keep hashed Vite assets immutable. Only these two public URLs go to the browser.
api=${REACT_APP_API_URL:-}
socket=${REACT_APP_WEBSOCKET_URL:-}
# The bundled stub is enough when there are no runtime overrides.
if [ -z "$api$socket" ]; then
  exec "$@"
fi
case "$api$socket" in
  *\"*|*\\*|*[[:cntrl:]]*)
    echo 'Invalid character in a RunWatch client URL' >&2
    exit 1
    ;;
esac
printf 'window.__RUNWATCH_CONFIG__ = {"apiUrl":"%s","socketUrl":"%s"};\n' \
  "$api" "$socket" > /usr/share/nginx/html/runtime-config.js

exec "$@"
