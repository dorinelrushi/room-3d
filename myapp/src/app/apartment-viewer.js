"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";

const EYE = 1.62; // camera eye height (m above floor)
const DOOR_OPEN_ANGLE  =  Math.PI * 0.46; // ≈ 83° open
const DOOR_CLOSE_ANGLE =  0;

// ─────────────────────────────────────────────────────────────
// TOUR SEGMENTS  (corridor-centric design)
//
//  walk  – spline through an array of {p, l} waypoints
//  spin  – full 360° orbit around a room centre
//  door  – camera barely moves; a door mesh animates open/close
//
//  The path NEVER clips through a wall: every room entry/exit
//  follows the door opening in the corridor wall.
//
//  w = relative scroll weight (normalised automatically below)
// ─────────────────────────────────────────────────────────────
const TOUR = [
  // ── 0. Corridor arrival — look around the hub ──────────────
  { type:"walk", w:2, room:null, pts:[
    { p:{x:-3.3,y:EYE,z: 0.4}, l:{x:-3.3,y:1.5,z:-0.6} },
    { p:{x:-3.3,y:EYE,z:-0.3}, l:{x:-3.3,y:1.5,z:-1.5} },
  ]},

  // ── 1. Turn & approach LIVING ROOM door ───────────────────
  { type:"walk", w:2.5, room:null, pts:[
    { p:{x:-3.3,y:EYE,z:-0.3}, l:{x:-3.2,y:1.5,z: 0.8} },
    { p:{x:-3.2,y:EYE,z: 0.3}, l:{x:-3.2,y:1.5,z: 1.2} },
  ]},

  // ── 2. Living room door OPENS ─────────────────────────────
  { type:"door", w:1, room:"Living & Dining", action:"open",  doorKey:"living",  doorPos:{x:-3.15,z:0.65} },

  // ── 3. Step through doorway into Living Room ──────────────
  { type:"walk", w:2, room:"Living & Dining", pts:[
    { p:{x:-3.2,y:EYE,z: 0.7}, l:{x:-3.1,y:1.5,z: 1.8} },
    { p:{x:-3.1,y:EYE,z: 1.4}, l:{x:-3.1,y:1.5,z: 1.8} },
  ]},

  // ── 4. 360° PANORAMA — Living Room ────────────────────────
  { type:"spin", w:22, room:"Living & Dining",
    center:{x:-3.1,y:EYE,z:1.65}, look:{x:-3.1,y:1.42,z:1.65},
    r:1.55, startA: Math.PI },

  // ── 5. Walk back out to doorway ───────────────────────────
  { type:"walk", w:2, room:"Living & Dining", pts:[
    { p:{x:-3.1,y:EYE,z: 1.4}, l:{x:-3.2,y:1.5,z: 0.5} },
    { p:{x:-3.2,y:EYE,z: 0.5}, l:{x:-3.3,y:1.5,z:-0.2} },
  ]},

  // ── 6. Living room door CLOSES ────────────────────────────
  { type:"door", w:1, room:null, action:"close", doorKey:"living",  doorPos:{x:-3.15,z:0.65} },

  // ── 7. Corridor — turn toward Kitchen ─────────────────────
  { type:"walk", w:3, room:null, pts:[
    { p:{x:-3.3,y:EYE,z:-0.3}, l:{x:-2.0,y:1.5,z:-1.8} },
    { p:{x:-2.2,y:EYE,z:-1.8}, l:{x:-1.8,y:1.5,z:-2.8} },
  ]},

  // ── 8. Kitchen door OPENS ─────────────────────────────────
  { type:"door", w:1, room:"Kitchen", action:"open",  doorKey:"kitchen", doorPos:{x:-1.8,z:-2.5} },

  // ── 9. Enter Kitchen ──────────────────────────────────────
  { type:"walk", w:2, room:"Kitchen", pts:[
    { p:{x:-1.9,y:EYE,z:-2.6}, l:{x:-1.7,y:1.5,z:-3.4} },
    { p:{x:-1.7,y:EYE,z:-3.0}, l:{x:-1.7,y:1.5,z:-3.5} },
  ]},

  // ── 10. 360° PANORAMA — Kitchen ───────────────────────────
  { type:"spin", w:18, room:"Kitchen",
    center:{x:-1.7,y:EYE,z:-3.35}, look:{x:-1.7,y:1.42,z:-3.35},
    r:1.15, startA:0 },

  // ── 11. Exit Kitchen ──────────────────────────────────────
  { type:"walk", w:2, room:"Kitchen", pts:[
    { p:{x:-1.7,y:EYE,z:-3.0}, l:{x:-2.0,y:1.5,z:-2.0} },
    { p:{x:-2.2,y:EYE,z:-1.8}, l:{x:-3.3,y:1.5,z:-0.5} },
  ]},

  // ── 12. Kitchen door CLOSES ───────────────────────────────
  { type:"door", w:1, room:null, action:"close", doorKey:"kitchen", doorPos:{x:-1.8,z:-2.5} },

  // ── 13. Corridor — turn toward Bedroom ────────────────────
  { type:"walk", w:3, room:null, pts:[
    { p:{x:-3.3,y:EYE,z:-0.5}, l:{x:-4.8,y:1.5,z:-1.6} },
    { p:{x:-4.2,y:EYE,z:-1.4}, l:{x:-5.0,y:1.5,z:-2.1} },
  ]},

  // ── 14. Bedroom door OPENS ────────────────────────────────
  { type:"door", w:1, room:"Bedroom", action:"open",  doorKey:"bedroom", doorPos:{x:-4.75,z:-2.0} },

  // ── 15. Enter Bedroom ─────────────────────────────────────
  { type:"walk", w:2, room:"Bedroom", pts:[
    { p:{x:-4.6,y:EYE,z:-2.0}, l:{x:-5.5,y:1.5,z:-2.5} },
    { p:{x:-5.0,y:EYE,z:-2.2}, l:{x:-5.5,y:1.5,z:-2.5} },
  ]},

  // ── 16. 360° PANORAMA — Bedroom ───────────────────────────
  { type:"spin", w:22, room:"Bedroom",
    center:{x:-5.3,y:EYE,z:-2.5}, look:{x:-5.3,y:1.42,z:-2.5},
    r:1.55, startA: Math.PI * 0.5 },

  // ── 17. Exit Bedroom ──────────────────────────────────────
  { type:"walk", w:2, room:"Bedroom", pts:[
    { p:{x:-5.0,y:EYE,z:-2.2}, l:{x:-4.5,y:1.5,z:-1.5} },
    { p:{x:-4.2,y:EYE,z:-1.4}, l:{x:-3.3,y:1.5,z:-0.5} },
  ]},

  // ── 18. Bedroom door CLOSES ───────────────────────────────
  { type:"door", w:1, room:null, action:"close", doorKey:"bedroom", doorPos:{x:-4.75,z:-2.0} },

  // ── 19. Return to corridor centre ─────────────────────────
  { type:"walk", w:2, room:null, pts:[
    { p:{x:-3.5,y:EYE,z:-0.8}, l:{x:-3.3,y:1.5,z: 0.2} },
    { p:{x:-3.3,y:EYE,z: 0.2}, l:{x:-3.3,y:1.5,z: 1.5} },
  ]},
];

