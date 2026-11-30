# Sera | Voice to Excel

Sera is a voice-first tracker for small businesses. The prototype shows a tailor
describing an orders tracker in Telugu, reviewing the suggested columns, saving
a sample row, and downloading a real Excel workbook.

## Run with Docker

Run the following command from the repository root.

    docker compose up --build

Open http://localhost:8000. Docker needs no .env file or API key. On a phone, use the hosted demo at
https://sera-voice-to-excel-mobile.vercel.app/?demo=video.

## Try the prototype

1. For Wispr Flow input, focus the description box and use the Flow shortcut.
   You can also tap **Speak to build** where browser dictation is supported.
2. Tap **Try a Telugu example** to load and build the tailoring sample directly,
   or dictate and tap **Build tracker**.
3. Review the proposed workbook name, worksheet name and columns, then choose
   **Create Excel workbook**.
4. Tap **Try an example** to fill a sample order. Review, save and download Excel.

Browser dictation requires microphone permission and a supported browser.
Wispr Flow is an optional external dictation tool in the demo. This build uses
local tracker rules for the tailored Telugu prototype and named-column English
requests. Trackers are stored in the browser and exported as .xlsx.

The browser-ready prototype is checked in under mobile/demo-dist. To rebuild it,
run 'python mobile/build.py --demo' with Python 3.12 or later.
