// Draws your own pictures (manga panels, drawings) with an aura, lightning, ink and changes between them. The aura is the one
// of skyvaint.com: the outline of the drawing, pulled upwards by rising noise. panels.js feeds it; creator.js says how it looks.
// Everything is one full-screen pass for the backdrop and one for each picture; it lowers its own sharpness when a card is slow.
const QUAD = 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
const HEAD = `precision highp float;varying vec2 v;uniform sampler2D noise;uniform float t;uniform vec2 res;uniform vec3 A,B;
float tn(vec2 p){return texture2D(noise,p/256.).r;}
float fbm(vec2 p){return tn(p)*.55+tn(p*2.1+17.)*.3+tn(p*4.3+41.)*.15;}
float sn(vec2 p){vec2 i=floor(p)+.5,f=fract(p);f=f*f*(3.-2.*f);return mix(mix(tn(i),tn(i+vec2(1.,0.)),f.x),mix(tn(i+vec2(0.,1.)),tn(i+1.),f.x),f.y);}
float h1(float x){return fract(sin(x*127.1)*43758.5453);}
float h2(vec2 x){return fract(sin(dot(x,vec2(12.9898,78.233)))*43758.5453);}`;

// ---- the backdrop: two colours, speed lines toward a point, printed dots, sparks going up
const BACK = HEAD + `uniform vec3 C,D,LC;uniform vec2 foc;uniform float solid,lines,dots,embers,rush;
void main(){
  vec2 p=vec2(v.x,1.-v.y)*res,d=(p-foc)/res.y;float r=length(d),a=atan(d.y,d.x);
  vec3 c=mix(D,C,smoothstep(0.,1.1,r));float al=solid;
  if(lines>.001){
    float k=floor(t*(7.+rush*9.)),sum=0.;
    for(int i=0;i<3;i++){float f=float(i),n=70.+f*57.,x=(a/6.2831853+.5)*n+h1(f)*n,id=floor(x),q=h2(vec2(id,k+f*31.)),w=.06+.38*h2(vec2(id,f+k*.5));
      float reach=mix(.92,.3,q)*(1.-rush*.62);sum+=step(.5-.22*lines-rush*.2,h2(vec2(id+3.,k)))*smoothstep(w,w*.3,abs(fract(x)-.5))*smoothstep(reach,reach+.55,r);}
    sum=min(sum,1.)*min(1.,lines*.85+rush*.6);c=mix(c,LC,sum);al=max(al,sum);}
  if(dots>.001){vec2 g=mat2(.866,-.5,.5,.866)*p/(res.y*.0105);float s=length(fract(g)-.5),size=.62*smoothstep(.15,1.25,r)*dots;float o=smoothstep(size,size-.12,s)*step(.02,size);c=mix(c,A*.55,o*.8);al=max(al,o*.8);}
  if(embers>.001){vec3 e=vec3(0.);
    for(int i=0;i<3;i++){float f=float(i),z=res.y*(.075+.05*f);vec2 g=vec2(p.x+sin(p.y/res.y*5.+t*.6+f)*res.y*.018,p.y+t*res.y*(.085+.05*f)*(1.+rush*3.))/z,id=floor(g);
      float q=h2(id+f*17.);if(q>1.-.42*embers){vec2 o=vec2(h2(id+3.1),h2(id+7.7))*.7+.15;float m=length((fract(g)-o)*vec2(1.,.62));float tw=.55+.45*sin(t*3.+q*40.);
        e+=mix(A,B,h2(id+1.3))*(smoothstep(.055,.0,m)*1.6+exp(-m*17.)*.42)*tw;}}
    float hgt=smoothstep(0.,.5,v.y)*smoothstep(1.05,.55,v.y)*.55+.45;e*=hgt;c=c*max(al,0.)+e;al=max(al,min(1.,dot(e,vec3(.4))));gl_FragColor=vec4(c,al);return;}
  gl_FragColor=vec4(c*al,al);
}`;