// ── Auto-normalise weights ────────────────────────────────────
const _totalW = TOUR.reduce((s, seg) => s + seg.w, 0);
TOUR.forEach(seg => { seg.wN = seg.w / _totalW; });

// Build cumulative progress offsets [0 … 1]
const CUM = (() => {
  const out = [0];
  TOUR.forEach(seg => out.push(out[out.length - 1] + seg.wN));
  return out;
})();

// ── Easing helpers ────────────────────────────────────────────
const easeIO = t => t < 0.5 ? 2*t*t : -1+(4-2*t)*t;
const lerp3  = (a, b, t) => new THREE.Vector3().lerpVectors(a, b, t);

// ── Catmull-Rom scalar ────────────────────────────────────────
function cr(p0,p1,p2,p3,t){
  return 0.5*(
    (2*p1) + (-p0+p2)*t +
    (2*p0-5*p1+4*p2-p3)*t*t +
    (-p0+3*p1-3*p2+p3)*t*t*t
  );
}

function spline(pts, t) {
  const n   = pts.length;
  if (n === 1) return { pos: new THREE.Vector3(pts[0].p.x,pts[0].p.y,pts[0].p.z),
                        look: new THREE.Vector3(pts[0].l.x,pts[0].l.y,pts[0].l.z) };
  const max = n - 1;
  const sc  = Math.max(0, Math.min(1, t)) * max;
  const i1  = Math.min(Math.floor(sc), max - 1);
  const tt  = sc - i1;
  const i0  = Math.max(i1-1,0), i2=Math.min(i1+1,max), i3=Math.min(i1+2,max);
  const px=pts, l=pts;
  return {
    pos:  new THREE.Vector3(
      cr(px[i0].p.x,px[i1].p.x,px[i2].p.x,px[i3].p.x,tt),
      cr(px[i0].p.y,px[i1].p.y,px[i2].p.y,px[i3].p.y,tt),
      cr(px[i0].p.z,px[i1].p.z,px[i2].p.z,px[i3].p.z,tt),
    ),
    look: new THREE.Vector3(
      cr(l[i0].l.x,l[i1].l.x,l[i2].l.x,l[i3].l.x,tt),
      cr(l[i0].l.y,l[i1].l.y,l[i2].l.y,l[i3].l.y,tt),
      cr(l[i0].l.z,l[i1].l.z,l[i2].l.z,l[i3].l.z,tt),
    ),
  };
}

