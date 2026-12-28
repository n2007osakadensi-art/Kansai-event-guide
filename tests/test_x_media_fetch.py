import unittest

from tools.x_media_fetch import FetchError, extract_post_id


class ExtractPostIdTests(unittest.TestCase):
    def test_x_url_with_query(self):
        self.assertEqual(
            extract_post_id("https://x.com/yodobashi_umed/status/2137490775672037458?s=20"),
            "2137490775672037458",
        )

    def test_twitter_url(self):
        self.assertEqual(
            extract_post_id("https://twitter.com/example/status/1234567890"),
            "1234567890",
        )

    def test_rejects_non_post_url(self):
        with self.assertRaises(FetchError):
            extract_post_id("https://x.com/yodobashi_umed")


if __name__ == "__main__":
    unittest.main()