// ---- one picture: a cut-out figure, or a panel with straight edges
const SLOT = HEAD + `uniform sampler2D art,art0,sil,sil0;uniform vec4 fr,fr0,flip;uniform vec2 c0,c1,c2,c3,mouse;uniform float quad,has,has0,cut,cut0,T,kind,show,hover,seed;
uniform float style,power,reach,speed,dark,arcs,rim,surge,tone,contrast,ht,line,sway,edge;uniform vec3 ink,paper,lc,hit;uniform float hitKind,pass,blast;uniform vec2 ctr; // pass: 0 only the aura, 1 only the picture, 2 both
float cr(vec2 a,vec2 b,vec2 p){vec2 e=b-a;return (e.x*(p.y-a.y)-e.y*(p.x-a.x))/length(e);}
float inq(vec2 p){return min(min(cr(c0,c1,p),cr(c1,c2,p)),min(cr(c2,c3,p),cr(c3,c0,p)));}
float so(sampler2D s,vec4 f,vec2 p,float is){if(is<.5)return 0.;vec2 u=(p-f.xy)/f.zw,c=clamp(u,.004,.996);vec2 d=(u-c)*f.zw/f.w;return texture2D(s,c).r*exp(-abs(d.x)*11.-max(-d.y,0.)*6.-max(d.y,0.)*26.);}
float S(vec2 p){float n=quad>.5?clamp(exp(min(inq(p),0.)/(res.y*.032)),0.,1.):mix(so(sil0,fr0,p,has0),so(sil,fr,p,has),T);return n*show;}
vec4 tri(vec2 p){const float U=.2113248654;vec2 i=floor(p+(p.x+p.y)*.36602540378),q=p-i+(i.x+i.y)*U,o=q.x>q.y?vec2(1.,0.):vec2(0.,1.),b=o-U,c=vec2(1.-2.*U),m=(b+c)/3.;
  float d1=abs(b.x*q.y-b.y*q.x),d2=abs(c.x*q.y-c.y*q.x),d3=abs((c.x-b.x)*(q.y-b.y)-(c.y-b.y)*(q.x-b.x));return vec4(p-q+m,h2(i+o*.37),min(d1,min(d2,d3))/.19245);}
vec3 toned(vec3 c,vec2 p){
  float L=dot(c,vec3(.3,.59,.11));vec3 o=c;
  if(tone>.5){L=clamp((L-.5)*contrast+.5,0.,1.);if(tone>1.5&&tone<2.5)L=1.-L;o=tone>2.5?mix(ink,paper,L):vec3(L);}else o=clamp((c-.5)*contrast+.5,0.,1.);
  if(ht>.001){vec2 g=mat2(.7071,-.7071,.7071,.7071)*p/(res.y*.0062);float s=length(fract(g)-.5),k=smoothstep(.72*(1.-L)+.05,.72*(1.-L)-.09,s);o=mix(o,o*(1.-k*.85),ht*smoothstep(.97,.7,L));}
  return o;}
vec4 pic(sampler2D s,vec4 f,float is,float cu,float fl,vec2 p,vec2 sp){
  if(is<.5){ // nothing chosen yet: a panel of speed lines
    if(quad<.5)return vec4(0.);vec2 d=(p-ctr)/res.y;float a=atan(d.y,d.x)*13.,id=floor(a),k=floor(t*6.);float w=smoothstep(.5,.1,abs(fract(a)-.5))*step(.35,h2(vec2(id,seed)))*smoothstep(.02+.12*h2(vec2(id,k)),.3,length(d));return vec4(toned(mix(vec3(.93),vec3(.04),w),sp),1.);}
  vec2 u=(p-f.xy)/f.zw;if(fl>.5)u.x=1.-u.x;
  if(cu>.5){float hair=smoothstep(.45,.02,u.y);u+=vec2(sin(u.y*30.+t*6.)*.0042+sin(t*4.1+u.x*17.)*.003,sin(u.x*26.+t*7.)*.0038)*hair*sway*(.8+surge*.8);}
  if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return vec4(0.);vec4 c=texture2D(s,u);float al=cu>.5?smoothstep(.3,.7,c.a):1.;
  if(cu>.5&&edge>.001){float n=fbm(sp*.03+vec2(sin(t*.3),t*1.7))*.75+tn(sp*.16+vec2(0.,t*5.))*.25,k=max(max(smoothstep(.05,-.01,u.x),smoothstep(.95,1.01,u.x)),smoothstep(.9,1.,u.y))*.95*edge;al*=smoothstep(k-.08,k+.02,n+.02);}
  return vec4(toned(c.rgb/max(c.a,.02),sp),1.)*al;}
void main(){
  vec2 sp=vec2(v.x,1.-v.y)*res,p=sp;float H=res.y;
  vec2 hd=p-hit.xy;float hr=length(hd)/H,hf=1.-hit.z; // a click: a ring that runs outward
  if(hit.z<1.&&hitKind>.5){float w=hit.z*1.1;p-=normalize(hd+1e-3)*sin(clamp((hr-w)*28.,-3.1416,3.1416))*H*.016*hf*step(abs(hr-w),.1122);}
  float up=max(fr.w,1.);if(quad<.5){vec2 far=(p-ctr)/vec2(max(fr.z,fr0.z),max(fr.w,fr0.w));if(abs(far.x)>1.15||far.y<-1.||far.y>.8){gl_FragColor=vec4(0.);return;}}
  p+=vec2(sin(t*.7+seed)*.004,sin(t*1.2+seed)*.009)*H*sway*(1.-quad*.65);p-=mouse*H*.012*(1.+hover);
  float push=(.3+.7*pow(.5+.5*sin(t*1.15*speed+seed),5.)+surge*1.6)*power;
  float n=fbm(sp*.03+vec2(0.,t*.6))*.75+tn(sp*.16)*.25;
  // from the last picture to this one
  float W=T,glow=0.,white=0.;vec2 p0=p,p1=p;
  if(T<1.){
    if(kind<.5)W=smoothstep(0.,1.,T);
    else if(kind<1.5){float D=T*1.25-.12;W=1.-smoothstep(D-.03,D+.01,n);glow=smoothstep(.12,0.,abs(n-D))*2.6;}
    else if(kind<2.5){vec2 dir=normalize(vec2(.42,1.));float s=dot(sp-ctr,vec2(dir.y,-dir.x))/H,l=dot(sp-ctr,dir)/H,f=T*T*(3.-2.*T);float open=max(0.,f*2.2-.7)*1.1;W=step(abs(s),open);float side=sign(s);p0-=vec2(dir.y,-dir.x)*side*open*H*.5;
      white=smoothstep(.011*(1.-T)+.0015,0.,abs(abs(s)-open))*step(l,-1.2+T*7.)*1.4*(1.-smoothstep(.75,1.,T));}
    else if(kind<3.5){float cell=H/15.;vec4 q=tri(sp/cell);vec2 d=q.xy*cell-(hit.z<1.?hit.xy:ctr);float r=length(d)/H,k=clamp(T*2.9-r*1.5-q.z*.5,0.,1.05);W=1.-smoothstep(k-.03,k+.03,q.w+step(k,.001));p0+=(d*.4+vec2(-d.y,d.x)*.6*(q.z-.3))*k*k;glow=smoothstep(.12,0.,abs(q.w-k))*step(.001,k)*(1.-smoothstep(.85,1.05,k))*2.;}
    else{W=step(.45,T);white=(1.-smoothstep(0.,.5,abs(T-.45)))*1.6;}
  }
  vec4 o1=pic(art,fr,has,cut,flip.x,p1,sp),o0=T<1.?pic(art0,fr0,has0,cut0,flip.y,p0,sp):vec4(0.);vec4 im=mix(o0,o1,W);
  float al=im.a,mask=1.,frame=0.;
  if(quad>.5){float q=inq(sp);mask=smoothstep(-.7,.9,q);frame=smoothstep(line+.8,line-.8,q)*step(.01,line)*mask;im.rgb=mix(im.rgb,im.rgb*1.16+.03,hover);im*=mask;al=mask*max(im.a,frame);}
  im*=show;al*=show;frame*=show;
  vec4 o=vec4(0.);vec3 light=vec3(0.);
  if(power>.001&&pass!=1.){
    vec2 q=(p-ctr)/H*2.;float sd=speed;vec3 hue;
    float n2=sn(q*vec2(6.,4.)+vec2(t*.5,t*2.2)*sd+seed),n1=sn(q*vec2(13.,6.)+vec2(n2*2.,t*5.*sd))*.62+sn(q*vec2(27.,13.)+vec2(n2*3.,t*9.*sd))*.38;
    float base=quad>.5?H*.42:max(up,H*.5);hue=mix(A,B,smoothstep(.35,.65,n2));
    if(style<.5||style>2.5){float s=S(p+vec2((n2-.5)*.12,(n1-.12)*.26*(.55+min(push,2.5)*.45))*base*reach);float au=smoothstep(.17,.27,s),li=smoothstep(.1,.18,s)*smoothstep(.36,.2,s);o=vec4(A*.05*n1*au,au*.95*dark);light=hue*li*(1.2+push*1.7)*min(power,1.4);if(style>2.5)light*=.55;}
    else if(style<1.5){float s=S(p+vec2((n2-.5)*.3,(n1-.2)*.42)*base*reach);float k=smoothstep(.02,.75,s)*(.35+n1);o=vec4(vec3(0.),k*.7*dark);light=hue*k*(.35+push*.5);}
    else{float s=S(p);float k=pow(s,1.5);o=vec4(vec3(0.),k*.5*dark);light=hue*(k*.55+smoothstep(.55,.9,s))*(.55+push*.55);}
    float str=arcs*(style>2.5?1.8:1.);if(str>.001){float s=S(p),k2=floor(t*9.),web=fbm(q*8.+k2*vec2(5.3,2.7)),arc=smoothstep(.024,0.,abs(web-.5))*smoothstep(.55-.12*str,.7-.12*str,tn(q*5.+k2*vec2(3.1,8.7)+seed)+push*.06)*smoothstep(.05,.3,s);light+=mix(hue,vec3(1.),.55)*arc*2.4*min(str,1.5)*(1.-al*.7);}
    if(rim>.001&&quad<.5&&al>0.){vec2 e=vec2(.016*H,0.);vec2 N=vec2(S(p-e)-S(p+e),S(p-e.yx)-S(p+e.yx));float k=pow(clamp(length(N)*1.1,0.,1.),1.6);vec2 dir=N/(length(N)+1e-3);float L=dot(im.rgb,vec3(.3,.59,.11));
      im.rgb+=(B*max(0.,dot(dir,vec2(-.8,-.6)))*1.2+A*max(0.,dot(dir,normalize(vec2(.75,-.35)-mouse*.4)))*1.3)*k*(.2+L)*(.45+push*.55)*rim*al;}
    if(blast<1.){float bw=.12+blast*1.05,r=length((p-ctr)*vec2(1.,.82))/H,f=1.-blast;float w=abs(r-bw+(n1-.5)*.16*(1.-f*.5));
      light+=mix(hue,vec3(1.),.35*f)*smoothstep(.055*f+.012,0.,w)*f*f*2.6+hue*exp(-abs(r-bw)*9.)*f*f*.55;
      float col=exp(-abs(q.x+(n2-.5)*.5)*2.1)*smoothstep(.9,-.6,q.y)*f*f*f;light+=hue*col*(.5+n1)*.9;}
    light*=1.-al*(pass<.5?0.:.85);
  }
  if(pass<.5){im=vec4(0.);al=0.;frame=0.;}
  im.rgb=mix(im.rgb,lc*al,frame);o=vec4(o.rgb*(1.-al)+im.rgb,o.a*(1.-al)+al);
  float body=max(al,quad>.5?0.:S(p)*.6);if(pass>.5)light+=mix(A,B,n)*glow*body+vec3(white)*body;
  if(hit.z<1.&&pass>.5){float w=hit.z*1.1;light+=mix(B,vec3(1.),.4)*smoothstep(.02,0.,abs(hr-w))*hf*hf*1.5*body;if(hitKind>1.5){float hole=smoothstep(.3,0.,hr)*smoothstep(1.,.1,hit.z)*1.2,on=smoothstep(hole-.05,hole,n+.02);light+=mix(A,B,n)*smoothstep(hole+.1,hole,n)*step(.01,hole)*al*3.;o*=on;}}
  o.rgb+=light;gl_FragColor=o;
}`;

