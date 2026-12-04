# Web and AI demos

Working examples of the projects I deliver on Upwork: websites, web tools, automation, AI chatbots and agents,
Android apps, and AI images and video. Each folder is one demo, with its full source, exactly as it runs on the live site.

Live versions: **https://gerrieroodt.co.za/upwork/**

Every business in these demos is invented. No client work, client data or client branding appears here.
My workflow is AI-assisted and human-reviewed: I check every result myself before it is published or delivered.

| Demo | What it shows | Live | Source |
|---|---|---|---|
| Landing page | Three one-page designs, each with a working, validated enquiry form | [open](https://gerrieroodt.co.za/upwork/landing/) | [`landing/`](landing/) |
| Small business website | Two complete six-page sites (a bakery and a plumber), responsive, with structured data | [open](https://gerrieroodt.co.za/upwork/site/) | [`site/`](site/) |
| Website speed and mobile repair | A slow, broken page and its repaired version, with before and after measurements | [open](https://gerrieroodt.co.za/upwork/fix/) | [`fix/`](fix/) (`before/`, `after/`, `measurements.txt`) |
| Custom web tool | A booking and scheduling tool that runs in the browser | [open](https://gerrieroodt.co.za/upwork/tool/) | [`tool/`](tool/) |
| Automation and data clean-up | A polite crawler that reads a catalogue site, cleans the records and writes CSVs, a report and a log, then checks itself against planted truth | [open](https://gerrieroodt.co.za/upwork/automation/) | [`automation/`](automation/) (script: `catalogue_cleaner.txt`, output: `output/`) |
| AI chatbot on your own content | A site widget that answers only from the site's own pages, and says when it does not know | [open](https://gerrieroodt.co.za/upwork/chatbot/) | [`chatbot/`](chatbot/) |
| AI agent / MCP server | An MCP tool server for a small shop's order desk, driven by the official MCP Python SDK; every protocol message of a real run is recorded | [open](https://gerrieroodt.co.za/upwork/agent/) | [`agent/`](agent/) (server and tests: `agent/src/`) |
| AI product photos | Three invented brands, consistent product sets from one reference image each, with the rejected takes shown too | [open](https://gerrieroodt.co.za/upwork/images/) | [`images/`](images/) |
| AI promo video | Three short product clips with their prompts and settings | [open](https://gerrieroodt.co.za/upwork/video/) | [`video/`](video/) |
| AI presenter video | Two short clips of designed presenters (no real person, no cloned voice) reading a script to camera, with the models and checks used | [open](https://gerrieroodt.co.za/upwork/avatar/) | [`avatar/`](avatar/) |
| Android app from a web app | A web app that installs and starts offline, plus the native wrapper that builds the APK | [open](https://gerrieroodt.co.za/upwork/android/) | [`android/`](android/) (wrapper: `android/wrapper-src/`) |

## Running the code

- **Web pages:** plain HTML, CSS and JavaScript, no build step and no external scripts. Serve the folder with any static
  server, for example `python3 -m http.server`, and open `http://localhost:8000/`.
- **MCP server** (`agent/src/`): Python 3.10+. `order_desk_server.py` is the server, `test_order_desk.py` its tests
  (`pytest`), `sdk_client.py` drives it through the official `mcp` package, and `wiretap.py` records every message both ways.
- **Crawler** (`automation/catalogue_cleaner.txt`): Python 3.8+, standard library only. It is saved as `.txt` so the
  live site serves it as text. Run it against the bundled test site:
  `python3 -m http.server 8000 -d automation/source-site` and then
  `python3 automation/catalogue_cleaner.txt --start http://127.0.0.1:8000/ --out /tmp/out/`.
- **Android wrapper** (`android/wrapper-src/`): Gradle project, Java 17, Android SDK 35. `gradle assembleDebug`.

## Licence

The code and media in this repository are shown as a portfolio. All rights reserved. Ask me through Upwork if you
want to reuse any of it.
