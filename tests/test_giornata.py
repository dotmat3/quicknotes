"""La nota del giorno nasce solo quando ci si scrive: aprire l'app o sfogliare i giorni non lascia file vuoti."""

import logging
import tempfile
import threading
import unittest
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

from quicknotes import dates
from quicknotes.app import Shell
from quicknotes.commands import Commands
from quicknotes.store import NoteStore

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 32


class Giornata(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.store = NoteStore(self.dir)
        self.events = []
        shell = SimpleNamespace(store=self.store, config=SimpleNamespace(ui=dict), config_lock=threading.Lock(),
                                log=logging.getLogger("test"), emit=lambda *a: self.events.append(a))
        shell.today_info = lambda: Shell.today_info(shell)
        self.cmd = Commands(shell)
        self.today = date.today()
        self.id = f"{dates.iso(self.today)}-giornata"

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def call(self, command: str, **args):
        res = self.cmd.dispatch(command, args)
        self.assertIn("ok", res, res)
        return res["ok"]

    def files(self) -> list[str]:
        return sorted(p.name for p in self.dir.rglob("*.md"))

    def test_aprire_la_nota_di_oggi_non_crea_il_file(self):
        self.assertEqual(self.call("today_info")["id"], self.id)
        note = self.call("read_note", id=self.id)
        self.assertEqual((note["body"], note["exists"], note["is_daily"], note["date"]),
                         ("", False, True, dates.iso(self.today)))
        self.assertEqual(note["tab_title"], f"Oggi · {dates.short_day(self.today)}")
        self.assertEqual(note["path"], f"{self.today:%Y/%m}/{self.id}.md")
        self.call("sidebar")
        self.assertEqual(self.files(), [])

    def test_sfogliare_i_giorni_non_crea_file(self):
        day = self.today + timedelta(days=1)
        n = self.call("daily_note", date=dates.iso(self.today), delta=1)
        self.assertEqual(n, {"id": f"{dates.iso(day)}-giornata", "title": dates.daily_title(day)})
        self.assertFalse(self.call("read_note", id=n["id"])["exists"])
        self.assertEqual(self.files(), [])

    def test_la_prima_scrittura_crea_la_nota(self):
        self.assertEqual(self.call("save_note", id=self.id, base="", body="ciao"), {"status": "saved", "created": True})
        text = next(self.dir.rglob("*.md")).read_text(encoding="utf-8")
        self.assertEqual(text, f"---\ntype: daily\ntitle: {dates.daily_file_title(self.today)}\n"
                               f"date: {dates.iso(self.today)}\n---\nciao")
        self.assertTrue(self.call("read_note", id=self.id)["exists"])
        self.assertEqual(self.call("save_note", id=self.id, base="ciao", body="ciao a tutti"), {"status": "saved"})

    def test_solo_spazi_non_creano_la_nota(self):
        self.assertEqual(self.call("save_note", id=self.id, base="", body=" \n"), {"status": "saved"})
        self.assertEqual(self.files(), [])
        # La pagina ora ha come base gli spazi: la parola che segue si salva senza conflitto.
        self.assertEqual(self.call("save_note", id=self.id, base=" \n", body=" \nciao")["status"], "saved")
        self.assertEqual(self.files(), [f"{self.id}.md"])

    def test_una_nota_sparita_rinasce_con_il_testo_aperto(self):
        self.call("save_note", id=self.id, base="", body="uno")
        next(self.dir.rglob("*.md")).unlink()
        self.assertTrue(self.call("save_note", id=self.id, base="uno", body="uno due")["created"])
        self.assertEqual(self.store.read(self.id).body, "uno due")

    def test_scritta_da_altri_mentre_era_aperta_vuota(self):
        self.store.append_to_daily("da Claude")
        res = self.call("save_note", id=self.id, base="", body="mio")
        self.assertEqual(res["status"], "conflict")
        self.assertIn("da Claude", res["disk"])

    def test_la_nota_spostata_in_un_altra_cartella_e_la_stessa(self):
        (self.dir / "diario").mkdir()
        (self.dir / "diario" / f"{self.id}.md").write_text("spostata\n", encoding="utf-8")
        self.store.refresh()
        self.assertEqual(self.call("read_note", id=self.id)["body"], "spostata\n")
        self.call("save_note", id=self.id, base="spostata\n", body="spostata e cambiata\n")
        self.assertEqual(self.files(), [f"{self.id}.md"])

    def test_i_collegamenti_verso_un_giorno_senza_nota(self):
        ref = self.store.create_note("Riunione", f"vedi [[{self.id}]]", "note")
        links = self.call("read_note", id=self.id)["links_in"]
        self.assertEqual([l["note_id"] for l in links], [ref.id])

    def test_i_contatori_non_nascondono_le_modifiche_esterne(self):
        # Se la barra laterale allineasse l'indice, la pagina non saprebbe più che la nota è cambiata.
        (self.dir / "esterna.md").write_text("- [ ] da fuori\n", encoding="utf-8")
        self.call("sidebar")
        self.call("read_note", id=self.id)
        self.assertEqual(self.store.refresh_changes(), ["esterna"])

    def test_un_immagine_incollata_nella_nota_ancora_vuota(self):
        rel = self.store.save_image(self.id, PNG)
        self.assertTrue((self.dir / f"{self.today:%Y/%m}" / rel).is_file())
        self.assertEqual(self.files(), [])

    def test_una_nota_qualsiasi_che_non_c_e_resta_un_errore(self):
        for note_id in ("assente", "2026-13-45-giornata", "x-2026-11-01-giornata"):
            self.assertIn("err", self.cmd.dispatch("read_note", {"id": note_id}))
            self.assertIn("err", self.cmd.dispatch("save_note", {"id": note_id, "base": "", "body": "x"}))


if __name__ == "__main__":
    unittest.main()
