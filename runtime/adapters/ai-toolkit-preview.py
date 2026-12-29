"""Run one AI Toolkit queue item without a web server or a listening port."""
import json
import os
from pathlib import Path
import sys
from threading import Thread

sys.path.insert(0, os.getcwd())
from extensions_built_in.inference_engine.engine import Engine
from extensions_built_in.inference_engine.protocol import FrameReader


def preview(path):
    request = json.loads(path.read_text(encoding="utf-8"))
    engine = Engine(device=request["device"], output_folder=str(path.parent / "preview"))
    job = engine.submit(request["model"], request["sample"], {"latents": "none"})
    frames = job.subscribe()

    def watch():
        try:
            for event, _ in FrameReader(iter(frames.get, None)):
                if event["type"] == "progress":
                    print(f"preview {event['step']}/{event['total']}", flush=True)
        finally:
            engine.stop()

    watcher = Thread(target=watch, daemon=True)
    watcher.start()
    engine.run_forever()
    watcher.join()
    if job.status != "done" or not job.results:
        raise RuntimeError(job.error or "The preview stopped.")
    output = Path(job.results[0]["path"])
    output.replace(path.parent / ("result" + output.suffix))


if __name__ == "__main__":
    preview(Path(sys.argv[1]))
