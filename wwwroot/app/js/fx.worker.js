// The light in front of the sky, drawn on the graphics card and off the page's own thread: the black planet and its
// ring, a halftone field of spiral arms turning round it, dust in the same arms, comets near the edges, shockwaves and
// the warp between places. On the menu the planet is in the middle; going into a place the camera dives to it, and it
// stays as a lit horizon under the page. Nothing is stored per grain: the vertex shader works each one out from its
// number. It stops completely while nobody can see it, and gives up sharpness before it gives up frames.
const { sin, cos, min, max, exp, PI, random } = Math;
let cv = null, gl = null, W = 0, H = 0, dpr = 1, on = false, raf = 0, last = 0, T = 0, still = false, scale = 1;
const cfg = { colors: ['#28c8ff', '#8f5bff', '#ffffff'], level: 'full', place: 'boot', calm: false, kind: 0, ring: 0, speed: 1, field: 1, dust: 1, stars: 1, comets: 1, glow: 1, lens: true };
const ptr = { x: -9999, y: -9999, sx: 0, sy: 0, in: 0 };
const waves = [], comets = [null, null]; let nextComet = 2;
const pl = { on: false, cx: 0, cy: 0, r: 0, tilt: -0.157, turn: 0, turnS: 0, form: 0 };
const ctr = { x: 0, y: 0, r: 1, k: 0, s: 0 };
const warp = { x: 0, y: 0, a: 0, want: 0, t: 0 }, pulse = { r: 0, a: 0 };
let level = 0, levelS = 0, charge = 0; // charge: the ring running away (spin.js), 0 to 1

// ---------------------------------------------------------------------------------------------------- shaders
const V = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n';
const QUAD = V + 'out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0.,1.);}';
const HEAD = `
uniform vec2 uRes;uniform vec4 uC;uniform vec2 uTilt;uniform float uT,uTurn,uForm,uLevel;uniform vec3 uA,uB,uI;
uniform vec3 uPtr;uniform vec4 uWave[4];uniform vec4 uW;uniform vec4 uWarp;uniform vec2 uPulse;
const float TAU=6.2831853,SQ=.34;
float h11(float n){uint x=uint(int(n))*1597334673u;x^=x>>15;x*=3812015801u;x^=x>>13;return float(x)*(1./4294967295.);}
float h21(vec2 p){uvec2 q=uvec2(ivec2(p))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2654435769u;n^=n>>13;return float(n)*(1./4294967295.);}
vec2 rot(vec2 p){return vec2(p.x*uTilt.x+p.y*uTilt.y,-p.x*uTilt.y+p.y*uTilt.x);}
float arms(float R,float a){return .5+.5*cos(2.*(a-uT*.05-uTurn)-log(R)*4.4);}
`;

