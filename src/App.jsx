import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { catalogue } from './config';
import { useFlipbook } from './lib/useFlipbook';
import { loadSvg } from './lib/svgLoader';
import Flipbook from './components/Flipbook';
import ContentsModal from './components/ContentsModal';
import ThumbnailsModal from './components/ThumbnailsModal';
import ShareModal from './components/ShareModal';
import {
  IconBook,
  IconMenu,
  IconGrid,
  IconPlay,
  IconPause,
  IconZoomIn,
  IconZoomOut,
  IconMusic,
  IconMaximize,
  IconMinimize,
  IconShare,
} from './components/icons';

const ZOOM_MIN = 0.75;
const ZOOM_MAX = 2.25;
const ZOOM_STEP = 0.25;
const AUTOPLAY_MS = 3200;

export default function App() {
  const [pages] = useState(() => catalogue.pages);
  const [tocOpen, setTocOpen] = useState(false);
  const [thumbsOpen, setThumbsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [focusGroup, setFocusGroup] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [pageInput, setPageInput] = useState(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [bgmOn, setBgmOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const bgmRef = useRef(null);
  const toastTimer = useRef(null);

  const flip = useFlipbook(pages.length, { duration: 860 });

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2600);
  }, []);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Sync fullscreen state with browser
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Ambient Web Audio BGM loop
  useEffect(() => {
    if (!bgmOn) {
      if (bgmRef.current) {
        clearInterval(bgmRef.current.timer);
        bgmRef.current.ctx.close().catch(() => {});
        bgmRef.current = null;
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.06;
    master.connect(ctx.destination);

    const chords = [
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
    ];
    let step = 0;

    const playChord = () => {
      const notes = chords[step % chords.length];
      step += 1;
      const now = ctx.currentTime;
      notes.forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.35, now + 0.6);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 3.5);
      });
    };

    playChord();
    const timer = setInterval(playChord, 3400);
    bgmRef.current = { ctx, timer };

    return () => {
      clearInterval(timer);
      ctx.close().catch(() => {});
      bgmRef.current = null;
    };
  }, [bgmOn]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Preload all SVG pages on initial load
  useEffect(() => {
    let cancelled = false;
    let done = 0;
    const total = pages.length || 1;

    Promise.allSettled(
      pages.map((p) =>
        loadSvg(p.src).finally(() => {
          if (cancelled) return;
          done += 1;
          setLoadProgress(Math.round((done / total) * 100));
        })
      )
    ).then(() => {
      if (!cancelled) {
        setLoadProgress(100);
        setTimeout(() => !cancelled && setReady(true), 220);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pages]);

  // Build Table of Contents entries from config or pages list
  const tocEntries = useMemo(() => {
    if (Array.isArray(catalogue.contents) && catalogue.contents.length > 0) {
      return catalogue.contents;
    }
    return pages.map((p, i) => ({
      page: i,
      label: p.title || `Page ${i + 1}`,
      note:
        i === 0
          ? 'Front cover · single page'
          : i === pages.length - 1
          ? 'Back cover · single page'
          : `Page ${i + 1} · soft vector SVG`,
    }));
  }, [pages]);

  // Autoplay interval
  useEffect(() => {
    if (!autoplay) return;
    const id = setInterval(() => {
      if (flip.isAnimating) return;
      if (flip.canNext) {
        flip.next('br');
      } else {
        flip.reset();
      }
    }, AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [autoplay, flip]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (tocOpen || shareOpen) return;
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        if (flip.canNext) flip.next('br');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (flip.canPrev) flip.prev('bl');
      } else if (e.key === 'Home') {
        e.preventDefault();
        flip.reset();
      } else if (e.key === 'End') {
        e.preventDefault();
        flip.goTo(flip.maxTurn);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tocOpen, shareOpen, flip]);

  const zoomIn = () =>
    setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)));
  const zoomOut = () =>
    setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)));
  const resetZoom = () => setZoom(1);

  const handleSelectToc = (entry) => {
    setAutoplay(false);
    flip.goToPage(entry.page);
    if (entry.target) {
      setFocusGroup(entry.target);
    } else {
      setFocusGroup(null);
    }
  };

  // Allow user to upload custom .svg files directly into the flipbook
  const handleUploadFiles = async (e) => {
    const files = [...(e.target.files || [])].filter(
      (f) => f.name.toLowerCase().endsWith('.svg') || f.type === 'image/svg+xml'
    );
    e.target.value = '';
    if (!files.length) {
      showToast('Please select one or more .svg files');
      return;
    }

    try {
      const added = [];
      for (const file of files) {
        const text = await file.text();
        const key = `uploaded://${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 7)}-${file.name}`;
        registerInlineSvg(key, text);
        const cleanTitle = file.name
          .replace(/\.svg$/i, '')
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        added.push({ src: key, title: cleanTitle });
      }

      const startIdx = pages.length;
      setPages((prev) => [...prev, ...added]);
      showToast(
        added.length === 1
          ? `Added "${added[0].title}" (vector SVG)`
          : `Added ${added.length} SVG pages`
      );
      setTimeout(() => flip.goToPage(startIdx), 80);
    } catch (err) {
      showToast(err.message || 'Could not load SVG file');
    }
  };

  const currentPageNum = (flip.currentPages[0] ?? 0) + 1;
  const totalPagesStr = String(pages.length).padStart(2, '0');

  const commitPageInput = () => {
    if (pageInput == null) return;
    const num = parseInt(pageInput, 10);
    setPageInput(null);
    if (!Number.isNaN(num) && num >= 1 && num <= pages.length) {
      setAutoplay(false);
      flip.goToPage(num - 1);
    }
  };

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return catalogue.link;
    return window.location.href;
  }, []);

  return (
    <div className="app">
      {!ready && (
        <div className="preloader" role="status" aria-live="polite">
          <div className="preloader__card">
            <div className="preloader__icon">
              <IconBook width={26} height={26} />
            </div>
            <div className="preloader__title">
              {catalogue.issuer} — {catalogue.title}
            </div>
            <div className="preloader__bar">
              <div
                className="preloader__fill"
                style={{ width: `${Math.max(8, loadProgress)}%` }}
              />
            </div>
            <div className="preloader__meta">
              Loading catalogue · {loadProgress}%
            </div>
          </div>
        </div>
      )}
      {/* External Top Bar & Controls (outside the flipbook, in the same window) */}
      <header className="topbar">
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            <IconBook width={20} height={20} />
          </div>
          <div className="brand__text">
            <div className="brand__title">
              {catalogue.issuer} — {catalogue.title}
            </div>
            <div className="brand__sub">
              {catalogue.subtitle} · {catalogue.edition}
            </div>
          </div>
        </div>

        <nav className="toolbar" aria-label="Catalogue controls">
          <button
            type="button"
            className="tool"
            onClick={() => setTocOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={tocOpen}
            title="Table of contents"
          >
            <IconMenu />
            <span className="tool__label">Contents</span>
          </button>

          <button
            type="button"
            className="tool"
            onClick={() => setThumbsOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={thumbsOpen}
            title="Page thumbnails"
          >
            <IconGrid />
            <span className="tool__label">Thumbnails</span>
          </button>

          <button
            type="button"
            className="tool"
            aria-pressed={autoplay}
            onClick={() => {
              setAutoplay((a) => {
                const nextState = !a;
                showToast(nextState ? 'Autoplay enabled' : 'Autoplay paused');
                return nextState;
              });
            }}
            title={autoplay ? 'Pause autoplay' : 'Start autoplay'}
          >
            {autoplay ? <IconPause /> : <IconPlay />}
            <span className="tool__label">
              {autoplay ? 'Autoplay On' : 'Autoplay'}
            </span>
          </button>

          <div className="tool-divider" aria-hidden="true" />

          <button
            type="button"
            className="tool"
            onClick={zoomOut}
            disabled={zoom <= ZOOM_MIN}
            aria-label="Zoom out"
            title="Zoom out (-)"
          >
            <IconZoomOut />
          </button>

          <button
            type="button"
            className="tool zoom-readout"
            onClick={resetZoom}
            title="Reset zoom (0)"
            aria-label={`Current zoom ${Math.round(zoom * 100)} percent. Click to reset.`}
          >
            {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            className="tool"
            onClick={zoomIn}
            disabled={zoom >= ZOOM_MAX}
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            <IconZoomIn />
          </button>

          <div className="tool-divider" aria-hidden="true" />

          <button
            type="button"
            className="tool"
            aria-pressed={bgmOn}
            onClick={() => {
              setBgmOn((b) => {
                const next = !b;
                showToast(next ? 'Background music on' : 'Background music off');
                return next;
              });
            }}
            title={bgmOn ? 'Mute background music' : 'Play background music'}
          >
            <IconMusic />
            <span className="tool__label">{bgmOn ? 'BGM On' : 'BGM'}</span>
          </button>

          <button
            type="button"
            className="tool"
            aria-pressed={isFullscreen}
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <IconMinimize /> : <IconMaximize />}
          </button>

          <button
            type="button"
            className="tool"
            onClick={() => setShareOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={shareOpen}
            title="Share catalogue"
          >
            <IconShare />
            <span className="tool__label">Share</span>
          </button>
        </nav>
      </header>

      {/* Flipbook Stage */}
      <Flipbook
        pages={pages}
        flip={flip}
        zoom={zoom}
        hardcover={false}
        focusGroup={focusGroup}
        onToast={showToast}
      />

      {/* Floating Page Indicator (bottom-left) */}
      <div className="pager-dock">
        <div className="pager">
          <span>PAGE</span>
          <input
            type="text"
            inputMode="numeric"
            className="pager-input"
            aria-label="Current page number"
            value={
              pageInput != null
                ? pageInput
                : String(currentPageNum).padStart(2, '0')
            }
            onFocus={(e) => {
              setPageInput(String(currentPageNum));
              e.target.select();
            }}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setPageInput(null);
                e.currentTarget.blur();
              }
            }}
            onBlur={commitPageInput}
          />
          <span>/ {totalPagesStr}</span>
        </div>
      </div>

      {/* Table of Contents Popup Modal */}
      <ContentsModal
        open={tocOpen}
        onClose={() => setTocOpen(false)}
        entries={tocEntries}
        currentPages={flip.currentPages}
        onSelect={handleSelectToc}
      />

      {/* Thumbnails Popup Modal */}
      <ThumbnailsModal
        open={thumbsOpen}
        onClose={() => setThumbsOpen(false)}
        pages={pages}
        currentPages={flip.currentPages}
        onSelect={(pageIdx) => {
          setAutoplay(false);
          flip.goToPage(pageIdx);
        }}
      />

      {/* Share Modal */}
      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        url={shareUrl}
        title={`${catalogue.issuer} — ${catalogue.title}`}
        description={`Explore the interactive ${catalogue.title} (${catalogue.subtitle}) digital flipbook catalogue:`}
        toast={showToast}
      />

      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