// ---- what lies over it all while a game starts. p: 0..1 up to the moment the game's name comes, q: 0..1 after it
const OVER = HEAD + `uniform float p,q,how;uniform vec2 org;uniform vec3 F;
void main(){
  vec2 sp=vec2(v.x,1.-v.y)*res,d=(sp-org)/res.y;vec3 l=vec3(0.);float al=0.;float n=fbm(sp*.02+vec2(t*3.,0.))*.7+tn(sp*.12+t*40.)*.3;
  if(how<.5){ // a blast: it gathers in the hands, then takes the screen
    float ch=smoothstep(.12,.7,p),r=length(d),fire=smoothstep(.72,.98,p);float ball=ch*(.05+.035*sin(t*31.)*ch)*(1.-step(1.,p));
    l+=mix(F,vec3(1.),.75)*smoothstep(ball,ball*.55,r)*1.6*ch+F*exp(-r/(.02+ch*.12))*ch*1.5;
    float a=atan(d.y,d.x)*9.+t*4.,ray=pow(max(0.,sin(a*3.+sn(vec2(a,t*3.))*4.)),9.);l+=mix(F,vec3(1.),.4)*ray*exp(-r*5.)*ch*(1.-fire);
    float w=fire*fire*1.5,y=abs(d.y+d.x*.12+(n-.5)*.05*fire),beam=smoothstep(w,w*.72,y+(n-.5)*.12*w)*step(.001,fire)*smoothstep(-.06,.03,d.x*sign(res.x*.5-org.x)+w*.8);
    l+=mix(vec3(1.),F,smoothstep(0.,w,y))*beam*1.5+F*exp(-max(0.,y-w)*14.)*fire*1.2;al=max(al,beam);float f=smoothstep(.94,1.,p);l=mix(l,F,f);al=max(al,f);
    if(p>=1.){float k=1.-smoothstep(0.,1.,q),yy=abs(sp.y/res.y-.5)*2.+(n-.5)*.35;float m=smoothstep(k*1.5,k*1.5-.3,yy)*smoothstep(0.,.06,k);l=mix(vec3(1.),F,smoothstep(0.,k*1.4+.01,yy))*m;al=m;}
  }else if(how<1.5){ // three cuts
    for(int i=0;i<3;i++){float f=float(i),at=.42+f*.17,g=(p-at)/.12;if(g<0.||g>3.)continue;float an=.5-f*1.05;vec2 dir=vec2(cos(an),sin(an)),c=(sp-res*.5)/res.y;float s=dot(c,vec2(-dir.y,dir.x))+(f-1.)*.09,x=dot(c,dir);float w=.014*max(0.,1.-g*.33);l+=mix(F,vec3(1.),.75)*smoothstep(w,0.,abs(s))*step(x,-1.4+g*4.)*2.;l+=F*exp(-abs(s)*42.)*max(0.,1.-g*.4)*step(x,-1.4+g*4.);}
    float f=smoothstep(.93,1.,p);l=mix(l,vec3(1.),f);al=max(al,f);if(p>=1.){vec2 c=(sp-res*.5)/res.y;float s=abs(dot(c,normalize(vec2(-.5,1.)))),o=q*q*1.3;float m=step(o,s);l=mix(vec3(1.),vec3(0.),min(1.,q*5.))*m+F*smoothstep(.02,0.,abs(s-o))*(1.-q)*2.;al=m;}
  }else if(how<2.5){ // it burns away
    float D=smoothstep(.55,1.,p)*1.25-.12,nn=fbm(sp*.012+vec2(0.,t*.5))*.8+tn(sp*.08)*.2;float g=smoothstep(.12,0.,abs(nn-D))*step(.01,p-.55);l+=mix(A,B,n)*g*2.8;al=(1.-smoothstep(D-.04,D,nn))*step(.55,p);if(p>=1.){float k=1.-q;al=k;l=mix(A,B,n)*smoothstep(.1,0.,abs(nn-q))*2.*k;}
  }else{ // panels: a hard flash
    float f=smoothstep(.9,1.,p);l=vec3(f);al=f;if(p>=1.){float k=(1.-q)*(1.-q);l=vec3(k);al=k;}}
  gl_FragColor=vec4(l,al);
}`;

