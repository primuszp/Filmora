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
    set --
    if [ -f "$D/filmora.conf" ]; then
        {
            IFS= read -r host && IFS= read -r root && IFS= read -r video && IFS= read -r library
        } < "$D/filmora.conf" || exit 1
        drives=/opt/sybhttpd/localhost.drives
        if [ "$root" = auto ]; then
            root=
            for candidate in "$drives"/*; do
                [ -r "$candidate/nmj_database/media.db" ] && [ -d "$candidate/$video" ] || continue
                [ -z "$root" ] || { echo "Multiple NMJ drives. Select a root in filmora.conf."; exit 1; }
                root=$candidate
            done
        fi
        case "$root" in "$drives"/*) ;; *) echo "No NMJ drive"; exit 1;; esac
        case "${root#"$drives"/}" in ""|.*|*/*) exit 1;; esac
        [ -r "$root/nmj_database/media.db" ] && [ -d "$root/$video" ] || exit 1
        set -- "$host" "$root" "$video" "$library"
    fi
    (trap '' HUP; exec "$D/pch-jukebox" "$@") </dev/null >"$D/server.log" 2>&1 &
    p=$!
    sleep 1
    if is_ours "$p" && grep -q '^READY ' "$D/server.log"; then
        (umask 077; echo "$p" > "$D/server.pid.new") && mv "$D/server.pid.new" "$D/server.pid" || exit 1
        if [ -f "$D/readymedia.sh" ] && [ -d "$D/readymedia" ]; then
            /bin/sh "$D/readymedia.sh" install || echo "ReadyMedia schedule unavailable" >&2
        fi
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