// ── Compute desired camera state from global progress [0,1] ───
function getDesired(progress) {
  // Find segment
  let si = TOUR.length - 1;
  for (let i = 0; i < TOUR.length; i++) {
    if (progress <= CUM[i + 1] + 1e-9) { si = i; break; }
  }
  const seg = TOUR[si];
  const t0  = CUM[si], t1 = CUM[si + 1];
  const lt  = t1 > t0 ? (progress - t0) / (t1 - t0) : 0;
  const t   = Math.max(0, Math.min(1, lt));

  if (seg.type === "spin") {
    const angle = seg.startA + t * Math.PI * 2;
    return {
      pos:  new THREE.Vector3(
        seg.center.x + Math.cos(angle) * seg.r,
        seg.center.y,
        seg.center.z + Math.sin(angle) * seg.r,
      ),
      look: new THREE.Vector3(seg.look.x, seg.look.y, seg.look.z),
      room: seg.room,
      doorEvent: null,
      spinT: t,
    };
  }

  if (seg.type === "door") {
    // Pick the midpoint of the preceding walk segment as the camera position
    const prevSeg = TOUR[Math.max(si - 1, 0)];
    const refPt = prevSeg.pts
      ? prevSeg.pts[prevSeg.pts.length - 1]
      : { p:{x:-3.3,y:EYE,z:0}, l:{x:-3.3,y:1.5,z:-1} };
    return {
      pos:  new THREE.Vector3(refPt.p.x, refPt.p.y, refPt.p.z),
      look: new THREE.Vector3(refPt.l.x, refPt.l.y, refPt.l.z),
      room: seg.room,
      doorEvent: { key: seg.doorKey, action: seg.action, progress: t },
    };
  }

  // walk
  const { pos, look } = spline(seg.pts, easeIO(t));
  return { pos, look, room: seg.room, doorEvent: null };
}

