#!/bin/sh
set -e

case "${1:-backend}" in
  frontend)
    # Recomeça do build original a cada subida: se REACT_APP_BACKEND_URL mudar,
    # o placeholder ainda está lá para ser trocado.
    rm -rf /usr/src/frontend/build
    cp -r /usr/src/frontend/build.orig /usr/src/frontend/build
    BACKEND="${REACT_APP_BACKEND_URL:-$BACKEND_URL}"
    HOURS="${REACT_APP_HOURS_CLOSE_TICKETS_AUTO:-0}"
    ESC_BACKEND=$(printf '%s\n' "$BACKEND" | sed 's:[\\/&|]:\\&:g')
    ESC_HOURS=$(printf '%s\n' "$HOURS" | sed 's:[\\/&|]:\\&:g')
    grep -rlE "hours_ticket_close_auto|https://api\.example\.com|http://localhost:8082|http://localhost:8080" /usr/src/frontend/build \
      | while read -r FILE; do
          sed -i \
            -e "s|hours_ticket_close_auto|${ESC_HOURS}|g" \
            -e "s|https://api\.example\.com|${ESC_BACKEND}|g" \
            -e "s|http://localhost:8082|${ESC_BACKEND}|g" \
            -e "s|http://localhost:8080|${ESC_BACKEND}|g" \
            "$FILE"
        done
    echo "Frontend apontando para ${BACKEND}"
    cd /usr/src/frontend
    exec env NODE_PATH=/usr/src/app/node_modules node server.js
    ;;
  backend)
    cd /usr/src/app
    dockerize -wait "tcp://${DB_HOST}:${DB_PORT:-5432}" -timeout 120s
    bash ./add-env-vars.sh
    exec node dist/server.js
    ;;
  *)
    exec "$@"
    ;;
esac
