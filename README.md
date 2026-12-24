# Realtime Solar System Demo

[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![NextJS](https://img.shields.io/badge/Built_with-NextJS-blue)
![OpenAI API](https://img.shields.io/badge/Powered_by-OpenAI_API-orange)

This demo showcases how to use the [OpenAI Realtime API](https://platform.openai.com/docs/guides/realtime) to interact through voice with a 3D scene (built with [Spline](https://spline.design/)), in this case a scene representing the solar system.

It is implemented using the [Realtime + WebRTC integration](https://developers.openai.com/api/docs/guides/realtime-webrtc/) and uses [function calling](https://developers.openai.com/api/docs/guides/realtime-conversations/) to trigger actions in the app.

The demo uses [GPT-Realtime-2.1](https://developers.openai.com/api/docs/models/gpt-realtime-2.1/) with the `marin` voice and low reasoning effort to keep spoken responses quick.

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

   Follow the [OpenAI quickstart](https://platform.openai.com/docs/quickstart) to get an API key. Set `OPENAI_API_KEY` in your environment or add it to `.env.local` in the project root.

   ```dotenv
   OPENAI_API_KEY=<your_api_key>
   ```

3. **Install dependencies and run the app**

   ```bash
   npm ci
   npm run dev
   ```

   The app will be available at [http://localhost:3000](http://localhost:3000).

**Note:** the 1st time you load the app, the scene can take a while to load (it's heavy!). The subsequent loads should be faster as it will be cached.

### Starting a session

To start a new Realtime session, wait for the page to load, then click the Wi-Fi icon in the top right corner of the app.
Once it turns green, you can start talking to the model.

You can use the mic icon right next to it to toggle the microphone on and off. When you start the session, it will automatically turn on, but you can turn it off to mute yourself while the session is running.

Click the Wi-Fi icon again to stop the session and reset the conversation.

## Development checks

Use TypeScript and ES modules for application code, tests, and scripts. Keep the Tailwind plugin in `postcss.config.json` so both Turbopack and Webpack can load it.

[GitHub Actions](.github/workflows/ci.yml) runs these checks on Node.js 22, 24, and 26 for pull requests and pushes to `main`. To run them locally after `npm ci`, use the following commands. The tests mock external requests, so you can run all checks without an OpenAI API key.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run lint` checks formatting, lint rules, and import order with Biome. Use `npm run format` to apply formatting or `npm run lint -- --write` to apply all safe fixes.

## Demo flow

**Make sure there is no background noise or echo when you talk to the model, as this may cause interruptions.**

The demo is configured with instructions prompting the model to answer any question about the solar system. Additionally, the model has access to multiple tools that map to actions in the app or animations in the spline scene.

### Configured interactions

More specifically, the following interactions trigger animations:

🪐 Asking about a **specific planet** or clicking it in the scene moves the camera to that object. The hosted Spline scene supports the Sun, Earth, Mercury, Mars, Jupiter, Saturn, Neptune, and Pluto. Its Venus and Uranus animations reference missing camera states, so Spline 2 logs two `Missing property` messages when it loads.

🌕 Asking about **moons** will trigger the moons to appear if they have been set up in the spline scene (works with Pluto's moons and Jupiter's galilean moons).

📊 Asking about **data** that can be represented with a chart will result in a chart being displayed in the UI (bar chart or pie chart).

🛰️ Asking about the position of the **ISS** will result in the ISS position being fetched and the ISS being displayed in the spline scene with the corresponding animation.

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

This demo is just an example of how to use Function Calling with the Realtime API to trigger actions in an application, including sending events to a spline scene.

You can read more about how to build your own scene in the [Spline documentation](https://docs.spline.design/doc). You can then change the scene url in the `components/scene.tsx` file.

```html
<Spline
  scene="https://prod.spline.design/<scene_id>/scene.splinecode"
  onLoad="{onLoad}"
/>
```

If you want to use your own scene, make sure to configure trigger events in the spline scene, and update the code to trigger the events in the `components/scene.tsx` file.

For example, you can add to any object in your scene a `mouseDown` event that will trigger an animation. You can then trigger this event in the `components/scene.tsx` file by calling `spline.current.emitEvent("mouseDown", "object_name")`.

You can also update:

- The instructions in the `lib/config.ts` file to change the behavior of the model
- The model in [lib/constants.ts](lib/constants.ts) and [reasoning effort](https://developers.openai.com/api/docs/guides/realtime-models-prompting/) in [app/api/session/route.ts](app/api/session/route.ts)
- The tools the model has access to in the `lib/config.ts` file
- The [voice](https://developers.openai.com/api/docs/guides/realtime-conversations/#voice-options) in the `lib/config.ts` file

## License

This project is licensed under the MIT License. See the LICENSE file for details.
