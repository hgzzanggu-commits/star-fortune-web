# STAR FORTUNE — 별빛 관상 연구소

화려한 게임형 UI로 만든 정적 웹 운세 체험 앱입니다. GitHub 저장소에 파일을 그대로 올린 뒤 Vercel 또는 Netlify에서 배포할 수 있습니다.

## Files

- `index.html` — app page
- `styles.css` — responsive game-style design
- `app.js` — camera, face landmark overlay, analysis animation, result rendering, card export
- `fortune_dataset.json` — supplied public fortune dataset
- `fortune_example.mjs` — supplied random fortune generator
- `vercel.json` — Vercel static hosting settings
- `netlify.toml` — Netlify static hosting settings and camera permission policy
- `start_local.bat` — Windows one-click local preview server

## Run locally

Camera access requires HTTPS or localhost. Do not open `index.html` directly with `file://`.

### Python

```bash
python -m http.server 8000
```

Open `http://localhost:8000`.

### Windows one-click start

Double-click `start_local.bat`. It starts a local server and opens `http://localhost:8000`. Keep the command window open while testing.

### VS Code Live Server

Open this folder in VS Code, install/use Live Server, and select **Open with Live Server** on `index.html`.

## Deploy to Vercel

1. Create a GitHub repository.
2. Upload the files and folders in this project to the repository root. Keep `fortune_dataset.json` and `fortune_example.mjs` beside `index.html`.
3. In Vercel, choose **Add New → Project**, import the GitHub repository, and select the **Other** framework preset if asked.
4. Leave the build command empty and set the output directory to `.` if Vercel asks for one.
5. Deploy. The app is served as a static site; no environment variables are required.

## Deploy to Netlify

1. Push this same project folder to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and select the repository.
3. Set the build command to empty and the publish directory to `.`.
4. Deploy. `netlify.toml` already contains the publish directory and camera permission policy.

You can also deploy by dragging the project folder into Netlify Drop, but connecting GitHub is recommended for automatic updates.

## Camera and privacy

- Camera access works on HTTPS deployment URLs and on `localhost` during development.
- The browser uses MediaPipe Face Landmarker to draw real-time face landmarks.
- Camera frames are processed in the browser. This project does not upload, save, or send face photos to an app server.
- MediaPipe's JavaScript/WASM package and model are loaded from their public CDN/Google-hosted model URL. The camera frames are not included in those model downloads.
- The webcam stream is stopped after the fortune result is created, and it is also stopped when the page is closed.
- If camera permission is denied or no camera is available, use **카메라 없이도 OK!** to generate random fortune results.

## Fortune rules

The supplied dataset and `createFortune()` function are used without using face landmarks as prediction input. Five scores (60–100) and the matching score-band messages are randomly selected. Lucky color, number, item, and character are also randomly selected. This is entertainment only, not a real physiognomy reading or scientific prediction.

## Test checklist

- [ ] Dataset loads and the first screen is displayed.
- [ ] Camera permission can be granted and the live preview starts.
- [ ] Face landmarks are drawn while a face is visible.
- [ ] The fortune button remains disabled when a face is not detected.
- [ ] The analysis animation completes and all five fortune cards appear.
- [ ] Camera-only-independent random demo works without camera permission.
- [ ] Retry clears the old result and returns to the start screen.
- [ ] Result card downloads as `star-fortune-result.png`.
- [ ] Mobile layout works in portrait orientation.
- [ ] Camera permission denied and missing camera cases show helpful messages.

## Notes

This is a no-build static app. It does not require Node.js, a backend, a database, a login system, or a paid API. The MediaPipe package and face model are loaded from external public endpoints, so an internet connection is needed for face scanning. The no-camera random fortune mode still uses the local JSON dataset.
