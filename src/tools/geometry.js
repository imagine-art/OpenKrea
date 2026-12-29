import { Upload } from 'lucide'
import { entryNav } from './asset-entry.js'
import { openMeshStudio, shapeControls, surfaceControls } from './mesh-studio.js'
import './geometry.css'

export function geometry({
  screen,
  id,
  $,
  src,
  assets,
  db,
  params,
  place,
  upload,
  flatten,
  keep,
  signal,
  save,
  toast,
  go,
  sendPrompt,
  openAsset,
  ico,
}) {
  if (signal.aborted) return
  const meshPage = id === 'mesh'
  screen.innerHTML = `<div class="assetEntry meshEntry">
    <div class="reliefLayout">
      <section>
        <div class="entryTrail"><a href="#home">OpenKrea</a> / <a href="#apps">Apps</a> / ${meshPage ? 'Image to 3D' : '3D relief'}</div>
        <h1>Image to<br>${meshPage ? '3D mesh' : '3D relief'}</h1>
        <p>${meshPage ? 'Choose a picture for a paid TRELLIS reconstruction. Compare a local relief first, or export that surface on your device for free.' : 'Turn a picture into a textured surface by raising its brightest areas. Rotate the view, adjust its depth and export GLB, OBJ, FBX, PLY or STL.'}</p>
      </section>
      <div class="reliefTool">
        <div class="entryDemo">
          <div id="meshStage"></div>
          <img id="meshBefore" alt="Original" class="entryBefore">
          <span>Image</span><button id="meshHandle">3D relief ↻</button>
          <input type="range" min="0" max="100" value="50" aria-label="Compare 3D relief" id="meshCompare">
          <button id="meshUpload">${ico(Upload)} Pick a photo</button>
        </div>
        <div class="reliefPrompt">
          <label for="toMesh">Or start with words</label>
          <textarea id="toMesh" rows="2" maxlength="1100" placeholder="A cobalt enamel flower with a golden center"></textarea>
          <div><button id="meshPick">Choose from Files</button><button id="meshSubmit">Choose a photo</button></div>
        </div>
        <p id="meshHint"></p>
        ${meshPage ? '<a class="meshJobs" href="#mesh?provider=fal">Review recent TRELLIS jobs ↗</a>' : ''}
      </div>
    </div>
    <section class="reliefControls">
      <div><h2 id="shapeTitle">Shape the surface</h2>
        <div><button id="meshImport">Open a GLB model</button>
          <input type="file" id="meshFile" accept=".glb,model/gltf-binary" hidden>
          <button id="meshSplat">Edit a 3D scan</button></div>
        <p id="meshFormats">Open a model with embedded textures or edit a Gaussian splat scan. Both stay on this device.</p>
        ${shapeControls}
        <label data-photo>Depth<input id="depth" type="range" min="-100" max="100" value="45"></label>
        <label data-photo>Material<select id="material"><option>Textured</option><option>Clay</option><option>Wireframe</option></select></label>
        ${surfaceControls}
        <div><button id="meshRotate" data-photo aria-pressed="false">Rotate view</button><button id="resetView">Reset view</button><button id="meshStill">Save view to Files</button><button id="meshPng">Download view as PNG</button><button id="meshLive">Send to Realtime</button></div>
      </div>
      <div><h2>Export <span id="meshMode">3D relief</span></h2>
        <p id="meshExportHint">Choose GLB for a textured model with material settings, or STL, PLY and OBJ for geometry. Wireframe saves edges in GLB. Rotate model changes the shape’s orientation. GLB also saves the camera view.</p>
        <div>${['GLB', 'OBJ', 'FBX', 'PLY', 'STL'].map((f) => '<button disabled id="' + f.toLowerCase() + '" data-export-mesh="' + f + '">Download ' + f + '</button>').join('')}</div>
        <p id="meshInfo" role="status"></p>
        <a class="meshCredits" href="./mesh-notices.txt" target="_blank" rel="noopener">3D software credits</a>
        <button id="trellis" data-photo>Create a full mesh with TRELLIS · Paid ↗</button>
      </div>
    </section>
  </div>`
  entryNav(screen.querySelector('.meshEntry'), ico)
  return openMeshStudio({
    $, screen, db, params, signal, assets, upload, save, keep, go, place, toast, openAsset, sendPrompt,
    src: { front: src || flatten().toDataURL(), picked: !!src, paid: meshPage },
  })
}
