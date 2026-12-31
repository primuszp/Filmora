"""Verify the public package offline and optionally compare the npm decoder to the local build."""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('--online', action='store_true')
online = parser.parse_args().online
dist = Path(__file__).resolve().parents[2] / 'dist'
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    with zipfile.ZipFile(dist/'public/Filmora-A210.zip') as archive:
        assert archive.testzip() is None
        assert not any('avi-0822-' in n or n.endswith(('.db','.wgt','.p12','.jpg')) for n in archive.namelist())
        archive.extractall(folder)
    setup = [sys.executable, '-X', 'utf8', 'setup.py', '--host', '10.15.6.27']
    subprocess.run(setup, cwd=folder, check=True, timeout=10)
    server = folder/'Filmora/server'
    assert not list(server.glob('avi-0822-*'))
    assert (server/'pch-jukebox').is_file()
    assert (folder/'Filmora/tizen/config.xml').is_file()
    if online:
        subprocess.run(setup+['--with-decoder','--output','full'], cwd=folder, check=True, timeout=90)
        files = list((folder/'full/server').glob('avi-0822-*'))
        assert len(files) == 4
        for file in files:
            assert file.read_bytes() == (dist/'portable/server'/file.name).read_bytes()
    print('Public setup OK, decoder verified:', online)