const SCENE = V + 'in vec2 v;out vec4 o;' + HEAD + `
uniform float uPx;uniform vec4 uCom[2];uniform vec2 uComA;uniform float uStr;uniform int uKind,uRing;
float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float n3(vec3 p){float i=floor(p.z),f=p.z-i;f=f*f*(3.-2.*f);return mix(vn(p.xy+i*37.),vn(p.xy+(i+1.)*37.),f);}
// Lines every whole number of x, about a pixel wide whatever the distance; measured two ways, so atan's seam never shows.
float lines(float x,float w){float f=fract(x),d=min(fwidth(x),fwidth(f-step(.5,f)));float a=.5-abs(f-.5);return (1.-smoothstep(w*d,(w+1.)*d+1e-5,a))*clamp(1.3-d*2.,0.,1.);}

// The field at a point: how lit it is (x) and where in the arm (y).
vec2 field(vec2 p){
 vec2 q=(p-uC.xy)/uC.z;float d2=dot(q,q);q*=1.-.34*uC.w/max(1.,d2);          // the planet bends what is behind it
 q=rot(q);q.y/=SQ;float R=length(q)+1e-4,a=atan(q.y,q.x),s=arms(R,a);
 float fall=clamp((R-1.12)*1.5,0.,1.)*(.3+.7*exp(-(R-2.4)*(R-2.4)/16.));
 float cloud=vn(q*1.1+vec2(uT*.03,-uT*.02)+40.)*.65+vn(q*3.1-vec2(uT*.02,uT*.05)+70.)*.35;cloud=smoothstep(.28,.78,cloud);
 float s2=s*s;float b=(s2*s2*(.10+.62*cloud)+.045*cloud+.02)*fall*mix(.72,1.,smoothstep(1.5,4.,R));
 b+=exp(-(R-uPulse.x)*(R-uPulse.x)*5.)*uPulse.y*.8;
 return vec2(b,s);
}
// Hyperspace: streaks that run outward from a point.
float streaks(vec2 p,float n,float sp){float a=atan(p.y,p.x)/TAU+.5,l=length(p),c=floor(a*n),h=h11(c+n);float f=fract(log(l+.015)*.75-uWarp.w*sp*(.6+h)+h*9.);float side=1.-abs(fract(a*n)*2.-1.);return pow(f,7.)*side*side*step(.35,h11(c*3.+n))*smoothstep(.03,.42,l);}

// The other worlds. w: the point on the turning ball, m: on the still one, L: how much light falls on it, z: toward you.
vec3 world(vec3 w,vec3 m,float L,float z,float k){
 float t=uT*.05;
 if(uKind==1){float wob=n3(w*vec3(2.4,5.,2.4)*k+t)*.9,y=m.y*7.*k+wob,b=vn(vec2(y,3.))*.65+vn(vec2(y*3.1+wob*2.,9.))*.35;vec2 e=vec2(atan(w.x,w.z)-.7,(m.y+.32)*3.2);float spot=exp(-dot(e,e)*9.);return (mix(uB*.45,mix(uA,vec3(1.),.35),smoothstep(.2,.85,b))+uI*spot*.55)*(.03+L*.85);}
 if(uKind==2){float n=n3(w*2.6*k+vec3(0.,t*.6,0.))*.6+n3(w*6.*k-t*.5)*.4,g=pow(1.-min(1.,abs(n-.5)*6.),3.),r=n3(w*11.*k);return vec3(.05,.045,.05)*(.3+r)*(.2+L)+mix(uB,mix(uA,vec3(1.),g*.5),g)*g*(1.3+.35*sin(uT*.9+n*20.));}
 if(uKind==3){float n=n3(w*2.*k+3.)*.6+n3(w*5.*k)*.4,v=pow(1.-min(1.,abs(n3(w*3.4*k+8.)-.5)*9.),4.);return mix(uA*.5,vec3(.92,.97,1.),smoothstep(.35,.7,n))*(.04+L*.8)-uB*v*.22*L+vec3(1.)*pow(L,14.)*.7;}
 if(uKind==4){float n=n3(w*2.2*k+5.),c=0.;for(int i=0;i<3;i++){float f=(3.+float(i)*4.)*k;vec3 q=w*f+float(i)*9.,g=floor(q),h=fract(q)-.5;float s=h11(dot(g,vec3(1.,57.,113.))+float(i)*7.),d=length(h-(s-.5)*.3)/(.16+.24*s);c+=step(.45,s)*(smoothstep(.75,.95,d)*(1.-smoothstep(.95,1.2,d))*.5-(1.-smoothstep(.55,.95,d))*.38);}return mix(vec3(.62),mix(uA,vec3(1.),.6),.5)*(.5+.5*smoothstep(.3,.62,n)+c)*(.02+L*L*.95);}
 if(uKind==5){float n=n3(w*2.*k+4.)*.6+n3(w*5.*k+9.)*.4,land=smoothstep(.53,.56,n),cl=smoothstep(.52,.75,n3(w*vec3(2.5,4.5,2.5)*k+vec3(t*1.4,0.,t))*.7+n3(w*7.*k-t)*.3);vec3 sea=mix(uB,uA,.35)*.32,c=mix(sea,mix(uA,vec3(.7,.9,.6),.4)*.5,land)*(.05+L*1.2);c+=vec3(1.)*pow(L,22.)*.8*(1.-land);c=mix(c,vec3(.95)*(.05+L),cl*.75);return c+uI*land*step(.86,n3(w*24.*k))*(1.-smoothstep(.0,.22,L))*.7;}
 if(uKind==6){float n=n3(w*3.*k+vec3(0.,t*2.,t))*.6+n3(w*8.*k-t*3.)*.4,g=pow(1.-min(1.,abs(n3(w*4.5*k+t)-.5)*5.),3.);return mix(uA,vec3(1.),.06+.26*n)*(.34+.5*n)*(.5+.5*z)+mix(uA,vec3(1.),.6)*g*.3-uB*smoothstep(.62,.7,n3(w*2.*k+20.))*.35;}
 if(uKind==9){vec3 q=abs(fract(w*6.*k)-.5);float e=min(min(max(q.x,q.y),max(q.y,q.z)),max(q.x,q.z)),l=1.-smoothstep(.0,.05,abs(e-.42)),h=h11(dot(floor(w*6.*k),vec3(1.,57.,113.)));return vec3(.01,.014,.02)+mix(uB,uA,h)*(l*(.25+.6*L)+step(.8,h)*(.18+.25*sin(uT*(1.+h*2.)+h*50.)));}
 return vec3(0.);
}
void main(){
 vec2 P=vec2(v.x,1.-v.y)*uRes,p=P;float crest=0.;
 for(int i=0;i<4;i++){if(uWave[i].w<=0.)continue;vec2 e=P-uWave[i].xy;float l=length(e)+1e-3,g=(l-uWave[i].z)/(20.+uWave[i].z*.05),k=exp(-g*g)*uWave[i].w;p-=e/l*k*g*26.;crest+=k;}
 vec3 c=vec3(0.);float al=0.;
 float edge=mix(mix(.3,1.,smoothstep(.2,.5,abs(P.x/uRes.x-.5))),1.,uC.w);     // in the places the middle stays quiet
 vec2 q=(p-uC.xy)/uC.z;float d=length(q);vec2 r=rot(q);float aa=1.5/(uC.z*uPx);
 vec2 pe=P-uPtr.xy;float near=exp(-dot(pe,pe)/(uRes.y*uRes.y*.05))*uPtr.z;

 // The halftone field, and the glow the dots sit in.
 if(uW.x>.01){
  float gap=max(7.,uRes.y/118.),j=floor(p.y/gap+.5),off=mod(j,2.)*.5;vec2 cell=vec2((floor(p.x/gap-off+.5)+off)*gap,j*gap);
  vec2 f=field(cell);float b=(f.x*edge*(1.+uLevel*.6)+near*.32+crest*.6)*uW.x;
  float rad=gap*(.07+.33*clamp(b,0.,1.)),m=1.-smoothstep(rad-.7/uPx,rad+.7/uPx,length(p-cell));
  vec3 tint=mix(uB,uA,smoothstep(.25,.9,f.y+near*.6));
  c+=tint*m*min(1.,b*1.1)*.62;
  vec2 g=field(p);c+=mix(uB,uA,g.y)*g.x*(.02+.06*g.x)*uW.x*edge;
 }
 // Comets.
 for(int i=0;i<2;i++){float a=i==0?uComA.x:uComA.y;if(a<=0.)continue;vec2 A=uCom[i].xy,ab=uCom[i].zw-A;float t=clamp(dot(P-A,ab)/max(1.,dot(ab,ab)),0.,1.),w=length(P-A-ab*t);c+=mix(uA,vec3(1.),t*t)*a*t*t*(exp(-w*w*.55)*.9+exp(-w*.16)*.22);}
 c+=mix(uB,uA,.7)*near*near*.05;

 float pw=uW.z;
 if(pw>.01){
  float lit=dot(q/max(d,1e-4),vec2(-.768,-.64))*.5+.5;                         // the light comes from the upper left
  // Air round the planet.
  if(d>1.-aa){float x=max(0.,d-1.),hz=mix(8.,1.,uC.w);c+=(uA*exp(-x*9.*hz)*(.10+.75*lit*lit)+uB*exp(-x*2.3*hz)*.16+uA*exp(-x*1.1*hz)*.05*uC.w)*pw*uForm*mix(.42,1.,uC.w);
   if(uKind==6)c+=(mix(uA,vec3(1.),.3)*exp(-x*7.*hz)*(.7+.3*vn(vec2(atan(q.y,q.x)*9.,uT*.5)))+uB*exp(-x*2.*hz)*.4)*pw*uForm*.6;
   if(uKind==7){float a=atan(r.y,r.x),ph=exp(-abs(d-1.045)*(uC.w>.5?46.:300.)),sw=vn(vec2(d*9.,a*3.+uT*.6))*.6+.5;c+=(vec3(1.)*ph*1.1+mix(uA,uB,smoothstep(1.1,1.9,d))*exp(-x*(uC.w>.5?3.2:26.))*sw*(.75-.45*cos(a+.4)))*pw*uForm;}}
  // The ring, in its own plane.
  vec2 rp=vec2(r.x,r.y/.27);float rr=length(rp),ra=0.;vec3 rc=vec3(0.);
  if(uRing!=1&&uC.w>.02&&rr>1.3&&rr<2.5){
   float an=atan(rp.y,rp.x),un=(an-uTurn)/TAU;
   float bands=(.35+.65*vn(vec2(rr*34.,3.)))*(.6+.4*vn(vec2(rr*120.,9.)));
   float body=smoothstep(1.34,1.42,rr)*(1.-smoothstep(2.26,2.40,rr));
   float gapA=smoothstep(.012,.03,abs(rr-1.93)),gapB=smoothstep(.006,.016,abs(rr-1.60)),gapC=smoothstep(.004,.012,abs(rr-2.17));
   if(uRing==2){body=exp(-pow((rr-1.72)*52.,2.))+.8*exp(-pow((rr-2.12)*70.,2.));bands=1.;gapA=gapB=gapC=1.;}
   else if(uRing==3){bands=.12;gapA=gapB=gapC=1.;}
   else if(uRing==4){body=smoothstep(1.34,1.40,rr)*(1.-smoothstep(1.62,1.68,rr))+smoothstep(1.98,2.03,rr)*(1.-smoothstep(2.30,2.38,rr));gapA=1.;}
   else if(uRing==5){float ar=.5+.5*cos(3.*an-uTurn*3.-uT*.4-rr*9.);bands*=ar*ar*1.6;}
   float dens=body*bands*gapA*gapB*gapC;
   float id=floor(rr*46.),nn=floor(120.+id*3.),k=fract(un+uT*.055/pow(rr,1.5)+h11(id)*7.)*nn,h=h21(vec2(floor(k),id));
   float gr=step(uRing==3?.45:.86,h)*(uRing==3?1.25:1.)*(1.-smoothstep(.12,.5,length(vec2(fract(k)-.5,(fract(rr*46.)-.5)*.8))))*body*gapA;
   float lane=step(.55,h11(id*5.))*pow(fract(un*2.+uT*(.05+.1*h11(id*9.))+h11(id)),14.);   // light running along a lane
   vec2 l2=normalize(vec2(-.72,.52));float back=dot(rp,-l2),perp=abs(rp.x*l2.y-rp.y*l2.x);
   float sh=1.-.88*(1.-smoothstep(.9,1.03,perp))*step(0.,back);                  // the planet's shadow
   float front=exp(-(an-TAU*.25)*(an-TAU*.25)*1.4);                              // brightest over the chosen word
   float round_=fract(an/TAU+.25),sweep=1.-smoothstep(uForm*1.15-.08,uForm*1.15,round_);
   rc=mix(uA,uB,smoothstep(1.5,2.3,rr))*dens*(.36+.55*front)+mix(uA,vec3(1.),.6)*(gr*(.75+.9*front)+lane*dens*1.3);
   rc+=uA*exp(-(rr-uPulse.x)*(rr-uPulse.x)*49.)*uPulse.y*body;rc*=sh*sweep*(1.+uLevel*.7);ra=dens*.62*sweep;
   rc+=uA*(1.-smoothstep(0.,.05,abs(uForm*1.15-.05-round_)))*step(uForm,.98)*body*.8;
  }
  float cover=1.-smoothstep(1.-aa,1.,d);
  if(r.y<0.){c=c*(1.-ra*pw)+rc*pw;al=ra*pw*.6;}
  if(cover>0.){
   float z=sqrt(max(0.,1.-d*d));vec3 n=vec3(r.x,-r.y,z);const float ci=.963,si=.27;
   vec3 m=vec3(n.x,n.y*ci+n.z*si,n.z*ci-n.y*si);
   float spin=uT*.05-uTurn,lat=asin(clamp(m.y,-1.,1.)),lon=atan(m.x,m.z)+spin,cl=sqrt(max(0.,1.-m.y*m.y));
   float L=max(0.,dot(n,normalize(vec3(-.62,.55,.56)))),fr=pow(1.-z,3.2);
   vec3 s=uKind==7?vec3(0.):vec3(.006,.008,.013)+mix(uB,uA,.5)*L*L*.035;
   // Land, as a matrix of lights: rows of latitude, each with as many cells as fit.
   float rows=mix(170.,46.,uC.w),ry=lat/3.14159*rows*2.,row=floor(ry),la=(row+.5)/rows/2.*3.14159,cnt=max(6.,floor(rows*4.*cos(la))),cx=fract(lon/TAU)*cnt;
   float lo=(floor(cx)+.5)/cnt*TAU;vec3 cp=vec3(cos(la)*sin(lo),sin(la),cos(la)*cos(lo));
   if(uKind!=0&&uKind!=8){cp=m;s+=world(vec3(cl*sin(lon),m.y,cl*cos(lon)),m,L,z,mix(9.,1.,uC.w))*smoothstep(0.,.12,z);}
   else{
   float land=uKind==8?0.:n3(cp*2.1+4.)*.62+n3(cp*5.3+9.)*.38,hh=h21(vec2(floor(cx),row+400.));
   float dt=1.-smoothstep(.22,.46,length(vec2(fract(cx)-.5,fract(ry)-.5)));
   float shore=smoothstep(.50,.54,land),core=smoothstep(.60,.74,land),tw=.55+.45*sin(uT*(.6+hh*2.4)+hh*40.);
   s+=mix(uB,uA,.35+.65*L)*dt*shore*(.16+.34*L+core*tw*.75*step(.45,hh))*smoothstep(0.,.35,z);
   // The wire frame, and signals that run along it.
   float mer=lines(lon/TAU*24.,.35)*smoothstep(.05,.35,cl),par=lines(lat/3.14159*12.,.35);
   s+=uA*(mer+par)*(.05+.20*L);
   float line=floor(lat/3.14159*12.+.5),run=pow(fract(lon/TAU*(h11(line+50.)>.5?1.:-1.)-uT*(.05+.07*h11(line+90.))+h11(line+20.)),18.);
   s+=mix(uA,vec3(1.),.45)*par*run*1.6;
   }
   // A slow scan from pole to pole, and the wave of a new choice.
   float sc=m.y-(1.3-mod(uT*.16,2.6));s+=uA*(exp(-sc*sc*2600.)*.5+exp(-max(0.,sc)*9.)*step(0.,sc)*.055);
   float wv=(uPulse.x-1.)*3.-(1.-m.y);s+=uA*uPulse.y*exp(-wv*wv*6.)*.4;
   s+=(uA*fr*(.12+1.25*L)+uB*fr*(1.-L)*.34+mix(uA,vec3(1.),.5)*pow(1.-z,9.)*lit*lit*.9)*(uKind==7?.12:1.);
   // It builds itself from the south up when the menu opens.
   float up=uForm*2.7-1.25-m.y+(n3(cp*9.+20.)-.5)*.35,rev=max(smoothstep(0.,.05,up),step(.995,uForm));s=s*rev+mix(uA,vec3(1.),.4)*exp(-up*up*420.)*step(uForm,.995);
   s*=mix(.5,1.,uC.w);float a=cover*pw*rev;c=c*(1.-a)+s*cover*pw;al=mix(al,1.,a);
  }
  if(r.y>=0.){c=c*(1.-ra*pw)+rc*pw;al=max(al,ra*pw*.6);}
 }
 if(uWarp.z>.004){vec2 w=(P-uWarp.xy)/uRes.y;float s=streaks(w,150.,1.1)+streaks(w,320.,1.7)*.7;c+=(mix(uA,vec3(1.),.35)*s*uWarp.z*1.5+uB*streaks(w,90.,.7)*uWarp.z*.9)*uStr;}
 c+=mix(uA,vec3(1.),.3)*crest*.045;
 c=c/(1.+max(c.r,max(c.g,c.b))*.28);
 c+=(h21(gl_FragCoord.xy+floor(mod(uT,64.)*24.)*vec2(7.,13.))-.5)/255.*step(.002,c.r+c.g+c.b);
 o=vec4(max(c,0.),al);
}`;