// ---- setup
let gl, cv, dpr = 1, W = 1, H = 1, P = {}, noise, quadVao, imgs = new Map(), cfg = null, slots = [], running = true, raf = 0, last = 0, T = 0, ratio = 1, slow = 0, seen = 0, off = false;
let mouse = [0, 0], want = [0, 0], over = [-1, -1], hit = [0, 0, 1], surge = 0, blastAt = -9, near = false, base = 0, tick = 0, turnOf = 0, play = null;
const hex = (c, d = '#ffffff') => { const s = /^#[0-9a-f]{6}$/i.test(c || '') ? c : d; return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255); }, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };

function program(fs) {
  const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, QUAD], [gl.FRAGMENT_SHADER, fs]].map(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map((s) => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p));
  const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
}
function texture(src, mip) {
  const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); if (mip) gl.generateMipmap(gl.TEXTURE_2D); return x;
}

// A picture comes in: made smaller if it is huge, its paper cut away if asked, and its blurred outline for the aura.
function take(id, bitmap, how) {
  const k = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)), w = Math.max(1, Math.round(bitmap.width * k)), h = Math.max(1, Math.round(bitmap.height * k)), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(bitmap, 0, 0, w, h); bitmap.close?.();
  const sw = Math.max(8, Math.round(w * Math.min(1, 640 / Math.max(w, h)))), sh = Math.max(8, Math.round(h * Math.min(1, 640 / Math.max(w, h)))), s = new OffscreenCanvas(sw, sh), sx = s.getContext('2d', { willReadFrequently: true }); sx.drawImage(c, 0, 0, sw, sh);
  const d = sx.getImageData(0, 0, sw, sh), a = d.data; let holes = 0, white = 0, rim = 0; for (let i = 3; i < a.length; i += 4) if (a[i] < 128) holes++;
  const lum = (i) => a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11, edge = (fn) => { for (let X = 0; X < sw; X++) { fn(X); fn((sh - 1) * sw + X); } for (let Y = 1; Y < sh - 1; Y++) { fn(Y * sw); fn(Y * sw + sw - 1); } }; edge((i) => { rim++; if (lum(i * 4) > 226) white++; });
  let cut = holes > sw * sh * 0.02; const paper = how === 'paper' || (how === 'auto' && !cut && white > rim * 0.86);
  if (paper && how !== 'none') { // the white round the drawing goes; white inside it stays, since nothing leads there from the edge
    const gone = new Uint8Array(sw * sh), q = []; const go = (i) => { if (!gone[i] && lum(i * 4) > 205) { gone[i] = 1; q.push(i); } }; edge(go);
    while (q.length) { const i = q.pop(), X = i % sw; if (X) go(i - 1); if (X < sw - 1) go(i + 1); if (i >= sw) go(i - sw); if (i < sw * (sh - 1)) go(i + sw); }
    for (let i = 0; i < gone.length; i++) { a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = 255; a[i * 4 + 3] = gone[i] ? 0 : 255; } sx.putImageData(d, 0, 0); x.globalCompositeOperation = 'destination-in'; x.filter = 'blur(.8px)'; x.drawImage(s, 0, 0, w, h); x.filter = 'none'; x.globalCompositeOperation = 'source-over'; cut = true;
  }
  if (how === 'none') cut = false;
  const bh = 256, bw = Math.max(16, Math.round(bh * w / h)), m = new OffscreenCanvas(bw, bh), mx = m.getContext('2d'), n = new OffscreenCanvas(bw, bh), nx = n.getContext('2d');
  if (cut) { mx.drawImage(c, 0, 0, bw, bh); mx.globalCompositeOperation = 'source-in'; } mx.fillStyle = '#fff'; mx.fillRect(0, 0, bw, bh); nx.fillStyle = '#000'; nx.fillRect(0, 0, bw, bh); if (cut) nx.filter = 'blur(6px)'; nx.drawImage(m, 0, 0);
  const old = imgs.get(id); if (old) { gl.deleteTexture(old.tex); gl.deleteTexture(old.sil); } imgs.set(id, { tex: texture(c, true), sil: texture(n), w, h, cut });
}

