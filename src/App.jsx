import { useCallback, useEffect, useRef, useState } from 'react';
import { GALLERY, SITE, SPECS, TRUCKS } from './config.js';
import { boom, rev, setSound } from './audio.js';
import Garage from './garage/Garage.jsx';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const low = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
const LINKS = [['home', 'Home'], ['trucks', 'Trucks'], ['garage', 'Garage'], ['gallery', 'Gallery'], ['about', 'About'], ['contact', 'Contact']];

/** True once the element has scrolled into view */
function useSeen(threshold = 0.2) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    }, { threshold });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen];
}

function Loader({ progress, done }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setGone(true), 900);
    return () => clearTimeout(t);
  }, [done]);
  if (gone) return null;
  return (
    <div className={`loader ${done ? 'is-done' : ''}`} role="status" aria-label="Loading">
      <div className="loader-in">
        <p className="loader-brand">{SITE.brand}</p>
        <div className="tach" aria-hidden="true">
          {Array.from({ length: 28 }, (_, i) => <i key={i} className={i / 28 < progress ? 'on' : ''} />)}
        </div>
      </div>
    </div>
  );
}

function Nav({ sound, onSound }) {
  const [open, setOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const [active, setActive] = useState('home');
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 60);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: '-45% 0px -50% 0px' });
    LINKS.forEach(([id]) => io.observe(document.getElementById(id)));
    return () => {
      window.removeEventListener('scroll', onScroll);
      io.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  return (
    <header className={`nav ${solid ? 'is-solid' : ''} ${open ? 'is-open' : ''}`}>
      <a className="brand" href="#home">{SITE.brand}</a>
      <nav id="menu" aria-label="Main">
        {LINKS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined} onClick={() => setOpen(false)}>{label}</a>
        ))}
      </nav>
      <button className={`sound ${sound ? 'on' : ''}`} aria-pressed={sound} onClick={onSound}>
        <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>
        Sound {sound ? 'on' : 'off'}
      </button>
      <button className="burger" aria-expanded={open} aria-controls="menu" aria-label="Menu" onClick={() => setOpen(!open)}><i /><i /></button>
    </header>
  );
}

function Hero({ onProgress, onReady, ready }) {
  const canvas = useRef(null);
  const section = useRef(null);
  const api = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        onProgress(0.15);
        const [{ createHero }] = await Promise.all([
          import('./three/hero.js'),
          // Liveries are painted to a canvas, so the font must be ready first
          document.fonts.load('italic 800 40px "Barlow Condensed"').catch(() => {}),
        ]);
        if (dead) return;
        onProgress(0.5);
        await new Promise((r) => setTimeout(r, 40));
        const hero = createHero(canvas.current, { low, reduced, onBlast: () => boom() });
        api.current = hero;
        onProgress(0.75);
        await hero.prepare();
        if (dead) return;
        if (import.meta.env.DEV) window.__hero = hero;
      } catch (err) {
        console.warn('3D scene unavailable, showing the still image instead.', err);
        if (!dead) setFailed(true);
      }
      if (dead) return;
      onProgress(1);
      setTimeout(() => !dead && onReady(), 180);
    })();
    return () => {
      dead = true;
      api.current?.dispose();
      api.current = null;
    };
  }, [onProgress, onReady]);

  useEffect(() => {
    if (!ready || failed) return;
    const hero = api.current;
    hero?.start();
    const io = new IntersectionObserver(([e]) => hero?.setVisible(e.isIntersecting));
    io.observe(section.current);
    const onScroll = () => hero?.setScroll(Math.min(window.scrollY / window.innerHeight, 1));
    const onMove = (e) => hero?.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    window.addEventListener('scroll', onScroll, { passive: true });
    if (!low) window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onMove);
    };
  }, [ready, failed]);

  return (
    <section id="home" ref={section} className={`hero ${ready ? 'is-ready' : ''}`}>
      {failed
        ? <img className="hero-canvas" src={GALLERY[0].src} alt="" />
        : <canvas ref={canvas} className="hero-canvas" role="img" aria-label="Two trophy trucks flying through the air in front of a massive desert explosion" />}
      <div className="hero-shade" aria-hidden="true" />
      <div className="hero-flash" aria-hidden="true" />
      <div className="hero-copy">
        <h1><span>Built for</span> <span>chaos.</span></h1>
        <a className="explore" href="#trucks" onPointerEnter={rev}>Explore</a>
      </div>
    </section>
  );
}

