'use strict';
/* Post pipeline: scene -> (ambient occlusion, wet reflections, volumetric light) -> bloom -> film grade. */
const Post = {
  init(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const vs = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
    const mk = (fs, u, defines) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, defines: defines || {} });
    const V = v => ({ value: v }), v3 = () => new THREE.Vector3();
    this.fx = mk(`
      varying vec2 vUv; uniform sampler2D tC, tD; uniform mat4 iP, V, P, camW; uniform vec3 cam, lp, ld, lc, fogC; uniform vec2 res;
      uniform float time, near, far, wet, fogA, lampOn; uniform vec3 gp[4]; uniform vec3 gc[4];
      float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
      float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      vec3 vpos(vec2 uv){float d=texture2D(tD,uv).x;vec4 p=iP*vec4(vec3(uv,d)*2.-1.,1.);return p.xyz/p.w;}
      void main(){
        vec3 col=texture2D(tC,vUv).rgb; float dep=texture2D(tD,vUv).x; vec3 vp=vpos(vUv); vec3 wp=(camW*vec4(vp,1.)).xyz;
        vec3 n=normalize(cross(dFdx(vp),dFdy(vp))); float rot=ign(gl_FragCoord.xy+fract(time)*61.);
        #if AO > 0
        if(dep<1. && -vp.z<24. && -vp.z>.7){ float occ=0.; float rad=.55/max(-vp.z,.5);
          for(int i=0;i<AO;i++){ float a=(float(i)+rot)*2.399963; float r=sqrt((float(i)+.5)/float(AO))*rad; vec2 o=vec2(cos(a)*res.y/res.x,sin(a))*r; vec3 q=vpos(vUv+o)-vp; float l=dot(q,q); occ+=max(0.,dot(q,n)-.03)/(l*2.2+.06); }
          col*=clamp(1.-occ/float(AO)*.85,.12,1.); }
        #endif
        #if SSR > 0
        vec3 wn=normalize(mat3(camW)*n);
        if(wet>0. && wp.y<.045 && wp.y>-.2 && wn.y>.8 && dep<1. && -vp.z<22.){
          float m=smoothstep(.62-wet*.62,.8-wet*.5,vn(wp.xz*.45)*.65+vn(wp.xz*1.7)*.35);
          if(m>.02){ vec2 rp=wp.xz*3.; vec3 rn=normalize(vec3((vn(rp+time*.5)-.5)*.05,1.,(vn(rp.yx-time*.4)-.5)*.05)); vec3 I=normalize(wp-cam); vec3 R=reflect(I,rn);
            float fr=.05+.95*pow(1.-max(dot(-I,rn),0.),4.); vec3 rc=fogC*.5; vec3 p=wp; 
            #if SSR > 30
            const float gw=1.13; float st=.06;
            #else
            const float gw=1.2; float st=.14;
            #endif
            p+=R*st*rot;
            for(int i=0;i<SSR;i++){ p+=R*st; st*=gw; vec4 c=P*V*vec4(p,1.); vec2 uv=c.xy/c.w*.5+.5; if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.||c.w<0.)break; float sd=-vpos(uv).z; float pd=c.w; if(pd>sd+.03 && pd<sd+st*1.6+.15){ vec2 e=smoothstep(vec2(0.),vec2(.12),uv)*smoothstep(vec2(0.),vec2(.12),1.-uv); rc=mix(rc,min(texture2D(tC,uv).rgb,vec3(1.6)),e.x*e.y); break; } }
            col=mix(col,col*.42+rc*min(fr*1.5,1.),m); } }
        #endif
        vec3 dir=normalize(wp-cam); float len=min(length(wp-cam),dep>=1.?40.:1e3);
        // flashlight shaft
        if(lampOn>.01){ float L=min(len,15.); float s=0.; for(int i=0;i<VOL;i++){ float t=L*pow((float(i)+rot)/float(VOL),1.4); vec3 p=cam+dir*t; vec3 q=p-lp; float d=length(q); float c=dot(q/d,ld); float cone=smoothstep(.86,.985,c); float dn=.5+vn(p.xz*1.3+p.y*1.7+time*.12)*vn(p.zy*2.1-time*.09)*2.2; s+=cone*dn/(1.+d*d*.35)*(t*1.4/L*.6+.5)*smoothstep(.25,2.2,d); } col+=lc*s*L/float(VOL)*.0036*lampOn*fogA; }
        // lamp glow: closed-form inscatter
        for(int i=0;i<4;i++){ vec3 q=gp[i]-cam; float b=dot(q,dir); float h=sqrt(max(dot(q,q)-b*b,.02)); col+=gc[i]*(atan((len-b)/h)-atan(-b/h))/h*.0021*fogA; }
        gl_FragColor=vec4(col,1.); }`,
      { tC: V(null), tD: V(null), iP: V(new THREE.Matrix4()), V: V(new THREE.Matrix4()), P: V(new THREE.Matrix4()), camW: V(new THREE.Matrix4()), cam: V(v3()), lp: V(v3()), ld: V(v3()), lc: V(v3()), fogC: V(new THREE.Color()), res: V(new THREE.Vector2()), time: V(0), near: V(0.05), far: V(120), wet: V(0), fogA: V(1), lampOn: V(0), gp: V([v3(), v3(), v3(), v3()]), gc: V([v3(), v3(), v3(), v3()]) }, { AO: 9, SSR: 22, VOL: 14 });
    // camera motion blur, from where each point was one frame ago
    this.mb = mk(`varying vec2 vUv;uniform sampler2D t,tD;uniform mat4 iVP,pVP;uniform float amt;uniform vec2 res;float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      void main(){vec3 c=texture2D(t,vUv).rgb;float d=texture2D(tD,vUv).x;vec4 w=iVP*vec4(vec3(vUv,d)*2.-1.,1.);w/=w.w;vec4 p=pVP*w;vec2 v=(vUv-(p.xy/p.w*.5+.5))*amt;float l=length(v);if(l>.045)v*=.045/l;if(d<.93||l<.0004){gl_FragColor=vec4(c,1.);return;}float j=ign(gl_FragCoord.xy);vec3 s=c;float n=1.;for(int i=0;i<9;i++){vec2 u=vUv+v*((float(i)+j)/9.-.5);if(texture2D(tD,u).x>.93){s+=texture2D(t,u).rgb;n+=1.;}}gl_FragColor=vec4(s/n,1.);}`, { t: V(null), tD: V(null), iVP: V(new THREE.Matrix4()), pVP: V(new THREE.Matrix4()), amt: V(0), res: V(new THREE.Vector2()) }); this.vp = new THREE.Matrix4(); this.fresh = true;
    this.fxaa = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
      void main(){vec3 m=texture2D(t,vUv).rgb;float a=L(texture2D(t,vUv+px*vec2(-1,-1)).rgb),b=L(texture2D(t,vUv+px*vec2(1,-1)).rgb),c=L(texture2D(t,vUv+px*vec2(-1,1)).rgb),d=L(texture2D(t,vUv+px).rgb),e=L(m);float lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));if(hi-lo<max(.02,hi*.1)){gl_FragColor=vec4(m,1.);return;}
      vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d));float r=max((a+b+c+d)*.03125,.0078);g=clamp(g/(min(abs(g.x),abs(g.y))+r),-8.,8.)*px;vec3 A=.5*(texture2D(t,vUv+g*(1./3.-.5)).rgb+texture2D(t,vUv+g*(2./3.-.5)).rgb),B=A*.5+.25*(texture2D(t,vUv-g*.5).rgb+texture2D(t,vUv+g*.5).rgb);float l=L(B);gl_FragColor=vec4(l<lo||l>hi?A:B,1.);}`, { t: V(null), px: V(new THREE.Vector2()) });
    this.blur = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 d;uniform float th;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-5;i<=5;i++){float g=exp(-float(i*i)*.09);vec3 c=texture2D(t,vUv+d*float(i)).rgb;c=min(c,vec3(6.));float l=max(c.r,max(c.g,c.b));c*=th>0.?smoothstep(th,th*2.5,l):1.;s+=c*g;w+=g;}gl_FragColor=vec4(s/w,1.);}`, { t: V(null), d: V(new THREE.Vector2()), th: V(0) });
    this.final = mk(`
      varying vec2 vUv; uniform sampler2D t,b1,b2; uniform float time,ca,vig,grain,hurt,stat,bright,dark,flash,warp,sat; uniform vec3 tint; uniform vec2 res;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 uv=.5+c*(1.+r2*(.05+warp*.35)-.012);
        #if PP == 0
        uv=vUv;
        #endif
        float line=floor(vUv.y*220.); float tear=step(.985-stat*.12,h(vec2(line*.13,floor(time*14.))))*stat; uv.x+=(h(vec2(line,floor(time*24.)))-.5)*.06*tear+sin(vUv.y*30.+time*9.)*.0025*stat;
        vec2 o=c*(ca+r2*ca*3.+tear*.02); vec3 col=vec3(texture2D(t,uv+o).r,texture2D(t,uv).g,texture2D(t,uv-o).b);
        #if PP > 1
        col+=texture2D(b1,uv).rgb*.42+texture2D(b2,uv).rgb*.4;
        #endif
        col*=1.55*bright*tint; col=aces(col);
        float l=dot(col,vec3(.299,.587,.114)); col=mix(vec3(l),col,sat);
        #if PP == 0
        col=mix(col,vec3(.22,0.,0.)*(.4+l),hurt*smoothstep(.04,.45,r2)); col=pow(max(col,0.),vec3(1./2.2)); col+=flash; col*=1.-dark; gl_FragColor=vec4(col,1.); return;
        #endif
        col=mix(col*vec3(.9,1.,1.08),col*vec3(1.06,1.,.92),smoothstep(0.,.6,l));
        float v=1.-smoothstep(.1,.78,r2*vig*1.9); col*=v; col=mix(col,vec3(.22,0.,0.)*(.4+l),hurt*smoothstep(.04,.45,r2));
        col=pow(max(col,0.),vec3(1./2.2)); float g=h(vUv*res+fract(time)*91.)-.5; col+=g*(.045*grain+.35*stat*.6)*(1.-l*.5); col+=flash; col*=1.-dark; gl_FragColor=vec4(col,1.); }`,
      { t: V(null), b1: V(null), b2: V(null), time: V(0), ca: V(0.002), vig: V(1), grain: V(1), hurt: V(0), stat: V(0), bright: V(1), dark: V(0), flash: V(0), warp: V(0), sat: V(0.86), tint: V(new THREE.Vector3(1, 1, 1)), res: V(new THREE.Vector2()) }, { PP: 2 });
  },
  configure(q) {
    this.q = q; this.fx.defines.AO = q.ao; this.fx.defines.SSR = q.ssr; this.fx.defines.VOL = q.vol; this.fx.needsUpdate = true; this.final.defines.PP = q.post; this.final.needsUpdate = true; this.w = 0; this.fresh = true;
  },
  /* outW x outH is the picture on screen; the scene itself is drawn at that size times the render scale */
  resize(outW, outH, scale) {
    const w = Math.max(2, Math.round(outW * scale)), h = Math.max(2, Math.round(outH * scale)); if (this.q.fxaa ? this.lw !== outW || this.lh !== outH || !this.l : this.l) { this.l?.dispose(); this.l = this.q.fxaa ? new THREE.WebGLRenderTarget(outW, outH, { depthBuffer: false }) : null; this.lw = outW; this.lh = outH; } if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.fresh = true;
    for (const k of ['a', 'b', 'm', 'c1', 'c2', 'd1', 'd2']) { this[k]?.depthTexture?.dispose(); this[k]?.dispose(); }
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(w, h, Object.assign({}, o, { depthBuffer: true, samples: this.q.msaa }));
    this.a.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.a.depthTexture.minFilter = this.a.depthTexture.magFilter = THREE.NearestFilter;
    this.b = new THREE.WebGLRenderTarget(w, h, o); this.m = this.q.blur > 0 ? new THREE.WebGLRenderTarget(w, h, o) : null; const T = d => new THREE.WebGLRenderTarget(Math.max(2, w >> d), Math.max(2, h >> d), o);
    this.c1 = T(2); this.c2 = T(2); this.d1 = T(4); this.d2 = T(4);
  },
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); },
  render(scene, cam, time) {
    const r = this.r, f = this.fx.uniforms, b = this.blur.uniforms, o = this.final.uniforms;
    r.setRenderTarget(this.a); r.render(scene, cam);
    f.tC.value = this.a.texture; f.tD.value = this.a.depthTexture; f.iP.value.copy(cam.projectionMatrixInverse); f.P.value.copy(cam.projectionMatrix); f.V.value.copy(cam.matrixWorldInverse); f.camW.value.copy(cam.matrixWorld);
    f.cam.value.setFromMatrixPosition(cam.matrixWorld); f.time.value = time % 1000; f.res.value.set(this.w, this.h); this.pass(this.fx, this.b);
    let out = this.b; this.vp2 = (this.vp2 || new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (this.m && !this.fresh) { const m = this.mb.uniforms; m.t.value = this.b.texture; m.tD.value = this.a.depthTexture; m.iVP.value.copy(this.vp2).invert(); m.pVP.value.copy(this.vp); const dt = clamp((performance.now() - (this.was || 0)) / 1000, 0.004, 0.05); m.amt.value = this.q.blur * Math.min(1.5, 0.0167 / dt); this.pass(this.mb, this.m); out = this.m; } this.was = performance.now(); this.vp.copy(this.vp2); this.fresh = false;
    const bl = (src, dst, x, y, th) => { b.t.value = src.texture; b.d.value.set(x / dst.width, y / dst.height); b.th.value = th; this.pass(this.blur, dst); };
    if (this.q.post > 1) { bl(out, this.c1, 1, 0, 0.55); bl(this.c1, this.c2, 0, 1, 0); bl(this.c2, this.d1, 1.2, 0, 0); bl(this.d1, this.d2, 0, 1.2, 0); }
    o.t.value = out.texture; o.b1.value = this.c2.texture; o.b2.value = this.d2.texture; o.time.value = time % 1000; o.res.value.set(this.w, this.h); this.pass(this.final, this.l || null); if (this.l) { this.fxaa.uniforms.t.value = this.l.texture; this.fxaa.uniforms.px.value.set(1 / this.lw, 1 / this.lh); this.pass(this.fxaa, null); }
  }
};
