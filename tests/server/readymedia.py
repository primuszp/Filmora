"""Exercise the optional queue in a private directory with a fake controller."""
from pathlib import Path
import subprocess
import tempfile

source = Path(__file__).resolve().parents[2] / 'services/popcorn/readymedia.sh'
with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    film, media = base/'film', base/'media'
    pending = film/'readymedia/pending'
    active = film/'readymedia.active'
    calls = media/'calls'
    pending.parent.mkdir(parents=True)
    (media/'catalog').mkdir(parents=True)
    for root in (film, media):
        (root/'enabled').touch()
    pid = media/'catalog/server.pid'
    pid.write_text('100\n')
    script = source.read_text().replace('/persistfs/pch-jukebox', str(film))
    script = script.replace('/nmt/readymedia-1.3.3', str(media)).replace('$(date +%H%M)', '1200')
    task = base/'task'
    task.write_text(script)
    (media/'control.sh').write_text("""cd "$(dirname "$0")" || exit 1
case "$1" in
status) cat state ;;
refresh)
    echo refresh >>calls
    [ ! -f skip ] || exit 0
    echo $((1+$(cat catalog/server.pid))) >catalog/server.pid
    echo 'Starting rescan' >live.log ;;
esac
""")
    def tick(state='idle'):
        (media/'state').write_text('ReadyMedia running\n'+state+'\n')
        subprocess.run(['/bin/sh', str(task), 'tick'], check=True)
    tick()
    assert not calls.exists()
    pending.mkdir()
    tick('busy')
    assert pending.exists() and not calls.exists()
    (media/'skip').touch()
    tick()
    assert active.exists() and not pending.exists()
    (media/'skip').unlink()
    tick()
    assert active.exists() and pid.read_text().strip() == '101'
    pending.mkdir()
    tick('busy')
    assert pending.exists()
    (media/'live.log').write_text('Rescan completed. (changes found)\n')
    tick()
    assert not pending.exists() and active.exists()
    tick()  # Scanner exited without a completion message.
    assert active.exists() and len(calls.read_text().splitlines()) == 4
    (media/'live.log').write_text('Rescan completed. (no changes)\n')
    tick()
    tick()
    assert not active.exists() and len(calls.read_text().splitlines()) == 4
    print('PASS idle, busy, retry, mid-scan deletion, failed scan and acknowledgement')
