#!/bin/sh
D=/persistfs/pch-jukebox
is_ours() {
    p="$1"
    case "$p" in ''|*[!0-9]*) return 1;; esac
    [ "$p" -gt 1 ] && [ "/proc/$p/exe" -ef "$D/pch-jukebox" ] && kill -0 "$p" 2>/dev/null
}
case "$1" in
start)
    [ -f "$D/enabled" ] || exit 0
    p=$(cat "$D/server.pid" 2>/dev/null)
    if is_ours "$p"; then echo "ALREADY_RUNNING $p"; exit 0; fi
    [ -r /opt/sybhttpd/localhost.drives/SATA_DISK/nmj_database/media.db ] || exit 1
    (trap '' HUP; exec "$D/pch-jukebox") </dev/null >"$D/server.log" 2>&1 &
    p=$!
    sleep 1
    if is_ours "$p" && grep -q '^READY ' "$D/server.log"; then
        (umask 077; echo "$p" > "$D/server.pid.new") && mv "$D/server.pid.new" "$D/server.pid" || exit 1
        echo "STARTED $p"
        exit 0
    fi
    exit 1
    ;;
stop)
    p=$(cat "$D/server.pid" 2>/dev/null)
    if is_ours "$p"; then kill -TERM "$p"; fi
    exit 0
    ;;
*) exit 2;;
esac