function Counter({ value, run }) {
  const [n, setN] = useState(reduced ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (!run) return;
    if (reduced) {
      setN(value);
      return;
    }
    const a = from.current;
    const t0 = performance.now();
    let raf;
    const tick = (t) => {
      const k = Math.min(Math.max((t - t0) / 900, 0), 1);
      const v = Math.round(a + (value - a) * (1 - Math.pow(1 - k, 4)));
      from.current = v;
      setN(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, run]);
  return <>{n.toLocaleString('en-US')}</>;
}

function Trucks() {
  const [index, setIndex] = useState(0);
  const [travel, setTravel] = useState(50);
  const [error, setError] = useState(false);
  const [specRef, specSeen] = useSeen(0.15);
  const canvas = useRef(null);
  const room = useRef(null);
  const want = useRef(0);
  const truck = TRUCKS[index];

  useEffect(() => {
    let dead = false;
    let loading = false;
    const io = new IntersectionObserver(async ([e]) => {
      const near = e.isIntersecting;
      if (near && !room.current && !loading) {
        loading = true;
        try {
          const { createShowroom } = await import('./three/showroom.js');
          await document.fonts.load('italic 800 40px "Barlow Condensed"').catch(() => {});
          if (dead) return;
          room.current = createShowroom(canvas.current, { low, reduced });
          room.current.select(want.current);
        } catch (err) {
          console.warn('Showroom unavailable.', err);
          if (!dead) setError(true);
          return;
        }
      }
      room.current?.setVisible(near);
    }, { rootMargin: '200px' });
    io.observe(canvas.current);
    return () => {
      dead = true;
      io.disconnect();
      room.current?.dispose();
      room.current = null;
    };
  }, []);

  const pick = (i) => {
    want.current = i;
    setIndex(i);
    room.current?.select(i);
    rev();
  };

  return (
    <section id="trucks" className="trucks">
      <div className="picker" role="group" aria-label="Choose a truck">
        {TRUCKS.map((t, i) => (
          <button key={t.id} aria-pressed={i === index} onClick={() => pick(i)} style={{ '--c': t.livery.base, '--a': t.livery.accent }}>
            <b>{t.number}</b>{t.name}
          </button>
        ))}
      </div>
      <div className="bay">
        <p className="ghost" aria-hidden="true" key={truck.id}>{truck.name}</p>
        <canvas ref={canvas} tabIndex={0} role="img" aria-label={`3D model of ${truck.name}. Drag, or use the left and right arrow keys, to turn it.`} />
        {error && <p className="bay-error">The 3D view needs WebGL, which is turned off in this browser.</p>}
        <label className="travel">
          <span>Suspension</span>
          <input type="range" min="0" max="100" value={travel} aria-valuetext={`${travel}% compressed`}
            onChange={(e) => { setTravel(+e.target.value); room.current?.setTravel(e.target.value / 100); }} />
          <span className="ends"><i>Full droop</i><i>Bottomed out</i></span>
        </label>
      </div>
      <div className="sheet" ref={specRef}>
        <div className="sheet-copy" aria-live="polite">
          <h2>{truck.tagline}</h2>
          <p>{truck.copy}</p>
        </div>
        <dl className={`specs ${specSeen ? 'is-in' : ''}`}>
          {SPECS.map((s, i) => (
            <div key={s.key} className="spec" style={{ '--i': i, '--v': specSeen ? truck.specs[s.key] / s.max : 0 }}>
              <dt>{s.label}</dt>
              <dd><Counter value={truck.specs[s.key]} run={specSeen} /><small>{s.unit}</small></dd>
              <span className="meter" aria-hidden="true" />
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Gallery() {
  const [at, setAt] = useState(null);
  const dlg = useRef(null);
  const [ref, seen] = useSeen(0.08);
  const open = (i) => {
    setAt(i);
    dlg.current.showModal();
  };
  const step = useCallback((d) => setAt((v) => (v + d + GALLERY.length) % GALLERY.length), []);
  return (
    <section id="gallery" className="gallery" ref={ref}>
      <h2>Frozen mid-disaster</h2>
      <div className={`grid ${seen ? 'is-in' : ''}`}>
        {GALLERY.map((g, i) => (
          <button key={g.src} className={`shot s${i + 1}`} style={{ '--i': i }} onClick={() => open(i)}>
            <img src={g.src} alt={g.alt} loading="lazy" decoding="async" width="1600" height="1000" />
            <span>{g.title}</span>
          </button>
        ))}
      </div>
      <dialog ref={dlg} className="lightbox" aria-label="Gallery image" onClose={() => setAt(null)}
        onClick={(e) => e.target === dlg.current && dlg.current.close()}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}>
        {at !== null && (
          <figure>
            <img src={GALLERY[at].src} alt={GALLERY[at].alt} />
            <figcaption>
              <span>{GALLERY[at].title}</span>
              <button onClick={() => step(-1)}>Previous</button>
              <button onClick={() => step(1)}>Next</button>
              <button onClick={() => dlg.current.close()}>Close</button>
            </figcaption>
          </figure>
        )}
      </dialog>
    </section>
  );
}

function About() {
  const [ref, seen] = useSeen(0.2);
  return (
    <section id="about" className={`about ${seen ? 'is-in' : ''}`} ref={ref}>
      <h2>The desert always hits back. We build for the second punch.</h2>
      <div className="about-text">
        <p>{SITE.brand} is a desert racing concept shop. Every truck starts with one question: what happens when the landing goes wrong?</p>
        <p>So the chassis comes first, then the suspension, then the power. Bodywork goes on last, because it is the first thing the desert takes.</p>
        <p>The result is a machine that looks best sideways, covered in silt, with one headlight still burning.</p>
      </div>
    </section>
  );
}

function Contact() {
  const [note, setNote] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = `${f.get('message')}\n\n${f.get('name')}`;
    window.location.href = `mailto:${SITE.email}?subject=${encodeURIComponent(`Message from ${f.get('name')}`)}&body=${encodeURIComponent(body)}`;
    setNote(`Your email app should open with the message ready to send. If it doesn't, write to ${SITE.email}.`);
  };
  return (
    <section id="contact" className="contact">
      <div>
        <h2>Got a bad idea? Good.</h2>
        <p>Tell us what you want to build, break or jump.</p>
        <a className="mail" href={`mailto:${SITE.email}`}>{SITE.email}</a>
      </div>
      <form onSubmit={submit}>
        <label>Name<input name="name" autoComplete="name" required /></label>
        <label>Message<textarea name="message" rows="5" required /></label>
        <button className="explore" type="submit">Write email</button>
        <p className="note" role="status">{note}</p>
      </form>
    </section>
  );
}

export default function App() {
  const [progress, setProgress] = useState(0.05);
  const [ready, setReady] = useState(false);
  const [sound, setSoundOn] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const toggle = () => {
    setSound(!sound);
    setSoundOn(!sound);
  };
  return (
    <>
      <a className="skip" href="#trucks">Skip to content</a>
      <Loader progress={progress} done={ready} />
      <Nav sound={sound} onSound={toggle} />
      <main>
        <Hero onProgress={setProgress} onReady={onReady} ready={ready} />
        <Trucks />
        <Garage soundOn={sound} />
        <Gallery />
        <About />
        <Contact />
      </main>
      <footer>
        <span>{SITE.brand}</span>
        <span>Trucks and specifications are fictional concepts.</span>
      </footer>
    </>
  );
}