// ---- where the pictures stand. Panels are four corners in a box of 1 x 1, cut the slanted way a manga page is
const PAGES = {
  page: [[[0, 0], [.6, 0], [.52, .35], [0, .4]], [[.625, 0], [1, 0], [1, .5], [.545, .345]], [[0, .425], [.515, .375], [.44, .69], [0, .64]], [[.535, .372], [1, .528], [1, 1], [.4, 1]], [[0, .665], [.434, .715], [.376, 1], [0, 1]]],
  duo: [[[0, 0], [.56, 0], [.42, 1], [0, 1]], [[.585, 0], [1, 0], [1, 1], [.445, 1]]],
  wall: [[[0, 0], [.36, 0], [.3, .48], [0, .53]], [[.375, 0], [.7, 0], [.66, .55], [.315, .48]], [[.715, 0], [1, 0], [1, .48], [.675, .55]], [[0, .555], [.297, .505], [.35, 1], [0, 1]], [[.312, .505], [.657, .577], [.64, 1], [.365, 1]], [[.672, .577], [1, .505], [1, 1], [.655, 1]]],
};
const strips = (n) => Array.from({ length: n }, (_, i) => { const g = 0.006, s = 0.1, w = (1 + s) / n, a = i * w, b = a + w; return [[i ? a + g : 0, 0], [i === n - 1 ? 1 : b - g, 0], [i === n - 1 ? 1 : b - s - g, 1], [i ? a - s + g : 0, 1]]; });
const art = (i) => { const l = cfg.art; return l.length ? l[((i % l.length) + l.length) % l.length] : null; };
function lay() {
  if (!cfg) return; const w = W * dpr, h = H * dpr, was = slots, one = cfg.layout === 'hero' || cfg.layout === 'full'; let polys = one ? [null] : cfg.layout === 'strips' ? strips(clamp(cfg.count || 4, 2, 7)) : PAGES[cfg.layout] || PAGES.page;
  const full = ['wall', 'strips', 'full'].includes(cfg.layout), bh = h * (full ? 1 : 0.9) * cfg.size, bw = full ? w * cfg.size : Math.min(w * 0.62 * cfg.size, bh * 1.12), bx = cfg.x * w - bw / 2, by = cfg.y * h - bh / 2;
  slots = polys.map((q, i) => {
    const o = was[i] && !!was[i].q === !!q ? was[i] : { cur: base + i + (i >> 1), prev: base + i + (i >> 1), i, T: 1, hover: 0, born: T + i * 0.09, seed: i * 1.7 }; o.q = q && q.map(([X, Y]) => [bx + X * bw, by + Y * bh]);
    if (q) { const X = o.q.map((c) => c[0]), Y = o.q.map((c) => c[1]); o.box = [Math.min(...X), Math.min(...Y), Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)]; o.c = [o.q.reduce((s, c) => s + c[0], 0) / 4, o.q.reduce((s, c) => s + c[1], 0) / 4]; } else { o.box = cfg.layout === 'full' ? [0, 0, w, h] : [cfg.x * w - h * cfg.size / 2, cfg.y * h - h * cfg.size / 2, h * cfg.size, h * cfg.size]; o.c = cfg.layout === 'full' ? [w / 2, h / 2] : [cfg.x * w, cfg.y * h]; }
    return o;
  });
}
function rect(s, a) {
  const m = a && imgs.get(a.id); if (!m) return [s.box[0], s.box[1], s.box[2], s.box[3]]; const r = m.w / m.h, [x, y, w, h] = s.box, few = s.q && cfg.art.length < slots.length, z = (a.zoom || 1) * (few ? [1, 1.5, 1.25, 1.12, 1.8, 1.35][s.i % 6] : 1), ay = a.y ?? (s.q && r < 1 ? [0.12, 0.2, 0.42, 0.3, 0.16, 0.5][s.i % 6] : 0.5); let fw, fh;
  if (!s.q && cfg.layout === 'hero') { fh = h * z; fw = fh * r; if (r > 1.35) { fw = Math.min(fw, W * dpr * 0.72 * cfg.size * z); fh = fw / r; } } else { const k = Math.max(w / r, h) * z * (s.q ? 1.05 : 1.03); fh = k; fw = k * r; }
  return [x + w / 2 - fw * (cfg.layout === 'hero' && !s.q ? 0.5 + ((a.x ?? 0.5) - 0.5) : 0) - (s.q || cfg.layout !== 'hero' ? w / 2 + (fw - w) * (a.x ?? 0.5) : 0), y + h / 2 - fh * (cfg.layout === 'hero' && !s.q ? 0.5 + (ay - 0.5) : 0) - (s.q || cfg.layout !== 'hero' ? h / 2 + (fh - h) * ay : 0), fw, fh];
}
const inside = (s, x, y) => { if (!s.q) return x > s.box[0] && x < s.box[0] + s.box[2] && y > s.box[1] && y < s.box[1] + s.box[3]; for (let i = 0; i < 4; i++) { const a = s.q[i], b = s.q[(i + 1) % 4]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; } return true; };
const turn = (s, to) => { const n = cfg.art.length; if (n < 2 && to === undefined) return; const i = to === undefined ? s.cur + (slots.length > 1 ? Math.max(1, slots.length % n || 1) : 1) : to; if (n && ((i % n) + n) % n === ((s.cur % n) + n) % n) return; s.prev = s.cur; s.cur = i; s.T = 0; surge = Math.max(surge, 0.55); };

