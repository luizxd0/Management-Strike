import assert from 'node:assert/strict';

// Draw at radar resolution and sample a separate movement grid.
export function traceRadar({width,height,mask,w,h,pitch,left,top}) {
  const X = i => Math.round(left + i * pitch), Y = j => Math.round(top + j * pitch);
  const grid = Array.from({ length: w * h }, (_, i) => {
    const x = i % w, y = Math.floor(i / w);
    let n = 0;
    for (let v = Y(y); v < Y(y+1); v++) for (let u = X(x); u < X(x+1); u++) n += mask[v*width+u];
    return 2*n >= (X(x+1)-X(x)) * (Y(y+1)-Y(y)) ? '1' : '0';
  });

  // Keep the full-size room boundaries for drawing. Trace the exposed sides of
  // each floor pixel, including courtyards, then simplify within one source pixel.
  function simplify(points) {
    const [x,y] = points[0], [u,v] = points.at(-1), dx = u-x, dy = v-y;
    let far = 1, at = -1;
    for (let i=1; i<points.length-1; i++) {
      const [a,b] = points[i];
      const t = Math.max(0, Math.min(1, ((a-x)*dx+(b-y)*dy)/(dx*dx+dy*dy || 1)));
      const d = Math.hypot(a-x-t*dx, b-y-t*dy);
      if (d > far) { far = d; at = i; }
    }
    return at < 0 ? [points[0],points.at(-1)] : [...simplify(points.slice(0,at+1)).slice(0,-1), ...simplify(points.slice(at))];
  }
  function contours() {
    const edges = new Map();
    function edge(a,b) {
      if (!edges.has(a)) edges.set(a,[]);
      edges.get(a).push(b);
    }
    for (let i=0; i<mask.length; i++) if (mask[i]) {
      if (!mask[i-width]) edge(i,i+1);
      if (!mask[i+1]) edge(i+1,i+1+width);
      if (!mask[i+width]) edge(i+1+width,i+width);
      if (!mask[i-1]) edge(i+width,i);
    }
    const rings = [];
    for (const [start, out] of edges) while (out.length) {
      const points = [];
      let i = start;
      do {
        points.push([i%width, Math.floor(i/width)]);
        i = edges.get(i).pop();
      } while (i !== start);
      if (points.length < 12) continue;
      const line = simplify([...points,points[0]]).slice(0,-1);
      if (line.length >= 3) rings.push(line.map(([x,y]) => [+((x-left)/pitch).toFixed(4), +((y-top)/pitch).toFixed(4)]));
    }
    return rings;
  }
  const rings = contours();
  // Rasterize the exported paths back at the source resolution. The union
  // excludes the blank margins. Check the navigation grid separately.
  function overlap() {
    let intersection = 0, union = 0;
    for (let y=0; y<height; y++) {
      const cuts = [], row = (y+.5-top)/pitch;
      for (const ring of rings) {
        let [x0,y0] = ring.at(-1);
        for (const [x1,y1] of ring) {
          if ((y0>row)!==(y1>row)) cuts.push(left+pitch*(x0+(row-y0)*(x1-x0)/(y1-y0)));
          x0=x1; y0=y1;
        }
      }
      cuts.sort((a,b)=>a-b);
      for (let x=0,k=0; x<width; x++) {
        while (cuts[k] <= x+.5) k++;
        const src = mask[y*width+x], dst = k%2;
        intersection += src & dst;
        union += src | dst;
      }
    }
    return { intersection, union, iou: intersection/union };
  }
  const score = overlap();
  console.log('Native radar floor outline', score);
  assert(score.iou >= .98);
  return {grid,rings};
}
