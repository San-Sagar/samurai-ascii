import { useEffect, useRef, useState, useCallback } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Engine3D as Engine } from './engine3d/Engine3D.js';
import { AudioFX } from './engine/audio.js';
import { SCENES } from './engine/timeline.js';

gsap.registerPlugin(ScrollTrigger);

export default function App() {
  const canvasRef = useRef(null);
  const spacerRef = useRef(null);
  const barRef = useRef(null);
  const engineRef = useRef(null);
  const audioRef = useRef(null);
  const [scene, setScene] = useState(0);
  const [sound, setSound] = useState(false);
  const [hud, setHud] = useState(true);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const audio = new AudioFX();
    const engine = new Engine(canvasRef.current, {
      audio,
      bar: barRef.current,
      onScene: setScene,
      onStart: setStarted,
      onEnd: setEnded,
    });
    audioRef.current = audio;
    engineRef.current = engine;
    if (import.meta.env.DEV) window.__engine = engine;
    const proxy = { p: 0 };
    const tween = gsap.to(proxy, {
      p: 1,
      ease: 'none',
      onUpdate: () => engine.setProgress(proxy.p),
      scrollTrigger: { trigger: spacerRef.current, start: 'top top', end: 'bottom bottom', scrub: 0.9 },
    });
    engine.start();
    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
      engine.destroy();
      audio.destroy();
    };
  }, []);

  const goTo = useCallback((i) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const s = SCENES[Math.max(0, Math.min(SCENES.length - 1, i))];
    window.scrollTo({ top: (s.b / 100) * max + (s.b ? 4 : 0), behavior: 'smooth' });
  }, []);

  const toggleSound = useCallback(async () => {
    const on = await audioRef.current.toggle();
    setSound(on);
  }, []);

  const replay = useCallback(() => window.scrollTo({ top: 0, behavior: 'smooth' }), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'arrowdown' || k === 'pagedown' || k === ' ' || k === 'j') {
        e.preventDefault();
        goTo(scene + 1);
      } else if (k === 'arrowup' || k === 'pageup' || k === 'k') {
        e.preventDefault();
        goTo(scene - 1);
      } else if (k === 'arrowleft' || k === 'a') engineRef.current?.panBy(-18);
      else if (k === 'arrowright' || k === 'd') engineRef.current?.panBy(18);
      else if (k === 'r') replay();
      else if (k === 'm') toggleSound();
      else if (k === 'h') setHud((v) => !v);
      else if (k === 'f') engineRef.current?.strike(window.innerWidth * (0.3 + Math.random() * 0.4), window.innerHeight * (0.3 + Math.random() * 0.4));
    };
    const onDown = (e) => {
      if (e.target.closest('button')) return;
      if (e.pointerType === 'mouse') engineRef.current?.strike(e.clientX, e.clientY);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [scene, goTo, replay, toggleSound]);

  const S = SCENES[scene];
  return (
    <>
      <canvas ref={canvasRef} className="stage" aria-label="ASCII animated samurai film controlled by scrolling" />
      <div className="fx-scan" />
      <div className="fx-vignette" />
      <div className="letterbox top" />
      <div className="letterbox bottom" />

      <div className={`hud ${hud ? '' : 'hud-hidden'}`}>
        <div className="hud-tl">
          <div className="logo">SAMURAI</div>
          <div className="sub">AN ASCII FILM <span>// SCROLL TO PLAY</span></div>
        </div>
        <div className="hud-tr">
          <button className={`btn ${sound ? 'on' : ''}`} onClick={toggleSound} aria-pressed={sound}>
            <span className="eq" aria-hidden="true">{sound ? '|||:' : '....'}</span> SOUND {sound ? 'ON' : 'OFF'} <kbd>M</kbd>
          </button>
          <button className="btn" onClick={replay}>REPLAY <kbd>R</kbd></button>
        </div>
        <nav className="hud-scenes" aria-label="Scenes">
          {SCENES.map((s, i) => (
            <button key={s.n} className={i === scene ? 'on' : i < scene ? 'past' : ''} onClick={() => goTo(i)} title={s.en}>
              <span className="num">{s.n}</span>
              <span className="lbl">{s.en}</span>
            </button>
          ))}
        </nav>
        <div className="hud-bottom">
          <div className="scene-title" key={scene}>
            <span className="jp">{S.en}</span>
            <span className="en">SCENE {S.n} / {String(SCENES.length).padStart(2, '0')}</span>
          </div>
          <div className="progress" ref={barRef}>[........................] 000%</div>
          <div className="keys">SCROLL ▼ PLAY · ▲ REWIND · ↑↓ SCENES · ←→ LOOK · CLICK / F STRIKE · H HUD</div>
        </div>
      </div>

      <div className={`intro ${started ? 'gone' : ''}`}>
        <div className="intro-k">SAMURAI</div>
        <div className="intro-s">SCROLL TO BEGIN</div>
        <div className="intro-a">▼</div>
        <div className="intro-h">sound is off · press M to enable</div>
      </div>
      <div className={`outro ${ended ? 'show' : ''}`}>
        <button className="btn big" onClick={replay}>↺ REPLAY THE DUEL</button>
      </div>

      <div ref={spacerRef} className="spacer" />
    </>
  );
}