// ---- drawing
const bind = (unit, tex, loc) => { if (!loc) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };
function use(x) { gl.useProgram(x.p); bind(0, noise, x.u.noise); gl.uniform1f(x.u.t, T); gl.uniform2f(x.u.res, cv.width, cv.height); gl.uniform3fv(x.u.A, play?.a || cfg.A); gl.uniform3fv(x.u.B, play?.b || cfg.B); return x.u; }
const draw = () => { gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
const TONES = { orig: 0, ink: 1, night: 2, duo: 3 }, STYLES = { fire: 0, smoke: 1, outline: 2, storm: 3 }, TRANS = { fade: 0, burn: 1, slash: 2, shatter: 3, flash: 4 }, HITS = { none: 0, next: 1, shock: 1, burn: 2 }, HOW = { blast: 0, slash: 1, burn: 2, panels: 3 };

function backdrop(rush) {
  const u = use(P.back), b = cfg.back; gl.uniform3fv(u.C, hex(b.a, '#000000')); gl.uniform3fv(u.D, hex(b.b, '#000000')); gl.uniform3fv(u.LC, hex(b.linesColor)); const f = slots[0]?.c && slots.length === 1 ? slots[0].c : [cv.width * cfg.x, cv.height * cfg.y];
  gl.uniform2f(u.foc, f[0], f[1]); gl.uniform1f(u.solid, b.kind === 'clear' && !play ? 0 : 1); gl.uniform1f(u.lines, b.lines); gl.uniform1f(u.dots, b.dots || 0); gl.uniform1f(u.embers, b.embers); gl.uniform1f(u.rush, rush); draw();
}
function slot(s, dt, show, pass = 2) {
  const u = use(P.slot), a = art(s.cur), b = art(s.prev), m = a && imgs.get(a.id), n = b && imgs.get(b.id), au = cfg.aura, ik = cfg.ink; if (s.T < 1 && pass) { if (!cfg.art.length || m) s.T = Math.min(1, s.T + dt / (cfg.trans === 'flash' ? 0.5 : cfg.trans === 'fade' ? 0.8 : 1.05)); }
  s.hover += ((inside(s, over[0] * dpr, over[1] * dpr) ? 1 : 0) - s.hover) * Math.min(1, dt * 8);
  bind(1, m ? m.tex : noise, u.art); bind(2, n ? n.tex : noise, u.art0); bind(3, m ? m.sil : noise, u.sil); bind(4, n ? n.sil : noise, u.sil0);
  gl.uniform4fv(u.fr, rect(s, a)); gl.uniform4fv(u.fr0, rect(s, b)); gl.uniform4f(u.flip, a?.flip ? 1 : 0, b?.flip ? 1 : 0, 0, 0); const q = s.q || [[0, 0], [1, 0], [1, 1], [0, 1]]; q.forEach((c, i) => gl.uniform2f(u['c' + i], c[0], c[1]));
  gl.uniform2f(u.mouse, mouse[0] * cfg.motion.parallax, mouse[1] * cfg.motion.parallax); gl.uniform2f(u.ctr, s.c[0], s.c[1]);
  const age = clamp((T - blastAt) / 1.15), kick = age < 1 ? (1 - age) ** 2 : 0, f = { pass, blast: age, quad: s.q ? 1 : 0, has: m ? 1 : 0, has0: n ? 1 : 0, cut: m?.cut ? 1 : 0, cut0: n?.cut ? 1 : 0, T: s.T, kind: TRANS[cfg.trans] ?? 1, show, hover: s.hover, seed: s.seed, style: STYLES[au.style] ?? 0, power: au.on ? au.power : 0, reach: au.reach * (1 + kick * 1.25), speed: au.speed, dark: au.dark, arcs: au.arcs * (1 + kick * 1.6), rim: au.rim, surge: surge + kick * 1.5 + (play ? play.surge : 0), tone: TONES[ik.tone] ?? 0, contrast: ik.contrast, ht: ik.dots, line: ik.border * dpr, sway: cfg.motion.float, edge: cfg.motion.edge, hitKind: hit[2] < 1 ? HITS[cfg.click] ?? 0 : 0 };
  for (const k in f) gl.uniform1f(u[k], f[k]); gl.uniform3fv(u.ink, hex(ik.dark, '#000000')); gl.uniform3fv(u.paper, hex(ik.light)); gl.uniform3fv(u.lc, hex(ik.borderColor)); gl.uniform3f(u.hit, hit[0] * dpr, hit[1] * dpr, hit[2]); draw();
}
// The aura launches when a word is chosen, or as the mouse comes onto the picture; not again before it has settled.
function launch() { if (!cfg?.aura.on || cfg.aura.blast === false || cfg.still || play || T - blastAt < 0.55) return; blastAt = T; surge = Math.max(surge, 0.9); }
function onPicture() { const x = over[0] * dpr, y = over[1] * dpr, now = over[0] >= 0 && slots.some((s) => (s.q ? inside(s, x, y) : Math.abs(x - s.c[0]) < s.box[2] * 0.3 && Math.abs(y - s.c[1]) < s.box[3] * 0.46)); if (now && !near) launch(); near = now; }
// Several panels: first the auras of all, then the pictures, so none lies dark over its neighbour.
function every(dt, show) { if (slots.length === 1) { slot(slots[0], dt, show(slots[0], 0)); return; } if (cfg.aura.on) slots.forEach((s, i) => { const v = show(s, i); if (v > 0.01) slot(s, dt, v, 0); }); slots.forEach((s, i) => { const v = show(s, i); if (v > 0.01) slot(s, dt, v, 1); }); }
function frame(now) {
  raf = 0; if (!running || !gl || !cfg || off) return; raf = requestAnimationFrame(frame); if (now - last < 7.5) return; const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now; if (cfg.still && !play && seen > 40 && slots.every((s) => s.T >= 1) && hit[2] >= 1) return; seen++; T += cfg.still ? 0.0001 : dt;
  if (real < 0.2) { slow += ((real > 0.024 ? 1 : 0) - slow) * 0.03; if (slow > 0.6 && ratio > 0.45) { ratio *= 0.8; slow = 0; size(); } }
  mouse[0] += (want[0] - mouse[0]) * Math.min(1, dt * 4); mouse[1] += (want[1] - mouse[1]) * Math.min(1, dt * 4); surge *= Math.exp(-dt * 2.2); onPicture(); if (hit[2] < 1) hit[2] = Math.min(1, hit[2] + dt * 1.25);
  if (!play && cfg.change === 'timer' && cfg.art.length > 1) { tick += dt; if (tick > cfg.every) { tick = 0; turn(slots[turnOf++ % slots.length]); } }
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  if (!play) { backdrop(0); every(dt, (s) => (cfg.still ? 1 : smooth(0, 0.5, T - s.born))); return; }
  play.t += dt * play.rate; const p = clamp(play.t / play.merge), q = clamp((play.t - play.merge) / 1.1), end = play.end ? clamp((T - play.end) / 1.7) : 0; play.surge = smooth(0.1, 0.8, p) * 1.7;
  if (p < 1) { backdrop(smooth(0.2, 0.95, p)); const m = play.how === 'panels'; every(dt, (s, i) => (m ? smooth(0, 0.08, p - 0.08 - i * (0.7 / slots.length)) : smooth(0.02, 0.2, p))); } else { const l = cfg.back.lines; cfg.back.lines = l * 0.35 + end * 0.8; backdrop(end * 0.9); cfg.back.lines = l; }
  const u = use(P.over); gl.uniform1f(u.p, end > 0 ? end : p); gl.uniform1f(u.q, end > 0 ? 0 : q); gl.uniform1f(u.how, HOW[play.how] ?? 0); gl.uniform3fv(u.F, play.flat); const s = slots[0]; gl.uniform2f(u.org, end > 0 ? cv.width / 2 : s.c[0], end > 0 ? cv.height * 0.45 : s.box[1] + s.box[3] * 0.62); if (p < 1 || q < 1 || end > 0) draw();
}
function size() { if (!cv) return; dpr = (cfg?.dpr || 1) * ratio; cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr)); lay(); }
const wake = () => { if (!raf && running && gl && cfg && !off) { last = performance.now(); raf = requestAnimationFrame(frame); } };

