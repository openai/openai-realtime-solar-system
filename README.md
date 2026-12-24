# Realtime Solar System Demo

[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![NextJS](https://img.shields.io/badge/Built_with-NextJS-blue)
![OpenAI API](https://img.shields.io/badge/Powered_by-OpenAI_API-orange)

Explore a 3D [Spline](https://spline.design/) solar system by voice. The demo uses [GPT-Realtime-2.1](https://developers.openai.com/api/docs/models/gpt-realtime-2.1/) with the `marin` voice and low reasoning effort. [Function calling](https://developers.openai.com/api/docs/guides/realtime-conversations/) moves the camera, shows moons, draws charts, and looks up the ISS.

The browser sends a [WebRTC offer](https://developers.openai.com/api/docs/guides/voice-webrtc?api=realtime) to `POST /api/session`. The server uses the [OpenAI Node SDK](https://github.com/openai/openai-node) to create the call with the model, voice, instructions, and tools. Only the SDP answer goes back to the browser. Audio and events then flow directly between the browser and OpenAI.

![screenshot](./public/screenshot.jpg)

## How to use

### Running the application

Use [Node.js](https://nodejs.org/) 22 or newer with npm. The project defaults to Node.js 26. If you use nvm, run `nvm install` in the cloned directory to select the version in `.nvmrc`.

1. **Clone the repository**

   ```bash
   git clone https://github.com/openai/openai-realtime-solar-system.git
   cd openai-realtime-solar-system
   ```

2. **Set your API key**

   Get an API key using the [OpenAI quickstart](https://developers.openai.com/api/docs/quickstart/). Set `OPENAI_API_KEY` in the server environment or copy the example and fill in the key in `.env.local`.

   ```bash
   cp .env.example .env.local
   ```

   Keep the key private. Never prefix it with `NEXT_PUBLIC_`.

3. **Install dependencies and run the app**

   ```bash
   npm ci
   npm run dev
   ```

   The app will be available at [http://localhost:3000](http://localhost:3000).

The first visit downloads a large Spline scene. Microphone access requires localhost or HTTPS.

**Before deploying publicly**, add authentication and rate limits to `POST /api/session`. The demo has no sign-in. Anyone who can reach this endpoint can start billable sessions.

### Starting a session

Click the Wi-Fi icon and grant microphone access. The microphone turns green as soon as local capture starts. You can mute while the Wi-Fi icon is still spinning. When Wi-Fi turns green, the call is ready and your mute choice stays in effect. Click the Wi-Fi icon again to cancel or disconnect.

With the scene focused, press M for orbit view or Enter to return. Both keep an open chart visible. Space resets the scene and closes the chart. Use Tab to focus a button and Space or Enter to activate it with the keyboard.

## Development checks

Use TypeScript and ES modules for application code, tests, and scripts. Keep the Tailwind plugin in `postcss.config.json` so both Turbopack and Webpack can load it.

[GitHub Actions](.github/workflows/ci.yml) runs these checks on Node.js 22, 24, and 26 for pull requests and pushes to `main`. After `npm ci`, run all four checks with `npm run check` or run them individually. The tests mock external requests, so all checks work without an OpenAI API key.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run lint` checks formatting, lint rules, and import order with Biome. Use `npm run format` to apply formatting or `npm run lint -- --write` to apply all safe fixes.

The Node.js 26 job also runs Chromium tests against the production build. Both suites use local WebRTC peers and a synthetic microphone. `test:browser` checks controls and download failures offline. `test:scene` downloads the hosted Spline scene (about 34 MB) and checks the rendered views of Jupiter’s moons in landscape and portrait, then a close-up of Europa. To run both after `npm run build`, use the following commands.

```bash
npx playwright install --with-deps --only-shell chromium
npm run test:browser
npm run test:scene
```

## Demo flow

**Make sure there is no background noise or echo when you talk to the model, as this may cause interruptions.**

The demo is configured with instructions prompting the model to answer any question about the solar system. Additionally, the model has access to multiple tools that map to actions in the app or animations in the spline scene.

### Configured interactions

🪐 Asking about a **specific planet** or clicking it in the scene moves the camera to that object. The demo can focus on the Sun, all eight planets, and Pluto. The app positions the camera directly for Venus and Uranus. The hosted scene still logs two `Missing property` messages because it lacks those camera states.

🌕 Try “Zoom in on Jupiter’s **moons**” to see Io, Europa, Ganymede, and Callisto together. Then say “Zoom in on Europa” for a close-up. Asking for Pluto’s moons frames Pluto and reveals its five moons.

📊 Asking about **data** can display a bar or pie chart. If the chart fails to load, the panel lists the values. Use the close button, D, or Escape to dismiss the chart.

🛰️ Ask where the **ISS** is to see the station animation and hear its coordinates. The server requests the position from [Where the ISS at?](https://wheretheiss.at/w/developer) over HTTPS and validates the station ID and coordinates. The provider allows about one request per second.

👋 Saying something like "thank you, I'm good" or anything to **close the conversation** will reset the camera to the initial position. This animation can also be triggered by hitting the space bar.

🌌 Asking about the planets' **orbits** will result in a camera change to see the solar system from above. This animation can also be triggered by hitting the M key to change to orbit view, and pressing the Enter key to change back to main view.

For more details about tools used by the model, see the `lib/config.ts` file.

### Example flow

Here is an example flow that showcases the different interactions:

1. Say something like "I'm curious about Earth" to focus on Earth
2. Ask for the distribution of land vs water - a pie chart should appear, if not prompt the model to show it to you
3. Say something like "I have a question about Mars now" to focus on Mars
4. Ask for the highest volcano and how it compares to Mount Everest - a bar chart should appear, if not prompt the model to show it to you
5. Say something like "thank you, I'm good" to reset the camera
6. Ask where the ISS is - the model should reply with the position and the ISS should appear in the scene
7. Say that you'd like to see Pluto now to focus on Pluto
8. Ask about its moons - 5 moons will pop up
9. (optional): Do the same with Jupiter and ask about Galilean moons - 4 moons will pop up
10. Ask something related to the position of the planets in the solar system, for example "how are the planets positioned in their orbits" - The view will change to a high level view with orbits

## Customization

- Change the [model, voice, instructions and tools](lib/config.ts) or adjust [reasoning effort](https://developers.openai.com/api/docs/guides/realtime-models-prompting/) in [the session route](app/api/session/route.ts).
- For a different [Spline scene](https://docs.spline.design/doc), edit the scene URL in [components/scene.tsx](components/scene.tsx). Configure `mouseDown` triggers for its objects and update the supported names in [lib/constants.ts](lib/constants.ts).
- When adding tools, update [the argument validation and tool results](lib/realtime-tools.ts) and [camera controls](lib/scene-camera.ts) together. The framing distances and camera switch events are specific to this Spline scene.

## License

This project is licensed under the MIT License. See the LICENSE file for details.
