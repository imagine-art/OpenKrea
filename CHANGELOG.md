# Changelog

Each version links to its release notes, downloads and checksums. For work still on `next`, see the [roadmap](ROADMAP.md).

## Unreleased

- Rebuilt the banner, canvas showcase and social preview with OpenKrea drawings and saved results. Added a [source record](docs/media-sources.md) and checksums for the gallery photos.

[Changes since the last release](https://github.com/imagine-art/OpenKrea/compare/studio-2026.12.29.2...main)

## [studio-2026.12.29.2](https://github.com/imagine-art/OpenKrea/releases/tag/studio-2026.12.29.2) · 29 December 2026

### Local models and editing

- Made Z-Image Turbo the automatic recommendation on compatible hardware. Added full-size renders, painted selections and retries with the original reference crop.
- Added setup for short Wan video jobs through ComfyUI, with a compact pack for compatible GGUF installations. The [release notes](https://github.com/imagine-art/OpenKrea/releases/tag/studio-2026.12.29.2) flag local video rendering as unverified for this build.
- Added on-device English speech, writing, pixel art and subject selection. Each tool loads its model on demand.
- Added **Start with provider** for fal, Replicate and ImagineArt. The launcher accepts a key for one session and the studio asks for approval before sending a paid image request.

### Projects and workflows

- Added named image sessions, batch downloads and a way to restore items from Trash in Files.
- Added groups and notes to the Node Editor, plus reusable app forms with ordered inputs and saved versions. Workflows can now combine image, text, audio and video steps.
- Added two-track audio mixing, video draft recovery and a slider to compare a 3D relief with its source image.

[Compare the two releases](https://github.com/imagine-art/OpenKrea/compare/studio-2026.12.29...studio-2026.12.29.2)

## [studio-2026.12.29](https://github.com/imagine-art/OpenKrea/releases/tag/studio-2026.12.29) · 29 December 2026

- Published the browser studio and portable downloads for macOS, Windows and Linux. The desktop launcher pairs the browser with a local runner and checks available hardware.
- Introduced the Realtime canvas, image and video tools, Files, moodboards and node workflows. Hosted image nodes ask for approval on each paid request.
- Added Motion Studio with editable keyframes, synchronized audio, JSON projects and video export.