onmessage = ({ data: m }) => {
  try {
    if (m.t === 'init') {
      cv = m.canvas; W = m.w; H = m.h; gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl) { postMessage({ t: 'none' }); return; }
      cv.addEventListener('webglcontextlost', () => { off = true; postMessage({ t: 'lost' }); });
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); quadVao = gl.createVertexArray(); gl.bindVertexArray(quadVao); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const d = new Uint8Array(65536 * 4); let s = 11; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s & 255; } noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noise); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      P = { back: program(BACK), slot: program(SLOT), over: program(OVER) }; postMessage({ t: 'ready' });
    } else if (m.t === 'image') { take(m.id, m.bitmap, m.cut); seen = 0; }
    else if (m.t === 'forget') { for (const [k, v] of imgs) if (!m.keep.includes(k)) { gl.deleteTexture(v.tex); gl.deleteTexture(v.sil); imgs.delete(k); } }
    else if (m.t === 'cfg') { const old = cfg; cfg = { ...m.cfg, A: hex(m.cfg.aura.a, '#8b3dff'), B: hex(m.cfg.aura.b, '#ff3fa4') }; if (!old || old.layout !== cfg.layout) slots = []; seen = 0; size(); }
    else if (m.t === 'size') { W = m.w; H = m.h; ratio = Math.max(ratio, 0.8); size(); seen = 0; }
    else if (m.t === 'run') { running = m.on; if (!running && raf) { cancelAnimationFrame(raf); raf = 0; } }
    else if (m.t === 'pointer') { over = [m.x, m.y]; want = m.x < 0 ? [0, 0] : [(m.x / W) * 2 - 1, (m.y / H) * 2 - 1]; }
    else if (m.t === 'click' && cfg) { surge = 1; if (cfg.click !== 'none') hit = [m.x, m.y, 0]; if (cfg.click === 'next') { const s = slots.findLast((o) => inside(o, m.x * dpr, m.y * dpr)) || (slots.length === 1 ? slots[0] : null); if (s) { tick = 0; turn(s); } } }
    else if (m.t === 'word' && cfg) { if (cfg.change === 'word') { base = m.i; slots.forEach((s, i) => turn(s, m.i + i)); } else surge = Math.max(surge, 0.4); launch(); }
    else if (m.t === 'next') turn(slots[turnOf++ % slots.length]);
    else if (m.t === 'play') { play = { t: 0, merge: m.merge, rate: 1, how: m.how, surge: 0, a: hex(m.a, '#8b3dff'), b: hex(m.b, '#ff3fa4'), flat: hex(m.b, '#ff3fa4'), end: 0 }; T += 1; slots.forEach((s) => { s.T = 1; s.born = 0; }); }
    else if (m.t === 'out' && play) play.end = T;
    wake();
  } catch (e) { postMessage({ t: 'error', text: String(e.message || e).slice(0, 600) }); }
};
