/**
 * airo-video-slots.js — Runtime script for video slot patching.
 *
 * Fetches /airo-media.json to discover which media slots have mediaType 'video',
 * then uses a MutationObserver to replace <img> elements referencing those slots
 * with <video> elements (autoplay, muted, loop, playsInline). Reconciles the
 * reverse direction too, so a video→image replacement can't leave a blank area.
 *
 * Loaded synchronously in <head> so the observer is active before React hydrates.
 * Works in both dev and production modes — in dev mode the Vite plugin also handles
 * video patching via HMR, but this script acts as a fallback for direct page loads
 * (e.g. opening the preview link in a new tab without the builder parent frame).
 *
 * Safari notes:
 * - muted/playsinline must be HTML attributes (set before src) + explicit play()
 * - z-index:-1 fill videos paint behind the host's opaque background — clear it
 */
;(function () {
  var SLOT_PREFIX_IMAGES = '/airo-assets/images/'
  var SLOT_PREFIX_VIDEOS = '/airo-assets/videos/'
  var BG_VIDEO_FILL_STYLE = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1;pointer-events:none;'
  var CLEAR_BG_ATTR = 'data-airo-bg-video-clear-bg'
  var mediaTypes = {}
  var committedSlots = {}
  // Per slot: the sequence number (nextMediaSeq) of the read or commit that set mediaTypes[slot].
  var kindSeqs = {}

  // The mediaType values airo-media.json may record (@airo/shared MediaType). Any other value is not a kind:
  // it never reaches mediaTypes, so the slot stays unknown (neither image nor video). Same set as dev-tools
  // MEDIA_SLOT_TYPES.
  var MEDIA_SLOT_TYPES = { image: true, video: true, generated: true, logo: true }

  function isMediaSlotType(value) {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MEDIA_SLOT_TYPES, value)
  }

  // One counter for this script and dev-tools in the same window, so a manifest read, a commit and a hold
  // can be ordered across both patchers. A read takes its number when its request is sent, so a response
  // that resolves late still ranks as old. Same global as dev-tools nextMediaSeq.
  function nextMediaSeq() {
    var current = typeof window.__airoMediaSeq === 'number' ? window.__airoMediaSeq : 0
    window.__airoMediaSeq = current + 1
    return window.__airoMediaSeq
  }

  function configureAutoplayVideo(video) {
    // Keep in lockstep with dev-tools/src/utils/autoplay-video.ts (parity test).
    video.muted = true
    video.defaultMuted = true
    video.autoplay = true
    video.loop = true
    video.playsInline = true
    video.preload = 'auto'
    video.setAttribute('muted', '')
    video.setAttribute('playsinline', '')
    video.setAttribute('webkit-playsinline', '')
    var kick = function () {
      var p = video.play()
      if (p && typeof p.catch === 'function') p.catch(function () {})
    }
    if (video.isConnected) {
      // HAVE_CURRENT_DATA === 2 — mirror TS readyState gate
      if (video.readyState >= 2) {
        kick()
      } else {
        video.addEventListener('loadeddata', kick, { once: true })
        // Also try immediately — Safari sometimes needs the call before loadeddata
        kick()
      }
    } else if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(kick)
    } else {
      kick()
    }
  }

  function prepareBackgroundVideoHost(el) {
    var pos = window.getComputedStyle(el).position
    if (pos === 'static') el.style.position = 'relative'
    el.style.setProperty('background-color', 'transparent', 'important')
    el.setAttribute(CLEAR_BG_ATTR, 'true')
  }

  function restoreBackgroundVideoHost(el) {
    if (!el.getAttribute(CLEAR_BG_ATTR)) return
    el.style.removeProperty('background-color')
    el.removeAttribute(CLEAR_BG_ATTR)
  }

  // Requires the slot to be present in the manifest: an absent entry means
  // "unknown", not "image", and must never downgrade a video to an <img>.
  // Relies on mediaType being required on every slot write (@airo/shared MediaSlot).
  // A slot missing mediaType is skipped at ingest below, so it stays "unknown" and
  // a source-authored <video> for it is left alone rather than swapped.
  function isImageSlot(slotPath) {
    return !!slotPath
      && Object.prototype.hasOwnProperty.call(mediaTypes, slotPath)
      && mediaTypes[slotPath] !== 'video'
  }

  function isVideoSlot(slotPath) {
    return !!slotPath && mediaTypes[slotPath] === 'video'
  }

  function extractSlotPath(url) {
    if (!url) return null
    var prefixes = [SLOT_PREFIX_IMAGES, SLOT_PREFIX_VIDEOS]
    for (var i = 0; i < prefixes.length; i++) {
      var idx = url.indexOf(prefixes[i])
      if (idx !== -1) {
        var after = url.substring(idx + prefixes[i].length)
        return after.split('?')[0]
      }
    }
    return null
  }

  function patchImg(img) {
    if (!img.src) return
    var slotPath = extractSlotPath(img.src)

    if (img.getAttribute('data-airo-video-patched')) {
      // Slot reverted to image — reveal the img, even when its injected video is already
      // gone, then drop only injected videos no patched host owns.
      if (isImageSlot(slotPath)) {
        img.removeAttribute('data-airo-video-patched')
        img.style.display = ''
        removeOrphanedInjectedVideos(img, slotPath)
      }
      return
    }

    if (!isVideoSlot(slotPath)) return

    // Drop this img's stale injected video before inserting a new one (re-render duplicates)
    removeOrphanedInjectedVideos(img, slotPath)

    var videoUrl = img.src.replace(SLOT_PREFIX_IMAGES, SLOT_PREFIX_VIDEOS)
    var video = document.createElement('video')
    video.className = img.className
    video.style.cssText = img.style.cssText
    if (img.width) video.width = img.width
    if (img.height) video.height = img.height
    video.setAttribute('data-airo-video', '')
    video.setAttribute('data-slot', slotPath)
    configureAutoplayVideo(video)
    video.src = videoUrl

    img.setAttribute('data-airo-video-patched', 'true')
    img.style.display = 'none'
    if (img.parentNode) {
      img.parentNode.insertBefore(video, img.nextSibling)
    }
  }

  function patchBgElement(el) {
    var bgImage = window.getComputedStyle(el).backgroundImage
    if (!bgImage || bgImage === 'none') return
    if (bgImage.indexOf(SLOT_PREFIX_IMAGES) === -1 && bgImage.indexOf(SLOT_PREFIX_VIDEOS) === -1) return
    var urlMatch = bgImage.match(/url\(["']?([^"')]+)["']?\)/)
    if (!urlMatch || !urlMatch[1]) return
    var slotPath = extractSlotPath(urlMatch[1])
    if (!isVideoSlot(slotPath)) return

    // If already patched and video exists, just re-hide background (React may have restored it)
    if (el.getAttribute('data-airo-video-bg-patched') === slotPath) {
      el.style.backgroundImage = 'none'
      return
    }

    // Remove any existing bg video to prevent duplicates
    var existing = el.querySelector('video[data-airo-bg-video]')
    if (existing) existing.remove()

    el.style.backgroundImage = 'none'
    el.setAttribute('data-airo-video-bg-patched', slotPath)
    var videoUrl = urlMatch[1].replace(SLOT_PREFIX_IMAGES, SLOT_PREFIX_VIDEOS)
    if (videoUrl.indexOf(SLOT_PREFIX_VIDEOS) === -1) {
      videoUrl = SLOT_PREFIX_VIDEOS + slotPath
    }
    var video = document.createElement('video')
    video.setAttribute('data-airo-bg-video', '')
    video.setAttribute('data-slot', slotPath)
    video.style.cssText = BG_VIDEO_FILL_STYLE
    configureAutoplayVideo(video)
    video.src = videoUrl
    prepareBackgroundVideoHost(el)
    el.insertBefore(video, el.firstChild)
  }

  // Injected <video>s (this script's and dev-tools') carry data-airo-video. Callers skip
  // data-airo-bg-video and data-airo-media-preview nodes first (these carry no marker either);
  // among the remaining slot videos, one without data-airo-video is page source React owns.
  // Cleanup must never remove such a node (dev-tools isInjectedSlotVideo mirrors this).
  function isInjectedSlotVideo(video) {
    return video.hasAttribute('data-airo-video')
  }

  // Remove the injected videos for slotPath in host's parent that no patched host owns: host's
  // own stale sibling or a remount leftover. Only data-airo-video nodes are removed, and another
  // patched host's sibling stays. Every slot-video cleanup that removes by slot goes through here.
  function removeOrphanedInjectedVideos(host, slotPath) {
    var parent = host.parentNode
    if (!parent) return
    var child = parent.firstElementChild
    while (child) {
      var next = child.nextElementSibling
      var previous = child.previousElementSibling
      var ownedByPatchedHost = previous && previous.getAttribute('data-airo-video-patched')
      if (
        child !== host &&
        child.tagName === 'VIDEO' &&
        isInjectedSlotVideo(child) &&
        child.getAttribute('data-slot') === slotPath &&
        !ownedByPatchedHost
      ) {
        child.remove()
      }
      child = next
    }
  }

  // Set by holdPosterPlayback to the source the browser had selected (currentSrc) when the hold began.
  // The hold's load() with preload 'none' makes the browser pick a candidate again without fetching it,
  // so currentSrc can fall back to a first <source> that fails only when fetched; while the hold lasts,
  // the recorded source is the one the video plays. Same attribute name as dev-tools media-slot-dom.ts.
  var HELD_SOURCE_ATTR = 'data-airo-held-src'

  // True when one of the video's <source> children names url (resolved, as currentSrc reports it).
  function videoHasSourceCandidate(video, url) {
    for (var child = video.firstElementChild; child; child = child.nextElementSibling) {
      if (child.tagName === 'SOURCE' && child.hasAttribute('src') && child.src === url) return true
    }
    return false
  }

  // First <source> child with a src: the guess while the browser has selected nothing yet.
  function firstSourceSrc(video) {
    for (var child = video.firstElementChild; child; child = child.nextElementSibling) {
      if (child.tagName === 'SOURCE' && child.getAttribute('src')) return child.getAttribute('src')
    }
    return null
  }

  // The source the browser selected among a video's <source> children, or '' before it has selected
  // one (and in jsdom, which never selects). During a poster hold this is the source recorded when the
  // hold began, while that source is still a candidate.
  function selectedSource(video) {
    if (video.hasAttribute('data-airo-poster-hold')) {
      var held = video.getAttribute(HELD_SOURCE_ATTR)
      if (held && videoHasSourceCandidate(video, held)) return held
    }
    return video.currentSrc || ''
  }

  // The slot a page video plays, or null. The browser plays the src attribute when there is one and
  // then ignores <source> children. Otherwise it plays the <source> it selected (currentSrc): a first
  // source of an unsupported type, or one that fails to load, gives way to a later one. Before the
  // browser has selected one, the first <source> child with a src is the guess, and the selection
  // listeners below re-evaluate. When that URL is not a slot URL (a non-literal src), data-slot names
  // the slot. Mirrors dev-tools videoPlaybackSlot.
  function playbackSlot(video) {
    var url = null
    if (video.hasAttribute('src')) {
      url = video.getAttribute('src')
    } else {
      url = selectedSource(video) || firstSourceSrc(video)
    }
    return extractSlotPath(url) || video.getAttribute('data-slot') || null
  }

  // Events after which the source a video plays can differ: a new selection starts (loadstart), one is
  // loaded (loadedmetadata, canplay), or a <source> fails and the browser moves to the next (error, on
  // the <source>). None bubbles, so the listeners sit on the document in the capture phase. Mirrors
  // dev-tools VIDEO_SELECTION_EVENTS.
  var VIDEO_SELECTION_EVENTS = ['loadstart', 'loadedmetadata', 'canplay', 'error']

  // A selection event names either the video or a failed <source> child; map both to the video.
  function selectionEventVideo(target) {
    if (target instanceof HTMLVideoElement) return target
    if (target instanceof HTMLSourceElement && target.parentElement instanceof HTMLVideoElement) return target.parentElement
    return null
  }

  // Once a held video loads a source (play pressed, or the page called load()), that source is the one
  // it plays and replaces the record, because only a load is a real selection under preload 'none'.
  function noteLoadedVideoSource(video, eventType) {
    if (eventType !== 'loadedmetadata' && eventType !== 'canplay') return
    if (video.hasAttribute('data-airo-poster-hold') && video.currentSrc) video.setAttribute(HELD_SOURCE_ATTR, video.currentSrc)
  }

  function videoPlaysSlot(video, slotPath) {
    return playbackSlot(video) === slotPath
  }

  // Same attribute names as dev-tools media-slot-dom.ts, so either side can undo the other's hold.
  var SOURCE_HOLD_ATTR = 'data-airo-source-hold'
  var PRESERVED_POSTER_ATTR = 'data-airo-preserved-poster'
  // The kind sequence (nextMediaSeq) of the image read a hold rests on, and the slot and kind sequence of the
  // video read that last ended one. A shared hold ends only on a video read newer than its own image read, and
  // a hold starts only on an image read newer than the video read that ended the last hold on that slot, so
  // neither patcher can undo the other's newer decision with an older response or cache.
  var HOLD_SEQ_ATTR = 'data-airo-hold-seq'
  var RELEASED_SLOT_ATTR = 'data-airo-released-slot'
  var RELEASE_SEQ_ATTR = 'data-airo-release-seq'

  function seqAttr(video, attr) {
    var value = Number(video.getAttribute(attr))
    return isFinite(value) ? value : 0
  }

  function kindSeq(slotPath) {
    return kindSeqs[slotPath] || 0
  }

  // A video read newer than the image read the hold rests on.
  function videoKindEndsHold(video, slotPath) {
    return isVideoSlot(slotPath) && kindSeq(slotPath) > seqAttr(video, HOLD_SEQ_ATTR)
  }

  // A video read at least as new as this image read already ended a hold on this slot.
  function releasedByNewerVideoKind(video, slotPath, seq) {
    return video.getAttribute(RELEASED_SLOT_ATTR) === slotPath && seqAttr(video, RELEASE_SEQ_ATTR) >= seq
  }

  // A page video on an image slot keeps its node: the slot image becomes its poster and playback
  // is held. The page's own poster is set aside so releaseSourceVideoHold can put it back.
  function holdSourceVideoOnImageSlot(video, slotPath, seq) {
    if (video.getAttribute(SOURCE_HOLD_ATTR) !== slotPath) {
      releaseSourceVideoHold(video)
      var poster = video.getAttribute('poster')
      if (poster !== null) video.setAttribute(PRESERVED_POSTER_ATTR, poster)
      video.setAttribute(SOURCE_HOLD_ATTR, slotPath)
      video.setAttribute('poster', SLOT_PREFIX_IMAGES + slotPath)
    }
    if (seq > seqAttr(video, HOLD_SEQ_ATTR)) video.setAttribute(HOLD_SEQ_ATTR, String(seq))
    video.removeAttribute(RELEASED_SLOT_ATTR)
    video.removeAttribute(RELEASE_SEQ_ATTR)
    holdPosterPlayback(video)
  }

  // Undo holdSourceVideoOnImageSlot: the page poster comes back only while the installed slot
  // image is still the poster (a poster the page set since then stays). releaseSeq is the video
  // read that ended the hold, recorded so an older image read cannot start it again.
  function releaseSourceVideoHold(video, releaseSeq) {
    var heldSlot = video.getAttribute(SOURCE_HOLD_ATTR)
    if (heldSlot === null) return
    if (releaseSeq) {
      video.setAttribute(RELEASED_SLOT_ATTR, heldSlot)
      video.setAttribute(RELEASE_SEQ_ATTR, String(releaseSeq))
    }
    var poster = video.getAttribute('poster') || ''
    if (poster.indexOf(SLOT_PREFIX_IMAGES) !== -1 && extractSlotPath(poster) === heldSlot) {
      var preserved = video.getAttribute(PRESERVED_POSTER_ATTR)
      if (preserved !== null) video.setAttribute('poster', preserved)
      else video.removeAttribute('poster')
    }
    video.removeAttribute(PRESERVED_POSTER_ATTR)
    video.removeAttribute(SOURCE_HOLD_ATTR)
    video.removeAttribute(HOLD_SEQ_ATTR)
    releasePosterPlayback(video)
  }

  // A page video (React's node: no data-airo-video, -bg-video or -media-preview) whose playback
  // slot is an image slot is held on it. Runs on scans, insertions, changes of the video's own
  // content or data-slot, and selection events; never on a poster change. A release by a newer
  // video read blocks a start from an older image read, so this script and dev-tools cannot
  // re-install each other's releases in a loop.
  function holdSourceVideoIfImageSlot(video) {
    if (isInjectedSlotVideo(video)) return
    if (video.hasAttribute('data-airo-bg-video')) return
    if (video.hasAttribute('data-airo-media-preview')) return
    var slotPath = playbackSlot(video)
    if (!isImageSlot(slotPath)) return
    if (releasedByNewerVideoKind(video, slotPath, kindSeq(slotPath))) return
    holdSourceVideoOnImageSlot(video, slotPath, kindSeq(slotPath))
  }

  function unpatchVideo(video) {
    if (video.hasAttribute('data-airo-bg-video')) return
    // dev-tools owns its provisional preview nodes (data-airo-media-preview)
    if (video.hasAttribute('data-airo-media-preview')) return
    if (!isInjectedSlotVideo(video)) {
      holdSourceVideoIfImageSlot(video)
      return
    }
    var slotPath = video.getAttribute('data-slot') || extractSlotPath(video.src)
    if (!isImageSlot(slotPath)) return

    // The patched host can be an <img> (patchImg's upgrade) or a poster-only <video>
    // (patchVideoPoster's upgrade below) — either can precede our injected sibling.
    var prevHost = video.previousElementSibling
    var patchedHost = prevHost && (prevHost.tagName === 'IMG' || prevHost.tagName === 'VIDEO') && prevHost.getAttribute('data-airo-video-patched')
      ? prevHost
      : null

    if (patchedHost) {
      patchedHost.removeAttribute('data-airo-video-patched')
      patchedHost.style.display = ''
      if (patchedHost.tagName === 'VIDEO') holdPosterPlayback(patchedHost)
    }
    video.remove()
  }

  // Show the poster instead of an autoplaying frame. Leave src and <source> in
  // place so controls can still play them. Mirrors dev-tools holdPosterPlayback.
  function holdPosterPlayback(video) {
    if (video.hasAttribute('data-airo-poster-hold')) return
    if (video.hasAttribute('autoplay') || video.autoplay) {
      video.setAttribute('data-airo-preserved-autoplay', video.getAttribute('autoplay') || '')
    }
    video.setAttribute('data-airo-preserved-preload', video.getAttribute('preload') || '')
    video.setAttribute('data-airo-poster-hold', '')
    if (video.currentSrc) video.setAttribute(HELD_SOURCE_ATTR, video.currentSrc)
    video.removeAttribute('autoplay')
    video.autoplay = false
    video.preload = 'none'
    video.pause()
    video.load()
  }

  // Put back the autoplay and preload a poster hold suspended.
  function releasePosterPlayback(video) {
    if (!video.hasAttribute('data-airo-poster-hold')) return
    video.removeAttribute('data-airo-poster-hold')
    video.removeAttribute(HELD_SOURCE_ATTR)
    var preload = video.getAttribute('data-airo-preserved-preload')
    video.removeAttribute('data-airo-preserved-preload')
    if (preload) video.setAttribute('preload', preload)
    else video.removeAttribute('preload')
    var restoreAutoplay = video.hasAttribute('data-airo-preserved-autoplay')
    if (restoreAutoplay) {
      video.setAttribute('autoplay', video.getAttribute('data-airo-preserved-autoplay') || '')
      video.removeAttribute('data-airo-preserved-autoplay')
      video.autoplay = true
    }
    // Only a paused video reloads to resume autoplay; one the viewer already plays keeps playing.
    if (restoreAutoplay && video.style.display !== 'none' && video.paused) video.load()
  }

  // Page load and observer passes must not pause an ordinary <video> that uses an
  // image slot as its poster. A hold is started only when unpatchVideo reveals a
  // host it upgraded or keeps a source-rendered video on an image slot. Both patchers share
  // these holds, so only an authoritative kind ends one: a slot known to be a video, read after
  // the image read the hold rests on. A kind this script has not read yet is not a transition
  // (dev-tools may have installed the hold from its own manifest), and neither is an older video
  // read. A source-video hold also ends when the node stops playing its slot; any other hold
  // ends once the poster names no slot.
  function holdImagePoster(video) {
    if (video.hasAttribute('data-airo-video')) return
    if (video.hasAttribute('data-airo-bg-video')) return
    if (video.hasAttribute('data-airo-media-preview')) return
    var heldSlot = video.getAttribute(SOURCE_HOLD_ATTR)
    if (heldSlot !== null) {
      if (videoKindEndsHold(video, heldSlot)) releaseSourceVideoHold(video, kindSeq(heldSlot))
      else if (!videoPlaysSlot(video, heldSlot)) releaseSourceVideoHold(video)
      return
    }
    var posterSlot = extractSlotPath(video.getAttribute('poster') || '')
    if (posterSlot && !isVideoSlot(posterSlot)) return
    if (video.style.display === 'none') return
    releasePosterPlayback(video)
  }

  // The video's own content already represents this slot (not a poster-only
  // match) — nothing to insert. Only the source it plays counts (see playbackSlot),
  // never an ignored or fallback <source> (mirrors dev-tools videoOwnSrcMatchesSlot).
  function posterOwnContentMatches(video, posterSlot) {
    return !!posterSlot && videoPlaysSlot(video, posterSlot)
  }

  // Upgrade a poster-only video host (not one of our injected/background/preview
  // nodes) to a video sibling if its poster's slot is mediaType 'video'. A host
  // already patched for a different poster slot is retargeted to the current one.
  function patchVideoPoster(video) {
    if (video.hasAttribute('data-airo-video')) return
    if (video.hasAttribute('data-airo-bg-video')) return
    if (video.hasAttribute('data-airo-media-preview')) return

    var posterSlot = extractSlotPath(video.getAttribute('poster') || '')
    var ownMatches = posterOwnContentMatches(video, posterSlot)
    var sibling = video.nextElementSibling
    var injectedSibling = sibling && sibling.tagName === 'VIDEO' && sibling.hasAttribute('data-airo-video') ? sibling : null

    if (video.getAttribute('data-airo-video-patched')) {
      if (isVideoSlot(posterSlot) && !ownMatches && injectedSibling && injectedSibling.getAttribute('data-slot') === posterSlot) return
      if (injectedSibling) injectedSibling.remove()
      video.removeAttribute('data-airo-video-patched')
      video.style.display = ''
      // Mirrors dev-tools patchVideoPosterHost: revealing this host can resume its own
      // (unrelated) autoplaying content, which must stay held while its poster slot is
      // still an image — otherwise unpatchVideo's hold is the only path that applies it.
      if (posterSlot && isImageSlot(posterSlot) && !ownMatches) holdPosterPlayback(video)
    }

    if (!isVideoSlot(posterSlot) || ownMatches) return

    var parent = video.parentNode
    if (!parent) return

    // Drop only this host's injected video: its next sibling, or a remount leftover
    // whose previous sibling is no longer a patched host. Another host's video in the
    // same parent stays.
    removeOrphanedInjectedVideos(video, posterSlot)

    var inserted = document.createElement('video')
    inserted.className = video.className
    inserted.style.cssText = video.style.cssText
    if (video.width) inserted.width = video.width
    if (video.height) inserted.height = video.height
    inserted.setAttribute('data-airo-video', '')
    inserted.setAttribute('data-slot', posterSlot)
    configureAutoplayVideo(inserted)
    inserted.src = SLOT_PREFIX_VIDEOS + posterSlot

    parent.insertBefore(inserted, video.nextSibling)
    video.setAttribute('data-airo-video-patched', 'true')
    // The original keeps playing (possibly with audio) once hidden unless its
    // playback is suspended first — mirrors dev-tools previewMediaSlot's
    // video-poster-to-video branch, which holds the original before hiding it.
    holdPosterPlayback(video)
    video.style.display = 'none'
  }

  function unpatchBgElement(el) {
    var slotPath = el.getAttribute('data-airo-video-bg-patched')
    if (!isImageSlot(slotPath)) return
    var bgVideo = el.querySelector('video[data-airo-bg-video]')
    if (bgVideo) bgVideo.remove()
    el.removeAttribute('data-airo-video-bg-patched')
    restoreBackgroundVideoHost(el)
    el.style.backgroundImage = 'url(' + JSON.stringify(SLOT_PREFIX_IMAGES + slotPath) + ')'
  }

  function patchAll() {
    document.querySelectorAll('video').forEach(unpatchVideo)
    document.querySelectorAll('video').forEach(patchVideoPoster)
    document.querySelectorAll('video').forEach(holdImagePoster)
    document.querySelectorAll('[data-airo-video-bg-patched]').forEach(unpatchBgElement)
    document.querySelectorAll('img').forEach(patchImg)
    // Check elements with inline background styles or already-patched elements
    document.querySelectorAll('[style*="background"], [data-airo-video-bg-patched]').forEach(patchBgElement)
    // Also scan all elements for CSS-class-based background-images referencing our slot prefixes.
    // patchBgElement uses getComputedStyle internally and bails early if no matching URL is found,
    // so this is safe but slightly more expensive — only run when we have video slots.
    var hasVideoSlots = false
    for (var k in mediaTypes) {
      if (isVideoSlot(k)) { hasVideoSlots = true; break }
    }
    if (hasVideoSlots) {
      document.querySelectorAll('section, div, header, main, [class*="hero"], [class*="banner"], [class*="background"]').forEach(function (el) {
        if (!el.getAttribute('data-airo-video-bg-patched') && !el.hasAttribute('style')) {
          patchBgElement(el)
        }
      })
    }
  }

  window.airoSetMediaSlotType = function (slotPath, mediaType) {
    if (slotPath && isMediaSlotType(mediaType)) {
      mediaTypes[slotPath] = mediaType // dev-tools commits a type after our load-time manifest read; without this the next observer pass reverts its swap
      committedSlots[slotPath] = mediaType
      kindSeqs[slotPath] = nextMediaSeq()
    }
  }

  // dev-tools passes on a type it read from the manifest or a hot update, with the sequence number of that
  // read. It is ingested like a manifest response, never as a commit, so a later poll of another kind still
  // applies, and a response of ours sent before that read cannot overwrite it. A separate name, so a preview
  // never sends this to an older script as a commit.
  window.airoIngestMediaSlotType = function (slotPath, mediaType, seq) {
    if (!slotPath) return
    ingestManifestType(slotPath, mediaType, typeof seq === 'number' && isFinite(seq) ? seq : nextMediaSeq())
  }

  // Every manifest kind (both fetch sites and the dev-tools hand-off) routes through here. Only a
  // known mediaType is a kind. A read older than the one that set the slot's kind may only refine
  // the exact type of that same kind; it never changes or restores a kind. A dev-tools commit outranks manifest responses of the other kind (video vs any image kind) — the
  // in-flight initial fetch, or a poll that has not caught up — but only until the manifest agrees
  // on the kind, after which the slot rejoins normal synchronization so a later change of kind is
  // not ignored for the rest of the session. Kind, not exact type: dev-tools commits 'image' for
  // every image write and the manifest may record it as e.g. 'generated' (dev-tools mirrors this).
  function ingestManifestType(slotPath, mediaType, seq) {
    if (!isMediaSlotType(mediaType)) return false
    var current = mediaTypes[slotPath]
    if (seq < kindSeq(slotPath) && (current === undefined || (current === 'video') !== (mediaType === 'video'))) return false
    if (committedSlots[slotPath]) {
      if ((committedSlots[slotPath] === 'video') !== (mediaType === 'video')) return false
      delete committedSlots[slotPath]
    }
    if (seq > kindSeq(slotPath)) kindSeqs[slotPath] = seq
    if (mediaTypes[slotPath] === mediaType) return false
    mediaTypes[slotPath] = mediaType
    return true
  }

  // A manifest response is a JSON object of slot entries; anything else carries no kinds.
  function manifestEntries(manifest) {
    var entries = []
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return entries
    for (var key in manifest) {
      if (!Object.prototype.hasOwnProperty.call(manifest, key)) continue
      var entry = manifest[key]
      if (entry && typeof entry === 'object') entries.push([key, entry.mediaType])
    }
    return entries
  }

  // Fetch manifest then start observing
  var initialManifestSeq = nextMediaSeq()
  fetch('/airo-media.json')
    .then(function (res) {
      if (!res.ok) return {}
      return res.json()
    })
    .then(function (manifest) {
      var initialEntries = manifestEntries(manifest)
      for (var n = 0; n < initialEntries.length; n++) {
        ingestManifestType(initialEntries[n][0], initialEntries[n][1], initialManifestSeq)
      }
      // Patch existing images
      patchAll()
      // Observe future DOM changes — childList for new nodes, attributes for style changes
      var isPatching = false
      var observer = new MutationObserver(function (mutations) {
        if (isPatching) return
        isPatching = true
        try {
        for (var i = 0; i < mutations.length; i++) {
          var mutation = mutations[i]
          if (mutation.type === 'childList') {
            if (mutation.target instanceof HTMLVideoElement) {
              var sourceChildChanged = false
              for (var a = 0; a < mutation.addedNodes.length && !sourceChildChanged; a++) {
                if (mutation.addedNodes[a] instanceof HTMLSourceElement) sourceChildChanged = true
              }
              for (var r = 0; r < mutation.removedNodes.length && !sourceChildChanged; r++) {
                if (mutation.removedNodes[r] instanceof HTMLSourceElement) sourceChildChanged = true
              }
              if (sourceChildChanged) {
                // A <source> inserted, removed, or replaced under this video changes
                // what its own content represents — reconcile the host, not just its
                // own src/poster attributes.
                patchVideoPoster(mutation.target)
                holdSourceVideoIfImageSlot(mutation.target)
                holdImagePoster(mutation.target)
              }
            }
            var added = mutation.addedNodes
            for (var j = 0; j < added.length; j++) {
              var node = added[j]
              if (node instanceof HTMLImageElement) {
                patchImg(node)
              } else if (node instanceof HTMLVideoElement) {
                unpatchVideo(node)
                patchVideoPoster(node)
                holdImagePoster(node)
              } else if (node instanceof HTMLElement) {
                node.querySelectorAll('video').forEach(function (v) {
                  unpatchVideo(v)
                  patchVideoPoster(v)
                  holdImagePoster(v)
                })
                node.querySelectorAll('img').forEach(patchImg)
                // Check added elements for background-image video slots
                patchBgElement(node)
                node.querySelectorAll('[style*="background"]').forEach(patchBgElement)
              }
            }
          } else if (mutation.type === 'attributes' && mutation.attributeName === 'data-slot') {
            // React can reuse a video for another slot by changing only data-slot (a non-literal
            // src keeps its URL): that decides which slot the node plays, so reconcile the hold.
            if (mutation.target instanceof HTMLVideoElement) {
              patchVideoPoster(mutation.target)
              holdSourceVideoIfImageSlot(mutation.target)
              holdImagePoster(mutation.target)
            }
          } else if (mutation.type === 'attributes' && (mutation.attributeName === 'style' || mutation.attributeName === 'poster' || mutation.attributeName === 'src' || mutation.attributeName === 'srcset')) {
            var target = mutation.target
            if (mutation.attributeName === 'poster' && target instanceof HTMLVideoElement) {
              // A poster change may only end a hold, never start one (see holdSourceVideoIfImageSlot).
              patchVideoPoster(target)
              holdImagePoster(target)
            } else if (mutation.attributeName === 'src' && target instanceof HTMLVideoElement) {
              // The video's own content, not just its poster, decides whether it's a
              // poster-only match — re-evaluate when that content's src changes too.
              patchVideoPoster(target)
              holdSourceVideoIfImageSlot(target)
              holdImagePoster(target)
            } else if (
              (mutation.attributeName === 'src' || mutation.attributeName === 'srcset') &&
              target instanceof HTMLSourceElement
            ) {
              // A bare <video><source> (no <picture> wrapper — not supported by this
              // script) reconciles via the video host its content represents.
              var sourceVideo = target.closest('video')
              if (sourceVideo) {
                patchVideoPoster(sourceVideo)
                holdSourceVideoIfImageSlot(sourceVideo)
                holdImagePoster(sourceVideo)
              }
            } else if (target instanceof HTMLElement) {
              // Re-check: React may have re-rendered and set background-image back
              // Remove stale patch flag so patchBgElement re-evaluates
              if (target.getAttribute('data-airo-video-bg-patched')) {
                var bg = target.style.backgroundImage
                if (bg && bg !== 'none' && (bg.indexOf(SLOT_PREFIX_IMAGES) !== -1 || bg.indexOf(SLOT_PREFIX_VIDEOS) !== -1)) {
                  target.removeAttribute('data-airo-video-bg-patched')
                  patchBgElement(target)
                }
              } else {
                patchBgElement(target)
              }
            }
          }
        }
        } finally {
          isPatching = false
        }
      })
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'poster', 'src', 'srcset', 'data-slot']
      })

      // The browser's source selection is no DOM mutation: re-evaluate the video when it moves.
      var onVideoSelection = function (event) {
        var selectedVideo = selectionEventVideo(event.target)
        if (!selectedVideo) return
        noteLoadedVideoSource(selectedVideo, event.type)
        patchVideoPoster(selectedVideo)
        holdSourceVideoIfImageSlot(selectedVideo)
        holdImagePoster(selectedVideo)
      }
      for (var e = 0; e < VIDEO_SELECTION_EVENTS.length; e++) {
        document.addEventListener(VIDEO_SELECTION_EVENTS[e], onVideoSelection, true)
      }

      // Re-fetch manifest periodically to pick up changes (dev mode only — HMR may not work due to CORS)
      // Use __AIRO_DEV_MODE__ flag set by dev-supervisor, falling back to localhost check
      var isDevMode = window.__AIRO_DEV_MODE__ === true || location.hostname === 'localhost' || location.hostname === '127.0.0.1'
      if (isDevMode) {
        var pollFailures = 0
        var pollIntervalId = setInterval(function () {
          var pollSeq = nextMediaSeq()
          fetch('/airo-media.json').then(function (r) {
            if (!r.ok) return {}
            return r.json()
          }).then(function (m) {
            pollFailures = 0
            var changed = false
            var pollEntries = manifestEntries(m)
            for (var k = 0; k < pollEntries.length; k++) {
              if (ingestManifestType(pollEntries[k][0], pollEntries[k][1], pollSeq)) {
                changed = true
              }
            }
            if (changed) patchAll()
          }).catch(function (err) {
            pollFailures++
            if (pollFailures === 1) {
              // eslint-disable-next-line no-console
              console.warn('[airo-video-slots] manifest poll failed:', err.message || err)
            }
            if (pollFailures >= 5) {
              clearInterval(pollIntervalId)
            }
          })
        }, 3000)
      }
    })
    .catch(function () {
      // Manifest not available — no video slots to patch
    })
})()
