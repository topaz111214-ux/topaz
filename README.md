# TIME-MS GitHub Pages V1.51 candidate

`TIME-MS.html` is the V1.51 app. The previous standalone GitHub app is preserved at `TIME-MS-v1.34-legacy.html`.

The app uses the existing TIME-MS Firebase project. The PRO reception form is currently a local trial: it saves only in the current browser and does not send to CH-Manager PRO or synchronize with another device.

GitHub Pages deployment is triggered by a push to `main`. Before publishing, verify the Firebase Authentication authorized domain includes `topaz111214-ux.github.io`, and confirm the live page loads `cloud.js` and reaches the login screen.
