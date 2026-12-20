import { readFileSync } from 'node:fs';
import * as THREE from 'three';
globalThis.window = globalThis;
globalThis.THREE = THREE;
globalThis.document = { createElement: () => ({ getContext: () => ({}) }), addEventListener: () => {}, querySelector: () => null };
globalThis.matchMedia = () => ({ matches: false });
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.addEventListener = () => {};
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', maxTouchPoints: 0 }, configurable: true });
window.THREE = THREE; window.MG = {};
eval(readFileSync('src/core.js', 'utf8'));
eval(readFileSync('src/world.js', 'utf8'));
const w = window.MG.world;
console.log('--- obelisk profile along +x');
for (const r of [0,6,10,14,18,24,30,40,60]) console.log(' r='+r, w.heightAt(-214+r,56).toFixed(2));
console.log('--- obelisk profile along +z (rim)');
for (const r of [0,10,18,24,30,40]) console.log(' r='+r, w.heightAt(-214,56+r).toFixed(2));
console.log('pad', w.heightAt(0,0).toFixed(2), w.heightAt(40,0).toFixed(2), w.heightAt(60,0).toFixed(2));
console.log('wreck', w.heightAt(-72,-168).toFixed(2), 'probe', w.heightAt(-46,236).toFixed(2), 'relay-a', w.heightAt(-152,-118).toFixed(2));
console.log('spawn', w.heightAt(2,35.5).toFixed(2));
console.log('--- slope at (-135,-100)');
const e=1.5;
const hAt=(x,z)=>w.heightAt(x,z);
for (const [x,z] of [[-135,-100],[2,35.5],[-190,86],[-62,-150]]) {
  const hx1=hAt(x+e,z), hx0=hAt(x-e,z), hz1=hAt(x,z+e), hz0=hAt(x,z-e);
  const gx=(hx1-hx0)/(2*e), gz=(hz1-hz0)/(2*e);
  console.log(x,z,'grad',gx.toFixed(2),gz.toFixed(2),'slope%',(Math.hypot(gx,gz)*100).toFixed(0),'angle',(Math.atan(Math.hypot(gx,gz))*180/Math.PI).toFixed(1));
}
console.log('--- crater influence near (-135,-100)');
for (const c of w.craters) {
  const d = Math.hypot(-135 - c.x, -100 - c.z);
  if (d < c.r * 2.2) console.log('crater', c.x, c.z, 'r', c.r.toFixed(1), 'depth', c.depth.toFixed(1), 'dist', d.toFixed(1));
}
console.log('--- ridge?');
console.log('dist', Math.hypot(-135,-100));
console.log('--- wheel heights at rope test spot, heading 2.9 (relay view)');
const heading=2.9, axle=1.5, track=1.56;
const hx=Math.sin(heading), hz=Math.cos(heading), rx=hz, rz=-hx;
const X=-140, Z=-106;
const g=(x,z)=>w.heightAt(x,z);
const hFL=g(X+hx*axle-rx*track,Z+hz*axle-rz*track), hFR=g(X+hx*axle+rx*track,Z+hz*axle+rz*track);
const hRL=g(X-hx*axle-rx*track,Z-hz*axle-rz*track), hRR=g(X-hx*axle+rx*track,Z-hz*axle+rz*track);
const front=(hFL+hFR)/2, rear=(hRL+hRR)/2, left=(hFL+hRL)/2, right=(hFR+hRR)/2;
console.log('hFL',hFL.toFixed(3),'hFR',hFR.toFixed(3),'hRL',hRL.toFixed(3),'hRR',hRR.toFixed(3));
console.log('front-rear',(front-rear).toFixed(3),'right-left',(right-left).toFixed(3));
console.log('pitch deg',(Math.atan2(front-rear,axle*2)*180/Math.PI).toFixed(1),'roll deg',(Math.atan2(right-left,track*2)*180/Math.PI).toFixed(1));
