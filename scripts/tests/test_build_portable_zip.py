"""Packaging contract tests with a fake build command; no Windows tools required."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / 'build_portable_zip.sh'


class PackagingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'build/bin').mkdir(parents=True)
        (self.root / 'wails.json').write_text(json.dumps({'info': {'productVersion': '9.9.9'}}))
        (self.root / 'LICENSE').write_text('license')
        (self.root / 'ATTRIBUTION.md').write_text('credits')
        (self.root / 'licenses').mkdir()
        (self.root / 'licenses/font.txt').write_text('font credits')
        (self.root / 'tools').mkdir()
        tool = self.root / 'tools/wails'
        tool.write_text('#!/bin/sh\nprintf "fresh build" > build/bin/g00dApp.exe\nprintf "called" >> build.log\n')
        tool.chmod(0o755)
        self.env = dict(os.environ, PATH=f"{self.root / 'tools'}:{os.environ['PATH']}")

    def run_script(self, *args):
        return subprocess.run(['bash', str(SCRIPT), *args], cwd=self.root, env=self.env, capture_output=True, text=True)

    def test_default_rebuilds_stale_binary_and_checksums_packaged_bytes(self):
        (self.root / 'build/bin/g00dApp.exe').write_bytes(b'stale build')
        result = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        archive = self.root / 'build/bin/g00dApp-9.9.9-windows-amd64-portable.zip'
        with zipfile.ZipFile(archive) as package:
            self.assertEqual(package.read('g00dApp.exe'), b'fresh build')
            self.assertIn('LICENSE', package.namelist())
            self.assertIn('licenses/font.txt', package.namelist())
        checksum_file = self.root / 'build/bin/g00dApp-9.9.9-checksums.txt'
        checksums = {name: digest for digest, name in (line.split() for line in checksum_file.read_text().splitlines())}
        self.assertEqual(checksums['g00dApp.exe'], hashlib.sha256(b'fresh build').hexdigest())
        self.assertEqual(checksums[archive.name], hashlib.sha256(archive.read_bytes()).hexdigest())
        verified = subprocess.run(['sha256sum', '--check', checksum_file.name], cwd=archive.parent, capture_output=True, text=True)
        self.assertEqual(verified.returncode, 0, verified.stderr)
        self.assertFalse((self.root / 'build/portable').exists())

    def test_explicit_reuse_and_repack_does_not_keep_removed_files(self):
        binary = self.root / 'build/bin/g00dApp.exe'
        binary.write_bytes(b'chosen artifact')
        self.assertEqual(self.run_script('--reuse-existing').returncode, 0)
        (self.root / 'ATTRIBUTION.md').write_text('updated')
        self.assertEqual(self.run_script('--reuse-existing').returncode, 0)
        self.assertFalse((self.root / 'build.log').exists())
        with zipfile.ZipFile(self.root / 'build/bin/g00dApp-9.9.9-windows-amd64-portable.zip') as package:
            self.assertEqual(package.read('g00dApp.exe'), b'chosen artifact')
            self.assertEqual(package.read('ATTRIBUTION.md'), b'updated')

    def test_reuse_missing_binary_and_unknown_arguments_fail(self):
        self.assertNotEqual(self.run_script('--reuse-existing').returncode, 0)
        self.assertNotEqual(self.run_script('--unknown').returncode, 0)
        self.assertFalse((self.root / 'build.log').exists())


if __name__ == '__main__':
    unittest.main()
