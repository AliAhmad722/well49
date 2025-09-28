// src/app/game/page.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Plane Coin Collector - simple canvas game
 * Controls:
 *  - Desktop: Arrow Up / Arrow Down to move (or W / S)
 *  - Mobile: Tap upper half to go up, lower half to go down
 * Objective:
 *  - Collect yellow coins (+10)
 *  - Avoid red triangular traps (-1 life)
 *  - You have 3 lives. Game over when lives = 0.
 */

type Entity = {
  x: number;
  y: number;
  w: number;
  h: number;
  vx?: number;
  vy?: number;
};

export default function GamePage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [running, setRunning] = useState(true);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [speedMultiplier, setSpeedMultiplier] = useState(1); // increases over time
  const [paused, setPaused] = useState(false);

  // Game state refs (so rAF handler reads fresh values without rerenders)
  const planeRef = useRef<Entity>({
    x: 80,
    y: 200,
    w: 48,
    h: 28,
    vy: 0,
  });
  const coinsRef = useRef<Entity[]>([]);
  const trapsRef = useRef<Entity[]>([]);
  const lastSpawn = useRef<number>(0);
  const lastTrap = useRef<number>(0);
  const startTime = useRef<number>(0);

  // Settings
  const gravity = 0.45;
  const flapImpulse = -7;
  const coinSpawnInterval = 1200; // ms
  const trapSpawnInterval = 2000; // ms

  useEffect(() => {
    const canvas = canvasRef.current!;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    let width = (canvas.width = Math.min(window.innerWidth - 20, 1200));
    let height = (canvas.height = Math.min(window.innerHeight - 160, 700));
    function resize() {
      width = canvas.width = Math.min(window.innerWidth - 20, 1200);
      height = canvas.height = Math.min(window.innerHeight - 160, 700);
    }
    window.addEventListener("resize", resize);

    // initial positions
    planeRef.current.x = Math.max(60, width * 0.08);
    planeRef.current.y = height / 2;
    planeRef.current.vy = 0;
    coinsRef.current = [];
    trapsRef.current = [];
    lastSpawn.current = performance.now();
    lastTrap.current = performance.now();
    startTime.current = performance.now();
    setScore(0);
    setLives(3);
    setSpeedMultiplier(1);
    setRunning(true);
    setPaused(false);

    // Controls
    let moveUp = false;
    let moveDown = false;

    function keydown(e: KeyboardEvent) {
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") moveUp = true;
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") moveDown = true;
      if (e.key === " " || e.key === "Spacebar") {
        // flap
        planeRef.current.vy = flapImpulse;
      }
      if (e.key === "p") setPaused((p) => !p);
      if (e.key === "r") resetGame();
    }
    function keyup(e: KeyboardEvent) {
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") moveUp = false;
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") moveDown = false;
    }

    // touch for mobile: tap upper half to move up, lower half to move down
    function touchStart(e: TouchEvent) {
      const t = e.touches[0];
      if (!t) return;
      const rect = canvas.getBoundingClientRect();
      const y = t.clientY - rect.top;
      if (y < height / 2) planeRef.current.vy = flapImpulse;
      else planeRef.current.vy = Math.abs(flapImpulse) / 1.8;
    }

    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    canvas.addEventListener("touchstart", touchStart, { passive: true });

    // helper functions
    function spawnCoin() {
      const y = Math.random() * (height - 40) + 20;
      coinsRef.current.push({
        x: width + 40,
        y,
        w: 18,
        h: 18,
        vx: -3.5 * speedMultiplier,
      });
    }
    function spawnTrap() {
      // triangular trap represented as small entity with rotation-like effect (we'll draw triangle)
      const y = Math.random() * (height - 80) + 40;
      trapsRef.current.push({
        x: width + 60,
        y,
        w: 28,
        h: 24,
        vx: -4.5 * speedMultiplier,
      });
    }

    function rectsCollide(a: Entity, b: Entity) {
      return !(
        a.x + a.w < b.x ||
        a.x > b.x + b.w ||
        a.y + a.h < b.y ||
        a.y > b.y + b.h
      );
    }

    // drawing helpers
    function drawBackground() {
      // deep sky gradient
      const g = ctx.createLinearGradient(0, 0, 0, height);
      g.addColorStop(0, "#071a2f");
      g.addColorStop(1, "#001022");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);

      // some stars
      for (let i = 0; i < 40; i++) {
        const sx = ((i * 9973) % width) + (performance.now() * 0.0001 * (i % 3));
        const sy = ((i * 193) % height);
        ctx.fillStyle = `rgba(255,255,255,${0.08 + (i % 5) * 0.02})`;
        ctx.fillRect(sx % width, sy, 1, 1);
      }
    }

    function drawPlane(p: Entity) {
      // simple stylized plane (body + wing + window)
      ctx.save();
      ctx.translate(p.x, p.y);

      // body
      ctx.fillStyle = "#88d1ff";
      roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 6);
      ctx.fill();

      // nose
      ctx.beginPath();
      ctx.moveTo(p.w / 2, -p.h / 2);
      ctx.lineTo(p.w / 2 + 10, 0);
      ctx.lineTo(p.w / 2, p.h / 2);
      ctx.closePath();
      ctx.fill();

      // wing
      ctx.fillStyle = "#6fb8ff";
      ctx.beginPath();
      ctx.moveTo(-p.w / 8, p.h / 8);
      ctx.lineTo(p.w / 2 - 6, p.h * 0.8);
      ctx.lineTo(-p.w / 2 + 6, p.h * 0.8);
      ctx.closePath();
      ctx.fill();

      // cockpit window
      ctx.fillStyle = "#1e3a5f";
      ctx.beginPath();
      ctx.ellipse(p.w / 6, 0, 6, p.h / 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawCoin(c: Entity) {
      ctx.save();
      ctx.beginPath();
      ctx.fillStyle = "#ffd166";
      ctx.arc(c.x + c.w / 2, c.y + c.h / 2, c.w / 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#ffb84d";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c.x + c.w / 2, c.y + c.h / 2, c.w / 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    function drawTrap(t: Entity, tIndex: number) {
      ctx.save();
      // triangular spike
      ctx.fillStyle = "#ff6b6b";
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x - t.w / 2, t.y + t.h);
      ctx.lineTo(t.x + t.w / 2, t.y + t.h);
      ctx.closePath();
      ctx.fill();

      // a subtle shadow below trap
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(t.x - t.w / 2 + 4, t.y + t.h - 6, t.w - 8, 6);

      ctx.restore();
    }

    function roundRect(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    }

    // Main loop
    let lastTime = performance.now();
    function loop(now: number) {
      if (!running) {
        cancelAnimationFrame(rafRef.current ?? 0);
        return;
      }
      const dt = Math.min(32, now - lastTime);
      lastTime = now;

      if (!paused) {
        // physics & movement
        const plane = planeRef.current;

        // apply gravity
        plane.vy = (plane.vy ?? 0) + gravity;
        // move by key inputs if any
        if (moveUp) plane.vy -= 0.45 * Math.abs(plane.vy) + 0.8;
        if (moveDown) plane.vy += 0.45 * Math.abs(plane.vy) + 0.8;

        // update pos
        plane.y += plane.vy;
        // clamp to canvas
        plane.y = Math.max(20 + plane.h / 2, Math.min(height - 20 - plane.h / 2, plane.y));

        // spawn coins/traps over time
        if (now - lastSpawn.current > coinSpawnInterval) {
          spawnCoin();
          lastSpawn.current = now;
        }
        if (now - lastTrap.current > trapSpawnInterval) {
          spawnTrap();
          lastTrap.current = now;
        }

        // increase difficulty slowly
        const elapsed = (now - startTime.current) / 1000;
        setSpeedMultiplier(1 + Math.min(2, elapsed / 30));

        // update coins
        coinsRef.current.forEach((c) => {
          c.x += (c.vx ?? -3.5) * (1 + elapsed / 120);
        });
        coinsRef.current = coinsRef.current.filter((c) => c.x + c.w > -50);

        // update traps
        trapsRef.current.forEach((t) => {
          t.x += (t.vx ?? -4.5) * (1 + elapsed / 100);
        });
        trapsRef.current = trapsRef.current.filter((t) => t.x + t.w > -80);

        // collisions
        // plane collision with coins
        coinsRef.current = coinsRef.current.filter((c) => {
          const collided = rectsCollide(
            { x: plane.x - plane.w / 2, y: plane.y - plane.h / 2, w: plane.w, h: plane.h },
            c
          );
          if (collided) {
            setScore((s) => s + 10);
            // play tiny sound? (no audio for now)
            return false; // remove coin
          }
          return true;
        });

        // traps
        trapsRef.current = trapsRef.current.filter((t) => {
          const collided = rectsCollide(
            { x: plane.x - plane.w / 2, y: plane.y - plane.h / 2, w: plane.w, h: plane.h },
            { x: t.x - t.w / 2, y: t.y, w: t.w, h: t.h }
          );
          if (collided) {
            setLives((l) => {
              const newL = l - 1;
              if (newL <= 0) {
                // game over
                setRunning(false);
                setPaused(true);
              }
              return newL;
            });
            return false; // remove trap after hit
          }
          return true;
        });
      }

      // draw
      drawBackground();
      // draw coins/traps
      coinsRef.current.forEach(drawCoin);
      trapsRef.current.forEach(drawTrap);
      // draw plane
      drawPlane(planeRef.current);

      // HUD
      drawHUD();

      rafRef.current = requestAnimationFrame(loop);
    }

    rafRef.current = requestAnimationFrame(loop);

    // cleanup
    return () => {
      cancelAnimationFrame(rafRef.current ?? 0);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      canvas.removeEventListener("touchstart", touchStart);
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // run once on mount

  // HUD drawn on each frame via canvas
  function drawHUD() {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.save();
    ctx.font = "16px Inter, Roboto, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.textAlign = "left";
    ctx.fillText(`Score: ${score}`, 16, 24);
    ctx.fillText(`Lives: ${lives}`, 16, 46);
    ctx.fillText(`Speed: x${speedMultiplier.toFixed(2)}`, 16, 68);

    if (paused && running) {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED — press 'p' to resume", canvas.width / 2, canvas.height / 2);
    }
    if (!running && paused) {
      ctx.fillStyle = "rgba(255,80,80,0.95)";
      ctx.textAlign = "center";
      ctx.font = "28px Inter, Roboto, sans-serif";
      ctx.fillText("GAME OVER", canvas.width / 2, canvas.height / 2 - 12);
      ctx.font = "18px Inter, Roboto, sans-serif";
      ctx.fillText(`Score: ${score}`, canvas.width / 2, canvas.height / 2 + 18);
      ctx.fillText("Press Restart to play again", canvas.width / 2, canvas.height / 2 + 46);
    }
    ctx.restore();
  }

  // external controls / UI
  function togglePause() {
    setPaused((p) => !p);
  }
  function resetGame() {
    // reset everything by reloading page state
    const plane = planeRef.current;
    const canvas = canvasRef.current!;
    plane.x = 80;
    plane.y = canvas.height / 2;
    plane.vy = 0;
    coinsRef.current = [];
    trapsRef.current = [];
    lastSpawn.current = performance.now();
    lastTrap.current = performance.now();
    startTime.current = performance.now();
    setScore(0);
    setLives(3);
    setSpeedMultiplier(1);
    setRunning(true);
    setPaused(false);
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 to-black text-white flex flex-col items-center py-6">
      <h1 className="text-2xl font-bold mb-4">✈️ Plane — Coin Collector</h1>
      <p className="text-sm text-slate-300 mb-2">
        Collect coins (+10) — avoid traps (lose life). Controls: Up/Down or tap.
      </p>

      <div className="rounded-lg border border-white/10 shadow-lg overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block"
          style={{ display: "block", width: Math.min(960, window.innerWidth - 40) }}
        />
      </div>

      <div className="mt-4 flex gap-3">
        <button
          onClick={() => {
            setPaused(false);
            setRunning(true);
          }}
          className="px-4 py-2 rounded bg-green-500 text-black font-semibold"
        >
          Resume
        </button>
        <button
          onClick={togglePause}
          className="px-4 py-2 rounded bg-yellow-500 text-black font-semibold"
        >
          {paused ? "Unpause" : "Pause"}
        </button>
        <button
          onClick={() => {
            // force game over
            setRunning(false);
            setPaused(true);
          }}
          className="px-4 py-2 rounded bg-red-600 text-white font-semibold"
        >
          End
        </button>
        <button
          onClick={resetGame}
          className="px-4 py-2 rounded bg-slate-700 text-white font-semibold"
        >
          Restart
        </button>
      </div>

      <div className="mt-4 text-sm text-slate-400">
        Tip: press <span className="px-1 bg-white/5 rounded">Space</span> to flap upwards.
      </div>
    </div>
  );
}
