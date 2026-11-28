# Вартовий-Радар

The Android app in `android/` bundles the current `index.html` and uses
`https://www.vartovamapradar.duckdns.org/` as its secure origin for the map's
server APIs. It requires an internet connection; updating the interface in the
APK requires rebuilding it.

The admin panel's site-wide status, notice, and maintenance controls use
`/api/site-control`. For Vercel, configure these project environment variables:

- `ADMIN_PASSWORD` — password used to authenticate admin changes.
- `KV_REST_API_URL` and `KV_REST_API_TOKEN` — persistent Upstash/Vercel KV REST
  storage credentials. The endpoint also accepts `UPSTASH_REDIS_REST_URL` and
  `UPSTASH_REDIS_REST_TOKEN`.

Without storage credentials the endpoint returns `503`; without `ADMIN_PASSWORD`
admin login and changes return `503`. Add the variables in Vercel Project
Settings and redeploy the project; the APK uses the same server endpoint.

Build a debug APK with Android SDK Platform 36 and Gradle:

```sh
gradle -p android :app:assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
This debug-signed APK can be installed directly on Android; it is not a Play Store release.
