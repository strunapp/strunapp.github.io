/* Motion for the home page. Everything is visible and in place without it. No cookies, no outside requests. */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  if (still.matches) return;
  const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const rtl = document.documentElement.dir === 'rtl' ? -1 : 1;

  // ---------- the wind: grains of the runner, blown off her trailing edge ----------
  const wind = document.querySelector('.wind');
  const button = document.querySelector('.motion');
  const W = 1730, H = 1271;
  const VERT = `
attribute vec2 home; attribute vec4 color; uniform float time, gust, dot; varying vec4 vColor;
float hash(float n) { return fract(sin(n * 91.7 + home.x * 12.9898 + home.y * 78.233) * 43758.5453); }
void main() {
  float life = fract(color.a + time * (0.10 + 0.10 * hash(1.0)));
  float reach = (60.0 - log(1.0 - 0.985 * hash(2.0)) * 215.0) * gust;
  float d = reach * life * (0.55 + 0.45 * life);
  vec2 p = home;
  p.x -= d;
  p.y += (hash(3.0) - 0.5) * d * 0.2 + sin(p.x * 0.011 + time * 1.7 + hash(4.0) * 1.5) * 26.0 * smoothstep(0.0, 260.0, d) - d * 0.03;
  gl_Position = vec4(p.x / ${W}.0 * 2.0 - 1.0, 1.0 - p.y / ${H}.0 * 2.0, 0.0, 1.0);
  gl_PointSize = dot * (hash(5.0) > 0.72 ? 1.6 : 1.05);
  vColor = vec4(color.rgb, smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.45, 1.0, life)));
}`;
  const FRAG = 'precision mediump float; varying vec4 vColor; void main() { gl_FragColor = vec4(vColor.rgb * vColor.a, vColor.a); }';

  async function blow() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
    if (!gl) return;
    const reply = await fetch(wind.dataset.grains);
    if (!reply.ok) return;
    const raw = new Uint8Array(await reply.arrayBuffer());
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    // Each record: x, y (16 bit), r, g, b, seed. Drawn twice with other seeds, for a denser stream.
    const n = raw.length / 8;
    const all = new Uint8Array(raw.length * 2);
    all.set(raw);
    all.set(raw, raw.length);
    for (let i = n; i < n * 2; i++) all[i * 8 + 7] = (all[i * 8 + 7] + 128) & 255;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    const at = (name) => gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at('home'));
    gl.vertexAttribPointer(at('home'), 2, gl.UNSIGNED_SHORT, false, 8, 0);
    gl.enableVertexAttribArray(at('color'));
    gl.vertexAttribPointer(at('color'), 4, gl.UNSIGNED_BYTE, true, 8, 4);
    const u = (name) => gl.getUniformLocation(program, name);
    const uTime = u('time'), uGust = u('gust'), uDot = u('dot');
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const size = () => {
      const k = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(wind.clientWidth * k);
      canvas.height = Math.round(wind.clientHeight * k);
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (wind.classList.contains('live')) paint(last);
    };
    let time = 20, gust = 1, push = 0, last = 0, lastY = scrollY, frame = 0, seen = true, on = true;
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      paint(now);
    };
    const paint = (now) => {
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
      last = now;
      // Scrolling adds to the wind, and it calms down again.
      push = push * Math.pow(0.12, dt) + Math.min(Math.abs(scrollY - lastY) / 240, 0.5);
      lastY = scrollY;
      gust = 1 + 0.16 * Math.sin(time * 0.9) + Math.min(push, 1.1);
      time += dt * (1 + Math.min(push, 1.1) * 0.6);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uGust, gust);
      gl.uniform1f(uDot, Math.max(1, (canvas.width / W) * 4.4));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, n * 2);
    };
    const go = () => {
      cancelAnimationFrame(frame);
      if (seen && on) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };
    canvas.addEventListener('webglcontextlost', () => {
      cancelAnimationFrame(frame);
      canvas.remove();
      wind.classList.remove('live');
      button.hidden = true;
    });
    size();
    new ResizeObserver(size).observe(wind);
    new IntersectionObserver(([e]) => ((seen = e.isIntersecting), go())).observe(wind);
    wind.append(canvas);
    paint(0);
    // The still trail goes only once the live one has been drawn.
    wind.classList.add('live');
    const label = () => {
      button.classList.toggle('off', !on);
      button.setAttribute('aria-label', on ? button.dataset.pause : button.dataset.play);
    };
    button.addEventListener('click', () => ((on = !on), label(), go()));
    button.hidden = false;
    label();
    go();
  }
  if (wind) blow().catch(() => {});

  // ---------- one-time moments, played when their section comes into view ----------
  /** Holds the animations at their first frame until `box` is seen. A box already on screen is left alone. */
  const whenSeen = (box, start, threshold = 0.35) => {
    if (!box || box.getBoundingClientRect().top < innerHeight) return;
    const anims = start().flat();
    anims.forEach((a) => a.pause());
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      anims.forEach((a) => a.play());
    }, { threshold });
    io.observe(box);
  };
  const all = (q, root = document) => [...root.querySelectorAll(q)];

  // The week is dealt out like cards.
  const week = document.querySelector('.week ol');
  const wide = matchMedia('(min-width: 641px)').matches;
  whenSeen(week, () => all('li', week).map((li, i) => li.animate(
    [{ transform: wide ? `translate(${-rtl * (i * 38 + 30)}%, 60px) rotate(${rtl * (i - 3) * 2.2}deg)` : `translateX(${-rtl * 40}px)` }, { transform: 'none' }],
    { duration: 900, delay: i * 55, easing: OUT, fill: 'backwards' },
  )), 0.25);

  // Photos open in the direction of the wind.
  for (const box of all('.photo')) {
    const img = box.querySelector('img');
    whenSeen(box, () => [
      box.animate([{ clipPath: rtl > 0 ? 'inset(0 45% 0 0 round 28px)' : 'inset(0 0 0 45% round 28px)' }, { clipPath: 'inset(0 0 0 0 round 28px)' }], { duration: 1100, easing: OUT, fill: 'backwards' }),
      img.animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 1500, easing: OUT, fill: 'backwards' }),
    ], 0.2);
  }

  // The plate's calories add up.
  const total = document.querySelector('.total strong');
  if (total && total.getBoundingClientRect().top > innerHeight) {
    const end = Number(total.textContent);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.min((now - t0) / 1100, 1);
        total.textContent = Math.round(end * (1 - Math.pow(1 - p, 4)));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 1 });
    io.observe(total);
  }

  // One fast lap at the end.
  const lap = document.querySelector('.lap');
  whenSeen(document.querySelector('.close'), () => [lap.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -200 * rtl }], { duration: 4200, easing: 'cubic-bezier(0.45, 0, 0.15, 1)', fill: 'backwards' })]);
})();
