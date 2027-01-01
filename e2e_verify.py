import subprocess
import time
import os
from playwright.sync_api import sync_playwright

os.makedirs("test-artifacts", exist_ok=True)

server = subprocess.Popen(
    ["npx", "vite", "preview", "--port", "4173", "--host", "127.0.0.1", "--bypass-lock"],
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
)
time.sleep(2.5)

errors = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=["--no-sandbox", "--disable-gpu-sandbox", "--use-gl=angle", "--use-angle=swiftshader"],
        )
        context = browser.new_context(viewport={"width": 412, "height": 915})
        page = context.new_page()
        page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
        page.on("console", lambda msg: errors.append(f"CONSOLE_ERR: {msg.text}") if msg.type == "error" else None)

        # 1. Home Screen with 3-Zone Header & Middle Video Preview (Mobile & Desktop)
        page.goto("http://127.0.0.1:4173/", wait_until="networkidle")
        page.wait_for_selector("header[aria-label='Studio Header']")
        page.wait_for_selector("section[aria-label='Middle Whiteboard Video Preview and Creator']")

        # Generate Rohan School Cycling Story right inside Middle Builder & capture mid-draw
        page.select_option("select[aria-label='Drawing Hand']", "right-marker-hand")
        page.click("button:has-text('रोहन स्कूल कहानी (Story)')")
        page.click("button:has-text('Generate Video from Script')")
        page.wait_for_selector("text=Video ready in preview:", timeout=10000)
        page.locator("section[aria-label='Middle Whiteboard Video Preview and Creator']").scroll_into_view_if_needed()
        time.sleep(2.2)
        page.screenshot(path="test-artifacts/up_01_story_preview.png")

        # Switch to Voiceover से Video tab and generate synced whiteboard video
        page.click("button:has-text('Voiceover से Video')")
        page.fill("textarea[aria-label='Voiceover Transcript or Topics']", "लैपटॉप और एआई तकनीक से छात्र तेजी से सीखते हैं।\nसफलता के लिए समय प्रबंधन जरूरी है।")
        page.click("button:has-text('Generate Video from Voiceover')")
        page.wait_for_selector("text=voiceover-synced scenes in preview", timeout=10000)
        page.screenshot(path="test-artifacts/up_01_home.png")

        # Desktop screenshot showing 3-zone header + Right Dropdown + Middle Video Preview
        page.set_viewport_size({"width": 1280, "height": 800})
        page.click("button[aria-label='Studio Workflow Dropdown']")
        page.wait_for_selector("div[aria-label='Studio Workflow Options']")
        page.screenshot(path="test-artifacts/up_01_home_desktop_menu.png")

        # Verify Right Dropdown Option 1: Script Studio shows ONLY Script Studio (no mobile bottom nav)
        page.click("button[role='menuitem']:has-text('1. Script Studio')")
        page.wait_for_selector("text=Script-to-Storyboard & Scene Studio")
        assert page.locator("nav[aria-label='Mobile Bottom Navigation']").count() == 0, "Script Studio should hide bottom nav!"

        # Test Stage A -> Stage B mandatory pipeline with 5-sentence Rohan story
        page.click("button:has-text('A. Script Only')")
        page.click("button:has-text('Rohan Morning → Classroom (5 Scenes)')")
        page.click("button:has-text('Stage A: Analyze & Build Draft Storyboard')")
        page.wait_for_selector("text=Project Character Continuity Registry (1)")
        page.wait_for_selector("text=Stage A Visual Storyboard Draft (5 Lines")
        page.screenshot(path="test-artifacts/up_01b_stage_a_draft.png")
        page.click("button:has-text('Stage B: Generate 5 Whiteboard Scenes')")
        page.wait_for_selector("text=Stage B complete: 5 synchronized scenes", timeout=10000)
        page.screenshot(path="test-artifacts/up_01b_script_only.png")

        # Test Center Header Analysis Modal & Generate Modal
        page.click("button[aria-label='Script and Project Analysis']")
        page.wait_for_selector("dialog[aria-label='Script and Project Analysis']")
        page.click("button[aria-label='Close Analysis']")

        page.click("button[aria-label='Generate Whiteboard Video']")
        page.wait_for_selector("dialog[aria-label='Generate Whiteboard Video']")
        page.click("button[aria-label='Close Generate Modal']")

        # Test Left Side Export & All Options Dropdown
        page.click("button[aria-label='Export and All Options Menu']")
        page.wait_for_selector("div[aria-label='Export and Studio Options']")
        page.screenshot(path="test-artifacts/up_01c_left_dropdown.png")
        page.click("button[aria-label='Export and All Options Menu']")

        # Open Right Dropdown Option 2: Whiteboard Canvas (NLE Mobile + Desktop)
        page.set_viewport_size({"width": 412, "height": 915})
        page.click("button[aria-label='Studio Workflow Dropdown']")
        page.click("button[role='menuitem']:has-text('2. Whiteboard Canvas')")
        page.wait_for_selector("header[aria-label='Studio Top Navigation']")
        page.wait_for_selector("section[aria-label='Video Preview Stage']")
        page.wait_for_selector("section[aria-label='Multi-Track Timeline']")
        page.wait_for_selector("nav[aria-label='Bottom Editing Toolbar']")

        page.click("div[aria-label='Aspect Ratio Switcher'] >> button:has-text('9:16')")
        time.sleep(0.3)
        page.screenshot(path="test-artifacts/up_02_916_portrait.png")
        page.click("div[aria-label='Aspect Ratio Switcher'] >> button:has-text('16:9')")
        page.click("nav[aria-label='Bottom Editing Toolbar'] >> button:has-text('Text')")
        page.click("button:has-text('Add Text')")
        page.wait_for_selector("aside[aria-label='Contextual Editing Inspector']")
        time.sleep(0.4)
        page.screenshot(path="test-artifacts/up_02_nle_mobile.png")
        page.click("button[aria-label='Close Contextual Panel']")

        # Verify Captions tab -> Edit opens Free-Hand Caption Studio
        page.click("nav[aria-label='Bottom Editing Toolbar'] >> button:has-text('Captions')")
        page.locator("button[title='Edit Caption']").first.click()
        page.wait_for_selector("textarea[aria-label='Caption Text']")
        page.fill("textarea[aria-label='Caption Text']", "कस्टम कैप्शन एडिट टेस्ट!")
        time.sleep(0.3)
        page.screenshot(path="test-artifacts/up_02_caption_edit.png")
        page.click("button[aria-label='Close Contextual Panel']")

        # Verify 1-tap + Caption quick-add on Preview Stage opens Free-Hand Caption Studio
        page.click("button[aria-label='Quick Add Caption']")
        page.wait_for_selector("textarea[aria-label='Caption Text']")
        page.click("button[aria-label='Close Contextual Panel']")

        # Verify Preview-Only playback mode hides bottom toolbar & inspector leaving Preview + Timeline
        page.click("button[aria-label='Play Playback']")
        time.sleep(0.4)
        assert page.locator("nav[aria-label='Bottom Editing Toolbar']").count() == 0, "Bottom toolbar should hide during playback!"
        page.screenshot(path="test-artifacts/up_02_preview_only.png")
        page.click("button[aria-label='Pause Playback']")
        page.wait_for_selector("nav[aria-label='Bottom Editing Toolbar']")

        page.set_viewport_size({"width": 1280, "height": 800})
        time.sleep(0.3)
        page.screenshot(path="test-artifacts/up_02_nle_desktop.png")
        page.set_viewport_size({"width": 412, "height": 915})

        # Open Right Dropdown Option 4: Assets & Download
        page.click("button[aria-label='Studio Workflow Dropdown']")
        page.click("button[role='menuitem']:has-text('4. Assets & Download')")
        page.wait_for_selector("text=Asset Intelligence, Downloads & Batch Import")
        page.locator("button[title='Favorite Asset']").first.click()
        page.click("button:has-text('★ Favorites')")
        page.locator("button[title='Preview Asset']").first.click()
        page.wait_for_selector("dialog")
        page.click("button[aria-label='Close Preview']")
        page.screenshot(path="test-artifacts/up_03_assets_favorites.png")

        # Open Right Dropdown Option 3: Voice Studio
        page.click("button[aria-label='Studio Workflow Dropdown']")
        page.click("button[role='menuitem']:has-text('3. Voice Studio')")
        page.wait_for_selector("text=Free Voice & Audio Studio")
        page.click("text=Generate Voice Track")

        # Left Dropdown -> Timeline Editor
        page.click("button[aria-label='Export and All Options Menu']")
        page.click("button[role='menuitem']:has-text('Timeline Editor')")
        page.wait_for_selector("text=Markers:")
        page.click("button:has-text('Add Marker')")
        page.click("button[aria-label='Next Frame']")
        page.screenshot(path="test-artifacts/up_04_timeline_pro.png")

        # Right Dropdown Option 5: Export & QC -> Real MP4
        page.click("button[aria-label='Studio Workflow Dropdown']")
        page.click("button[role='menuitem']:has-text('5. Export & QC')")
        page.wait_for_selector("text=Video Export, Compression & QC")
        page.click("button:has-text('Run Pre-Flight QC')")
        page.wait_for_selector("text=Pre-Flight Quality Control")
        page.select_option("#exp-res", "720p")
        page.select_option("#exp-fps", "24")
        page.click("button:has-text('Export MP4 Now')")
        page.wait_for_selector("text=Ready to Download", timeout=90000)
        dl_href = page.get_attribute("a[download$='.mp4']", "href")
        assert dl_href and dl_href.startswith("blob:"), f"Expected blob URL, got {dl_href}"
        page.screenshot(path="test-artifacts/up_05_export_qc.png")

        # Verify New Project starts completely fresh with 0 carried-over elements or script text
        page.click("button[aria-label='Export and All Options Menu']")
        page.click("button[role='menuitem']:has-text('New Project')")
        page.wait_for_selector("h1:has-text('Create New Project')")
        page.fill("#proj-title", "Clean Isolated Project")
        page.click("button:has-text('Create & Open Canvas')")
        page.wait_for_selector("header[aria-label='Studio Top Navigation']")
        page.click("button[aria-label='Studio Workflow Dropdown']")
        page.click("button[role='menuitem']:has-text('1. Script Studio')")
        page.wait_for_selector("textarea[aria-label='Video Narration Script']")
        script_val = page.input_value("textarea[aria-label='Video Narration Script']")
        assert script_val == "", f"New Project leaked old script text: {script_val!r}"
        assert page.locator("text=Stage A Visual Storyboard Draft").count() == 0, "New Project leaked Stage A draft!"
        assert page.locator("text=Project Character Continuity Registry").count() == 0, "New Project leaked character registry!"

        browser.close()
finally:
    server.terminate()

print("E2E_ERRORS:", len(errors))
for e in errors:
    print(e)
if errors:
    raise SystemExit(1)
