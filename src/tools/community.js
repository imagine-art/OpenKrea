import { examples } from './gallery.js'
import { revisions } from './board-revisions.js'
import { communityClient, pictureForPost, pictureFromPost } from './community-client.js'
import { payload } from './file-import.js'
import { filename } from './file-names.js'
import { semanticSearch, confirmSearch } from './gallery-clip.js'
import './community.css'

let client
const addressKey = 'studio-community-address'
const el = (tag, text) => {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
function button(label, click) {
  const node = el('button', label)
  node.type = 'button'
  node.onclick = click
  return node
}
function thumb(src, title) {
  const image = new Image()
  image.alt = title
  image.loading = 'lazy'
  image.referrerPolicy = 'no-referrer'
  image.src = src
  return image
}

export async function community(ctx) {
  const { $, screen, filesReady, db, signal, params, allFiles, listFiles, storeFiles, openAsset, save } = ctx
  await filesReady
  const history = await revisions(db, { signal }).catch(() => null)
  if (signal.aborted) return
  const share = allFiles().find((f) => f.id === params.get('share') && !f.deletedAt)
  const board = history?.boards.find((b) => b.id === params.get('board'))
  const file = listFiles().find((f) => f.id === params.get('picture'))
  const local = [...listFiles(), ...examples]
  const tiles = board ? board.items.map((id) => local.find((row) => row.id === id)) : [file]
  const pending = ['board', 'picture', 'share'].some((key) => params.has(key))
  screen.innerHTML = `<section class="community boardStudio">
    <div class="boardHeader"><h1>Community</h1><div class="row">
    <a href="#moodboards">My boards</a><a href="#files">My files</a></div></div>
    <p>Explore public pictures and boards, or send a file to one member.</p>
    <details id="gallerySetup"><summary>Advanced · Connect a gallery</summary>
      <p>Use a trusted PocketBase server. For your own gallery, put the
      <a href="./community/1798531700_openkrea.js" download>setup file</a> in the server’s
      <code>pb_migrations</code> folder before startup. The server administrator can feature
      a public post by enabling its <code>featured</code> setting.</p>
      <form id="galleryConnect" class="row"><input id="galleryOrigin" type="url" required
      aria-label="Gallery address" placeholder="https://gallery.example.org">
      <button class="primary">Connect gallery</button></form>
    </details>
    <p id="galleryConnection"></p>
    <details id="galleryAccount" hidden><summary>Sign in to publish or share privately</summary>
      <form id="galleryLogin" class="row">
        <input type="email" required autocomplete="username" placeholder="Email" aria-label="Gallery email">
        <input type="password" required autocomplete="current-password" placeholder="Password" aria-label="Gallery password">
        <label><input id="joinCommunity" type="checkbox"> Create account</label>
        <input id="galleryHandle" hidden disabled placeholder="Public name" aria-label="Public name" pattern="[a-z0-9_]{3,32}" required>
        <button id="signIn">Sign in</button>
      </form>
      <small>Only use your password for this gallery. Pick a public name with 3–32 lowercase letters, numbers or underscores. You’ll sign out when you reload.</small>
    </details>
    <div id="galleryProfile" hidden><form class="row" id="profileForm">
      <strong id="galleryUser"></strong><input id="galleryBio" maxlength="240" aria-label="Public bio" placeholder="Public bio">
      <button>Save bio</button><button type="button" id="myPublicPosts">My posts</button><button type="button" id="signOut">Sign out</button>
    </form></div>
    <div id="postReview" hidden></div>
    <div id="galleryControls" hidden>
      <nav class="row" id="communityNav"><button id="communityPosts">Public gallery</button>
      <button id="communityInbox">Received files</button><button id="communitySent">Manage shared files</button></nav>
      <form id="communityFilter" class="row"><input type="search" aria-label="Search public pictures" placeholder="Title or creator">
      <select aria-label="Post type"><option value="">All posts</option><option value="featured">Featured</option><option value="board">Boards</option><option value="image">Pictures</option></select>
      <button>Search</button></form>
      <div id="galleryArtist"></div>
      <div id="clipPublic" class="row"><input aria-label="Describe a picture" placeholder="Try a rocky coast">
      <button>Rank covers by meaning</button><small>On this page · free local model · about 160 MB on first use</small></div>
    </div>
    <div class="row"><p role="status" id="communityStatus"></p><button id="stopCommunity" hidden>Stop</button></div>
    <div class="boardGrid" id="communityResults"></div>
    <div id="galleryPages" class="row"></div>
    <p>Try a starter collection in <a href="#moodboards">Moodboards</a>. To post your own image, open it in <a href="#files">Files</a> and choose Publish picture.</p>
  </section>`
  const status = $('communityStatus')
  const controls = $('galleryControls')
  const account = $('galleryAccount')
  const grid = $('communityResults')
  const review = $('postReview')
  const [search, category] = $('communityFilter').elements
  const login = $('galleryLogin')
  const [email, password] = login.elements
  const handle = $('galleryHandle')
  const host = $('galleryOrigin')
  const pages = $('galleryPages')
  const interactive = [$('gallerySetup'), account, $('galleryProfile'), review, controls, grid, pages]
  function busy(value) {
    for (const section of interactive) section.inert = value
    $('stopCommunity').hidden = !value
  }
  let task, artist, results = [], mode = params.has('sent') ? 'sent' : 'posts'
  function stop() {
    task?.abort()
    client?.cancel()
    task = null
  }
  signal.addEventListener('abort', stop, { once: true })
  function run(label, operation) {
    return async (event) => {
      event?.preventDefault()
      if (signal.aborted || task) return
      task = new AbortController()
      const job = task.signal
      const stopButton = $('stopCommunity')
      busy(true)
      status.textContent = label
      stopButton.onclick = () => {
        stop()
        busy(false)
        status.textContent = 'Stopped. Refresh before retrying an upload in case it finished.'
      }
      try {
        await operation(job)
      } catch (error) {
        if (job.aborted) return
        if (!client?.member() && !$('galleryProfile').hidden) {
          clearPrivateView()
          renderAccount()
          account.open = true
          status.textContent = 'Your gallery session ended. Sign in again to continue.'
          return
        }
        status.textContent = error.isAbort || error.status === 0
          ? 'Could not reach the gallery. Check the address and your connection.'
          : error.status === 404
            ? 'That member, file or collection is unavailable. Check the name or refresh.'
            : error.status
              ? 'The gallery declined this request. Check your sign-in, name and permissions.'
              : error.message
      } finally {
        if (!job.aborted) {
          task = null
          busy(false)
        }
      }
    }
  }
  function renderAccount() {
    const person = client?.member()
    account.hidden = !client || !!person
    account.open = !!client && !person && (pending || params.has('sent') || mode !== 'posts')
    $('galleryProfile').hidden = !person
    $('galleryConnection').textContent = client ? 'Gallery · ' + client.origin : 'Connect your gallery to browse member posts.'
    $('gallerySetup').open = !client
    controls.hidden = !client
    $('communityInbox').hidden = $('communitySent').hidden = !person
    $('galleryUser').textContent = person ? '@' + person.handle : ''
    $('galleryBio').value = person?.bio || ''
    review.hidden = !pending || !person
    if (!review.hidden) reviewShare()
  }
  function showProfile(owner) {
    if (!owner) return
    return run('Opening profile…', async (job) => {
      artist = owner
      search.value = category.value = ''
      await list(job, 1, 'posts')
    })
  }
  async function copyPicture(row, index, job) {
    const src = await pictureFromPost(client.url(row, row.pictures[index]), job)
    job.throwIfAborted()
    return {
      id: crypto.randomUUID(), src, kind: 'image', created: Date.now(),
      title: row.title + (row.pictures.length > 1 ? ' ' + (index + 1) : ''),
      generationContext: {
        refs: [], community: { origin: client.origin, post: row.id, artist: row.owner, index },
      },
    }
  }
  async function copyPost(row, job) {
    if (row.category === 'board' && !history)
      throw Error('Could not open your boards. Allow browser storage and reopen Community.')
    const incoming = []
    for (const i of row.pictures.keys()) {
      status.textContent = 'Saving picture ' + (i + 1) + ' of ' + row.pictures.length
      incoming.push(await copyPicture(row, i, job))
    }
    if (row.category === 'board') {
      const id = crypto.randomUUID()
      history.boards.unshift({ id, name: row.title.slice(0, 60), items: incoming.map((item) => item.id) })
      try {
        await storeFiles([...incoming, ...allFiles()], history.changes(id))
      } catch {
        history.boards.shift()
        throw Error('Could not save this board. Free browser storage and try again.')
      }
      if (!job.aborted) location.hash = 'moodboards'
    } else {
      await storeFiles([...incoming, ...allFiles()])
      if (!job.aborted) status.textContent = 'Saved a copy in Files.'
    }
  }
  function renderPosts(rows) {
    grid.replaceChildren()
    for (const row of rows) {
      const article = document.createElement('article')
      const owner = row.expand?.owner
      const pictures = document.createElement('div')
      pictures.className = 'galleryFrames'
      for (const [i, name] of row.pictures.entries()) {
        const cover = button('', run('Saving a reference to Files…', async (job) => {
          const source = await copyPicture(row, i, job)
          await storeFiles([source, ...allFiles()])
          if (!job.aborted) openAsset('image', source.src, source.id)
        }))
        cover.title = 'Save picture ' + (i + 1) + ' to Files and use it in Image'
        cover.append(thumb(client.url(row, name, true), row.title + ' · ' + (i + 1)))
        pictures.append(cover)
      }
      article.append(pictures, el('strong', (row.featured ? 'Featured · ' : '') + row.title))
      const actions = document.createElement('div')
      actions.className = 'row'
      if (owner) actions.append(button('@' + owner.handle, showProfile(owner)))
      actions.append(button(row.category === 'board' ? 'Copy board' : 'Save to Files',
        run('Saving a copy…', (job) => copyPost(row, job))))
      if (row.owner === client.member()?.id)
        actions.append(button('Unpublish', run('Removing post…', async (job) => {
          if (confirm('Remove this public post? Existing copies will remain.')) await client.unpublish(row.id)
          await list(job)
        })))
      article.append(actions)
      grid.append(article)
    }
  }
  function renderShares(rows) {
    grid.replaceChildren()
    for (const row of rows) {
      const article = document.createElement('article')
      const sent = mode === 'sent'
      const contact = row.expand?.[sent ? 'viewer' : 'owner']
      const handle = '@' + (contact?.handle || 'unknown')
      const shareAction = (label, action) => run(label, async (job) => {
        try {
          await action(job)
        } catch (error) {
          if (job.aborted || error.status !== 404) throw error
          // A sender can revoke a grant while the recipient still has this page open.
          article.remove()
          status.textContent = 'This file is no longer shared. Refresh the list to see current files.'
        }
      })
      article.append(el('strong', row.title), el('p', (sent ? 'To ' : 'From ') + handle))
      if (row.created) article.append(el('small', new Date(row.created).toLocaleString()))
      article.append(button('Download file', shareAction('Checking access…', async (job) => {
        const blob = await client.download(row.id, job)
        if (job.aborted) return
        save(blob, row.title.replace(/[\\/]/g, '-'))
        status.textContent = 'Download started.'
      })))
      if (sent) article.append(button('Revoke access', shareAction('Revoking access…', async (job) => {
        if (!confirm('Stop sharing “' + row.title + '” with ' + handle + '? This deletes the hosted file. Copies already saved cannot be recalled.')) {
          status.textContent = 'Access unchanged.'
          return
        }
        await client.revoke(row.id)
        job.throwIfAborted()
        article.remove()
        try {
          await list(job)
        } catch {
          if (!job.aborted) status.textContent = 'Access revoked. Reopen Manage shared files to refresh the list.'
          return
        }
        status.textContent = 'Access revoked. ' + handle + ' can no longer download this copy.'
      })))
      grid.append(article)
    }
  }
  async function list(job, page = 1, active = mode) {
    job.throwIfAborted()
    const found = active === 'posts'
      ? await client.list({ page, query: search.value.trim(), category: category.value, artist: artist?.id })
      : await client.shares(page, active === 'sent')
    job.throwIfAborted()
    showResults(found, page, active)
  }
  function showResults(found, page, active) {
    const posts = active === 'posts'
    mode = active
    results = found.items
    $('communityFilter').hidden = !posts
    $('clipPublic').hidden = !posts || !results.length
    $('galleryArtist').replaceChildren()
    if (posts && artist) {
      $('galleryArtist').append(el('h2', '@' + artist.handle), el('p', artist.bio),
        button('All creators', run('Loading gallery…', (task) => {
          artist = undefined
          return list(task)
        })))
    }
    for (const [i, btn] of [...$('communityNav').children].entries())
      btn.setAttribute('aria-pressed', String(['posts', 'inbox', 'sent'][i] === mode))
    posts ? renderPosts(results) : renderShares(results)
    pages.replaceChildren()
    if (page > 1) pages.append(button('Previous', run('Loading…', (job) => list(job, page - 1))))
    if (found.totalPages > 1) pages.append(el('span', page + ' / ' + found.totalPages))
    if (page < found.totalPages) pages.append(button('Next', run('Loading…', (job) => list(job, page + 1))))
    status.textContent = !results.length
      ? 'No results here. Try another search or choose another collection.'
      : posts ? 'Select a picture to save it to Files and use it in Image.' : 'Download shared files only from people you trust.'
  }
  function reviewShare() {
    review.replaceChildren()
    if (params.has('board') && !board)
      return review.append(el('p', 'Could not open this board. Check browser storage and reopen the board to share it.'))
    if ((params.has('share') && !share) || (params.has('picture') && !file))
      return review.append(el('p', 'This file is unavailable. Check Trash in Files or choose a different file.'))
    if (share) {
      const recipient = document.createElement('input')
      recipient.placeholder = 'Recipient’s public name'
      recipient.setAttribute('aria-label', recipient.placeholder)
      review.append(el('h2', 'Private file · ' + share.title),
        el('p', 'Your gallery will store this file with its name and any embedded metadata. The recipient can save a copy. Manage shared files lets you stop future downloads.'),
        recipient, button('Review private share', run('Finding member…', async (job) => {
          const viewer = await client.person(recipient.value.trim().toLowerCase().replace(/^@/, ''))
          const blob = await payload(share, db)
          job.throwIfAborted()
          if (blob.size > 75000000) throw Error('Choose a file under 75 MB.')
          const name = filename(share, blob, 120)
          if (!confirm('Upload ' + name + ' to ' + client.origin + ' for @' + viewer.handle +
            '? Only share files you have permission to send.')) {
            status.textContent = 'Nothing shared.'
            return
          }
          status.textContent = 'Uploading private file…'
          await client.grant(viewer.id, name, new File([blob], 'attachment.bin', { type: blob.type }))
          job.throwIfAborted()
          location.hash = 'feed?sent=1'
        })))
      return
    }
    if (!tiles.length || !tiles.every(Boolean) || tiles.length > 16)
      return review.append(el('p', 'Choose up to 16 available pictures from Files or a board.'))
    const title = document.createElement('input')
    title.placeholder = 'Public title'
    title.setAttribute('aria-label', title.placeholder)
    title.maxLength = 120
    const images = document.createElement('div')
    images.className = 'galleryFrames'
    for (const tile of tiles) images.append(thumb(tile.src, tile.title))
    review.append(el('h2', 'Review public post'), images, title,
      el('p', 'Anyone can see and save the pictures shown here. Only these pictures, your title and profile will be public. Pictures are resized to fit 2048 px.'),
      button('Publish to gallery', run('Preparing pictures…', async (job) => {
        const name = title.value.trim()
        if (!name) throw Error('Add a title for this post.')
        if (!confirm('I have permission to publish these pictures publicly on ' + client.origin + '.')) {
          status.textContent = 'Nothing published.'
          return
        }
        const frames = []
        for (const [i, tile] of tiles.entries()) {
          status.textContent = 'Preparing picture ' + (i + 1) + ' of ' + tiles.length
          frames.push(await pictureForPost(tile, i, job))
        }
        job.throwIfAborted()
        status.textContent = 'Publishing pictures…'
        await client.publish(name, board ? 'board' : 'image', frames)
        if (!job.aborted) location.hash = 'feed'
      })))
  }
  $('galleryConnect').onsubmit = run('Connecting to gallery…', async (job) => {
    const next = communityClient(host.value.trim())
    // Keep the current account until the new address replies. Never send a
    // search or creator filter from the old gallery to the new one.
    job.addEventListener('abort', () => next.cancel(), { once: true })
    const found = await next.list({ page: 1 })
    job.throwIfAborted()
    client?.logout()
    client = next
    clearPrivateView()
    renderAccount()
    showResults(found, 1, 'posts')
    try { localStorage.setItem(addressKey, client.origin) } catch {
      status.textContent = 'Gallery opened. Browser storage is unavailable, so enter the address again after reloading.'
    }
  })
  $('joinCommunity').onchange = () => {
    const join = $('joinCommunity').checked
    handle.hidden = handle.disabled = !join
    password.autocomplete = join ? 'new-password' : 'current-password'
    $('signIn').textContent = join ? 'Create profile' : 'Sign in'
  }
  login.onsubmit = run('Signing in…', async (job) => {
    try {
      await client.signIn(email.value.trim(), password.value, handle.disabled ? undefined : handle.value.trim())
      job.throwIfAborted()
      renderAccount()
      await list(job, 1, params.has('sent') ? 'sent' : mode)
    } finally {
      password.value = ''
    }
  })
  $('profileForm').onsubmit = run('Saving public profile…', async (job) => {
    await client.updateBio($('galleryBio').value.trim())
    job.throwIfAborted()
    if (artist?.id === client.member().id) artist = client.member()
    await list(job)
    status.textContent = 'Profile saved.'
  })
  $('myPublicPosts').onclick = () => {
    const member = client.member()
    if (member) return showProfile(member)()
    clearPrivateView()
    renderAccount()
    account.open = true
    status.textContent = 'Sign in again to see your posts.'
  }
  function clearPrivateView() {
    login.reset()
    $('joinCommunity').onchange()
    artist = undefined
    mode = 'posts'
    results = []
    search.value = category.value = ''
    $('galleryArtist').replaceChildren()
    $('communityFilter').hidden = false
    $('clipPublic').hidden = true
    $('clipPublic').querySelector('input').value = ''
    for (const btn of $('communityNav').children) btn.removeAttribute('aria-pressed')
    grid.replaceChildren()
    pages.replaceChildren()
    review.replaceChildren()
  }
  $('signOut').onclick = run('Signing out…', async (job) => {
    client.logout()
    clearPrivateView()
    renderAccount()
    await list(job)
  })
  $('communityPosts').onclick = run('Loading gallery…', (job) => {
    artist = undefined
    search.value = category.value = ''
    return list(job, 1, 'posts')
  })
  $('communityInbox').onclick = run('Checking inbox…', (job) => list(job, 1, 'inbox'))
  $('communitySent').onclick = run('Checking access…', (job) => list(job, 1, 'sent'))
  $('communityFilter').onsubmit = run('Searching gallery…', (job) => list(job))
  $('clipPublic').querySelector('button').onclick = run('Preparing search…', async (job) => {
    const query = $('clipPublic').querySelector('input').value.trim()
    if (!query) throw Error('Describe a picture first.')
    if (!confirmSearch()) {
      status.textContent = 'Search cancelled.'
      return
    }
    const rows = results.map((post) => ({ post, src: client.url(post, post.pictures[0], true) }))
    const ranked = await semanticSearch(rows, { query }, job, (message) => (status.textContent = message))
    job.throwIfAborted()
    renderPosts(ranked.map((result) => result.post))
    status.textContent = 'Best matches on this page first. ' +
      (ranked.length < rows.length ? 'Some covers could not be read. ' : '') + 'Search again to reset.'
  })
  try { host.value = client?.origin || localStorage.getItem(addressKey) || '' } catch {
    status.textContent = 'Could not load the gallery address. Enter it above to connect.'
  }
  if (!client && host.value) {
    try { client = communityClient(host.value) } catch {
      status.textContent = 'Check the saved gallery address above and reconnect.'
    }
  }
  renderAccount()
  if (client) await run('Loading gallery…', (job) => list(job, 1, client.member() ? mode : 'posts'))()
}
