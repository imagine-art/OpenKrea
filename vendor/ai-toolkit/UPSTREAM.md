# AI Toolkit

[ostris/ai-toolkit](https://github.com/ostris/ai-toolkit/tree/0ac1c820c2c52ee21a0244e5e17569b06ad0b92d) at `0ac1c820c2c52ee21a0244e5e17569b06ad0b92d`. Copyright Ostris, LLC. The upstream [MIT license](LICENSE) applies.

This copy contains the command-line entry point, installer, requirements, jobs, Python toolkit and the SD trainer, Z-Image and inference extensions. The toolkit registers Wan 2.1 directly. The web UI, launch scripts, sample data, tests, docs, other extensions, audio models, legacy SD keymaps, refiner config, illustrations and all model weights are omitted.

OpenKrea applies the files in `patches/` to a private working copy at installation. The registry enables only the bundled diffusion extension. The headless installer skips the web UI, external FFmpeg setup and unused audio and UI dependencies. It still uses the upstream manager for Python, the environment and hardware-specific packages. The runner uses the training command and the inference engine's in-process queue. It starts no toolkit web service.

The runner downloads only the selected [Z-Image](https://huggingface.co/Tongyi-MAI/Z-Image) or [Wan 2.1](https://huggingface.co/Wan-AI/Wan2.1-T2V-1.3B-Diffusers) components after confirmation. Both model cards list Apache-2.0. Revisions, paths, sizes and expected Hub hashes are in `runtime/adapters/ai-toolkit-models.json`. Jobs run with local paths and Hub offline mode.