// Dust and stars. Grains keep their own orbits, quick inside and slow outside, and light up as they pass through an
// arm, so the arms never wind themselves up however long the menu is open.
const DUST_VS = V + HEAD + `
uniform float uN,uPx;out vec4 vC;out float vK;
void main(){
 float i=float(gl_VertexID),h0=h11(i*7.+1.),h1=h11(i*7.+2.),h2=h11(i*7.+3.),h3=h11(i*7.+4.),h4=h11(i*7.+5.);vec2 P;float s,b;vec3 col;
 float S=uRes.y/1080.;
 if(i<uN){
  float R=1.28*exp(h0*2.35),a=h1*TAU+uT*.36/pow(R,1.5)+uTurn*.35/R,ar=arms(R,a),y=sin(a);
  vec2 l=vec2(R*cos(a),R*y*SQ+(h2-.5)*.05*R);l=vec2(l.x*uTilt.x-l.y*uTilt.y,l.x*uTilt.y+l.y*uTilt.x);
  P=uC.xy+l*uC.z;float close=min(1.,3./R),hid=(y<0.&&length(l)<1.01)?0.:1.,big=step(.985,h3);
  s=(big>0.?5.2+4.*h4:1.1+1.7*h4*h4)*S*(.8+.35*y*close);
  b=(.10+ar*ar*ar)*(.35+.65*close)*(.72+.28*y)*hid*(.75+.25*sin(uT*(1.+h4*3.)+h2*40.));
  b+=exp(-(R-uPulse.x)*(R-uPulse.x)*8.)*uPulse.y*hid;
  b*=uW.y*mix(mix(.25,1.,smoothstep(.2,.5,abs(P.x/uRes.x-.5))),1.,uC.w)*(1.+uLevel*.8);
  col=h4<.45?uA:h4<.8?uB:uI;col=mix(col,vec3(1.),.25+.5*big);vK=big;
 }else{
  P=vec2(h0,h1)*uRes;float z=.3+h2*.7;P+=uPtr.z*(uPtr.xy-uRes*.5)*-.018*z;
  vec2 e=(P-uC.xy)/uC.z;float l=length(e);P+=e/max(l,.001)*uC.z*.36/max(l,.5)*uC.w;
  s=(.7+1.1*h3*h3*h3)*S*z+.25;b=(.16+.5*h3*h3)*(.6+.4*sin(uT*(.4+h4*1.6)+h0*60.))*uW.w*(length((P-uC.xy)/uC.z)<1.02?0.:1.);col=mix(uI,uA,h4*.5);vK=0.;
 }
 vec2 to=uPtr.xy-P;float d=length(to)+1.;P+=to/d*min(34.,uPtr.z*2600./pow(d+60.,1.2))*(i<uN?1.:.2);b*=1.+uPtr.z*1.6*exp(-d*d/(uRes.y*uRes.y*.018));
 for(int k=0;k<4;k++){if(uWave[k].w<=0.)continue;vec2 e=P-uWave[k].xy;float l=length(e)+1.,g=(l-uWave[k].z)/70.,f=exp(-g*g)*uWave[k].w;P+=e/l*f*34.;b*=1.+f*2.2;}
 if(uWarp.z>.01){vec2 e=P-uWarp.xy;P+=e*uWarp.z*uWarp.z*(.25+h2*.8);b*=1.-uWarp.z*.4;}
 vC=vec4(col,b);gl_PointSize=max(1.,s*uPx*(vK>0.?3.4:2.6));gl_Position=b<.012?vec4(9.,9.,9.,1.):vec4(P/uRes*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const DUST_FS = V + `in vec4 vC;in float vK;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;float a=exp(-d*(vK>.5?16.:4.2))-.012;
 if(vK>.5)a+=(exp(-abs(p.x)*34.)*exp(-abs(p.y)*4.5)+exp(-abs(p.y)*34.)*exp(-abs(p.x)*4.5))*.55*(1.-d);o=vec4(vC.rgb*max(a,0.)*vC.a,0.);}`;
// The launch: lights come in from all round, settle on orbits of their own and keep circling, first Saturn, then the
// picture of the game in its place. Each is a string of points along where it has just been.
const ORBS = 14, TAIL = 170, DIVE = 2.5, MERGE = 3.4; // the camera leaves at DIVE and is through the planet at MERGE; both are also in launch.js
const ORB_VS = V + HEAD + `
uniform float uO,uPx,uK;out vec4 vC;out float vK;
void main(){
 float id=float(gl_VertexID),o=floor(id/${TAIL}.),j=mod(id,${TAIL}.)/${TAIL}.,h=h11(o+3.),g=h11(o+31.),T0=uO-.15-o*.06-j*.62*(.35+.65*j),q=clamp(T0/1.6,0.,1.),far=pow(1.-q,2.4);
 float E=1.46+.095*mod(o*4.,11.),R=E+8.5*far,a=o*TAU*5./${ORBS}.+uO*1.9-j*.62*(.35+.65*j)*1.9-far*3.2,inc=(h-.5)*1.15;
 vec3 p=vec3(R*cos(a),R*sin(a)*sin(inc),R*sin(a)*cos(inc));vec2 l=vec2(p.x,p.y*.94+p.z*.33);l=vec2(l.x*uTilt.x-l.y*uTilt.y,l.x*uTilt.y+l.y*uTilt.x);
 float seen=step(0.,T0)*((p.z<0.&&length(l)<1.)?1.-min(1.,uW.z*1.4):1.),t=1.-j,S=uRes.y/1080.;vK=j==0.?1.:0.;
 float s=(j==0.?26.:2.+11.*t*t)*S*(.85+.25*p.z/max(R,.5))*(.7+.5*g);
 vec3 col=o==0.||o==4.?uI:mod(o,2.)<.5?uA:uB;vC=vec4(mix(col,vec3(1.),j==0.?.8:.35*t*t),seen*uK*(j==0.?1.7:.26*t*t)*smoothstep(0.,.25,T0)*(.72+.28*p.z/max(R,.5)));
 gl_PointSize=max(1.,s*uPx*(vK>0.?3.:2.));gl_Position=seen<.02?vec4(9.,9.,9.,1.):vec4((uC.xy+l*uC.z)/uRes*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
// The ending of a launch: lights stream in from beyond every edge, more every moment, and take up orbits over the whole screen.
const SWARM = 150, SWTAIL = 56;
const SWARM_VS = V + HEAD + `
uniform float uO,uPx,uK;out vec4 vC;out float vK;
void main(){
 float id=float(gl_VertexID),o=floor(id/${SWTAIL}.),j=mod(id,${SWTAIL}.)/${SWTAIL}.,h=h11(o+7.),g=h11(o+57.),k=h11(o+107.),lag=j*.5*(.4+.6*j),T0=uO-pow(o/${SWARM}.,.7)*1.7-lag,q=clamp(T0/1.5,0.,1.),far=pow(1.-q,2.2);
 vec2 A=uRes/uRes.y;float E=.16+.62*sqrt(g),R=E+1.7*far,dir=h<.82?1.:-1.,a=h*TAU*7.+dir*(max(0.,uO-lag)*(.5+.55/sqrt(E))-far*1.7),inc=(k-.5)*1.5;
 vec3 p=vec3(R*cos(a),R*sin(a)*sin(inc),R*sin(a)*cos(inc));vec2 l=vec2(p.x*A.x*.82,p.y*.8+p.z*.42);
 float t=1.-j,S=uRes.y/1080.,z=.75+.35*p.z/max(R,.2);vK=j==0.?1.:0.;float s=(j==0.?20.:1.6+8.*t*t)*S*z*(.6+.8*k);
 vec3 col=mod(o,3.)<.5?uI:mod(o,3.)<1.5?uA:uB;vC=vec4(mix(col,vec3(1.),j==0.?.75:.3*t*t),step(0.,T0)*uK*(j==0.?1.5:.24*t*t)*smoothstep(0.,.3,T0)*z);
 gl_PointSize=max(1.,s*uPx*(vK>0.?3.:2.));gl_Position=T0<0.?vec4(9.,9.,9.,1.):vec4((uC.xy+l*uRes.y)/uRes*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const BLUR = V + `in vec2 v;out vec4 o;uniform sampler2D uS;uniform vec2 uD;uniform float uCut;
vec3 s(vec2 p){return max(vec3(0.),texture(uS,p).rgb-uCut);}
void main(){o=vec4(s(v)*.227+(s(v+uD*1.385)+s(v-uD*1.385))*.316+(s(v+uD*3.231)+s(v-uD*3.231))*.0703,1.);}`;
const GLOW = V + `in vec2 v;out vec4 o;uniform sampler2D uS,uS2,uS3;uniform vec3 uA;uniform float uL,uG;void main(){o=vec4(uG*texture(uS,v).rgb*.55+uG*texture(uS2,v).rgb*.75+texture(uS3,v).rgb*uA*.42*uL,0.);}`;

// ---------------------------------------------------------------------------------------------------- setting up
let pScene, pDust, pOrb, pSwarm, pBlur, pGlow, vao, half = false, quarter = [], small = [], line = [], timerX = null, query = null, cost = 0;
function program(vs, fs) {
  const p = gl.createProgram(), parts = [];
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); parts.push(x); }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(parts.map((x) => gl.getShaderInfoLog(x) || '').join('') + (gl.getProgramInfoLog(p) || ''));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace('[0]', '')] = gl.getUniformLocation(p, k); }
  return { p, u };
}
function target(w, h) {
  const t = gl.createTexture(), f = gl.createFramebuffer(); w = max(1, w | 0); h = max(1, h | 0); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h };
}
function setup() {
  half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  timerX = gl.getExtension('EXT_disjoint_timer_query_webgl2'); query = null; quarter = []; small = []; line = [];
  pScene = program(QUAD, SCENE); pDust = program(DUST_VS, DUST_FS); pOrb = program(ORB_VS, DUST_FS); pSwarm = program(SWARM_VS, DUST_FS); pBlur = program(QUAD, BLUR); pGlow = program(QUAD, GLOW); vao = gl.createVertexArray(); resize();
}
function resize() {
  if (!cv || !gl) return; const px = dpr * scale; cv.width = max(1, Math.round(W * px)); cv.height = max(1, Math.round(H * px));
  for (const x of [...quarter, ...small, ...line]) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); }
  const w = cv.width / 4, h = cv.height / 4, two = (a, b) => [target(a, b), target(a, b)]; quarter = two(w, h); small = two(w / 4, h / 4); line = two(w / 4, h / 4); still = false;
}
const rgb = (c) => { const n = parseInt(String(c).replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [16, 8, 0].map((s) => (((n >> s) & 255) / 255) ** 1.25); };
let col = [];
const tint = () => { col = cfg.colors.map(rgb); while (col.length < 3) col.push([1, 1, 1]); still = false; };

// ---------------------------------------------------------------------------------------------------- what is shown where
const SHOW = { // field, dust, planet, stars
  boot: [0, 0, 0, 0], menu: [1, 1, 1, 1], send: [0.1, 0.9, 0, 0.6], browser: [0, 0, 0, 0], games: [0.5, 0.5, 0.75, 0.5], stats: [0.6, 0.6, 0.9, 0.6], playing: [1, 1, 1, 1], rest: [0.9, 1, 1, 1], roblox: [0.4, 0.5, 0.85, 0.5], friends: [0.4, 0.5, 0.85, 0.5], media: [0.7, 0.8, 0.95, 0.6], lab: [0.5, 0.6, 0.85, 0.6], classes: [0.7, 0.9, 0.9, 0.8],
  console: [0.4, 0.8, 0.8, 0.6], work: [0.7, 0.7, 1, 0.6], extras: [0.4, 0.5, 0.8, 0.5], settings: [0.4, 0.45, 0.8, 0.5],
};
const wt = [0, 0, 0, 0];
let swarm = null, streak = 1; // swarm { t, k }: the lights of the ending
let seq = null, ring = null; // seq { t, x, y, r, turn }: a launch being shown; ring: its orbs, which fade out a little after it

function advance(dt, real = dt) {
  T += dt * (seq ? 1 : cfg.speed); if (seq) launch(dt, real); if (swarm) { swarm.t += real; if (!seq && (swarm.k -= real / 0.7) <= 0) swarm = null; } if (ring) { ring.t += real * (seq?.rate || 1); if (!seq) { ring.k -= real / 0.7; if (ring.k <= 0) ring = null; } } const e = (r) => 1 - exp(-dt * r);
  if (ptr.x > -999) { ptr.sx += (ptr.x - ptr.sx) * e(7); ptr.sy += (ptr.y - ptr.sy) * e(7); } ptr.in += ((ptr.x > -999 ? 1 : 0) - ptr.in) * e(3);
  pl.turnS += (pl.turn - pl.turnS) * e(7.5); levelS += (level - levelS) * e(level > levelS ? 18 : 5);
  const orbit = (pl.on && cfg.place === 'menu') || cfg.place === 'playing' || cfg.place === 'rest'; if (!seq) ctr.k += ((orbit ? 1 : 0) - ctr.k) * e(orbit ? 3.4 : 2.8); if (orbit) pl.form = min(1, pl.form + dt / 1.9);
  const k = ctr.k * ctr.k * (3 - 2 * ctr.k), R = H * 2.7, px = seq ? seq.x : pl.r ? pl.cx : W / 2, py = seq ? seq.y : cfg.place === 'playing' ? H * 0.39 : pl.r ? pl.cy : H / 2, pr = seq ? seq.r : pl.r || H * 0.19;
  ctr.x = px * k + W * 0.5 * (1 - k); ctr.r = pr * k + R * (1 - k); ctr.y = py * k + (H * 0.972 + R) * (1 - k); ctr.s = k;
  const want = seq && seq.t < MERGE ? [0.4, 1, 1, 0.9] : SHOW[cfg.place] || SHOW.settings, soft = cfg.level === 'soft' ? 0.55 : 1; const mine = [cfg.field, cfg.dust, 1, cfg.stars]; for (let i = 0; i < 4; i++) wt[i] += (want[i] * (i === 2 ? 1 : soft * (seq ? 1 : mine[i])) - wt[i]) * e(cfg.place === 'browser' ? 7 : seq ? 5 : 2.6);
  for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.t += dt; w.r = 14 + (1 - exp(-w.t * 1.9)) * H * (w.big ? 0.95 : 0.5); w.a = max(0, 1 - w.t / (w.big ? 1.25 : 0.85)) ** 1.5 * (w.big ? 1 : 0.7); if (w.a <= 0.004) waves.splice(i, 1); }
  if (pulse.a > 0) { pulse.r += dt * (3 + pulse.r * 1.9); pulse.a = max(0, pulse.a - dt * 0.85); }
  warp.want = cfg.place === 'send' && !seq ? 0.75 : max(0, warp.want - dt * 1.7); warp.a += (warp.want - warp.a) * e(warp.want > warp.a ? 9 : 5); warp.t += dt * (0.35 + warp.a * 1.3);
  if (charge > 0 && !seq) { warp.x = ctr.x; warp.y = ctr.y; warp.want = max(warp.want, charge * charge * 0.5); levelS = max(levelS, charge); if (pulse.a < 0.15) { pulse.r = 1; pulse.a = 0.3 + charge * 0.7; } }
  nextComet -= dt * cfg.comets; if (nextComet <= 0 && cfg.level === 'full' && want[3] > 0.3) {
    const i = comets[0] ? 1 : 0, s = random() < 0.5 ? -1 : 1; nextComet = 2.5 + random() * 5; // near an edge, flying out of the picture
    if (!comets[i]) comets[i] = { x: W * (0.5 + s * (0.22 + random() * 0.2)), y: H * random() * 0.55, vx: s * H * (0.75 + random() * 0.5), vy: H * (0.28 + random() * 0.3), t: 0, life: 0.9 + random() * 0.5, len: 0.16 + random() * 0.14 };
  }
  for (let i = 0; i < 2; i++) { const c = comets[i]; if (c && (c.t += dt) > c.life) comets[i] = null; }
}

// The planet builds itself out of the black, small and far off, while the lights settle on their orbits. The camera swings
// round it, then dives: everything rushes past and the planet fills the screen. On the other side is the game, and the
// lights come back in from beyond the edges to circle its picture. Nothing falls in and nothing flies apart.
function launch(dt, real) {
  real *= seq.rate;
  const s0 = seq.t + real, soft = (x) => { x = min(1, max(0, x)); return x * x * (3 - 2 * x); };
  const near = s0 < DIVE ? 0.5 + 0.5 * soft(s0 / 2) + 0.08 * s0 / DIVE : s0 < MERGE ? 1.08 * exp(((s0 - DIVE) / (MERGE - DIVE)) ** 2 * 2.7) : 1 + 6 * (1 - min(1, (s0 - MERGE) / 1.7)) ** 3;
  seq.r = seq.r0 * near; if (ring) ring.r = seq.r; pl.tilt = seq.tilt + 0.42 * soft(s0 / 2.6) * cos(s0 * 0.55); if (s0 >= MERGE) wt[2] = 0;
  if (s0 > DIVE - 0.1 && s0 < MERGE + 0.25) { warp.x = seq.x; warp.y = seq.y; warp.want = 1; levelS = max(levelS, 0.6); }
  if (streak && seq.t < MERGE && s0 >= MERGE) waves.push({ x: seq.x, y: seq.y, t: 0, r: 14, a: 1, big: true });
  const was = seq.t, passed = (s) => was < s && seq.t >= s; seq.t += real; ctr.k = 1; pl.form = min(1, pl.form + dt / 1.15); pl.turn -= dt * (0.3 + 0.9 * min(1, seq.t / MERGE) ** 2); pl.turnS = pl.turn;
  for (const s of [1.7, DIVE, MERGE]) if (passed(s)) { pulse.r = 1; pulse.a = 0.45; }
}
const waveData = new Float32Array(16), cometData = new Float32Array(8);
function uniforms({ u }, px) {
  const t = pl.tilt * ctr.s; gl.uniform2f(u.uRes, W, H); gl.uniform4f(u.uC, ctr.x, ctr.y, ctr.r, ctr.s); gl.uniform2f(u.uTilt, cos(t), sin(t)); gl.uniform1f(u.uT, T); gl.uniform1f(u.uTurn, pl.turnS);
  gl.uniform1f(u.uForm, ctr.s > 0.02 ? 1 - (1 - pl.form) ** 2 : 1); gl.uniform1f(u.uLevel, levelS); gl.uniform3fv(u.uA, col[0]); gl.uniform3fv(u.uB, col[1]); gl.uniform3fv(u.uI, col[2]);
  gl.uniform3f(u.uPtr, ptr.sx, ptr.sy, ptr.in); gl.uniform4fv(u.uW, wt); gl.uniform4f(u.uWarp, warp.x, warp.y, warp.a, warp.t); gl.uniform2f(u.uPulse, pulse.r, pulse.a); gl.uniform1f(u.uPx, px);
  waveData.fill(0); waves.slice(-4).forEach((x, i) => waveData.set([x.x, x.y, x.r, x.a], i * 4)); gl.uniform4fv(u.uWave, waveData);
}
const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
const additive = (yes) => { if (yes) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); } else gl.disable(gl.BLEND); };
function scene(t, px) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : cv.width, t ? t.h : cv.height); additive(false); gl.useProgram(pScene.p); uniforms(pScene, px);
  const a = [0, 0]; cometData.fill(0); comets.forEach((m, i) => { if (!m) return; const k = m.t / m.life, x = m.x + m.vx * m.t, y = m.y + m.vy * m.t, l = m.len * min(1, k * 4); cometData.set([x - m.vx * l, y - m.vy * l, x, y], i * 4); a[i] = sin(k * PI) * wt[3]; });
  gl.uniform4fv(pScene.u.uCom, cometData); gl.uniform2fv(pScene.u.uComA, a); gl.uniform1f(pScene.u.uStr, streak); gl.uniform1i(pScene.u.uKind, cfg.kind); gl.uniform1i(pScene.u.uRing, cfg.ring); quad();
  if (wt[1] < 0.01 && wt[3] < 0.01 && !ring && !swarm) return;
  const soft = cfg.level === 'soft', n = soft ? 3500 : 11000; additive(true); gl.useProgram(pDust.p); uniforms(pDust, px); gl.uniform1f(pDust.u.uN, n); gl.drawArrays(gl.POINTS, 0, n + (soft ? 400 : 1100));
  if (ring) { gl.useProgram(pOrb.p); uniforms(pOrb, px); gl.uniform4f(pOrb.u.uC, ring.x, ring.y, ring.r, 1); gl.uniform2f(pOrb.u.uTilt, cos(pl.tilt), sin(pl.tilt)); gl.uniform1f(pOrb.u.uK, ring.k); gl.uniform1f(pOrb.u.uO, ring.t); gl.drawArrays(gl.POINTS, 0, ORBS * TAIL); }
  if (swarm) { gl.useProgram(pSwarm.p); uniforms(pSwarm, px); gl.uniform4f(pSwarm.u.uC, W / 2, H * 0.44, H, 1); gl.uniform1f(pSwarm.u.uK, swarm.k); gl.uniform1f(pSwarm.u.uO, swarm.t); gl.drawArrays(gl.POINTS, 0, SWARM * SWTAIL); }
  additive(false);
}
function blur(from, to, dx, dy, cut = 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.useProgram(pBlur.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.uniform1i(pBlur.u.uS, 0); gl.uniform2f(pBlur.u.uD, dx / from.w, dy / from.h); gl.uniform1f(pBlur.u.uCut, cut); quad(); }
function draw() {
  gl.bindVertexArray(vao); const px = cv.width / W;
  scene(quarter[0], px / 4); blur(quarter[0], quarter[1], 1, 0, 0.16); blur(quarter[1], quarter[0], 0, 1);
  blur(quarter[0], small[0], 2, 0); blur(small[0], small[1], 0, 1.4); blur(small[1], small[0], 1.4, 0);
  blur(quarter[0], line[0], 6, 0, 0.3); blur(line[0], line[1], 5, 0); blur(line[1], line[0], 9, 0); // a wide, flat streak, like an old film lens
  scene(null, px); additive(true); gl.useProgram(pGlow.p);
  gl.uniform1f(pGlow.u.uL, (seq && !streak) || !cfg.lens ? 0 : cfg.glow); gl.uniform1f(pGlow.u.uG, cfg.glow); [quarter[0], small[0], line[0]].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.t); }); gl.uniform1i(pGlow.u.uS, 0); gl.uniform1i(pGlow.u.uS2, 1); gl.uniform1i(pGlow.u.uS3, 2); gl.uniform3fv(pGlow.u.uA, col[0]); quad(); additive(false);
  // Leave nothing bound that the next frame draws into.
  for (let i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
}
// How long the card takes, read back a few frames later. Too long: draw smaller. Comfortable for long: draw sharper.
let slow = 0, fast = 0;
const LIMIT = 3.5; // ms
function gauge() {
  if (!timerX) return false;
  if (query) {
    if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return false;
    if (!gl.getParameter(timerX.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6; cost = cost ? cost * 0.9 + ms * 0.1 : ms; slow = cost > LIMIT ? slow + 1 : 0; fast = cost < LIMIT * 0.35 ? fast + 1 : 0; }
    gl.deleteQuery(query); query = null;
  }
  if (slow > 40 && scale > 0.5) { scale = max(0.5, scale - 0.15); slow = 0; cost = 0; resize(); } else if (fast > 900 && scale < 1) { scale = min(1, scale + 0.15); fast = 0; cost = 0; resize(); }
  return true;
}
function frame(now) {
  raf = 0; if (!on || !gl) return; raf = requestAnimationFrame(frame);
  const gap = now - last, cap = cfg.place === 'menu' || cfg.place === 'send' || warp.a > 0.02 || ctr.k > 0.02 ? 120 : 75; if (gap < 1000 / cap - 1.5) return; last = now;
  advance(min(0.05, gap / 1000), gap / 1000);
  // Nothing to draw (a web page is in front): one empty frame, then rest.
  if (max(...wt) < 0.012 && warp.a < 0.01 && !waves.length) { if (!still) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); still = true; } return; }
  still = false; if (gauge()) { query = gl.createQuery(); gl.beginQuery(timerX.TIME_ELAPSED_EXT, query); draw(); gl.endQuery(timerX.TIME_ELAPSED_EXT); } else draw();
}
const go = () => { if (on && !raf && gl) { last = performance.now(); raf = requestAnimationFrame(frame); } };
function start() { try { setup(); postMessage({ t: 'ready' }); go(); } catch (e) { gl = null; postMessage({ t: 'none', text: String(e.message || e) }); } }

onmessage = ({ data: m }) => {
  switch (m.t) {
    case 'init':
      cv = m.canvas; W = m.w; H = m.h; dpr = min(1.5, m.dpr || 1); Object.assign(cfg, m.cfg || {}); tint();
      gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
      if (!gl) { postMessage({ t: 'none', text: 'no WebGL2' }); break; }
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; postMessage({ t: 'lost' }); }); cv.addEventListener('webglcontextrestored', start); start(); break;
    case 'size': W = m.w; H = m.h; dpr = min(1.5, m.dpr || 1); resize(); break;
    case 'cfg': { const was = cfg.colors.join(); Object.assign(cfg, m.cfg); if (cfg.colors.join() !== was) tint(); break; }
    case 'planet': Object.assign(pl, m.p); if (m.p.enter) { pl.form = 0; ctr.k = 1; pl.turnS = pl.turn; } break;
    case 'turn': if (!seq) pl.turn = m.v; break;
    case 'launch': if (seq) pl.turn = seq.turn; if (seq) pl.tilt = seq.tilt; seq = { t: 0, x: m.x, y: m.y, r: m.r, r0: m.r, tilt: pl.tilt, turn: pl.turn, rate: m.rate || 1 }; ring = { t: 0, k: 1, x: m.x, y: m.y, r: m.r }; pl.form = 0; ctr.k = 1; wt[0] = wt[2] = 0; warp.a = warp.want = 0; swarm = null; streak = m.streaks ? 1 : 0; break;
    case 'launchOut': if (seq) swarm = { t: 0, k: 1 }; break;
    case 'launchEnd': streak = 1; warp.a = warp.want = 0; if (seq) { pl.tilt = seq.tilt; pl.turn = pl.turnS = seq.turn; ctr.k = 0; wt[0] = wt[1] = wt[2] = 0; seq = null; pl.form = 1; } break;
    case 'pulse': pulse.r = 1; pulse.a = m.a; break;
    case 'warp': warp.x = m.x; warp.y = m.y; warp.want = m.a || 1; break;
    case 'charge': charge = m.v; break;
    case 'level': level = min(1, m.v || 0); break;
    case 'run': on = !!m.on; if (on) go(); else { cancelAnimationFrame(raf); raf = 0; } break;
    case 'pointer': if (ptr.x < -999) { ptr.sx = m.x; ptr.sy = m.y; } ptr.x = m.x; ptr.y = m.y; break;
    case 'leave': ptr.x = ptr.y = -9999; break;
    case 'click': waves.push({ x: m.x, y: m.y, t: 0, r: 14, a: 1, big: !!m.big }); if (waves.length > 4) waves.shift(); break;
    // For checks: moves time on by so many steps, then says what a frame costs, waiting for the card each time.
    case 'probe': {
      if (!gl) { postMessage({ t: 'probe', error: 'no context' }); break; }
      const px = new Uint8Array(4), one = () => { draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, n = m.n || 0;
      for (let i = 0; i < (m.steps || 0); i++) advance(1 / 60); one(); const t0 = performance.now(); for (let i = 0; i < n; i++) { advance(1 / 60); one(); }
      postMessage({ t: 'probe', ms: n ? (performance.now() - t0) / n : 0, w: cv.width, h: cv.height, scale, cost, err: gl.getError(), k: ctr.k, wt: [...wt] }); break;
    }
  }
};
