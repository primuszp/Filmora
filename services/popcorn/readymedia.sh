#!/bin/sh
# Optional A-210 integration. Only a fixed, empty directory crosses from nmt.
set -u
PATH=/bin:/sbin:/usr/bin:/usr/sbin
export PATH
umask 077
F=/persistfs/pch-jukebox
D=/nmt/readymedia-1.3.3
BB=/persistfs/pch-tools/bin/busybox
pending=$F/readymedia/pending
active=$F/readymedia.active
[ -d "$F/readymedia" ] || exit 0

install_job() {
    line='* * * * * /bin/sh /persistfs/pch-jukebox/readymedia.sh tick >/dev/null 2>&1'
    tmp=$F/cron.$$
    mkdir "$tmp" || exit 1
    trap 'rm -f "$tmp/old" "$tmp/check" "$tmp/new"; rmdir "$tmp"' 0
    crontab -l >"$tmp/old" || exit 1
    "$BB" grep -Fqx "$line" "$tmp/old" && exit 0
    cat "$tmp/old" >"$tmp/new" || exit 1
    printf '%s\n' "$line" >>"$tmp/new" || exit 1
    crontab -l >"$tmp/check" || exit 1
    [ "$("$BB" sha256sum <"$tmp/check")" = "$("$BB" sha256sum <"$tmp/old")" ] || exit 1
    crontab "$tmp/new" && crontab -l | "$BB" grep -Fqx "$line"
}

case "$1" in
    install) install_job; exit $? ;;
    tick) ;;
    *) exit 2 ;;
esac
[ -d "$pending" ] || [ -f "$active" ] || exit 0
[ -f "$F/enabled" ] && [ -f "$D/enabled" ] || exit 0
# Leave the scheduled maintenance slot to ReadyMedia.
[ "$(date +%H%M)" != 0445 ] || exit 0
ctl() { /bin/sh "$D/control.sh" "$1"; }
idle() {
    state=$(ctl status) || return 1
    [ "$(printf '%s\n' "$state" | tail -n 1)" = idle ]
}
idle || exit 0
if [ -f "$active" ]; then
    # The scanner is forked. A successful launch alone is not completion.
    if [ "$(cat "$active")" != "$(cat "$D/catalog/server.pid")" ] &&
       grep -q 'Rescan completed\.' "$D/live.log"; then
        rm -f "$active" || exit 1
    fi
fi
[ -d "$pending" ] || [ -f "$active" ] || exit 0
# Record the previous daemon before consuming the signal. A second deletion
# during refresh creates a new pending directory for the next pass.
cat "$D/catalog/server.pid" >"$active.new" && mv "$active.new" "$active" || exit 1
if [ -d "$pending" ]; then rmdir "$pending" || exit 1; fi
ctl refresh
