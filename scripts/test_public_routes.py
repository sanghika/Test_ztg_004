"""Public route checks against the production build.

Start the production build locally with the settings in README.md.
With Python Playwright and Chromium installed, run python scripts/test_public_routes.py.
Set CHROMIUM_PATH to use a system Chromium. Set ZTG_TEST_ORIGIN for a custom port.
"""

import json
import os
import unittest
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright


ORIGIN = os.getenv("ZTG_TEST_ORIGIN", "http://localhost:3000")


class PublicRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.addClassCleanup(cls.playwright.stop)
        cls.browser = cls.playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def test_not_found_works_without_javascript_and_aliases_redirect(self):
        context = self.browser.new_context(java_script_enabled=False)
        self.addCleanup(context.close)
        page = context.new_page()
        response = page.goto(f"{ORIGIN}/missing-page")
        self.assertEqual(404, response.status)
        expect(page.get_by_role("heading", name="Page not found")).to_be_visible()
        expect(page.get_by_role("link", name="Go to homepage")).to_have_attribute("href", "/")
        expect(page.locator('meta[name="robots"]')).to_have_attribute("content", "noindex, follow")
        for path, expected in [
            ("/index.html", "/"),
            ("/delete-multiple-files-on-github/index.html?from=old", "/bulk-delete-github-files?from=old"),
            ("/delete-multiple-files-on-github", "/bulk-delete-github-files"),
            ("/FAQ/index.html?from=legacy", "/faq?from=legacy"),
            ("/FAQ", "/faq"),
            ("/faq/?utm_source=test&via=%2F", "/faq?utm_source=test&via=%2F"),
            ("/f%61q", "/faq"),
        ]:
            response = context.request.get(ORIGIN + path, max_redirects=0)
            self.assertEqual(308, response.status, path)
            self.assertEqual(expected, response.headers["location"])
        canonical = context.request.get(f"{ORIGIN}/faq?utm_source=test", max_redirects=0)
        self.assertEqual(200, canonical.status)
        alias_head = context.request.head(f"{ORIGIN}/FAQ/", max_redirects=0)
        self.assertEqual(308, alias_head.status)
        self.assertEqual("/faq", alias_head.headers["location"])
        asset = context.request.get(f"{ORIGIN}/assets/missing.js")
        self.assertEqual(404, asset.status)
        self.assertIn("text/plain", asset.headers["content-type"])

    def test_sitemap_guides_work_without_javascript(self):
        context = self.browser.new_context(java_script_enabled=False)
        self.addCleanup(context.close)
        page = context.new_page()
        origin = "https://ziptogit.in"
        robots = context.request.get(ORIGIN + "/robots.txt")
        self.assertIn("Sitemap: " + origin + "/sitemap.xml", robots.text())
        sitemap = ElementTree.fromstring(context.request.get(ORIGIN + "/sitemap.xml").body())
        urls = [element.text for element in sitemap.findall("{*}url/{*}loc")]
        guides = ["/upload-zip-to-github", "/upload-to-github-from-phone",
                  "/google-ai-studio-to-github", "/bulk-delete-github-files"]
        for path in guides:
            self.assertIn(origin + path, urls)
        for excluded in ["/404", "/delete-multiple-files-on-github"]:
            self.assertNotIn(origin + excluded, urls)
        self.assertEqual(len(urls), len(set(urls)))
        titles, descriptions = set(), set()
        for url in urls:
            with self.subTest(url=url):
                path = url.removeprefix(origin)
                response = page.goto(ORIGIN + path)
                self.assertEqual(200, response.status)
                self.assertEqual(1, page.locator("main h1").count())
                self.assertEqual(url, page.locator('link[rel="canonical"]').get_attribute("href"))
                self.assertEqual(url, page.locator('meta[property="og:url"]').get_attribute("content"))
                titles.add(page.title())
                descriptions.add(page.locator('meta[name="description"]').get_attribute("content"))
                if path not in guides + ["/", "/faq"]:
                    continue
                nodes = json.loads(page.locator('#page-schema').text_content())["@graph"]
                by_type = {node["@type"]: node for node in nodes}
                self.assertIn("SoftwareApplication", by_type)
                text = " ".join(page.locator("main").text_content().split())
                for question in by_type["FAQPage"]["mainEntity"]:
                    self.assertIn(question["name"], text)
                    self.assertIn(question["acceptedAnswer"]["text"], text)
                if path != "/faq":
                    for step in by_type["HowTo"]["step"]:
                        self.assertIn(step["text"], text)
                if path == "/":
                    for guide in guides:
                        self.assertGreater(page.locator(f'main a[href="{guide}"]').count(), 0)
        self.assertEqual(len(urls), len(titles))
        self.assertEqual(len(urls), len(descriptions))

    def test_agent_discovery_uses_public_canonical_guides(self):
        context = self.browser.new_context(java_script_enabled=False)
        self.addCleanup(context.close)
        robots = context.request.get(ORIGIN + "/robots.txt").text()
        self.assertIn("User-agent: OAI-SearchBot", robots)
        self.assertEqual(2, robots.count("Disallow: /api/"))
        llms = context.request.get(ORIGIN + "/llms.txt")
        self.assertEqual(200, llms.status)
        self.assertTrue(llms.text().startswith("# ZiptoGit\n\n> "))
        for path in ["/", "/upload-zip-to-github", "/upload-to-github-from-phone",
                     "/google-ai-studio-to-github", "/bulk-delete-github-files"]:
            with self.subTest(path=path):
                if path != "/":
                    self.assertIn("https://ziptogit.in" + path + ")", llms.text())
                html = context.request.get(ORIGIN + path)
                markdown = context.request.get(ORIGIN + ("/index" if path == "/" else path) + ".md")
                self.assertEqual(200, markdown.status)
                self.assertIn("text/markdown", markdown.headers["content-type"])
                self.assertIn("https://ziptogit.in" + path + ")", markdown.text())
                self.assertEqual(html.headers["content-security-policy"], markdown.headers["content-security-policy"])
                self.assertEqual(html.headers["strict-transport-security"], markdown.headers["strict-transport-security"])
                self.assertEqual("DENY", markdown.headers["x-frame-options"])

    def test_metadata_scroll_and_focus_follow_navigation(self):
        page = self.browser.new_page(viewport={"width": 1280, "height": 550})
        self.addCleanup(page.close)
        page.goto(f"{ORIGIN}/")
        expect(page.get_by_role("button", name="Connect GitHub")).to_be_visible()
        footer = page.get_by_role("navigation", name="Footer")
        faq = footer.get_by_role("link", name="FAQ")
        faq.scroll_into_view_if_needed()
        page.wait_for_function("() => scrollY > 0")
        previous_scroll = page.evaluate("scrollY")
        schema = page.locator('head script[type="application/ld+json"]')
        expect(schema).to_have_count(1)
        self.assertIn("WebSite", [node["@type"] for node in json.loads(schema.text_content())["@graph"]])
        faq.click()
        expect(page).to_have_title("GitHub ZIP Upload Limits and Permissions | ZiptoGit")
        faq_nodes = json.loads(schema.text_content())["@graph"]
        self.assertIn("https://ziptogit.in/faq#page", [node["@id"] for node in faq_nodes])
        expect(page.get_by_role("heading", level=1)).to_be_focused()
        self.assertEqual(0, page.evaluate("scrollY"))
        expect(page.locator('link[rel="canonical"]')).to_have_attribute("href", "https://ziptogit.in/faq")
        expect(page.locator('meta[property="og:title"]')).to_have_attribute("content", "GitHub ZIP Upload Limits and Permissions | ZiptoGit")
        expect(page.locator('meta[name="twitter:description"]')).to_have_attribute("content",
            "Find out what you can upload to GitHub with ZiptoGit, how much it costs, and which permissions it requests for public and private repositories.")
        page.go_back()
        expect(page).to_have_title("Upload extracted ZIP files to GitHub | ZiptoGit")
        expect(schema).to_have_count(1)
        self.assertEqual(previous_scroll, page.evaluate("scrollY"))

    def test_slow_initial_uploader_keeps_prerendered_home_visible(self):
        page = self.browser.new_page(viewport={"width": 390, "height": 844}, color_scheme="light")
        self.addCleanup(page.close)
        pending = []
        pattern = "**/assets/ZipUploader-*.js"
        page.route(pattern, lambda route: pending.append(route))
        page.goto(f"{ORIGIN}/", wait_until="commit")
        heading = page.get_by_role("heading", level=1)
        expect(heading).to_be_visible()
        page.wait_for_function("() => document.querySelector('#root[data-prerendered] h1')")
        expect(page.get_by_text("Loading uploader…", exact=True)).to_have_count(0)
        self.assertTrue(pending)
        with page.expect_response(pattern):
            pending[0].continue_()
        expect(heading).to_be_visible()
        page.get_by_role("button", name="Dark mode", pressed=False).click()
        expect(page.locator("html")).to_have_class("dark")

    def test_uploader_loads_only_when_navigating_to_home(self):
        page = self.browser.new_page()
        self.addCleanup(page.close)
        page_errors = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.goto(f"{ORIGIN}/faq")
        self.assertFalse(page.evaluate(
            "performance.getEntriesByType('resource').some(entry => entry.name.includes('/ZipUploader-'))"
        ))
        page.evaluate("window.startedOnFaq = true")
        pending = []
        pattern = "**/assets/ZipUploader-*.js"
        page.route(pattern, lambda route: pending.append(route))
        page.get_by_role("link", name="ZiptoGit", exact=True).click()
        expect(page.get_by_role("status")).to_have_text("Loading uploader…")
        expect(page.get_by_role("heading", name="Frequently asked questions")).to_have_count(0)
        with page.expect_response(pattern):
            pending[0].continue_()
        page.unroute(pattern)
        heading = page.get_by_role("heading", name="Upload a ZIP file to GitHub")
        expect(heading).to_be_focused()
        expect(page.get_by_role("button", name="Connect GitHub")).to_be_visible()
        self.assertTrue(page.evaluate("window.startedOnFaq"))

        page.reload()
        self.assertEqual(1, page.locator('link[rel="modulepreload"][href*="/ZipUploader-"]').count())
        expect(heading).to_be_visible()
        expect(page.get_by_role("button", name="Dark mode")).to_be_visible()
        self.assertEqual([], page_errors)

    def test_production_content_policy_allows_startup_and_blocks_framing(self):
        page = self.browser.new_page(color_scheme="dark", viewport={"width": 1280, "height": 800})
        self.addCleanup(page.close)
        page.add_init_script("""
            window.policyViolations = [];
            document.addEventListener('securitypolicyviolation', event => {
              window.policyViolations.push(event.effectiveDirective);
            });
        """)
        response = page.goto(f"{ORIGIN}/")
        self.assertEqual("DENY", response.headers["x-frame-options"])
        self.assertEqual("strict-origin-when-cross-origin", response.headers["referrer-policy"])
        self.assertEqual("camera=(), geolocation=(), microphone=()", response.headers["permissions-policy"])
        policy = response.headers["content-security-policy"]
        self.assertIn("frame-ancestors 'none'", policy)
        scripts = next(rule for rule in policy.split("; ") if rule.startswith("script-src "))
        self.assertEqual(2, scripts.count("'sha256-"))
        self.assertNotIn("'unsafe-inline'", scripts)
        expect(page.locator("html")).to_have_class("dark")
        page.get_by_role("button", name="Dark mode", pressed=True).click()
        expect(page.locator("html")).to_have_class("")
        self.assertEqual([], page.evaluate("window.policyViolations"))

    def test_contact_uses_the_support_address(self):
        page = self.browser.new_page(java_script_enabled=False)
        self.addCleanup(page.close)
        page.goto(f"{ORIGIN}/contact")
        expect(page.get_by_role("link", name="support@ziptogit.in")).to_have_attribute(
            "href", "mailto:support@ziptogit.in"
        )

    def test_failed_uploader_download_can_be_recovered_by_reloading(self):
        page = self.browser.new_page()
        self.addCleanup(page.close)
        chunk = "**/assets/ZipUploader-*.js"
        page.route(chunk, lambda route: route.abort())
        page.goto(f"{ORIGIN}/faq")
        page.get_by_role("link", name="ZiptoGit", exact=True).click()
        expect(page.get_by_role("heading", name="Couldn’t load the uploader")).to_be_visible()
        expect(page.get_by_role("navigation", name="Footer")).to_be_visible()

        page.unroute(chunk)
        with page.expect_navigation():
            page.get_by_role("button", name="Reload page").click()
        expect(page.get_by_role("heading", name="Upload a ZIP file to GitHub")).to_be_visible()
        page.get_by_role("button", name="Dark mode", pressed=False).click()
        expect(page.locator("html")).to_have_class("dark")

    def test_mobile_escape_returns_focus_to_menu_button(self):
        page = self.browser.new_page(viewport={"width": 390, "height": 844})
        self.addCleanup(page.close)
        page.goto(f"{ORIGIN}/")
        menu = page.get_by_role("button", name="Open menu")
        menu.click()
        page.get_by_role("navigation", name="Site menu").get_by_role("link").first.focus()
        page.keyboard.press("Escape")
        expect(menu).to_be_focused()
        expect(menu).to_have_attribute("aria-expanded", "false")


if __name__ == "__main__":
    unittest.main()
