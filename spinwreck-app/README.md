# Spinwreck for Android

The game from `../spinwreck` inside an Android app (Capacitor), with Google AdMob ads. The game plays without internet.

- `src/ads-app.js`: the app's ads. It holds Google's public TEST ids, which pay nothing. `node --test ads-app.test.mjs` tries every case.
- `make-web.mjs`: copies the game into `www/` and swaps in the app's ads.
- `make-icons.cjs`: draws the app icon and the store icon.
- `android/.../MainActivity.java`: the phone's back button goes one screen back in the game.
- Build a test app: `npm ci`, `node make-web.mjs`, `npx cap sync android`, then `cd android && ./gradlew assembleDebug`
  (Node 24, Java 21, Android SDK 37).

Before the store:
1. Real AdMob ids: the app id in `strings.xml`, the two ad ids and `TESTING = false` in `src/ads-app.js`.
2. A way to reopen the ad privacy choices where the law asks for one: the page gets the class `ad-choices`, `Ads.choices()`
   opens them.
3. A signing key. It never goes into this public repository.
4. A privacy page, the Data safety form (the ad service uses an advertising id), pictures for the store.
5. `com.spinwreck.game` can never change after the first upload.

Never tap your own real ads or ask others to.
