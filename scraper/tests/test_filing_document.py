import unittest

from scraper.filing_document import (
    _clean_text,
    normalize_announcement_document,
)


class FilingDocumentTests(unittest.TestCase):
    def test_normalizes_pages_and_metadata(self):
        announcement = {
            "id": "20261030-1",
            "symbol": "bbca",
            "title": "Laporan Keuangan 9M 2026",
            "date": "2026-10-30",
            "category": "FINANCIAL",
            "body": "Ringkasan laporan",
            "attachment_url": "https://www.idx.co.id/a.pdf",
        }
        pages = [
            {"page": 1, "text": "Pendapatan konsolidasi naik."},
            {"page": 2, "text": "Laba bersih tumbuh."},
        ]
        result = normalize_announcement_document(announcement, pages)
        self.assertEqual(result["symbol"], "BBCA")
        self.assertEqual(result["page_count"], 2)
        self.assertEqual(result["title"], "Laporan Keuangan 9M 2026")
        self.assertEqual(result["source_url"], "https://www.idx.co.id/a.pdf")
        self.assertIn("Pendapatan konsolidasi", result["text"])
        self.assertIn("Laba bersih", result["text"])
        self.assertFalse(result["unparsed"])

    def test_marks_unparsed_without_text(self):
        result = normalize_announcement_document(
            {"id": "1", "symbol": "BBCA", "title": "Dokumen"},
            [],
        )
        self.assertTrue(result["unparsed"])
        self.assertEqual(result["text"], "")
        self.assertEqual(result["page_count"], 0)

    def test_cleans_nulls_and_excess_blank_lines(self):
        self.assertEqual(_clean_text("a \x00 b\r\n\r\n\r\nc"), "a   b\n\nc")


if __name__ == "__main__":
    unittest.main()