// ─────────────────────────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────────────────────────
export default function ApartmentViewer() {
  const containerRef = useRef(null);
  const state = useRef({
    targetP:  0,
    currentP: 0,
    camPos:   new THREE.Vector3(-3.3, EYE, 0.4),
    camLook:  new THREE.Vector3(-3.3, 1.5, -0.6),
    // door states: keyed by doorKey, value = current angle (rad)
    doorAngles:  {},   // { living: 0, kitchen: 0, bedroom: 0 }
    doorTargets: {},   // { living: 0, kitchen: 0, bedroom: 0 }
    doorMeshes:  {},   // { living: Mesh|null, ... }
  });

  const [loading,     setLoading]     = useState(true);
  const [loadingPct,  setLoadingPct]  = useState(0);
  const [scrollPct,   setScrollPct]   = useState(0);
  const [roomName,    setRoomName]    = useState("Corridor");
  const [doorStatus,  setDoorStatus]  = useState({}); // { living:"open"|"closed", ... }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // ── Scene ──────────────────────────────────────────────
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf0ebe3);
    scene.fog = new THREE.Fog(0xf0ebe3, 10, 22);

    // ── Camera ─────────────────────────────────────────────
    const camera = new THREE.PerspectiveCamera(
      72, container.clientWidth / container.clientHeight, 0.04, 50
    );
    const init = getDesired(0);
    camera.position.copy(init.pos);
    camera.lookAt(init.look);
    state.current.camPos.copy(init.pos);
    state.current.camLook.copy(init.look);

    // ── Renderer ───────────────────────────────────────────
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled   = true;
    renderer.shadowMap.type      = THREE.PCFSoftShadowMap;
    renderer.toneMapping         = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace    = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // ── Lighting ───────────────────────────────────────────
    scene.add(new THREE.AmbientLight(0xfff8f0, 2.8));
    scene.add(new THREE.HemisphereLight(0xfff5e6, 0xd8d0c8, 0.5));
    const sun = new THREE.DirectionalLight(0xfff0cc, 1.8);
    sun.position.set(5, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { near:0.1, far:40, left:-14, right:14, top:14, bottom:-14 });
    sun.shadow.bias = -0.0003;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xd8ecff, 0.35);
    fill.position.set(-8, 3, -6);
    scene.add(fill);

    // ── Load GLB ───────────────────────────────────────────
    const doorMeshes = state.current.doorMeshes;
    const doorAngles = state.current.doorAngles;
    const doorTargets = state.current.doorTargets;

    // Initialise door states
    ["living","kitchen","bedroom"].forEach(k => {
      doorAngles[k]  = 0;
      doorTargets[k] = 0;
      doorMeshes[k]  = null;
    });

    const loader = new GLTFLoader();
    loader.load(
      "/appartement.glb",
      (gltf) => {
        const model = gltf.scene;
        const allMeshNames = [];

        model.traverse((child) => {
          if (!child.isMesh && !child.isObject3D) return;

          if (child.isMesh) {
            child.castShadow    = true;
            child.receiveShadow = true;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach(m => { if (m) m.roughness = Math.max(m.roughness ?? 0.3, 0.18); });
          }

          const nm = (child.name || "").toLowerCase();
          allMeshNames.push(child.name);

          // Try to identify door meshes by common naming patterns
          // GLB exports often use: door, Door, porte, Porte, hingedoor, etc.
          if (nm.includes("door") || nm.includes("porte") || nm.includes("porta")) {
            // Determine which room this door belongs to by world position
            child.updateWorldMatrix(true, false);
            const wp = new THREE.Vector3();
            child.getWorldPosition(wp);

            if (wp.z > 0) {
              if (!doorMeshes.living)  { doorMeshes.living  = child; console.log("[Door found] living:",  child.name, wp); }
            } else if (wp.x > -3.0) {
              if (!doorMeshes.kitchen) { doorMeshes.kitchen = child; console.log("[Door found] kitchen:", child.name, wp); }
            } else {
              if (!doorMeshes.bedroom) { doorMeshes.bedroom = child; console.log("[Door found] bedroom:", child.name, wp); }
            }
          }
        });

        console.log("[ApartmentViewer] All objects:", allMeshNames.filter(Boolean).join(", "));

        // If we found no door meshes at all, try a looser search (any rotatable panel-ish object)
        if (!doorMeshes.living && !doorMeshes.kitchen && !doorMeshes.bedroom) {
          model.traverse((child) => {
            const nm = (child.name || "").toLowerCase();
            if (nm.includes("panel") || nm.includes("leaf") || nm.includes("wing") || nm.includes("vantail")) {
              child.updateWorldMatrix(true, false);
              const wp = new THREE.Vector3();
              child.getWorldPosition(wp);
              if (wp.z > 0 && !doorMeshes.living)   { doorMeshes.living  = child; }
              else if (wp.x > -3.0 && !doorMeshes.kitchen) { doorMeshes.kitchen = child; }
              else if (!doorMeshes.bedroom)          { doorMeshes.bedroom = child; }
            }
          });
        }

        scene.add(model);

        const bb = new THREE.Box3().setFromObject(model);
        console.log("[ApartmentViewer] bbox min:", bb.min, "max:", bb.max,
                    "size:", bb.getSize(new THREE.Vector3()),
                    "center:", bb.getCenter(new THREE.Vector3()));

        setLoading(false);
      },
      (xhr) => { if (xhr.total>0) setLoadingPct(Math.round(xhr.loaded/xhr.total*100)); },
      (err) => { console.error(err); setLoading(false); }
    );

    // ── Scroll → progress ──────────────────────────────────
    // Only mouse wheel works. No drag, no right-click.
    const SCROLL_SPEED = 0.012;
    const onWheel = (e) => {
      e.preventDefault();
      const dir = e.deltaY > 0 ? 1 : -1;
      state.current.targetP = Math.max(0, Math.min(1, state.current.targetP + dir * SCROLL_SPEED));
      setScrollPct(state.current.targetP);
    };
    const block = (e) => { e.preventDefault(); e.stopPropagation(); };

    container.addEventListener("wheel",       onWheel, { passive: false });
    container.addEventListener("mousedown",   block,   { passive: false });
    container.addEventListener("mousemove",   block,   { passive: false });
    container.addEventListener("contextmenu", block,   { passive: false });
    container.addEventListener("touchstart",  block,   { passive: false });
    container.addEventListener("touchmove",   block,   { passive: false });

    // ── Animation loop ─────────────────────────────────────
    let rafId;
    let lastRoom = "Corridor";
    let lastDoorStatus = {};

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const s = state.current;

      // 1. Smooth scroll progress
      s.currentP += (s.targetP - s.currentP) * 0.038;

      // 2. Desired camera position & look-at
      const desired = getDesired(s.currentP);

      // 3. Lerp camera (gentle, cinematic)
      s.camPos.lerp(desired.pos, 0.072);
      s.camLook.lerp(desired.look, 0.072);
      camera.position.copy(s.camPos);
      camera.lookAt(s.camLook);

      // 4. Door angle targets from doorEvent
      if (desired.doorEvent) {
        const { key, action, progress: dp } = desired.doorEvent;
        s.doorTargets[key] = action === "open"
          ? DOOR_OPEN_ANGLE * Math.min(dp * 2.5, 1)
          : DOOR_OPEN_ANGLE * Math.max(1 - dp * 2.5, 0);
      }

      // 5. Animate all door meshes toward their targets
      ["living","kitchen","bedroom"].forEach(key => {
        const diff = s.doorTargets[key] - s.doorAngles[key];
        s.doorAngles[key] += diff * 0.12;   // smooth door swing
        const mesh = s.doorMeshes[key];
        if (mesh) {
          mesh.rotation.y = s.doorAngles[key];
        }
      });

      // 6. React state updates (only when changed)
      const rn = desired.room || "Corridor";
      if (rn !== lastRoom) { lastRoom = rn; setRoomName(rn); }

      // Door status for HUD badges
      const ds = {};
      ["living","kitchen","bedroom"].forEach(k => {
        ds[k] = s.doorAngles[k] > 0.1 ? "open" : "closed";
      });
      if (JSON.stringify(ds) !== JSON.stringify(lastDoorStatus)) {
        lastDoorStatus = ds;
        setDoorStatus({ ...ds });
      }

      renderer.render(scene, camera);
    };
    animate();

    // ── Resize ─────────────────────────────────────────────
    const onResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // ── Cleanup ────────────────────────────────────────────
    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener("wheel",       onWheel);
      container.removeEventListener("mousedown",   block);
      container.removeEventListener("mousemove",   block);
      container.removeEventListener("contextmenu", block);
      container.removeEventListener("touchstart",  block);
      container.removeEventListener("touchmove",   block);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
    };
  }, []);

  // ── Tour map for the progress dots ────────────────────────
  const ROOMS_LIST = [
    { key:"living",  name:"Living & Dining" },
    { key:"kitchen", name:"Kitchen" },
    { key:"bedroom", name:"Bedroom" },
  ];

  const tourStep = (() => {
    const p = scrollPct;
    for (let i = 0; i < TOUR.length; i++) {
      if (p <= CUM[i + 1] + 1e-9 && TOUR[i].type === "spin") {
        return TOUR[i].room;
      }
    }
    return null;
  })();

  return (
    <div
      className="relative w-full h-screen overflow-hidden select-none"
      style={{ background:"#f0ebe3", cursor:"ns-resize" }}
    >
      {/* 3D Canvas */}
      <div ref={containerRef} className="w-full h-full" />

      {/* ── Loading ──────────────────────────────────────── */}
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 z-50">
          <div className="relative w-20 h-20 mb-7">
            <div className="absolute inset-0 rounded-full border-[3px] border-zinc-700" />
            <div className="absolute inset-0 rounded-full border-[3px] border-t-amber-400 animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-amber-400">
              {loadingPct}%
            </div>
          </div>
          <p className="text-white/80 text-lg tracking-[0.3em] uppercase font-light mb-3">
            Loading Apartment
          </p>
          <div className="w-64 h-px bg-zinc-800">
            <div className="h-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-200"
                 style={{ width:`${loadingPct}%` }} />
          </div>
        </div>
      )}

      {/* ── Room label (top-centre) ───────────────────────── */}
      {!loading && (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="bg-black/45 backdrop-blur-xl border border-white/10 px-6 py-2 rounded-full shadow-2xl flex items-center gap-2">
            {/* Show door icon when in a door segment */}
            {roomName !== "Corridor" && (
              <span className="text-amber-400 text-base">🚪</span>
            )}
            <span className="text-white/90 font-medium text-sm tracking-wider">
              {roomName}
            </span>
            {/* Spinning badge during 360 */}
            {tourStep === roomName && (
              <span className="ml-1 text-[10px] bg-amber-500/20 text-amber-300 border border-amber-400/20 px-1.5 py-0.5 rounded-full font-mono tracking-wide">
                360°
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Bottom HUD ───────────────────────────────────── */}
      {!loading && (
        <div className="absolute inset-x-0 bottom-7 flex flex-col items-center gap-4 pointer-events-none z-20">

          {/* Room dots with door status */}
          <div className="flex items-end gap-5">
            {ROOMS_LIST.map(({ key, name }) => {
              const isActive = roomName === name;
              const isVisited = scrollPct > CUM.find((_, i) => TOUR[i]?.room === name && TOUR[i]?.type === "spin") ?? 0;
              const isDoorOpen = doorStatus[key] === "open";
              return (
                <div key={key} className="flex flex-col items-center gap-1.5">
                  {/* Door status dot */}
                  <div className={`text-[9px] transition-all duration-500 ${isDoorOpen ? 'text-amber-400' : 'text-white/20'}`}>
                    {isDoorOpen ? "🟡" : "⚫"}
                  </div>
                  {/* Room dot */}
                  <div className={`rounded-full transition-all duration-500 ${
                    isActive
                      ? "w-3 h-3 bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.9)]"
                      : "w-2 h-2 bg-white/25"
                  }`} />
                  <span className={`text-[9px] uppercase tracking-[0.15em] transition-all ${
                    isActive ? "text-white/90" : "text-white/30"
                  }`}>
                    {name.split(" ")[0]}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Progress bar */}
          <div className="w-60 h-[2px] bg-white/10 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-amber-400 to-orange-300 transition-all duration-100"
                 style={{ width:`${scrollPct * 100}%` }} />
          </div>

          {/* Hint */}
          <div className="bg-black/40 backdrop-blur-lg border border-white/10 px-5 py-2.5 rounded-full flex items-center gap-2.5 shadow-xl">
            <svg className="w-4 h-4 text-amber-400/70 animate-bounce" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="3" width="6" height="14" rx="3"/>
              <path d="M12 7v3" strokeLinecap="round"/>
              <path d="M5 20h14" strokeLinecap="round"/>
            </svg>
            <span className="text-white/60 text-[11px] tracking-wide font-light">
              Scroll to walk through rooms · 360° panorama in each
            </span>
          </div>
        </div>
      )}

      {/* ── Compass ring (top-right) ─────────────────────── */}
      {!loading && (
        <div className="absolute top-5 right-5 pointer-events-none z-20">
          <div className="relative w-12 h-12">
            <svg className="w-full h-full" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r="22" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5"/>
              <circle cx="24" cy="24" r="18" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1"/>
              {/* Rotating indicator */}
              <circle
                cx={24 + 19 * Math.cos((scrollPct * Math.PI * 2) - Math.PI / 2)}
                cy={24 + 19 * Math.sin((scrollPct * Math.PI * 2) - Math.PI / 2)}
                r="2.5"
                fill="#fbbf24"
                style={{ filter:"drop-shadow(0 0 4px #fbbf24)" }}
              />
              <text x="24" y="27" textAnchor="middle" fontSize="6" fill="rgba(255,255,255,0.3)" fontFamily="monospace">
                360°
              </text>
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
