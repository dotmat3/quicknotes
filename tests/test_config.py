"""Configurazione: i tasti globali e le chiavi rimaste dalle versioni precedenti."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from quicknotes.config import Config


class TastiGlobali(unittest.TestCase):
    def config(self, data: dict) -> Config:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        (Path(tmp.name) / "config.json").write_text(json.dumps(data), encoding="utf-8")
        env = mock.patch.dict(os.environ, {"QUICKNOTES_CONFIG_DIR": tmp.name})
        env.start()
        self.addCleanup(env.stop)
        return Config.load()

    def test_nota_rapida_e_nota_del_giorno(self):
        self.assertEqual(self.config({}).hotkeys(), {"quick_note": "Ctrl+Alt+N", "daily": "Ctrl+Alt+D"})

    def test_il_vecchio_tasto_della_registrazione_si_ignora(self):
        c = self.config({"hotkeys": {"toggle_recording": "<ctrl>+<alt>+r", "daily": "<ctrl>+<alt>+g"}})
        self.assertEqual(c.hotkeys(), {"quick_note": "Ctrl+Alt+N", "daily": "Ctrl+Alt+G"})


if __name__ == "__main__":
    unittest.main()
