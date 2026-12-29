# Self-host OpenKrea

[Manual](README.md) · [Run from source](getting-started.md#run-from-source) · [Runner API](api.md)

The studio is a static site. Serve it with Docker Compose or copy the production build to a web host. Each visitor's browser stores its own projects and Files. Hosting the site does not create shared accounts, upload storage or a model service.

## Docker Compose

From the repository root, with Docker and Compose installed, run the following.

```sh
docker compose up --build
```

Open [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The [Dockerfile](../Dockerfile) builds the browser app with Node.js and serves the resulting files with Caddy. The [Compose service](../compose.yaml) binds to loopback. It requires no keys or storage volumes.

To use another host port, change the middle number in `127.0.0.1:8080:8080` in `compose.yaml`. Export work first. A different port has separate browser storage. To stop and remove the container, run `docker compose down` from the same folder.

For local models or provider keys, run the [optional runner](#runner-settings) directly on the computer running the browser. It can connect to a local ComfyUI installation without forwarding model service ports through Docker.

## Static hosting

With Node.js 22.23 or newer and npm installed, run these commands from the repository root.

```sh
npm ci
npm run build
npm run preview
```

1. Open the local preview address printed by Vite. Try **Realtime → Examples** and **Export** to check the browser app. Stop the preview with **Ctrl+C**.
2. Publish only the contents of `dist/`. The build uses relative asset paths and hash routes, so it can live under a subdirectory such as `/OpenKrea/`. Keep the directory structure and trailing slash.
3. Serve `index.html` at the directory root. Serve JavaScript modules and WebAssembly files with their correct content types. Use HTTPS for remote deployments so browser features such as capture can request permission.

The build includes the downloadable Colab notebook and browser upscaler. Some [browser models](local-models.md#browser-models) fetch weights separately on first use. A visitor can save an [offline copy](getting-started.md#use-it-without-a-connection) over HTTPS or on `localhost`. Serve `sw.js` and `offline-files.json` next to `index.html`.

## GitHub Pages

1. In your fork, open **Settings → Pages** and select **GitHub Actions** as the source.
2. Open **Actions → Check browser studio and publish on request**. Choose **Run workflow** on the branch you want to publish.
3. When publication finishes, open the deployment URL. The optional [screen guide](media-sources.md#static-screen-guide) is under `screen-guide/`.

Pull requests run the [studio checks](../.github/workflows/check.yml) and the [detailed browser tests](../.github/workflows/browser-tests.yml). A manual run of the [Pages workflow](../.github/workflows/pages.yml) builds the site, adds the guide and publishes `dist/` after the checks pass.

## Runner settings

To enable manual pairing, install the runner dependencies once and start it on the visitor's computer. The standalone runner reads environment variables from the terminal where it starts.

```sh
npm ci --prefix runtime --ignore-scripts
npm run runner
```

If you prefer a file, copy [`.env.example`](../.env.example) to `runtime/.env.local`. Fill in only the values you need and keep the copy private. Use the following startup command in place of `npm run runner`.

```sh
node --env-file=runtime/.env.local runtime/server.mjs
```

| Setting | Use |
| --- | --- |
| `COMFYUI_DIR` | Absolute path to the ComfyUI folder containing `models/checkpoints`. Used to locate downloads and check free space. |
| `COMFYUI_URL` | Local HTTP address for ComfyUI. The standalone runner defaults to `http://127.0.0.1:8188`. |
| `STUDIO_ORIGIN` | One additional trusted browser origin, such as `https://studio.example.org`. Use the scheme, host and any nondefault port. Omit paths and trailing slashes. |
| `FAL_KEY`, `REPLICATE_API_TOKEN`, `IMAGINEART_API_KEY` | Optional [provider credentials](api-keys.md) for paid jobs. |
| `ACESTEP_API_KEY` | Optional credential for a separately managed local ACE-Step API. |
| `STUDIO_NO_OPEN` | Launcher only. Set to `1` to print the studio address without opening a tab. |

Local HTTP pages on `127.0.0.1` or `localhost` and the official `https://imagine-art.github.io` origin are already allowed. For a fork at `https://example.github.io/OpenKrea/`, set `STUDIO_ORIGIN=https://example.github.io`. That trusts the whole origin, including other projects on it. Restart the runner after changes.

Keep the runner, ComfyUI and provider credentials off the public server. Never include keys in frontend variables or static files. Pair only a trusted page using the [local model instructions](local-models.md#pair-manually) or [provider instructions](api-keys.md#pair-a-standalone-runner). If a remote page cannot reach loopback, use the [local launcher](getting-started.md#use-the-local-app).
